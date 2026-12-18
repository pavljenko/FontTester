"""Build a direct-to-Scripts ZIP. Only FontTester.py is a menu entry."""
from argparse import ArgumentParser
from hashlib import sha256
import json
import ast
from pathlib import Path
import re
import stat
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parents[2]
DIST = ROOT / "fontlab/distribution"
WINDOWS_NODE = "f691be7921d1e32d13307f3ed4ef16958d2ea36b69586c5a51043cbd220ca825"
WINDOWS_LICENSE = "8cc9bb466b19fc7e7cc99d03e9df1132021fda8b01eea2624c58bb372dbef576"
NODE = "4f84c06153e97c218e58201e9730761b0b7490aabc7eb176b3c358eca045ea92"
LICENSE = "c738ae413cf561f174e34f6961f8ca458aae2369a73640dda6234c629b98bcc4"
NOTICES = {
    "cssparser-0.38.0.tar.gz": "11119743ad110e8c1bdccd930d7f5c30c99e5fc76a7b63ec9807e84eef0c5f59",
    "dtoa-short-0.3.5.tar.gz": "cd1511a7b6a56299bd043a9c167a6d2bfb37bf84a6dfceaba651168adfb43c87",
    "selectors-0.41.0.tar.gz": "8322aebea94a6cc288ff884e8a49bdbceef60206c400c6c46d22e62fc4fd91a6",
    "Fontspector.txt": "6abaab423b8cbe8393ee0d18230ab84b65b1238239dce3275caa2afcdb023c2b",
    "Rust-library.html": "626556344c12679d7cab2c1aa2ce80de01937b62c2c88c62f0650a469be18799",
}
FILES = {
    "fontlab": """appearance.py archive.py book.py export_font.py fontlab_api.py language.py
        panes.py preview.py report_controls.py window.py transport.py engine.mjs channels.mjs probe.mjs license.mjs report.mjs
        report-faces.json.gz run.mjs tester.mjs update.mjs views.mjs VERSION""",
    "fontlab/engine": "worker.js engine.wasm LICENSE README.md",
    "src": """catalog-license.js check-catalog.js check-causes.js check-labels.js check-profiles.js controls.js
        feature-labels.js features.js font-model.js fontspector.js glyphs/glyph-inventory.js
        languages/coverage.js languages/data/google-fonts-language-data.js languages/data/LICENSE.txt
        layout.js license.js locale.js overview.js profile-score.js sfnt.js""",
    "src/pdf": "document.js faces.js flow.js license-source.js report.js zip.js OFL.txt",
    "engines/browser": "harfbuzz.mjs",
    "engines/browser/harfbuzz": """COPYING-HarfBuzz COPYRIGHT-musl LICENSE LICENSE-Apache-2.0
        LICENSE-Emscripten harfbuzz.wasm hb-loader.mjs""",
    "engines/browser/woff2": """COPYRIGHT-musl LICENSE LICENSE-Brotli LICENSE-Emscripten
        LICENSE-Google-WOFF2 LICENSE-wawoff2 decompress.mjs""",
}


def digest(raw):
    return sha256(raw).hexdigest()


def template(name, **kwargs):
    text = (DIST / name).read_text(encoding="utf-8")
    keys = set(re.findall(r"__([A-Z0-9_]+)__", text))
    if keys != set(kwargs):
        raise ValueError(name)
    return re.sub(r"__([A-Z0-9_]+)__", lambda m: kwargs[m[1]], text).encode()


def support_module(path, raw):
    # FontLab scans subdirectories for .py files. Keep helpers as plain UTF-8
    # sources for runpy, with no additional script menu entries.
    code = raw.decode("utf-8")
    modules = set(FILES["fontlab"].split())
    refs = {n.value for n in ast.walk(ast.parse(code)) if isinstance(n, ast.Constant)
            and isinstance(n.value, str) and n.value.endswith(".py")}
    for ref in refs:
        if ref not in modules or code.count('"' + ref + '"') != 1:
            raise ValueError(f"{path}: unsupported module reference {ref}")
        code = code.replace('"' + ref + '"', '"' + ref + '.txt"', 1)
    compile(code, str(path), "exec")
    return code.encode()


