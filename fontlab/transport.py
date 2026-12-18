"""FontLab's Windows Python 3.11 cannot set anonymous pipes nonblocking.
Only the UI thread interacts with PythonQt. Workers read/write raw bytes.
"""
import os
from pathlib import Path
from queue import Empty, Full, Queue
import subprocess
import sys
from threading import Event, Thread


def command(root, args, windows=sys.platform == "win32"):
    runtime = root / "runtime"
    exe = runtime / ("node.exe" if windows else "node")
    if not runtime.exists() and not windows:  # Source checkout only
        exe = next((p for p in (Path("/usr/local/bin/node"), Path("/opt/homebrew/bin/node"))
                    if p.is_file()), exe)
    if not exe.is_file():
        raise FileNotFoundError(str(exe))
    if windows:
        allowed = {"SYSTEMROOT", "WINDIR", "TEMP", "TMP", "USERPROFILE", "APPDATA", "LOCALAPPDATA"}
        env = {k: v for k, v in os.environ.items() if k.upper() in allowed}
    else:
        env = {"PATH": "/usr/bin:/bin", "LANG": "en_US.UTF-8"}
    return subprocess.Popen([str(exe), *args], cwd=str(root), env=env,
        creationflags=subprocess.CREATE_NO_WINDOW if windows else 0,
        stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
        bufsize=0, close_fds=True)


class Pipes:
    def __init__(self, process):
        self.input, self.output = Queue(8), Queue(8)
        self.stop = Event()
        for job, stream in ((self.reader, process.stdout), (self.writer, process.stdin)):
            Thread(target=job, args=(stream,), daemon=True).start()

    def reader(self, stream):
        with stream:
            while not self.stop.is_set():
                try:
                    data = stream.read(256 * 1024)
                except OSError:
                    data = b""
                while not self.stop.is_set():
                    try:
                        self.output.put(data, timeout=0.1)
                        break
                    except Full:
                        pass
                if not data:
                    return

    def writer(self, stream):
        with stream:
            while not self.stop.is_set():
                try:
                    block = self.input.get(timeout=0.1)
                except Empty:
                    continue
                try:
                    view = memoryview(block)
                    while view and not self.stop.is_set():
                        n = stream.write(view)
                        if not n:
                            raise BrokenPipeError()
                        view = view[n:]
                except OSError:
                    self.stop.set()
                    return

    def poll(self, outgoing):
        if self.stop.is_set():
            return b""
        if outgoing:
            try:
                self.input.put_nowait(bytes(outgoing))
                outgoing.clear()
            except Full:
                pass
        try:
            return self.output.get_nowait()
        except Empty:
            return None
