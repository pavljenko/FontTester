"""FontLab 9.1.9829 export adapter. No native wrappers in requests or results."""
from datetime import datetime
from hashlib import sha256
from pathlib import Path
import re
from struct import error as StructError, unpack_from
import sys
from tempfile import TemporaryDirectory
import unicodedata

FORMATS = {
    "OpenType TT": (".ttf", "glyf"),
    "OpenType PS": (".otf", "CFF "),
    "Variable TT": (".ttf", "glyf"),
    "Variable PS": (".otf", "CFF2"),
}
# The public API documentation and this installed build disagree on folder modes.
FOLDER_MODES = {"9.1.9829": 3}
FAILED = re.compile(
    r"fea compiler error|compilation (?:failed|error)|failed to (?:compile|export|generate|build|update max points)|"
    r"could(?:n't| not) (?:merge|compile|export|generate)|\bfatal\b|(?:^|\s)error(?:\s*[:\[]|\s+\d+)"
    r"|not exported|invalid feature|does not exist in the font|with (?:problems|errors|issues)|с проблемами|с ошибками|"
    r"ошибка|ошибки компиляции|не (?:удалось|экспортирован)|сбой",
    re.I | re.M,
)


def localized(lang):
    return lambda ru, en: ru if lang == "ru" else en


def identity(pkg):
    return "%s:%s" % (pkg.fgId, pkg.id)


def describe(language="ru"):
    import fontlab as fl
    from PythonQt import QtGui
    t = localized(language)
    font = fl.CurrentFont()
    if font is None:
        raise ValueError(t("Откройте шрифт в FontLab.", "Open a font in FontLab."))
    version = str(QtGui.QApplication.instance().applicationVersion)
    if sys.platform != "darwin" or version not in FOLDER_MODES:
        raise ValueError(t("Папка экспорта не проверена для этой версии FontLab. Откройте готовый файл.",
                           "The export folder is unverified in this FontLab build. Open a file instead."))
    pkg = fl.flPackage(font)
    axes = {str(a.tag): [float(a.minimal), float(a.default), float(a.maximum)] for a in pkg.axes}
    masters = list(pkg.masters)
    instances = [str(i.name) for i in pkg.instances if i.exportable]
    variable = bool(axes and len(masters) > 1 and len(axes) == len(pkg.axes) and
                    all(len(tag) == 4 and tag.strip() for tag in axes))
    available = []
    for name in FORMATS:
        if name.startswith("Variable") and not variable:
            continue
        control = fl.ExportControl()
        control.profileName = name
        if control.profileName == name and control.profileId >= 0:
            available.append(name)
    if not available:
        raise ValueError(t("Нет доступного профиля экспорта.", "No supported export profile."))
    return dict(id=identity(pkg), family=str(font.info.familyName or Path(pkg.fileName or "").stem or "Untitled"),
                master=str(pkg.master), layer=str(pkg.getLayerName() or pkg.master), masters=masters,
                axes=axes, instances=instances, formats=available, version=version)


def check_request(doc, profile, instance, t):
    if profile not in doc["formats"] or profile not in FORMATS:
        raise ValueError(t("Этот формат экспорта недоступен.", "This export format is unavailable."))
    if instance is not None:
        if profile.startswith("Variable") or not instance or doc["instances"].count(instance) != 1:
            raise ValueError(t("Экземпляр недоступен или его имя неоднозначно.",
                               "The instance is missing or its name is ambiguous."))
    names = [doc["family"], doc["master"], doc["layer"]] + (doc["instances"] if instance is not None else [])
    if any(re.search(r"[/\\\x00]|^\.\.?$", name) for name in names):
        raise ValueError(t("Проверьте имена семейства и начертаний перед экспортом.",
                           "Check the family and style names before exporting."))


def log_text():
    from PythonQt import QtGui
    logs = [str(w.toPlainText()) for w in QtGui.QApplication.allWidgets()
            if str(w.objectName) == "textOutput" and hasattr(w, "toPlainText")]
    if not logs:
        return None
    return "\n".join(logs)


def validate_log(before, after, folder, t):
    if before is None or after is None:
        raise ValueError(t("Недоступен журнал компиляции FontLab.", "The FontLab compiler log is unavailable."))
    # The output panel can truncate the start of its buffer.
    if after.startswith(before):
        fresh = after[len(before):]
    else:
        suffix = before[-256:]
        fresh = after.rsplit(suffix, 1)[-1] if suffix else after
    # A previous success or an unrelated message must not validate this build.
    # FontLab includes the target path even when feature compilation failed.
    messages = [line.split(str(folder), 1)[0] for line in fresh.splitlines()]
    errors = [line for line in messages if FAILED.search(line)]
    if errors:
        raise ValueError(t("Ошибка экспорта FontLab. ", "FontLab export error. ") + errors[0][:400])
    if str(folder) + "/" not in fresh:
        raise ValueError(t("В журнале нет подтверждения этого экспорта.", "FontLab did not confirm this export in its log."))


