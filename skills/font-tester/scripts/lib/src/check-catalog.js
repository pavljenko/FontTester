import { tr } from "./locale.js";
export const checkGroups = [
  { id: "structure", label: tr("Файл и таблицы", "File and tables"), description: tr("Формат, обязательные таблицы, согласованность данных и размер файла.", "Format, required tables, data consistency and file size.") },
  { id: "names", label: tr("Имена и семейство", "Names and family"), description: tr("Имена шрифтов, версии, связь начертаний и их распознавание в приложениях.", "Naming, versions, style linking and recognition in apps.") },
  { id: "coverage", label: tr("Символы и языки", "Characters and languages"), description: tr("Состав символов, Unicode, карта символов и покрытие письменностей.", "Character set, Unicode mappings and script coverage.") },
  { id: "layout", label: tr("Подстановки и позиционирование", "Substitution and positioning"), description: tr("Лигатуры, кернинг, диакритика и языковые правила OpenType.", "Ligatures, kerning, diacritics and language-specific OpenType rules.") },
  { id: "outlines", label: tr("Контуры и компоненты", "Outlines and components"), description: tr("Точки, сегменты, направление контуров, пересечения и составные глифы.", "Points, segments, contour direction, intersections and composite glyphs.") },
  { id: "metrics", label: tr("Метрики и интервалы", "Metrics and spacing"), description: tr("Высоты строк, ширины глифов, пробелы, цифровые и боковые интервалы.", "Line height, advances, spaces, figure widths and sidebearings.") },
  { id: "variations", label: tr("Вариативность и STAT", "Variations and STAT"), description: tr("Оси, именованные экземпляры, интерполяция и описание стилей.", "Axes, named instances, interpolation and style data.") },
  { id: "rendering", label: tr("Растеризация и цвет", "Rendering and color"), description: tr("Хинтинг, поведение при растеризации и таблицы цветных глифов.", "Hinting, rasterization and color font tables.") },
  { id: "licenses", label: tr("Лицензии и встраивание", "Licensing and embedding"), description: tr("Авторские уведомления, лицензионные записи и разрешения на встраивание.", "Copyright notices, license records and embedding permissions.") },
  { id: "publication", label: tr("Материалы публикации", "Release materials"), description: tr("METADATA.pb, описание, образцы и структура каталога релиза.", "METADATA.pb, descriptions, specimens and release directory structure.") },
  { id: "legibility", label: tr("Читаемость на дисплее", "Display legibility"), description: tr("Интервалы, пропорции и толщина штрихов по профилю ISO 15008.", "Spacing, proportions and stroke widths under ISO 15008.") },
  { id: "other", label: tr("Другие проверки", "Other checks"), description: tr("Правила движка, для которых пока нет тематической группы.", "Checks that have not yet been assigned to a category.") },
];