def package(runtime, destination, windows, english=False):
    version = (ROOT / "fontlab/VERSION").read_text().strip()
    if not re.fullmatch(r"[0-9][0-9a-z.-]+", version):
        raise ValueError("VERSION")
    name = "FontTester-" + version + "-FontLab9" + ("-en" if english else "")
    caption = "Font Tester" if english else "Шрифтотестер"
    destination.mkdir(parents=True, exist_ok=True)
    kit = destination / (name + ".zip")
    payload = {"package.json": b'{"type":"module","private":true}\n',
               "LICENSE": (ROOT / "fontlab/LICENSE").read_bytes(),
               "Read Me.txt": template("Read Me.txt", VERSION=version, MENU=caption),
               "NOTICE.txt": template("NOTICE.txt", VERSION=version)}
    for file, expected in NOTICES.items():
        extra = (DIST / "licenses" / file).read_bytes()
        if digest(extra) != expected:
            raise ValueError("License resource: " + file)
        payload["licenses/" + file] = extra
    for directory, files in FILES.items():
        for file in files.split():
            path = Path(directory) / file
            if (ROOT / path).resolve() != ROOT / path:
                raise ValueError(path)
            raw = (ROOT / path).read_bytes()
            if path.suffix == ".py":
                payload[path.as_posix() + ".txt"] = support_module(path, raw)
            else:
                payload[path.as_posix()] = raw
    notices = payload["NOTICE.txt"].decode().splitlines()
    rights = [line.strip() for line in notices if line.startswith("  Copyright ")]
    _, license_text = payload["src/pdf/OFL.txt"].decode().split("\n\n", 1)
    if len(rights) != 3 or not license_text.startswith("This Font Software is licensed"):
        raise ValueError("PDF font notices")
    payload["src/pdf/OFL.txt"] = ("\n".join(rights) + "\n\n" + license_text).encode()
    if payload["src/pdf/OFL.txt"] != (DIST / "licenses/OFL.txt").read_bytes():
        raise ValueError("Check OFL text and copyright notices in the repository and ZIP")
    for path, expected in (("bin/node", NODE), ("LICENSE", LICENSE)):
        content = (runtime / path).read_bytes()
        if digest(content) != expected:
            raise ValueError("Node 22.24.0 arm64 SHA-256: " + path)
        payload["fontlab/runtime/" + Path(path).name] = content
    for name, file, expected in (("node.exe", "node.exe", WINDOWS_NODE), ("LICENSE", "LICENSE-windows", WINDOWS_LICENSE)):
        content = (windows / name).read_bytes()
        if digest(content) != expected:
            raise ValueError("Node 22.24.0 Windows x64 SHA-256: " + name)
        payload["fontlab/runtime/" + file] = content
    manifest = dict(id="ru.pavljenko.font-tester.fontlab9", version=version,
                    files={k: digest(v) for k, v in payload.items()})
    payload["files.json"] = json.dumps(manifest, indent=2, sort_keys=True).encode()
    launcher = template("FontTester.py", MANIFEST_SHA256=digest(payload["files.json"]))
    if not launcher.startswith("#FLM: Шрифтотестер\n".encode()):
        raise ValueError("Menu header")
    launcher = ("#FLM: " + caption + "\n").encode() + launcher.split(b"\n", 1)[1]
    compile(launcher, "FontTester.py", "exec")
    entries = {"FontTesterData/" + k: v for k, v in payload.items()}
    entries["FontTester.py"] = launcher
    with ZipFile(kit, "w") as archive:
        for path, content in sorted(entries.items()):
            item = ZipInfo(path, date_time=(2026, 12, 18, 0, 0, 0))
            item.create_system = 3
            mode = 0o755 if path.endswith("/node") else 0o644
            item.external_attr = (stat.S_IFREG | mode) << 16
            archive.writestr(item, content, compress_type=ZIP_DEFLATED, compresslevel=6)
    with ZipFile(kit) as z:
        if z.testzip() or len(z.namelist()) != len(entries):
            raise ValueError("Corrupt distribution")
    checksum = digest(kit.read_bytes()) + "  " + kit.name + "\n"
    kit.with_suffix(".zip.sha256").write_text(checksum)
    print(checksum.strip(), len(entries), "files")


if __name__ == "__main__":
    parser = ArgumentParser()
    parser.add_argument("runtime", type=Path, help="Extracted node-v22.24.0-darwin-arm64 directory")
    parser.add_argument("--windows", type=Path, required=True, help="Extracted node-v22.24.0-win-x64 directory")
    parser.add_argument("--out", type=Path, default=ROOT / "dist/fontlab")
    parser.add_argument("--english", action="store_true", help="English script menu caption")
    options = parser.parse_args()
    package(options.runtime, options.out, options.windows, options.english)
