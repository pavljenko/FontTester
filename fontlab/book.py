"""An editor-independent tab and job model. A key is never reused in a session."""
from pathlib import Path


class Tab:
    def __init__(self, key, profile, path="", export=None, members=()):
        self.key = key
        self.profile = profile
        self.path = path
        self.export = export
        self.members = members
        self.name = Path(path).name if path else (export[0]["family"] if export else "")
        self.job = 0
        self.summary = None
        self.meta = None
        self.snapshot = None
        self.report = None
        self.error = ""
        self.queued = False
        self.page = 1 if members or not key else 0
        self.options = {}
        self.cache = {}

    def context(self):
        return dict(job=self.job, file=self.key, profile=self.profile)

    def matches(self, event):
        return all(event.get(k) == v for k, v in self.context().items())

    def request(self, fresh=False):
        self.job += 1
        self.report = None
        self.error = ""
        self.queued = True
        self.cache.clear()
        if fresh:
            self.summary = self.meta = self.snapshot = None


class Book:
    def __init__(self):
        self.empty = Tab(0, "universal")
        self.tabs = []
        self.current = self.empty
        self.running = None
        self.counter = 0

    def add(self, **source):
        self.counter += 1
        tab = Tab(self.counter, self.current.profile, **source)
        self.tabs.append(tab)
        return tab

    def remove(self, tab):
        index = self.tabs.index(tab)
        self.tabs.remove(tab)
        tab.snapshot = None
        if self.current is tab:
            self.current = self.tabs[min(index, len(self.tabs) - 1)] if self.tabs else self.empty
        if self.running is tab:
            self.running = None

    def take(self):
        if self.running:
            return None
        for tab in [self.current, *self.tabs]:
            if tab.queued:
                tab.queued = False
                self.running = tab
                return tab

    def find(self, key):
        return next((tab for tab in self.tabs if tab.key == key), None)

    def group(self):
        return next((tab for tab in self.tabs if tab.members), None)

    def members(self, t):
        files = [tab for tab in self.tabs if not tab.members]
        if len(files) < 2:
            raise ValueError(t("Откройте хотя бы два файла.", "Open at least two files."))
        if any(not f.summary or f.summary["format"] not in ("TTF", "OTF") for f in files):
            raise ValueError(t("Для общего запуска оставьте открытыми только TTF и OTF.",
                               "Keep only TTF and OTF tabs open for a set check."))
        names = set()
        for tab in files:
            if tab.name in names:
                raise ValueError(t("В наборе повторяется имя ", "Duplicate filename in this set · ") + tab.name)
            names.add(tab.name)
        return tuple(tab.key for tab in files)