const checkIdsByGroup = {
  structure: `
    adobefonts/unsupported_tables
    dsig
    field_values
    file_size
    googlefonts/family/file_size
    googlefonts/unitsperem
    monotype/DSIG
    monotype/table_alignment
    monotype/unnecessary_tables
    monotype/wrong_table_tags
    opentype/glyf_unused_data
    opentype/hmtx_cff_num_glyphs
    opentype/loca/maxp_num_glyphs
    opentype/maxp_version
    opentype/post_table_version
    opentype/unitsperem
    required_tables
    sfnt_version
    unwanted_aat_tables
    unwanted_tables
    vtt_volt_data
  `,
  names: `
    adobefonts/nameid_1_win_english
    family/uniqueness_first_31_characters
    fontwerk/name_consistency
    fontwerk/name_entries
    fontwerk/weightclass
    googlefonts/canonical_filename
    googlefonts/family/italics_have_roman_counterparts
    googlefonts/family_name_compliance
    googlefonts/font_names
    googlefonts/metadata/valid_nameid25
    googlefonts/no_oblique_bit
    googlefonts/vendor_id
    googlefonts/version_bump
    googlefonts/weightclass
    microsoft/manufacturer
    microsoft/office_ribz_req
    microsoft/trademark
    microsoft/vendor_url
    microsoft/version
    monotype/filename
    monotype/OS2/fsselection_subfamily
    monotype/OS2/weightclass
    monotype/OS2/widthclass
    name_id_1
    name_id_2
    name_length_req
    no_mac_entries
    opentype/family_naming_recommendations
    opentype/font_version
    opentype/fsselection
    opentype/fsselection_wws
    opentype/italic_angle
    opentype/mac_style
    opentype/postscript_name
    opentype/vendor_id
    typographic_family_name
    universal/required_name_ids
  `,
  coverage: `
    case_mapping
    cjk_not_enough_glyphs
    control_chars
    fontwerk/glyph_coverage
    googlefonts/family/equal_codepoint_coverage
    googlefonts/glyph_coverage
    googlefonts/meta/script_lang_tags
    googlefonts/render_own_name
    googlefonts/separator_glyphs
    googlefonts/tofu
    has_glyphs
    has_unicodes
    mandatory_glyphs
    missing_small_caps_glyphs
    opentype/code_pages
    rupee
    soft_hyphen
    unique_glyphnames
    unreachable_glyphs
    valid_glyphnames
    whitespace_glyphs
  `,
  layout: `
    arabic_high_hamza
    arabic_spacing_symbols
    cjk_chws_feature
    dotted_circle
    googlefonts/glyphsets/shape_languages
    gpos7
    gpos_kerning_info
    has_features
    ligature_carets
    monotype/legacy_kern_table
    no_vert_and_vrt2
    opentype/layout_valid_feature_tags
    opentype/layout_valid_language_tags
    opentype/layout_valid_script_tags
    smallcaps_before_ligatures
    soft_dotted
    stylisticset_description
    tabular_kerning
  `,
  outlines: `
    alt_caron
    contour_count
    empty_letters
    legacy_accents
    nested_components
    opentype/glyf_non_transformed_duplicate_components
    opentype/points_out_of_bounds
    overlapping_path_segments
    overlaps_bit
    transformed_components
    whitespace_ink
  `,
  metrics: `
    adobefonts/family/consistent_upm
    base_has_width
    family/vertical_metrics
    family/win_ascent_and_descent
    googlefonts/cjk_vertical_metrics
    googlefonts/cjk_vertical_metrics_regressions
    googlefonts/family/tnum_horizontal_metrics
    googlefonts/use_typo_metrics
    googlefonts/vertical_metrics
    googlefonts/vertical_metrics_regressions
    linegaps
    math_signs_width
    microsoft/vertical_metrics
    monotype/vertical_metrics_sane
    opentype/caret_slope
    opentype/family/underline_thickness
    opentype/maxadvancewidth
    opentype/monospace
    opentype/xavgcharwidth
    os2_metrics_match_hhea
    suspicious_sidebearings
    tnum_glyphs_equal_widths
    typoascender_exceeds_Agrave
    whitespace_widths
  `,
  variations: `
    STAT_in_statics
    STAT_strings
    adobefonts/STAT_strings
    fontbureau/ytlc_sanity
    fvar_instance_ps_names
    fvar_name_entries
    googlefonts/fvar_instances
    googlefonts/parametric_axes_hidden
    interpolation_issues
    mandatory_avar_table
    microsoft/STAT_axis_values
    microsoft/STAT_table_axis_order
    microsoft/STAT_table_eliding_bit
    microsoft/fvar_STAT_axis_ranges
    opentype/slant_direction
    opentype/weight_class_fvar
  `,
  rendering: `
    color_cpal_brightness
    colr_glyph_entry_with_no_layers
    empty_glyph_on_gid1_for_colrv0
    googlefonts/color_fonts
    googlefonts/gasp
    googlefonts/has_ttfautohint_params
    googlefonts/old_ttfautohint
    hinting_impact
    integer_ppem_if_hinted
    monotype/gasp
    smart_dropout
  `,
  licenses: `
    fontwerk/embedding_bit
    googlefonts/family/has_license
    googlefonts/font_copyright
    googlefonts/fstype
    googlefonts/metadata/copyright
    googlefonts/metadata/license
    googlefonts/metadata/reserved_font_name
    googlefonts/name/license
    googlefonts/name/license_url
    googlefonts/name/rfn
    microsoft/copyright
    microsoft/fstype
    microsoft/license_description
    monotype/OS2/fstype
    name/no_copyright_on_description
  `,
};
const explicitGroups = new Map(
  Object.entries(checkIdsByGroup).flatMap(([group, ids]) => ids.trim().split(/\s+/).map(id => [id, group])),
);
const namespaceGroups = [
  ["cmap/", "coverage"], ["monotype/cmap/", "coverage"],
  ["monotype/GSUB/", "layout"], ["opentype/GDEF_", "layout"],
  ["name/", "names"], ["googlefonts/name/", "names"], ["monotype/name/", "names"],
  ["opentype/name/", "names"], ["opentype/family/", "names"],
  ["outline_", "outlines"],
  ["googlefonts/STAT/", "variations"], ["googlefonts/axisregistry/", "variations"], ["googlefonts/varfont/", "variations"],
  ["monotype/STAT/", "variations"], ["opentype/STAT/", "variations"], ["opentype/fvar/", "variations"],
  ["opentype/varfont/", "variations"], ["varfont/", "variations"],
  ["googlefonts/license/", "licenses"],
  ["googlefonts/article/", "publication"], ["googlefonts/description/", "publication"],
  ["googlefonts/metadata/", "publication"], ["googlefonts/repo/", "publication"],
  ["iso15008/", "legibility"],
];

