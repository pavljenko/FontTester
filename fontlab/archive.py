"""Atomic handoff of a completed report. No Qt or editor dependencies."""
from hashlib import sha256
import json
import os
from pathlib import Path
import re
import stat
from tempfile import TemporaryDirectory
from uuid import uuid4
from zipfile import ZipFile


def suggested(name, profile):
    base = re.sub(r'[\\/:*?"<>|\0-\x1f\u202a-\u202e\u2066-\u2069]', "_",
                  Path(name).stem.lstrip(". "))[:96]
    # Filesystems count UTF-8 bytes. Leave room for the profile and extension.
    base = base.encode("utf-8")[:200].decode("utf-8", "ignore") or "Font"
    return base + "-" + re.sub(r"[^a-zA-Z0-9_-]", "_", profile) + ".zip"


def identity(path):
    try:
        info = path.lstat()
    except FileNotFoundError:
        return None
    if not stat.S_ISREG(info.st_mode):
        raise ValueError("Choose a regular ZIP file")
    return info.st_dev, info.st_ino, info.st_size, info.st_mtime_ns, info.st_ctime_ns


class Archive:
    """Stage next to the destination. Nothing is published until commit()."""
    def __init__(self, path, context, digest, score, *, replace=False):
        self.target = Path(path)
        if not self.target.is_absolute() or self.target.suffix.lower() != ".zip":
            raise ValueError("Expected an absolute .zip path")
        self.before = identity(self.target)
        if self.before and not replace:
            raise FileExistsError(self.target.name)
        self.context = dict(context)
        self.digest = digest
        self.score = score
        self.token = uuid4().hex
        self.folder = TemporaryDirectory(prefix=".font-tester-", dir=str(self.target.parent))

    def request(self, primary=None, license_url=None):
        request = dict(self.context, op="archive", token=self.token, directory=self.folder.name)
        if primary is not None:
            request["primary"] = primary
        if license_url:
            request["licenseURL"] = license_url
        return request

    def close(self):
        self.folder.cleanup()

    def commit(self, event):
        try:
            if event.get("token") != self.token or any(event.get(k) != v for k, v in self.context.items()):
                raise ValueError("Report ID")
            if event.get("message"):
                raise ValueError(event["message"])
            staged = Path(self.folder.name) / "report.zip"
            identity(staged)
            digest = sha256()
            with staged.open("rb") as stream:
                for block in iter(lambda: stream.read(1024 * 512), b""):
                    digest.update(block)
            if digest.hexdigest() != event["sha256"] or staged.stat().st_size != event["size"]:
                raise ValueError("ZIP SHA-256")
            stem = event["stem"]
            if not stem or stem.startswith(".") or "/" in stem or "\\" in stem:
                raise ValueError("ZIP filename")
            with ZipFile(staged) as report:
                if report.namelist() != [stem + ".pdf", stem + ".json"] or report.testzip():
                    raise ValueError("ZIP members")
                with report.open(stem + ".pdf") as pdf:
                    if pdf.read(5) != b"%PDF-":
                        raise ValueError("PDF header")
                data = json.loads(report.read(stem + ".json"))
                self.star = data.get("license", {}).get("external") or {}
                if (data["schemaVersion"] != 1 or data["profile"] != self.context["profile"]
                        or data["font"]["sha256"] != self.digest or data["score"]["value"] != self.score):
                    raise ValueError("Report mismatch")
            if identity(self.target) != self.before:
                raise FileExistsError(self.target.name)
            if self.before:
                os.replace(staged, self.target)
            elif os.name == "nt":
                # Windows rename fails if the destination appeared in the meantime.
                os.rename(staged, self.target)
            else:
                # The destination must still be free at the instant of publication.
                os.link(staged, self.target)
            return dict(name=self.target.name, size=event["size"], sha256=digest.hexdigest())
        finally:
            self.close()
