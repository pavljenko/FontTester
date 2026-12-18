"""Safety checks without FontLab, user fonts or the private reference corpus."""
from pathlib import Path
from runpy import run_path
from struct import pack
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import unittest
from unittest.mock import patch

api = run_path(str(Path(__file__).resolve().parents[1] / "export_font.py"))
t = api["localized"]("en")
export = api["export"]
DOC = dict(id="1:2", master="Regular", layer="Regular", family="Fixture",
           version="9.1.9829", axes={"wght": [200, 400, 800]}, formats=list(api["FORMATS"]),
           instances=["Regular", "Semi Bold"])


def fixture(style="Regular", variable=False):
    """Minimal table directory for our guard, never a font used to test scoring."""
    labels = {1: "Fixture", 2: "Regular", 4: "Fixture " + style, 6: "Fixture-Test", 17: style}
    names = bytearray(pack(">3H", 0, len(labels), 6 + len(labels) * 12))
    body = bytearray()
    for key, label in labels.items():
        raw = label.encode("utf-16-be")
        names.extend(pack(">6H", 3, 1, 0x409, key, len(raw), len(body)))
        body.extend(raw)
    tables = {"head": bytes(54), "maxp": pack(">IH", 65536, 1), "name": names + body,
              "glyf": b"x", "loca": b"x", "cmap": b"x", "hhea": b"x", "hmtx": b"x"}
    if variable:
        tables["fvar"] = (pack(">I6H", 65536, 16, 2, 1, 20, 0, 0) +
                          pack(">4siiiHH", b"wght", 200 << 16, 400 << 16, 800 << 16, 0, 256))
        tables["gvar"] = b"x"
    result = bytearray(pack(">I4H", 65536, len(tables), 0, 0, 0))
    data = bytearray()
    for tag, table in tables.items():
        result.extend(pack(">4sIII", tag.encode(), 0, 12 + 16 * len(tables) + len(data), len(table)))
        data.extend(table)
    return bytes(result + data)


class ExportTests(unittest.TestCase):
    def test_blank_font_avoids_native_tt_warning(self):
        blank = SimpleNamespace(glyphs=[SimpleNamespace(name=".notdef", layers=[])])
        guard = api["check_empty_tt"]
        with self.assertRaisesRegex(ValueError, "outline"):
            guard(blank, "OpenType TT", lambda g, _: g, t)
        guard(blank, "OpenType PS", lambda g, _: g, t)
        blank.glyphs[0].layers.append(SimpleNamespace(shapes=[object()]))
        guard(blank, "OpenType TT", lambda g, _: g, t)

    def test_refuse_new_document_or_layer_before_writing(self):
        for change in (dict(id="3:4"), dict(layer="Bold")):
            with patch.dict(export.__globals__, describe=lambda _: dict(DOC, **change),
                            native_export=lambda *_: self.fail("unexpected export")):
                with self.assertRaisesRegex(ValueError, "changed"):
                    export(DOC, "OpenType TT", language="en")

    def test_invalid_export_plan(self):
        for doc, profile, instance in [(DOC, "custom", None), (DOC, "Variable PS", "Regular"),
                                       (dict(DOC, instances=["Bold", "Bold"]), "OpenType TT", "Bold"),
                                       (dict(DOC, layer="../outside"), "OpenType TT", None)]:
            with self.assertRaises(ValueError):
                api["check_request"](doc, profile, instance, t)

    def test_logs_ignore_old_errors_and_require_fresh_target(self):
        validate = api["validate_log"]
        folder = Path("/tmp/this-run")
        old = "error: old failure\n"
        ok = "1 шрифт успешно экспортирован в папку «/tmp/this-run/Ошибка.ttf»"
        validate(old, old + ok, folder, t)
        for out in (old, old + "exported /tmp/other-run/font.ttf", None, old + "FEA compiler error\n" + ok,
                    old + "OT feature(s) ['liga'] was not exported\n" + ok,
                    old + "Экспортирован 1 шрифт с проблемами → /tmp/this-run/a.ttf"):
            with self.assertRaises(ValueError):
                validate(old, out, folder, t)

    def test_format_and_axes_match_the_document(self):
        inspect = api["inspect"]
        self.assertEqual(inspect(fixture(), "OpenType TT", DOC, t)[1], "Fixture")
        variable = fixture(variable=True)
        self.assertEqual(inspect(variable, "Variable TT", DOC, t)[2], "Regular")
        for data, profile, doc in [(variable, "OpenType TT", DOC), (fixture(), "Variable TT", DOC),
                                   (variable, "Variable TT", dict(DOC, axes={"wght": [200, 400, 900]})),
                                   (fixture(), "OpenType PS", DOC), (fixture()[:-1], "OpenType TT", DOC)]:
            with self.assertRaises(ValueError):
                inspect(data, profile, doc, t)

    def test_choose_by_name_not_directory_order_and_discard_other_outputs(self):
        paths = []

        def write(doc, profile, instance, folder, translate):
            paths.append(folder)
            (folder / "a.ttf").write_bytes(fixture())
            (folder / "b.ttf").write_bytes(fixture("SemiBold"))

        with patch.dict(export.__globals__, describe=lambda _: DOC, native_export=write):
            snap = export(DOC, "OpenType TT", "Semi Bold")
        self.assertFalse(paths[0].exists())
        self.assertEqual(snap.meta["name"], "b.ttf")
        self.assertEqual(snap.data, fixture("SemiBold"))
        with TemporaryDirectory() as tmp:
            self.assertEqual(Path(snap.write(tmp)).read_bytes(), snap.data)
            with self.assertRaises(FileExistsError):
                snap.write(tmp)

    def test_cleanup_when_writer_fails_or_produces_wrong_files(self):
        paths = []
        for problem in ("error", "missing", "extra", "type", "duplicate", "link"):
            def write(doc, profile, instance, folder, translate):
                paths.append(folder)
                path = folder / "first.ttf"
                path.write_bytes(fixture())
                if problem == "error":
                    raise RuntimeError("export failed")
                if problem == "link":
                    (folder / "second.ttf").symlink_to(path)
                elif problem != "missing":
                    other = folder / ("second.otf" if problem == "type" else "second.ttf")
                    other.write_bytes(fixture("Regular" if problem == "duplicate" else "SemiBold"))
                if problem == "extra":
                    (folder / "extra.ttf").write_bytes(fixture())

            with self.subTest(problem=problem), patch.dict(export.__globals__, describe=lambda _: DOC, native_export=write):
                with self.assertRaises((ValueError, RuntimeError)):
                    export(DOC, "OpenType TT", "Regular")
                self.assertFalse(paths[-1].exists())
