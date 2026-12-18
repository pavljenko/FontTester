"""Exercise the queued Windows transport with a real pipe and a Unicode path."""
from pathlib import Path
import runpy
import sys
import subprocess
from tempfile import TemporaryDirectory
from time import monotonic, sleep
import unittest
from unittest.mock import patch

api = runpy.run_path(str(Path(__file__).resolve().parents[1] / "transport.py"))


class TransportTests(unittest.TestCase):
    def test_windows_uses_packaged_exe_and_hidden_console(self):
        with TemporaryDirectory(prefix="Тест Fonts ") as folder:
            root = Path(folder)
            exe = root / "runtime/node.exe"
            exe.parent.mkdir()
            with self.assertRaises(FileNotFoundError):
                api["command"](root, [], True)
            exe.touch()
            with patch.object(subprocess, "CREATE_NO_WINDOW", 0x08000000, create=True), \
                 patch.object(subprocess, "Popen") as popen:
                api["command"](root, ["run.mjs", "--serve"], True)
                args, options = popen.call_args
                self.assertEqual(args[0], [str(exe), "run.mjs", "--serve"])
                self.assertEqual(options["creationflags"], 0x08000000)
                self.assertNotIn("NODE_OPTIONS", options["env"])
                self.assertEqual(options["cwd"], str(root))

    def test_reader_writer_and_end_of_file(self):
        data = bytearray(("Ж abc" * 170000).encode() + b"\n")
        expected = bytes(data)
        with subprocess.Popen([sys.executable, "-c",
                "import sys; sys.stdout.buffer.write(sys.stdin.buffer.readline())"],
                stdin=subprocess.PIPE, stdout=subprocess.PIPE, bufsize=0) as child:
            pipes = api["Pipes"](child)
            result = bytearray()
            end = monotonic() + 10
            try:
                while monotonic() < end:
                    part = pipes.poll(data)
                    if part == b"":
                        break
                    if part is not None:
                        result.extend(part)
                    sleep(0.002)
                self.assertFalse(data)
                self.assertEqual(result, expected)
                self.assertEqual(child.wait(timeout=2), 0)
            finally:
                pipes.stop.set()
                if child.poll() is None:
                    child.kill()
