"""The selected UI language can be different from the number formatting locale."""
from pathlib import Path
from runpy import run_path
from types import SimpleNamespace
import unittest

language = run_path(str(Path(__file__).resolve().parents[1] / "language.py"))
detect, system = language["detect"], language["SYSTEM"]


class LanguageTests(unittest.TestCase):
    def test_editor_overrides_system(self):
        def russian(context, key):
            self.assertEqual(context, "MainWindow")
            return {"&Preferences": "&Настройки", "&Undo": "&Отменить"}.get(key, key)
        self.assertEqual(detect(russian, lambda: SimpleNamespace(name=lambda: "en_US")), ("ru", "FontLab"))
        self.assertEqual(detect(lambda context, key: key, lambda: SimpleNamespace(name=lambda: "ru_RU")),
                         ("en", "FontLab"))

    def test_uses_first_system_ui_language_before_region(self):
        locale = SimpleNamespace(uiLanguages=lambda: ("ru-Cyrl-RU", "en"), name=lambda: "en_US")
        self.assertEqual(detect(None, lambda: locale), ("ru", system))
        locale.uiLanguages = ("en-GB", "ru")
        self.assertEqual(detect(None, lambda: locale), ("en", system))

    def test_falls_back_to_locale_name_or_english(self):
        def unavailable(*_):
            raise RuntimeError("no translator")
        self.assertEqual(detect(unavailable, lambda: SimpleNamespace(name=lambda: "ru_RU")), ("ru", system))
        self.assertEqual(detect(unavailable, unavailable), ("en", system))
        self.assertEqual(detect(lambda *_: "", lambda: SimpleNamespace(uiLanguages=("de",))), ("en", system))
