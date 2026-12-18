"""Verify the ZIP the way a FontLab user installs it. No shell installer."""
from argparse import ArgumentParser
from hashlib import sha256
import json
from pathlib import Path
import runpy
import subprocess
import sys
import tarfile
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest.mock import patch
from zipfile import ZipFile


def run(path):
    checksum = path.with_suffix(".zip.sha256").read_text().split()[0]
    assert sha256(path.read_bytes()).hexdigest() == checksum
    with TemporaryDirectory(prefix="ft-mac-test-") as directory:
        home = Path(directory).resolve() / "Новый профиль"
        scripts = home / "Library/Application Support/FontLab/FontLab 9/Scripts"
        scripts.mkdir(parents=True)
        other = scripts / "Other.py"
        other.write_bytes(b"untouched")
        with ZipFile(path) as z:
            names = z.namelist()
            assert len(names) == len(set(x.casefold() for x in names)) and not z.testzip()
            assert [n for n in names if n.endswith(".py")] == ["FontTester.py"]
            for item in names:
                assert item == "FontTester.py" or item.startswith("FontTesterData/")
                assert not Path(item).is_absolute() and ".." not in Path(item).parts
                assert not item.lower().endswith((".ttf", ".otf", ".woff", ".woff2", ".ufo",
                                                 ".vfc", ".zip", ".pdf", ".pyc", ".env", ".command"))
                if item.endswith((".py", ".txt", ".mjs", ".js", ".html")):
                    assert b"/Users/" not in z.read(item) and b"/private/tmp/" not in z.read(item)
                if item.endswith(".py.txt"):
                    compile(z.read(item), item, "exec")
        subprocess.run(["/usr/bin/ditto", "-x", "-k", path, scripts], check=True)
        assert sorted(f.name for f in scripts.iterdir()) == ["FontTester.py", "FontTesterData", "Other.py"]
        command = scripts / "FontTester.py"
        target = scripts / "FontTesterData"
        assert command.read_bytes().startswith(b"#FLM: ")
        main = target / "fontlab"
        assert list(scripts.rglob("*.py")) and len(list(scripts.rglob("*.py"))) == 2
        manifest = json.loads((target / "files.json").read_bytes())
        assert len(manifest["files"]) == len(names)-2
        for filename, digest in manifest["files"].items():
            f = target / filename
            assert not f.is_symlink() and f.is_file() and sha256(f.read_bytes()).hexdigest() == digest
        assert manifest["version"] == (main / "VERSION").read_text().strip()
        window = (main / "window.py.txt").read_text(encoding="utf-8")
        assert 'SUPPORT = SITE + "/product/font-tester"' in window
        assert 'SUPPORT + t("", "?lang=en")' in window
        assert "Автокернер" not in window and "Autokerner" not in window
        if (main / "runtime/node.exe").is_file():
            assert manifest["files"]["fontlab/runtime/node.exe"] == "f691be7921d1e32d13307f3ed4ef16958d2ea36b69586c5a51043cbd220ca825"
            assert manifest["files"]["fontlab/runtime/LICENSE-windows"] == "8cc9bb466b19fc7e7cc99d03e9df1132021fda8b01eea2624c58bb372dbef576"
            assert all("\\" not in n and ":" not in n for n in names)
            assert max(len(n) for n in names) < 126
        assert (target / "LICENSE").read_bytes() == (Path(__file__).resolve().parents[1] / "LICENSE").read_bytes()
        ofl = (target / "src/pdf/OFL.txt").read_text()
        assert "<dates>" not in ofl and all(f"The {name} Project Authors" in ofl for name in ("Onest", "Tektur", "Noto"))
        assert "SIL OPEN FONT LICENSE Version 1.1" in ofl
        for name in ("fontlab/engine/LICENSE", "fontlab/runtime/LICENSE", "src/languages/data/LICENSE.txt",
                     "engines/browser/harfbuzz/COPYING-HarfBuzz", "engines/browser/woff2/LICENSE",
                     "licenses/Fontspector.txt", "licenses/Rust-library.html", "NOTICE.txt"):
            assert (target / name).stat().st_size > 250
        notices = (target / "licenses/Fontspector.txt").read_text()
        assert "Mozilla Public License Version 2.0" in notices
        archives = list((target / "licenses").glob("*.tar.gz"))
        assert len(archives) == 3
        for archive in archives:
            assert sha256(archive.read_bytes()).hexdigest() in notices
            with tarfile.open(archive) as source:
                assert any(f.endswith("/lib.rs") for f in source.getnames())
                assert not any(n.lower().endswith((".ttf", ".otf", ".woff", ".woff2")) for n in source.getnames())
        subprocess.run(["/usr/bin/codesign", "--verify", "--strict",
                        '-R=anchor apple generic and certificate leaf[subject.OU] = "HX7739G8FX"',
                        main / "runtime/node"], check=True)
        info = subprocess.run([main / "runtime/node", main / "run.mjs", "--profiles"], cwd=home, capture_output=True,
                              check=True, timeout=30, env={"HOME":str(home), "PATH":"/usr/bin:/bin"})
        assert len(json.loads(info.stdout)["profiles"]) == 11

        # A regular Python test has no PythonQt. Intercept only the final handoff.
        launch = runpy.run_path
        calls, errors = [], []
        qt = SimpleNamespace(QtGui=SimpleNamespace(QMessageBox=SimpleNamespace(
            warning=lambda *args: errors.append(args[-1]))))
        def load_api(file):
            assert Path(file) == main / "fontlab_api.py.txt"
            return {"STATE": SimpleNamespace(), "show": lambda: calls.append(file)}
        with patch.dict(sys.modules, {"PythonQt": qt}), patch.object(runpy, "run_path", load_api):
            launch(str(command))
            assert len(calls) == 1 and not errors
            if (main / "runtime/node.exe").is_file():
                editor = SimpleNamespace(flPreferences=lambda: SimpleNamespace(dataPath=str(scripts.parent)))
                with patch.dict(sys.modules, {"fontlab": editor}), patch.object(sys, "platform", "win32"):
                    exec(compile(command.read_bytes(), str(command), "exec"), {})
                assert len(calls) == 2 and not errors
                calls.pop()
            version = main / "VERSION"
            version.write_text("changed")
            launch(str(command))
            assert len(errors) == 1 and len(calls) == 1
            target.rename(scripts / "Moved")
            launch(str(command))
            assert len(errors) == 2 and len(calls) == 1
        assert other.read_bytes() == b"untouched"
        print("OK: unzip, one command, manifests, licenses and MPL sources, signed Node, "
              "11 profiles, isolation, altered and missing resources.")


if __name__ == "__main__":
    parser = ArgumentParser()
    parser.add_argument("archive", type=Path)
    run(parser.parse_args().archive.resolve())