def read_names(table):
    _, count, offset = unpack_from(">HHH", table)
    names = {}
    for i in range(count):
        platform, encoding, lang, key, size, pos = unpack_from(">6H", table, 6 + 12 * i)
        if key not in (1, 2, 4, 6, 16, 17) or offset + pos + size > len(table):
            continue
        if platform == 0 or (platform == 3 and encoding in (0, 1, 10)):
            codec = "utf-16-be"
        elif platform == 1 and encoding == 0:
            codec = "mac_roman"
        else:
            continue
        value = bytes(table[offset+pos:offset+pos+size]).decode(codec, "replace").strip()
        if value and (key not in names or (platform == 3 and lang == 0x409)):
            names[key] = value
    return names


def inspect(data, profile, doc, t):
    """Check the compiled format before the worker sees it, even if the extension looks right."""
    _, outline = FORMATS[profile]
    variable = profile.startswith("Variable")
    signature, count = unpack_from(">4sH", data)
    expected = b"OTTO" if outline != "glyf" else b"\x00\x01\x00\x00"
    bad = t("Неполная сборка или неверный формат экспорта.", "Incomplete export or unexpected font format.")
    if signature != expected or not 1 <= count <= 4095 or 12 + count * 16 > len(data):
        raise ValueError(bad)
    tables = {}
    for i in range(count):
        tag, _, offset, size = unpack_from(">4sIII", data, 12 + 16 * i)
        name = tag.decode("ascii")
        if offset < 12 + count * 16 or offset + size > len(data) or name in tables:
            raise ValueError(bad)
        tables[name] = memoryview(data)[offset:offset+size]
    required = {"maxp", "head", "name", "cmap", "hhea", "hmtx", outline}
    if outline == "glyf":
        required.add("loca")
        if variable:
            required.add("gvar")
    if any(not tables.get(key) for key in required) or ("fvar" in tables) != variable:
        raise ValueError(bad)
    if len(tables["head"]) < 54 or not unpack_from(">H", tables["maxp"], 4)[0]:
        raise ValueError(bad)
    names = read_names(tables["name"])
    if not all(names.get(key) for key in (1, 2, 4, 6)):
        raise ValueError(t("Нет обязательных имён в сборке.", "Required font names are missing."))
    if variable:
        fvar = tables["fvar"]
        start, _, n, step = unpack_from(">4H", fvar, 4)
        if n != len(doc["axes"]) or step < 20 or start + n * step > len(fvar):
            raise ValueError(bad)
        seen = set()
        for i in range(n):
            key, low, default, high = unpack_from(">4siii", fvar, start + i * step)
            tag = key.decode("ascii")
            bounds = doc["axes"].get(tag)
            if tag in seen or not bounds or any(abs(actual / 65536 - want) > 0.001
                                                for actual, want in zip((low, default, high), bounds)):
                raise ValueError(t("Оси сборки не совпали с документом.", "The exported axes differ from the document."))
            seen.add(tag)
    return names


def normalized(text):
    return "".join(c for c in unicodedata.normalize("NFC", text).casefold() if c.isalnum())


def select_output(folder, doc, profile, instance, t):
    extension = FORMATS[profile][0]
    files = list(folder.iterdir())
    expected = len(doc["instances"]) if instance is not None else 1
    if len(files) != expected or any(p.is_symlink() or not p.is_file() or p.suffix.lower() != extension
                                     or not 12 <= p.stat().st_size <= 256 * 1024 * 1024 for p in files):
        raise ValueError(t("FontLab не выдал ожидаемый комплект файлов. Проверьте журнал экспорта.",
                           "FontLab did not produce the expected files. Check its export log."))
    match = None
    for path in files:
        data = path.read_bytes()
        try:
            names = inspect(data, profile, doc, t)
        except (StructError, UnicodeError) as error:
            raise ValueError(t("Повреждённая таблица в экспорте.", "Corrupt table in exported font.")) from error
        if instance is None or normalized(names.get(17, names[2])) == normalized(instance):
            if match is not None:
                raise ValueError(t("Неоднозначное имя начертания.", "Ambiguous style name."))
            match = (path.name, data)
    if match is None:
        raise ValueError(t("Выбранное начертание не найдено в сборке.", "The selected style was not exported."))
    return match


def state_of(pkg):
    return (identity(pkg), pkg.path, pkg.master, pkg.getLayerName(), pkg.isChanged, pkg.currentHistoryState(),
            len(pkg.historyStates(True)), len(pkg.historyStates(False)))


