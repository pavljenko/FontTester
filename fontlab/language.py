"""Choose the editor's actual UI language, independently of the formatting locale."""
import sys

SYSTEM = "Windows" if sys.platform == "win32" else "macOS"


def detect(translate, system):
    # These are stable Qt translation keys from FontLab's own MainWindow, not
    # dynamic menu titles (Undo can contain the most recent operation).
    try:
        labels = [str(translate("MainWindow", key) or "").replace("&", "").strip().casefold()
                  for key in ("&Preferences", "&Undo", "&Redo")]
        if all(labels):
            if sum(word in ("настройки", "параметры", "отменить", "вернуть", "повторить")
                   for word in labels) >= 2:
                return "ru", "FontLab"
            # English is the source language and also the fallback for other UIs.
            return "en", "FontLab"
    except (AttributeError, RuntimeError, TypeError):
        pass
    try:
        locale = system()
        choices = getattr(locale, "uiLanguages", ())
        if callable(choices):
            choices = choices()
        first = choices[0] if choices else locale.name()
        if str(first).lower().replace("_", "-").split("-")[0] == "ru":
            return "ru", SYSTEM
    except (AttributeError, RuntimeError, TypeError, IndexError):
        pass
    return "en", SYSTEM
