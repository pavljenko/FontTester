"""FontLab 9 entry points for the menu and for its official MCP run_python tool.

Run this module with runpy.run_path. Loading the API alone never opens a window.
"""
import json
import os
from pathlib import Path
from runpy import run_path
import sys
from tempfile import TemporaryDirectory
from time import monotonic
from types import ModuleType
from uuid import uuid4

from PythonQt import QtCore

ROOT = Path(__file__).resolve().parent
VERSION = (ROOT / "VERSION").read_text(encoding="utf-8").strip()
Archive = run_path(str(ROOT / "archive.py"))["Archive"]
EXPORTS = run_path(str(ROOT / "export_font.py"))
active_document = EXPORTS["describe"]
# FontLab can clear the globals of a menu script between invocations.
STATE = sys.modules.setdefault("_sp_font_tester_9", ModuleType("_sp_font_tester_9"))
if not hasattr(STATE, "window"):
    STATE.window = None
    STATE.task = None


TRANSPORT = run_path(str(ROOT / "transport.py"))


def poll_sessions():
    for process in STATE.retired[:]:
        if process.poll() is not None:
            STATE.retired.remove(process)
    for session in list(STATE.sessions):
        try:
            session.poll()
        except Exception as error:
            session.abort(str(error))
    if not STATE.sessions and not STATE.retired:
        STATE.timer.stop()


def scheduler():
    # Keep one timer alive across script calls, including the end of its own callback.
    if not hasattr(STATE, "timer"):
        STATE.sessions = set()
        STATE.retired = []
        STATE.timer = QtCore.QTimer()
        STATE.timer.connect("timeout()", poll_sessions)
    if not STATE.timer.isActive():
        STATE.timer.start(45)


class Session:
    """No process signals inside PythonQt. Both pipes are nonblocking on macOS."""

    def __init__(self, language, receive):
        self.receive = receive
        self.language = language
        self.buffer = bytearray()
        self.outgoing = bytearray()
        self.process = None
        self.pipes = None
        self.deadline = None
        self.transfer = None
        self.active_job = None
        self.archive_deadline = None

    def start(self, updates=False):
        try:
            scheduler()
            STATE.sessions.add(self)
            self.deadline = monotonic() + (90 if updates else 20)
            args = [str(ROOT / "update.mjs")] if updates else [
                str(ROOT / "run.mjs"), "--serve", "--lang", self.language]
            if isinstance(updates, str):
                args.append(updates)
            self.process = TRANSPORT["command"](ROOT, args)
            if sys.platform == "win32":
                self.pipes = TRANSPORT["Pipes"](self.process)
            else:
                for stream in (self.process.stdin, self.process.stdout):
                    os.set_blocking(stream.fileno(), False)
        except Exception as error:
            self.abort(str(error))

    def send(self, snapshot=None, **request):
        if not self.process:
            return
        if snapshot is not None:
            self.release_transfer()
            self.transfer = TemporaryDirectory(prefix="sp-ft-input-")
            try:
                request["path"] = snapshot.write(self.transfer.name)
                request["export"] = snapshot.meta
                self.transfer_hash = snapshot.meta["sha256"]
            except Exception:
                self.release_transfer()
                raise
        self.outgoing.extend((json.dumps(dict(request, v=1)) + "\n").encode("ascii"))
        if request["op"] == "check":
            self.active_job = (request["file"], request["job"])
            self.deadline = monotonic() + 125
        elif request["op"] == "archive":
            self.archive_deadline = monotonic() + 90

    def poll(self):
        p = self.process
        if not p:
            return
        if any(end and monotonic() >= end for end in (self.deadline, self.archive_deadline)):
            self.abort("Время проверки истекло." if self.language == "ru" else "Check timed out.")
            return
        # Bound work per tick so an active editor can still process input.
        if self.pipes:
            chunk = self.pipes.poll(self.outgoing)
        else:
            if self.outgoing:
                written = p.stdin.write(self.outgoing)
                if written:
                    del self.outgoing[:written]
            chunk = p.stdout.read(256 * 1024)
        if chunk == b"":
            self.abort("Движок остановился." if self.language == "ru" else "The engine stopped.")
            return
        if chunk:
            self.buffer.extend(chunk)
        if len(self.buffer) > 2 * 1024 * 1024:
            raise ValueError("Protocol v1: oversized response")
        while self.process and b"\n" in self.buffer:
            line, _, self.buffer = self.buffer.partition(b"\n")
            event = json.loads(line)
            if event["v"] != 1:
                raise ValueError("Protocol v1")
            if event["type"] == "archive":
                self.archive_deadline = None
                self.receive(event)
                continue
            current = self.active_job == (event.get("file"), event.get("job"))
            if self.transfer and current and event["type"] == "summary":
                self.release_transfer()
                if event["sha256"] != self.transfer_hash:
                    raise ValueError("FontLab export SHA-256")
            if self.active_job is None or (current and event["type"] in ("result", "error", "cancelled")):
                self.release_transfer()
                self.deadline = None
                self.active_job = None
            self.receive(event)

    def abort(self, message):
        if self.receive:
            callback = self.receive
            self.close()
            callback(dict(type="error", message=message))

    def release_transfer(self):
        if self.transfer:
            self.transfer.cleanup()
            self.transfer = None

    def close(self):
        self.receive = None
        if hasattr(STATE, "sessions"):
            STATE.sessions.discard(self)
        p, self.process = self.process, None
        if p is not None:
            if self.pipes:
                self.pipes.stop.set()
                self.pipes = None
            else:
                p.stdin.close()
                p.stdout.close()
            if p.poll() is None:
                p.kill()
                STATE.retired.append(p)
        self.release_transfer()