def check_empty_tt(font, profile, glyph_wrapper, t):
    # FontLab's TrueType writer opens a blocking warning for a new blank font.
    # A single drawn glyph is still a valid test case.
    if not profile.endswith(" TT") or len(font.glyphs) > 1:
        return
    for glyph in font.glyphs:
        if glyph.name != ".notdef" or any(len(layer.shapes) for layer in glyph_wrapper(glyph, font).layers):
            return
    raise ValueError(t("Для экспорта в TTF добавьте хотя бы один глиф с контуром.",
                       "Add a glyph with an outline before exporting a TTF."))


def native_export(doc, profile, instance, folder, t):
    import fontlab as fl
    from PythonQt import QtCore
    font = fl.CurrentFont()
    check_empty_tt(font, profile, fl.flGlyph, t)
    pkg = fl.flPackage(font)
    before = state_of(pkg)
    settings = QtCore.QSettings()
    saved = {k: settings.value(k) for k in settings.allKeys() if k.startswith("export.")}
    # load() may silently select the user's previous list instead of the requested writer.
    control = fl.ExportControl()
    control.profileName = profile
    control.destinationFolder = str(folder)
    control.destinationMode = FOLDER_MODES[doc["version"]]
    control.groupFamily = control.groupProfiles = False
    control.contentMode = 2 if instance is not None else 0
    control.conflictMode = 0
    if (control.profileName != profile or control.profileId < 0 or
            control.destinationMode != FOLDER_MODES[doc["version"]] or
            Path(control.destinationFolder) != folder or control.contentMode != (2 if instance is not None else 0)):
        raise RuntimeError(t("Параметры экспорта не приняты.", "FontLab rejected the export settings."))
    log = log_text()
    if log is None:
        raise RuntimeError(t("Недоступен журнал FontLab.", "FontLab log unavailable."))
    try:
        fl.flWorkspace.instance().exportFont(pkg, control)
    finally:
        for key in settings.allKeys():
            if key.startswith("export.") and key not in saved:
                settings.remove(key)
        for key, value in saved.items():
            if settings.value(key) != value:
                settings.setValue(key, value)
    current = fl.CurrentFont()
    if current is None or before != state_of(fl.flPackage(current)):
        raise RuntimeError(t("Во время экспорта изменился документ. Проверьте его снова.",
                             "The document changed during export. Check it again."))
    validate_log(log, log_text(), folder, t)


class Snapshot:
    """Only plain data lives past the synchronous FontLab call."""
    def __init__(self, doc, profile, instance, name, data):
        self.document = doc
        self.data = data
        self.meta = dict(source="fontlab", document=doc["id"], family=doc["family"], master=doc["master"],
                         layer=doc["layer"], exportProfile=profile, instance=instance, version=doc["version"],
                         name=name, sha256=sha256(data).hexdigest(),
                         time=datetime.now().astimezone().isoformat(timespec="seconds"))

    def write(self, directory):
        path = Path(directory) / self.meta["name"]
        with path.open("xb") as file:
            file.write(self.data)
        return str(path)


def export(doc, profile, instance=None, language="ru"):
    t = localized(language)
    if describe(language) != doc:
        raise ValueError(t("Активный документ или слой сменился. Выберите открытый шрифт заново.",
                           "The active document or layer changed. Select the open font again."))
    check_request(doc, profile, instance, t)
    with TemporaryDirectory(prefix="sp-ft-export-") as directory:
        folder = Path(directory)
        try:
            native_export(doc, profile, instance, folder, t)
        except Exception as exc:
            # Do not keep a native wrapper alive through an exception traceback.
            message = str(exc).replace(directory, "…")
        else:
            name, data = select_output(folder, doc, profile, instance, t)
            return Snapshot(doc, profile, instance, name, data)
    raise RuntimeError(message)

# Appended to the existing export adapter when building the standalone skill.
def skill_request(request):
    import json
    if request["action"] == "describe":
        return describe()
    if request["action"] != "export":
        raise ValueError("Unsupported action")
    target = Path(request["directory"])
    if not target.is_absolute() or target.exists() or not target.parent.is_dir():
        raise ValueError("Choose a new absolute directory under an existing build folder")
    target.mkdir(mode=0o700)
    snap = export(request["document"], request["profile"], request.get("instance"))
    if Path(snap.meta["name"]).name != snap.meta["name"]:
        raise ValueError("Unsafe output name")
    path = snap.write(target)
    meta = target / "snapshot.json"
    with meta.open("x", encoding="utf-8") as handle:
        json.dump(snap.meta, handle, ensure_ascii=False)
    return dict(file=path, meta=str(meta), sha256=snap.meta["sha256"])


if "ft_request" in globals():
    result = skill_request(ft_request)