export function groupForCheck(id) {
  return explicitGroups.get(id) || namespaceGroups.find(([prefix]) => id.startsWith(prefix))?.[1] || "other";
}

// These compare an exported font with materials outside it, or inspect only the release package.
export function needsReleaseFiles(id) {
  const group = groupForCheck(id);
  return group === "publication" || (group === "licenses" &&
    (id.startsWith("googlefonts/metadata/") || id.startsWith("googlefonts/license/") ||
      id === "googlefonts/family/has_license" || id === "googlefonts/name/license"));
}

// dump_checks() lists inherited registrations even when check_order() excludes them.
// Apply only the exclusions verified against this published worker and its profile definitions.
const auditedWorker = "webworker-B4UjTKmn.js";
export function isAuditedWorker(path) {
  return Boolean(path?.endsWith(`/${auditedWorker}`));
}
const excludedByProfile = new Map(Object.entries({
  adobefonts: `
    name/no_copyright_on_description opentype/xavgcharwidth transformed_components unreachable_glyphs whitespace_ink
  `,
  fontwerk: `
    control_chars googlefonts/canonical_filename googlefonts/family/italics_have_roman_counterparts
    googlefonts/font_copyright googlefonts/font_names googlefonts/fstype googlefonts/meta/script_lang_tags
    googlefonts/name/description_max_length googlefonts/name/line_breaks googlefonts/varfont/has_HVAR
    googlefonts/vendor_id googlefonts/version_bump googlefonts/weightclass
  `,
  googlefonts: `
    adobefonts/STAT_strings cmap/format_12 empty_letters no_mac_entries typographic_family_name vtt_volt_data
  `,
  microsoft: `
    STAT_in_statics tabular_kerning
  `,
  monotype: `
    dsig os2_metrics_match_hhea soft_hyphen
  `,
  typenetwork: `
    alt_caron cjk_chws_feature cjk_not_enough_glyphs cmap/format_12 color_cpal_brightness empty_glyph_on_gid1_for_colrv0
    file_size hinting_impact math_signs_width name/no_copyright_on_description opentype/family/panose_familytype
    opentype/vendor_id os2_metrics_match_hhea varfont/unsupported_axes vtt_volt_data
  `,
  workspace: `
    dotted_circle googlefonts/description/has_article googlefonts/font_copyright googlefonts/meta/script_lang_tags
    googlefonts/metadata/unreachable_subsetting googlefonts/old_ttfautohint googlefonts/separator_glyphs hinting_impact
    nested_components outline_alignment_miss outline_colinear_vectors outline_jaggy_segments outline_semi_vertical
    outline_short_segments unreachable_glyphs
  `,
}).map(([profile, ids]) => [profile, new Set(ids.trim().split(/\s+/))]));

export function prepareCheckCatalog(checks, workerPath) {
  const audited = isAuditedWorker(workerPath);
  const entries = Object.entries(checks).map(([id, check]) => ({
    id,
    title: check.description,
    rationale: check.rationale,
    sectionNames: check.sections ?? [],
    profiles: (check.profiles ?? []).filter(profile => !audited || !excludedByProfile.get(profile)?.has(id)),
    group: groupForCheck(id),
  }));
  return { entries, audited };
}
