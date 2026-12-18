from hashlib import sha256
import json
from pathlib import Path
from runpy import run_path
from tempfile import TemporaryDirectory
import unittest
from zipfile import ZipFile

module = run_path(str(Path(__file__).resolve().parents[1] / "archive.py"))
Archive = module["Archive"]


class ArchiveTest(unittest.TestCase):
    def setUp(self):
        folder = TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        self.path = self.root / "Контроль 1.zip"
        self.context = dict(profile="universal", file=17, job=2)
        self.sha = sha256(b"checked").hexdigest()

    def stage(self, **args):
        job = Archive(self.path, self.context, self.sha, 64, replace=True)
        self.addCleanup(job.close)
        request = job.request(17)
        self.assertEqual(request["primary"], 17)
        staged = Path(request["directory"]) / "report.zip"
        data = {"schemaVersion": 1, "profile": "universal", "font": {"sha256": self.sha}, "score": {"value": 64}}
        with ZipFile(staged, "x") as archive:
            archive.writestr("Test.pdf", args.pop("pdf", b"%PDF-1.6"))
            archive.writestr("Test.json", json.dumps(dict(data, **args)))
            if args.get("extra"):
                archive.writestr("test.otf", b"no font")
        event = dict(self.context, token=job.token, size=staged.stat().st_size,
                     sha256=sha256(staged.read_bytes()).hexdigest(), stem="Test")
        return job, event

    def clean(self):
        self.assertEqual(list(self.root.glob(".font-tester-*")), [])

    def test_create_and_replace_confirmed_file(self):
        job, event = self.stage()
        self.assertFalse(self.path.exists())
        self.assertEqual(job.commit(event)["sha256"], sha256(self.path.read_bytes()).hexdigest())
        with self.assertRaises(FileExistsError):
            Archive(self.path, self.context, self.sha, 64)
        job, event = self.stage(pdf=b"%PDF-1.7")
        job.commit(event)
        with ZipFile(self.path) as z:
            self.assertEqual(z.read("Test.pdf"), b"%PDF-1.7")
        self.clean()

    def test_existing_and_newly_created_paths_are_guarded(self):
        for data in (b"new", b"changed while writing"):
            job, event = self.stage()
            self.path.write_bytes(data)
            with self.assertRaises(FileExistsError):
                job.commit(event)
            self.assertEqual(self.path.read_bytes(), data)
            self.clean()

    def test_cancellation_and_corruption_preserve_previous_file(self):
        self.path.write_bytes(b"previous")
        self.stage()[0].close()
        for fields in [dict(token="other"), dict(job=1), dict(file=12), dict(sha256="0"),
                       dict(message="worker failed"), dict(stem="../test")]:
            job, event = self.stage()
            with self.assertRaises(ValueError):
                job.commit(dict(event, **fields))
        for fields in [dict(pdf=b"invalid"), dict(extra=True), dict(profile="monotype"),
                       dict(score={"value": 99}), dict(font={"sha256": "mismatch"})]:
            job, event = self.stage(**fields)
            with self.assertRaises(ValueError):
                job.commit(event)
        self.assertEqual(self.path.read_bytes(), b"previous")
        self.clean()

    def test_unsafe_targets_are_rejected(self):
        self.path.symlink_to(self.root / "missing")
        for path in (self.path, "relative.zip", self.root / "foo.pdf"):
            with self.assertRaises(ValueError):
                Archive(path, self.context, self.sha, 64, replace=True)
        self.assertEqual(module["suggested"]("...A:Z\u202e.otf", "a/b"), "A_Z_-a_b.zip")
        self.assertLessEqual(len(module["suggested"]("字"*94 + ".ttf", "universal").encode()), 230)
        self.clean()
