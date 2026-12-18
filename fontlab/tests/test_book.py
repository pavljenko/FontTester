"""State transitions shared by the FontLab tabs, without Qt or font data."""
from pathlib import Path
from runpy import run_path
import unittest

Book = run_path(str(Path(__file__).resolve().parents[1] / "book.py"))["Book"]


def english(ru, en):
    return en


class BookTests(unittest.TestCase):
    def setUp(self):
        self.book = Book()
        self.a, self.b, self.c = [self.book.add(path=name) for name in ("A.ttf", "B.otf", "C.ttf")]

    def test_priority_and_single_flight(self):
        for tab in self.book.tabs:
            tab.request()
        self.assertIs(self.book.take(), self.a)
        self.book.current = self.c
        self.assertIsNone(self.book.take())
        self.book.running = None
        self.assertIs(self.book.take(), self.c)
        self.book.remove(self.c)
        self.assertIs(self.book.current, self.b)
        self.assertIs(self.book.take(), self.b)

    def test_repeat_and_new_tabs_ignore_stale_replies(self):
        self.a.request()
        self.a.summary = dict(sha256="original")
        previous = self.a.context()
        self.a.request()
        self.assertFalse(self.a.matches(previous))
        self.assertEqual(self.a.summary["sha256"], "original")
        self.a.request(fresh=True)
        self.assertIsNone(self.a.summary)
        self.book.remove(self.a)
        new = self.book.add(path="A.ttf")
        new.request()
        self.assertFalse(new.matches(previous))

    def test_no_silent_overwrite_or_partial_group(self):
        with self.assertRaises(ValueError):
            self.book.members(english)
        for tab in self.book.tabs:
            tab.summary = dict(format="TTF")
        self.c.summary["format"] = "WOFF2"
        with self.assertRaisesRegex(ValueError, "TTF"):
            self.book.members(english)
        self.c.summary["format"] = "TTF"
        self.c.name = self.a.name
        with self.assertRaisesRegex(ValueError, "Duplicate"):
            self.book.members(english)
        self.book.remove(self.c)
        group = self.book.add(members=self.book.members(english))
        self.assertEqual(group.members, (self.a.key, self.b.key))
        self.assertEqual(self.book.members(english), group.members)