def build_snapshot(document, export_profile, instance, language):
    if getattr(STATE, "exporting", False):
        raise RuntimeError("FontLab уже выполняет экспорт." if language == "ru" else "FontLab export in progress")
    STATE.exporting = True
    try:
        return EXPORTS["export"](document, export_profile, instance, language)
    finally:
        STATE.exporting = False


def show():
    if STATE.window is not None:
        # A hidden dialog can be destroyed by Qt without emitting finished().
        try:
            STATE.window.window.isVisible()
        except ValueError as error:
            if "destroyed QDialog" not in str(error):
                raise
            STATE.window.dispose()
    if STATE.window is None:
        dialog = run_path(str(ROOT / "window.py"))["TesterWindow"]
        STATE.window = dialog(Session, VERSION, STATE, active_document, build_snapshot)
    STATE.window.focus()


class Task:
    def __init__(self, path, profile, language, plan=None, report_path=None):
        self.token = uuid4().hex
        self.context = dict(job=1, file=1, profile=profile)
        self.path = str(path)
        self.plan = plan
        self.report_path = report_path
        self.archive = None
        self.result = dict(type="pending", token=self.token)
        self.session = Session(language, self.event)

    def event(self, event):
        kind = event["type"]
        if kind == "ready":
            self.result.update(engine={k: event[k] for k in ("version", "build", "method")})
            if self.plan:
                if self.context["profile"] not in [p["id"] for p in event["profiles"]]:
                    raise ValueError("Unknown profile")
                snapshot = build_snapshot(*self.plan, self.session.language)
                if self.result["type"] != "pending":
                    return
                self.result["export"] = snapshot.meta
                self.session.send(op="check", snapshot=snapshot, retain=bool(self.report_path), **self.context)
            else:
                self.session.send(op="check", path=self.path, retain=bool(self.report_path), **self.context)
        elif kind == "summary":
            self.result["summary"] = {k: event[k] for k in (
                "name", "sha256", "format", "title", "version", "glyphs", "languages", "features")}
        elif kind == "result" and self.report_path:
            self.completed = event
            self.archive = Archive(self.report_path, self.context, self.result["summary"]["sha256"],
                                   event["score"]["value"])
            self.session.send(**self.archive.request())
        elif kind == "archive":
            info = self.archive.commit(event)
            self.result.update(self.completed, archive=info)
            self.close()
        elif kind in ("result", "error"):
            self.result.update(event)
            self.close()

    def close(self):
        self.session.close()
        if self.archive:
            self.archive.close()
        self.path = ""


def check_target(report_path):
    if report_path is not None:
        path = Path(report_path)
        if not path.is_absolute() or path.suffix.lower() != ".zip" or not path.parent.is_dir():
            raise ValueError("Expected an absolute .zip path in an existing folder")
        if os.path.lexists(path):
            raise FileExistsError(path.name)


def check(path, profile="universal", language="ru", report_path=None):
    """Start one headless check. Return immediately, even for large fonts."""
    if STATE.task and STATE.task.result["type"] == "pending":
        raise RuntimeError("Font Tester is busy")
    if language not in ("ru", "en") or not Path(path).is_absolute():
        raise ValueError("Expected an absolute path and ru or en")
    check_target(report_path)
    task = STATE.task = Task(path, profile, language, report_path=report_path)
    task.session.start()
    return task.token


def check_document(document, export_profile, instance=None, profile="universal", language="ru", report_path=None):
    """Explicitly request an export of the exact document returned by active_document()."""
    if STATE.task and STATE.task.result["type"] == "pending":
        raise RuntimeError("Font Tester is busy")
    if language not in ("ru", "en"):
        raise ValueError("Expected ru or en")
    if document != active_document(language):
        raise ValueError("Документ или слой сменился." if language == "ru" else "The document or layer has changed")
    EXPORTS["check_request"](document, export_profile, instance, EXPORTS["localized"](language))
    check_target(report_path)
    task = STATE.task = Task("", profile, language, (dict(document), export_profile, instance), report_path)
    task.session.start()
    return task.token


def result(token):
    """Poll from a later MCP call. Never sleep on FontLab's main thread."""
    if not STATE.task or token != STATE.task.token:
        raise KeyError("Unknown task")
    return dict(STATE.task.result)


def cancel(token):
    if result(token)["type"] == "pending":
        STATE.task.close()
        STATE.task.result = dict(type="cancelled", token=token)
        STATE.task.path = ""
