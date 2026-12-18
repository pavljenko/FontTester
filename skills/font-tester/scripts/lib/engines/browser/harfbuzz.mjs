import createHarfBuzz from './harfbuzz/hb-loader.mjs';

const wasmUrl = new URL('./harfbuzz/harfbuzz.wasm', import.meta.url);
const decoder = new TextDecoder();
const encoder = new TextEncoder();
const directions = new Map([['ltr', 4], ['rtl', 5], ['ttb', 6], ['btt', 7]]);
let ready;

export function loadHarfBuzz() {
  if (!ready) {
    ready = createHarfBuzz({ locateFile: () => wasmUrl.href }).then(bindHarfBuzz).catch(error => {
      ready = undefined;
      throw error;
    });
  }
  return ready;
}

function tagCode(tag) {
  if (!/^[\x20-\x7e]{4}$/.test(tag)) throw new TypeError(`Invalid OpenType tag: ${tag}`);
  return (tag.charCodeAt(0) << 24) | (tag.charCodeAt(1) << 16) | (tag.charCodeAt(2) << 8) | tag.charCodeAt(3);
}

function bindHarfBuzz(module) {
  const hb = module.wasmExports;
  const maxpTag = tagCode('maxp');
  let drawFunctions;
  let commands;

  function malloc(size) {
    const pointer = hb.malloc(size);
    if (!pointer) throw new Error('HarfBuzz could not allocate memory');
    return pointer;
  }

  function readString(pointer, byteLength) {
    const bytes = module.HEAPU8.subarray(pointer, pointer + byteLength);
    const end = bytes.indexOf(0);
    return decoder.decode(end < 0 ? bytes : bytes.subarray(0, end));
  }

  function getDrawFunctions() {
    if (drawFunctions) return drawFunctions;
    const draw = hb.hb_draw_funcs_create();
    if (!draw) throw new Error('HarfBuzz could not initialize outline drawing');
    const callbacks = [];
    function register(setter, callback, signature) {
      const pointer = module.addFunction(callback, signature);
      callbacks.push(pointer);
      setter(draw, pointer, 0, 0);
    }
    try {
      register(hb.hb_draw_funcs_set_move_to_func, (_funcs, _data, _state, x, y) => {
        commands.push({ type: 'M', x, y });
      }, 'viiiffi');
      register(hb.hb_draw_funcs_set_line_to_func, (_funcs, _data, _state, x, y) => {
        commands.push({ type: 'L', x, y });
      }, 'viiiffi');
      register(hb.hb_draw_funcs_set_quadratic_to_func, (_funcs, _data, _state, x1, y1, x, y) => {
        commands.push({ type: 'Q', x1, y1, x, y });
      }, 'viiiffffi');
      register(hb.hb_draw_funcs_set_cubic_to_func, (_funcs, _data, _state, x1, y1, x2, y2, x, y) => {
        commands.push({ type: 'C', x1, y1, x2, y2, x, y });
      }, 'viiiffffffi');
      register(hb.hb_draw_funcs_set_close_path_func, () => {
        commands.push({ type: 'Z' });
      }, 'viiii');
      drawFunctions = draw;
      return drawFunctions;
    } catch (error) {
      hb.hb_draw_funcs_destroy(draw);
      for (const pointer of callbacks) module.removeFunction(pointer);
      throw error;
    }
  }

  function getGlyphCount(face) {
    const table = hb.hb_face_reference_table(face, maxpTag);
    try {
      if (hb.hb_blob_get_length(table) < 6) throw new Error('No usable maxp table for this sfnt face');
      const start = hb.hb_blob_get_data(table, 0);
      return (module.HEAPU8[start + 4] << 8) | module.HEAPU8[start + 5];
    } finally {
      hb.hb_blob_destroy(table);
    }
  }

  function setVariations(font, variations) {
    const settings = Object.entries(variations);
    if (!settings.length) return;
    const pointer = malloc(settings.length * 8);
    try {
      for (const [index, [tag, value]] of settings.entries()) {
        if (!Number.isFinite(Math.fround(value))) throw new TypeError(`Invalid variation value for ${tag}`);
        const offset = pointer / 4 + index * 2;
        module.HEAPU32[offset] = tagCode(tag);
        module.HEAPF32[offset + 1] = value;
      }
      hb.hb_font_set_variations(font, pointer, settings.length);
    } finally {
      hb.free(pointer);
    }
  }

  function setBufferProperty(buffer, value, parse, set) {
    const bytes = encoder.encode(value);
    const pointer = malloc(Math.max(1, bytes.length));
    try {
      module.HEAPU8.set(bytes, pointer);
      set(buffer, parse(pointer, bytes.length));
    } finally {
      hb.free(pointer);
    }
  }

  function shapeFont(font, unitsPerEm, text, { direction, script, language, features = {} } = {}) {
    if (typeof text !== 'string') throw new TypeError('HarfBuzz expects a string to shape');
    if (direction !== undefined && !directions.has(direction)) throw new TypeError(`Invalid shaping direction: ${direction}`);
    const settings = Object.entries(features);
    const buffer = hb.hb_buffer_create();
    if (!buffer) throw new Error('HarfBuzz could not allocate a shaping buffer');
    let textPointer = 0;
    let featuresPointer = 0;
    try {
      if (text.length) {
        textPointer = malloc(text.length * 2);
        const heap = new Uint16Array(module.wasmMemory.buffer);
        for (let index = 0; index < text.length; index += 1) heap[textPointer / 2 + index] = text.charCodeAt(index);
        hb.hb_buffer_add_utf16(buffer, textPointer, text.length, 0, text.length);
      }
      if (settings.length) {
        featuresPointer = malloc(settings.length * 16);
        for (const [index, [tag, value]] of settings.entries()) {
          const number = Number(value);
          if (!Number.isSafeInteger(number) || number < 0 || number > 0xffffffff) {
            throw new TypeError(`Invalid OpenType feature value for ${tag}`);
          }
          const base = featuresPointer / 4 + index * 4;
          module.HEAPU32.set([tagCode(tag), number, 0, 0xffffffff], base);
        }
      }
      if (direction !== undefined) hb.hb_buffer_set_direction(buffer, directions.get(direction));
      if (script) setBufferProperty(buffer, script, hb.hb_script_from_string, hb.hb_buffer_set_script);
      if (language) setBufferProperty(buffer, language, hb.hb_language_from_string, hb.hb_buffer_set_language);
      hb.hb_buffer_guess_segment_properties(buffer);
      hb.hb_shape(font, buffer, featuresPointer, settings.length);
      const count = hb.hb_buffer_get_length(buffer);
      const infos = hb.hb_buffer_get_glyph_infos(buffer, 0) / 4;
      const positions = hb.hb_buffer_get_glyph_positions(buffer, 0) / 4;
      const glyphs = [];
      for (let index = 0; index < count; index += 1) {
        const offset = index * 5;
        glyphs.push({
          gid: module.HEAPU32[infos + offset],
          cluster: module.HEAPU32[infos + offset + 2],
          xAdvance: module.HEAP32[positions + offset],
          yAdvance: module.HEAP32[positions + offset + 1],
          xOffset: module.HEAP32[positions + offset + 2],
          yOffset: module.HEAP32[positions + offset + 3],
        });
      }
      return { unitsPerEm, glyphs };
    } finally {
      hb.free(textPointer);
      hb.free(featuresPointer);
      hb.hb_buffer_destroy(buffer);
    }
  }

  function createFont(bytes, { faceIndex = 0, variations = {} } = {}) {
    if (!(bytes instanceof Uint8Array) || bytes.byteLength < 12) throw new TypeError('HarfBuzz expects sfnt bytes');
    if (!Number.isSafeInteger(faceIndex) || faceIndex < 0 || faceIndex > 0xffff) throw new RangeError('Invalid sfnt face index');
    const bytesPointer = malloc(bytes.byteLength);
    let blob = 0;
    let face = 0;
    let font = 0;
    let disposed = false;

    function dispose() {
      if (disposed) return;
      disposed = true;
      if (font) hb.hb_font_destroy(font);
      if (face) hb.hb_face_destroy(face);
      if (blob) hb.hb_blob_destroy(blob);
      hb.free(bytesPointer);
    }

    function ensureLive() {
      if (disposed) throw new Error('HarfBuzz font has been disposed');
    }

    try {
      module.HEAPU8.set(bytes, bytesPointer);
      blob = hb.hb_blob_create(bytesPointer, bytes.byteLength, 1, 0, 0);
      face = hb.hb_face_create(blob, faceIndex);
      const glyphCount = getGlyphCount(face);
      const unitsPerEm = hb.hb_face_get_upem(face);
      font = hb.hb_font_create(face);
      hb.hb_font_set_scale(font, unitsPerEm, unitsPerEm);
      setVariations(font, variations);

      function ensureGlyph(gid) {
        ensureLive();
        if (!Number.isInteger(gid) || gid < 0 || gid >= glyphCount) throw new RangeError(`Invalid glyph ID: ${gid}`);
      }

      return Object.freeze({
        unitsPerEm,
        glyphCount,
        getGlyphPath(gid) {
          ensureGlyph(gid);
          const draw = getDrawFunctions();
          commands = [];
          try {
            hb.hb_font_draw_glyph(font, gid, draw, 0);
            return { unitsPerEm, commands };
          } finally {
            commands = undefined;
          }
        },
        getGlyphName(gid) {
          ensureGlyph(gid);
          const byteLength = 256;
          const pointer = malloc(byteLength);
          try {
            hb.hb_font_glyph_to_string(font, gid, pointer, byteLength);
            const name = readString(pointer, byteLength);
            return name && name !== `gid${gid}` ? name : null;
          } finally {
            hb.free(pointer);
          }
        },
        shape(text, options) {
          ensureLive();
          return shapeFont(font, unitsPerEm, text, options);
        },
        dispose,
      });
    } catch (error) {
      dispose();
      throw error;
    }
  }

  return Object.freeze({ createFont, version: readString(hb.hb_version_string(), 32) });
}
