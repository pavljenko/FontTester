#FLM: Шрифтотестер
# Copyright © 2026 Sasha Pavljenko · MIT · FontTesterData/LICENSE
# Third-party terms and MPL sources: FontTesterData/NOTICE.txt
def _sp_font_tester_launch():
    from hashlib import sha256
    import json
    from pathlib import Path
    from runpy import run_path
    import sys

    current = Path(globals().get("__file__") or "unknown")
    if current.is_absolute() and current.name.casefold() == "fonttester.py":
        scripts = current.parent
    else:
        # FontLab can evaluate menu entries without setting __file__.
        # dataPath also covers redirected Documents and custom user folders.
        import fontlab
        scripts = Path(str(fontlab.flPreferences().dataPath)) / "Scripts"
    data = scripts.resolve() / "FontTesterData"
    try:
        index = (data / "files.json").read_bytes()
        if sha256(index).hexdigest() != "__MANIFEST_SHA256__":
            raise ValueError("files.json")
        # Check once per FontLab session, again after a version or path change.
        state = sys.modules.get("_sp_font_tester_9")
        key = (str(data), sha256(index).hexdigest())
        if getattr(state, "verified_kit", None) != key:
            for name, digest in json.loads(index)["files"].items():
                file = data / name
                if file.is_symlink() or not file.is_file() or file.resolve() != file:
                    raise ValueError(name)
                h = sha256()
                with file.open("rb") as stream:
                    for part in iter(lambda: stream.read(1024 * 1024), b""):
                        h.update(part)
                if h.hexdigest() != digest:
                    raise ValueError(name)
            if sys.platform == "darwin" and not (data / "fontlab/runtime/node").stat().st_mode & 0o100:
                raise ValueError("runtime/node")
            if sys.platform == "win32" and not (data / "fontlab/runtime/node.exe").is_file():
                raise ValueError("runtime/node.exe")
    except (OSError, ValueError) as error:
        from PythonQt import QtGui
        QtGui.QMessageBox.warning(None, "Font Tester",
            "Распакуйте FontTester.py и папку FontTesterData вместе из одного ZIP.\n"
            "Extract FontTester.py and the FontTesterData folder together from the same ZIP.\n\n"
            + str(error))
        return
    api = run_path(str(data / "fontlab/fontlab_api.py.txt"))
    api["STATE"].verified_kit = key
    api["show"]()


_sp_font_tester_launch()
del _sp_font_tester_launch
