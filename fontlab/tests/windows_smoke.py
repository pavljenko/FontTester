"""Run with stock Python 3.11 on a Windows machine, outside the editor."""
from hashlib import sha256
import json
from pathlib import Path
import runpy
import subprocess
import sys
import tempfile
from time import monotonic, sleep
from zipfile import ZipFile


def run(archive):
    assert sys.platform == "win32"
    with tempfile.TemporaryDirectory() as temp:
        folder = Path(temp) / "Документы и шрифты" / "FontLab" / "FontLab 9" / "Scripts"
        with ZipFile(archive) as kit:
            kit.extractall(folder)
        assert [p.name for p in folder.rglob("*.py")] == ["FontTester.py"]
        data = folder / "FontTesterData"
        manifest = json.loads((data / "files.json").read_bytes())
        for name, digest in manifest["files"].items():
            assert sha256((data / name).read_bytes()).hexdigest() == digest
        main = data / "fontlab"
        exe = main / "runtime/node.exe"
        assert sha256(exe.read_bytes()).hexdigest() == "f691be7921d1e32d13307f3ed4ef16958d2ea36b69586c5a51043cbd220ca825"
        api = runpy.run_path(str(main / "transport.py.txt"))
        with api["command"](main, ["run.mjs","--serve","--lang","en"]) as p:
            transport = api["Pipes"](p)
            request = bytearray(b'{"op":"list","v":1,"section":"catalog","job":1}\n')
            buffer = bytearray()
            end = monotonic() + 30
            try:
                while monotonic() < end and buffer.count(b"\n") < 2:
                    chunk = transport.poll(request)
                    assert chunk != b""
                    if chunk:
                        buffer.extend(chunk)
                    sleep(.02)
                ready, reply = map(json.loads, buffer.splitlines())
                assert len(ready["profiles"]) == 11 and len(reply["items"]) == 275
            finally:
                transport.stop.set()
                p.kill()
                p.wait(timeout=10)
        sample = folder / "Тест один.ttf"
        subprocess.run([exe, "--input-type=module", "-e",
                        'import {probe} from "./probe.mjs";import {writeFileSync} from "node:fs";writeFileSync(process.argv[1],probe());',
                        sample], cwd=main, check=True)
        target = folder / "Отчёт один.zip"
        subprocess.run([exe, "run.mjs", "--zip", target, sample], cwd=main, check=True, stdout=subprocess.DEVNULL)
        with ZipFile(target) as report:
            assert report.testzip() is None
            assert {Path(n).suffix for n in report.namelist()} == {".pdf",".json"}
        print("OK", manifest["version"], "Windows x64, Unicode path, pipe, report")


if __name__ == "__main__":
    run(Path(sys.argv[1]))
