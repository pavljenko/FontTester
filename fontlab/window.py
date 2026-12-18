"""Non-modal FontLab UI. Keep Qt and editor objects out of the analysis engine."""
from datetime import datetime
from html import escape
from pathlib import Path
from runpy import run_path
import sys

from PythonQt import QtCore as C, QtGui as G

SITE = "https://pavljenko.ru"
SUPPORT = SITE + "/product/font-tester"
EMAIL = "pavljenko@ya.ru"
LANGUAGE = run_path(str(Path(__file__).with_name("language.py")))
PANES = run_path(str(Path(__file__).with_name("panes.py")))
Book = run_path(str(Path(__file__).with_name("book.py")))["Book"]
SaveReport = run_path(str(Path(__file__).with_name("report_controls.py")))["SaveReport"]
label, button, row = PANES["label"], PANES["button"], PANES["row"]
select, flexible = PANES["select"], PANES["flexible"]
style = PANES["style"]


def automatic_language():
    return LANGUAGE["detect"](getattr(C.QCoreApplication, "translate", None), C.QLocale.system)


GRADIENT = ("qlineargradient(x1:0,y1:0,x2:1,y2:0,stop:0 #ff2a2a,stop:0.17 #ff8a00,"
            "stop:0.33 #ffd400,stop:0.5 #2fd45c,stop:0.67 #22c1ff,stop:0.83 #2a55ff,stop:1 #8a2aff)")


def value(obj, key):
    prop = getattr(obj, key)
    return prop() if callable(prop) else prop


def line(layout):
    separator = G.QFrame()
    separator.setFrameShape(G.QFrame.HLine)
    separator.setFrameShadow(G.QFrame.Sunken)
    separator.setFixedHeight(2)
    layout.addWidget(separator)


def globe_icon():
    pixmap = G.QPixmap(28, 28)
    pixmap.fill(C.Qt.transparent)
    painter = G.QPainter(pixmap)
    try:
        painter.setRenderHint(G.QPainter.Antialiasing)
        painter.setPen(G.QPen(G.QColor(137, 137, 137), 2))
        painter.drawEllipse(C.QRectF(3, 3, 22, 22))
        painter.drawEllipse(C.QRectF(9, 3, 10, 22))
        for y in (10, 18):
            painter.drawLine(C.QPointF(4, y), C.QPointF(24, y))
    finally:
        painter.end()
    return G.QIcon(pixmap)


class ExportDialog:
    def __init__(self, parent, doc, t, previous=None):
        self.doc, self.t = doc, t
        dialog = self.dialog = G.QDialog(parent)
        dialog.setWindowTitle(t("Проверить открытый шрифт", "Check open font"))
        dialog.setMinimumWidth(435)
        layout = G.QVBoxLayout(dialog)
        layout.setContentsMargins(18, 15, 18, 15)
        layout.setSpacing(10)
        title = label(doc["family"], True)
        title.setWordWrap(True)
        layout.addWidget(title)
        layout.addWidget(label(t("Текущий слой   ·   ", "Current layer   ·   ") + doc["layer"]))
        line(layout)
        self.formats = G.QComboBox()
        self.targets = G.QComboBox()
        self.formats.addItems(doc["formats"])
        preferred = "Variable TT" if "Variable TT" in doc["formats"] else doc["formats"][0]
        if previous and previous["exportProfile"] in doc["formats"]:
            preferred = previous["exportProfile"]
        self.formats.setCurrentIndex(doc["formats"].index(preferred))
        for caption, widget in [(t("Формат экспорта", "Export format"), self.formats),
                                (t("Что проверять", "Check"), self.targets)]:
            title = label(caption)
            title.setMinimumWidth(130)
            widget.setAccessibleName(caption)
            row(layout, title, (widget, 1))
        self.explain = label()
        self.explain.setWordWrap(True)
        layout.addWidget(self.explain)
        self.formats.connect("currentIndexChanged(int)", self.update_targets)
        self.targets.connect("currentIndexChanged(int)", self.update_note)
        self.update_targets()
        if previous and previous["instance"] in self.instances:
            self.targets.setCurrentIndex(self.instances.index(previous["instance"]))
        warn = label(t("FontLab соберёт временную копию с текущими правками. Документ останется открытым без сохранения.",
                       "FontLab will export a temporary copy with your current edits. The document stays open and unsaved."))
        warn.setWordWrap(True)
        layout.addWidget(warn)
        self.dismiss = button(dialog.reject)
        self.dismiss.setText(t("Отмена", "Cancel"))
        self.confirm = button(dialog.accept)
        self.confirm.setText(t("Экспортировать и проверить", "Export and check"))
        self.confirm.setDefault(True)
        row(layout, None, self.dismiss, self.confirm)

    def update_targets(self, *_):
        t = self.t
        self.profile = self.doc["formats"][int(value(self.formats, "currentIndex"))]
        self.variable = self.profile.startswith("Variable")
        self.instances = [None]
        if self.variable:
            targets = [t("Вариативный шрифт", "Variable font")]
        else:
            targets = [t("Текущий слой", "Current layer") + "   ·   " + self.doc["layer"]]
            names = self.doc["instances"]
            for name in names:
                if name and names.count(name) == 1:
                    self.instances.append(name)
                    targets.append(t("Экземпляр", "Instance") + "   ·   " + name)
        self.targets.blockSignals(True)
        self.targets.clear()
        self.targets.addItems(targets)
        self.targets.setEnabled(len(targets) > 1)
        self.targets.blockSignals(False)
        self.update_note()

    def update_note(self, *_):
        t = self.t
        self.instance = self.instances[int(value(self.targets, "currentIndex"))]
        if self.variable:
            text = t("Оси", "Axes") + "   ·   " + ", ".join(self.doc["axes"])
            if self.profile == "Variable PS":
                text += t("\nПосле Variable PS FontLab может изменить STAT в следующем TTF.",
                          "\nAfter Variable PS, FontLab may change STAT in the next TTF.")
            else:
                text += t("\nПосле Variable TT FontLab может иначе выполнить хинтинг следующего TTF.",
                          "\nAfter Variable TT, FontLab may hint the next TTF differently.")
            text += t(" Перед выпуском проверьте готовый файл с диска.", " Check the final file from disk before release.")
        elif self.instance:
            count = str(len(self.doc["instances"]))
            text = t("FontLab соберёт комплект экземпляров (" + count + "). Проверим только выбранное начертание.",
                     "FontLab will export the instance set (" + count + "). Only the selected style will be checked.")
        elif len(self.doc["masters"]) > 1:
            text = t("Для другого мастера сначала выберите его в редакторе.",
                     "To check another master, select it in the editor first.")
        else:
            text = t("Статический шрифт. Для вариативной сборки нужны оси и несколько мастеров.",
                     "Static font. A variable export requires axes and multiple masters.")
        self.explain.setText(text)

    def choose(self):
        try:
            if self.dialog.exec():
                return self.profile, self.instance
        finally:
            self.dialog.deleteLater()


class TesterWindow:
    def __init__(self, session, version, state, describe, build_snapshot):
        self.session_class, self.version, self.state = session, version, state
        self.describe, self.build_snapshot = describe, build_snapshot
        self.settings = C.QSettings("PavlJenko", "SPFontTester9")
        # Language belongs to the host. Ignore legacy lang and languageMode preferences.
        self.lang, self.lang_source = automatic_language()
        self.book = Book()
        self.session = self.updater = None
        self.profiles = []
        self.pending_views = {}
        self.requests = {}
        self.serial = 0
        self.exporting = self.starting = self.closed_flag = False
        try:
            self.build()
            self.restore()
            self.start()
        except Exception:
            if self.session:
                self.session.close()
            if hasattr(self, "window"):
                self.window.deleteLater()
            raise

    def t(self, ru, en):
        return ru if self.lang == "ru" else en

    def number(self, number):
        text = str(number)
        return text.replace(".", ",") if self.lang == "ru" else text

    @property
    def busy(self):
        return bool(self.starting or self.book.running or self.exporting)

    def build(self):
        t = self.t
        w = self.window = G.QDialog()
        w.setWindowFlags(w.windowFlags() | C.Qt.Tool)
        w.setAttribute(C.Qt.WA_DeleteOnClose)
        w.setMinimumSize(740, 558)
        title = t("Шрифтотестер", "Font Tester")
        w.setWindowTitle(title)
        root = self.root = G.QVBoxLayout(w)
        self.compact = self.narrow = None

        self.open_file = button(self.browse, False, t("Открыть файлы…", "Open files…"))
        self.open_document = button(self.choose_document, False, t("Из FontLab…", "From FontLab…"),
                                    t("Проверить открытый шрифт через временный экспорт", "Check the open font using a temporary export"))
        self.again = button(self.repeat, False, t("Повторить", "Check again"))
        self.all = button(self.check_all, False, t("Проверить все", "Check set"),
                          t("Проверить открытые файлы как один набор", "Check all open files as a set"))
        self.profile = PANES["combo"](t("Профиль проверки", "Check profile"))
        self.profile.setMinimumWidth(146)
        self.profile.connect("activated(int)", self.choose_profile)
        self.profile_label = label(t("Профиль", "Profile"))
        self.vline = G.QFrame()
        self.vline.setFixedSize(1, 17)
        row(root, self.open_file, self.open_document, self.vline, self.again, self.all, None,
            self.profile_label, self.profile)
        self.files = G.QTabBar()
        self.files.setExpanding(False)
        self.files.setUsesScrollButtons(True)
        self.files.setTabsClosable(True)
        self.files.setDrawBase(False)
        self.files.setElideMode(C.Qt.ElideMiddle)
        self.files.setAccessibleName(t("Открытые шрифты", "Open fonts"))
        self.files.connect("currentChanged(int)", self.choose_file)
        self.files.connect("tabCloseRequested(int)", self.close_file)
        top = G.QVBoxLayout()
        top.setSpacing(0)
        top.addWidget(self.files)
        root.addLayout(top)
        self.panel = G.QFrame()
        self.panel.setObjectName("ftSummary")
        self.header_layout = G.QHBoxLayout(self.panel)
        top.addWidget(self.panel)
        self.title = style.font(flexible(label()), 9, True)
        self.title.setWordWrap(True)
        self.meta = flexible(label())
        self.meta.setTextFormat(C.Qt.RichText)
        self.source = style.font(flexible(label()), -1)
        self.score = style.font(label(), 12, True)
        self.maximum = style.font(label("/ 100"), 1)
        self.score.setAlignment(C.Qt.AlignRight | C.Qt.AlignVCenter)
        self.scale = G.QProgressBar()
        self.scale.setTextVisible(False)
        self.scale.setRange(0, 200)
        self.scale.setFixedSize(135, 5)
        self.scale.setStyleSheet("QProgressBar {border:none; border-radius:2px; background:rgba(128,128,128,55);}"
                                 "QProgressBar::chunk {border-radius:2px; background:" + GRADIENT + ";}")
        header = G.QVBoxLayout()
        header.setSpacing(5)
        header.addWidget(self.title)
        header.addWidget(self.meta)
        self.header_layout.addLayout(header, 1)
        points = G.QVBoxLayout()
        points.setSpacing(5)
        row(points, None, self.score, self.maximum).setSpacing(5)
        row(points, None, self.scale)
        self.header_layout.addLayout(points)

        self.navigation = PANES["tabs"](t(["Сводка", "Качество", "Глифы", "Языки", "OpenType"],
                                           ["Overview", "Quality", "Glyphs", "Languages", "OpenType"]), self.select_page)
        self.navigation.setAccessibleName(t("Разделы", "Sections"))
        self.navigation.setTabToolTip(2, t("Проверьте глифы и варианты в собранном файле, включая глифы без Unicode.",
                                          "Inspect exported glyphs and variants, including glyphs without Unicode."))
        # A single level of page navigation. File tabs keep the host's own close buttons.
        self.source.setAlignment(C.Qt.AlignRight | C.Qt.AlignVCenter)
        self.navbar = G.QFrame()
        self.navbar.setObjectName("ftSections")
        bar = G.QHBoxLayout(self.navbar)
        bar.setContentsMargins(0, 0, 3, 0)
        bar.addWidget(self.navigation)
        self.save = SaveReport(self, PANES)
        bar.addWidget(self.save.caption)
        bar.addWidget(self.save.file, 1)
        bar.addWidget(self.source, 1)
        top.addWidget(self.navbar)
        self.stack = G.QStackedWidget()
        self.overview = PANES["Overview"](self)
        self.quality = PANES["Quality"](self)
        self.glyphs = PANES["Glyphs"](self)
        self.languages = PANES["Directory"](self, False)
        self.features = PANES["Directory"](self, True)
        self.pages = [self.overview, self.quality, self.glyphs, self.languages, self.features]
        for pane in self.pages:
            self.stack.addWidget(pane.widget)
        self.waiting = flexible(label())
        self.waiting.setWordWrap(True)
        self.waiting.setAlignment(C.Qt.AlignCenter)
        self.stack.addWidget(self.waiting)
        root.addWidget(self.stack, 1)

        self.status = flexible(label())
        self.cancel = button(self.stop, False, t("Отменить", "Cancel"))
        self.engine = label("Fontspector")
        self.refresh = button(self.update_info, True, "↻", t("Проверить наличие обновлений", "Check for updates"))
        self.update_tip = t("Проверить обновления Fontspector. Правая кнопка — вернуть предыдущую сборку.",
                            "Check for Fontspector updates. Right-click to restore the previous build.")
        self.refresh.setToolTip(self.update_tip)
        self.refresh.setContextMenuPolicy(C.Qt.CustomContextMenu)
        self.refresh.connect("customContextMenuRequested(QPoint)", self.restore_engine)
        self.refresh.setFixedWidth(26)
        self.method = label()
        row(root, self.save.button, self.save.license, (self.status, 1), self.cancel,
            self.engine, self.refresh, self.method)
        self.separator = G.QFrame()
        self.separator.setFixedHeight(1)
        root.addWidget(self.separator)
        self.home = button(lambda: G.QDesktopServices.openUrl(C.QUrl(SITE)), True, "", SITE)
        self.home.setIcon(globe_icon())
        self.home.setIconSize(C.QSize(15, 15))
        self.home.setFixedWidth(26)
        self.contact = button(self.copy_email, True, t("Сообщить об ошибке", "Report a bug"),
                              t("Скопировать адрес автора", "Copy the author’s email address"))
        support_url = SUPPORT + t("", "?lang=en")
        self.support = button(lambda: G.QDesktopServices.openUrl(C.QUrl(support_url)), True,
                              t("Поддержать автора ♥", "Support the author ♥"))
        self.support.setToolTip(t("Шрифтотестер в Мастерской", "Font Tester in the Workshop") + "\n" + support_url)
        self.product = label(title + " " + self.version)
        row(root, self.home, self.contact, None, self.product, self.support)
        for item in (self.product, self.engine, self.method, self.status, self.profile_label, self.contact):
            style.font(item, -1)
        self.restyle()
        self.spacing()
        self.palette_key = self.window.palette.cacheKey()

        self.pulse = C.QTimer(w)
        self.pulse.connect("timeout()", self.tick)
        self.pulse.start(100)
        self.shortcuts = []
        self.shortcut("Ctrl+F", self.find)
        # Qt maps Ctrl to Command on macOS. Leave Command-Tab to the system.
        control = "Meta" if sys.platform == "darwin" else "Ctrl"
        self.shortcut(control + "+Tab", lambda: self.cycle(1))
        self.shortcut(control + "+Shift+Tab", lambda: self.cycle(-1))
        for i in range(len(self.pages)):
            self.shortcut("Ctrl+" + str(i+1), lambda n=i: self.jump(n))
        self.shortcut("Ctrl+S", lambda: self.save.button.click() if not self.save.pending else None)
        w.connect("finished(int)", self.closed)

    def restyle(self):
        palette = self.theme = style.colors(self.window)
        fill = palette["panel"]
        self.panel.setStyleSheet("QFrame#ftSummary {border-radius:2px; background:%s;}" % fill)
        self.navbar.setStyleSheet("QFrame#ftSections {border-bottom:1px solid %s;}" % palette["faint"])
        for pane in self.pages:
            pane.split.setStyleSheet("QSplitter::handle:horizontal {background:%s;}" % palette["window"])
        self.glyphs.selection(palette)
        self.files.setStyleSheet(
            "QTabBar::tab {padding:6px 9px; color:%s; background:transparent; border-top:2px solid transparent;}"
            "QTabBar::tab:selected {color:%s; background:%s; border-top-color:%s;}"
            "QTabBar::tab:hover:!selected {background:%s;}" %
            (palette["soft"], palette["text"], fill, palette["link"], palette["field"]))
        style.inherit_palette(self.window)
        style.navigation(self.navigation, palette)
        style.navigation(self.overview.sections, palette, small=True)
        style.navigation(self.languages.filters, palette, small=True)
        style.navigation(self.features.filters, palette, small=True)
        style.tone(self.features.effect, palette["accent"])
        for item in (self.vline, self.separator):
            item.setStyleSheet("background:" + palette["faint"] + ";")
        for item in (self.title, self.score, self.overview.heading, self.glyphs.name):
            style.tone(item, palette["text"])
        for item in (self.meta, self.maximum, self.product, self.profile_label, self.method,
                     self.engine, self.source, self.contact, self.quality.stats, self.glyphs.metrics,
                     self.glyphs.range, self.languages.stats, self.features.stats):
            style.tone(item, palette["soft"])
        for item in (self.overview.analysis, self.quality.explain):
            style.tone(item, palette["accent"])
        for item, icon in ((self.open_file, "folder"), (self.open_document, "export")):
            style.action_icon(item, icon)
        self.narrow = None
        self.toolbar_min = 280 + sum(value(item.sizeHint, "width") for item in
                                     (self.open_file, self.open_document, self.again, self.all, self.profile_label))

    def spacing(self):
        narrow = self.window.width < self.toolbar_min
        if self.narrow != narrow:
            self.narrow = narrow
            self.profile_label.setVisible(not narrow)
            self.vline.setVisible(bool(self.book.current.key) and not narrow)
            if narrow:
                self.again.setIcon(G.QIcon())
            else:
                style.action_icon(self.again, "again")
        compact = self.window.height < 650
        if self.compact == compact:
            return
        self.compact = compact
        margins = (15, 11, 15, 8) if compact else (21, 17, 21, 12)
        self.root.setContentsMargins(*margins)
        self.root.setSpacing(7 if compact else 11)
        padding = 6 if compact else 12
        self.header_layout.setContentsMargins(15, padding, 15, padding)
        for pane in self.pages:
            pane.layout.setSpacing(8 if compact else 12)
        self.overview.split.setHandleWidth(14 if compact else 20)
        self.quality.split.setHandleWidth(14 if compact else 20)

    def shortcut(self, keys, action):
        shortcut = G.QShortcut(G.QKeySequence(keys), self.window)
        shortcut.setContext(C.Qt.WidgetWithChildrenShortcut)
        shortcut.connect("activated()", action)
        self.shortcuts.append(shortcut)

    def cycle(self, step):
        if self.book.tabs and not self.exporting:
            self.files.setCurrentIndex((self.files.currentIndex + step) % len(self.book.tabs))

    def jump(self, index):
        if self.book.current.summary:
            self.select_page(index)

    def find(self):
        index = self.stack.currentIndex
        if 0 <= index < len(self.pages):
            widget = self.overview.input if index == 0 else self.pages[index].search
            if widget.visible:
                widget.setFocus()
                widget.selectAll()

    def restore(self):
        screen = G.QApplication.desktop().availableGeometry(self.window)
        width, height = value(screen, "width"), value(screen, "height")
        self.window.resize(min(980, width - 32), min(710, height - 48))
        geometry = self.settings.value("geometry")
        if geometry:
            self.window.restoreGeometry(geometry)
        if not screen.intersects(self.window.frameGeometry):
            self.window.move(screen.center() - self.window.rect.center())

    def focus(self):
        if self.window.isMinimized():
            self.window.showNormal()
        self.window.show()
        self.window.raise_()
        self.window.activateWindow()

    def closed(self, *_):
        self.pulse.stop()
        self.settings.setValue("geometry", self.window.saveGeometry())
        self.settings.sync()
        self.dispose()

    def dispose(self):
        self.closed_flag = True
        if self.state.window is self:
            self.state.window = None
        self.clear_requests()
        for session in (self.session, self.updater):
            if session:
                session.close()
        self.save.close()
        self.book = Book()

    def copy_email(self):
        G.QApplication.clipboard().setText(EMAIL)
        self.message(self.t("Скопировано  ", "Copied  ") + EMAIL)

    def restore_engine(self, *_):
        if self.updater or self.busy or self.closed_flag:
            return
        box = G.QMessageBox
        if box.question(self.window, "Fontspector", self.t(
                "Вернуть предыдущую сборку при следующем запуске окна?",
                "Restore the previous build next time you open this window?"),
                box.Yes | box.No, box.No) == box.Yes and not self.closed_flag:
            self.begin_update("--restore")

    def update_info(self):
        if self.updater:
            self.updater.close()
            self.updater = None
            self.refresh.setText("↻")
            self.refresh.setToolTip(self.update_tip)
            self.message(self.t("Обновление остановлено.", "Update stopped."))
        else:
            self.begin_update(True)

    def begin_update(self, operation):
        self.refresh.setText("×")
        self.refresh.setToolTip(self.t("Отменить обновление", "Cancel update"))
        self.message(self.t("Проверяю обновления…", "Checking for updates…") if operation is True else
                     self.t("Проверяю и устанавливаю сборку…", "Verifying and installing build…"))
        self.updater = self.session_class(self.lang, self.update_result)
        self.updater.start(updates=operation)

    def update_result(self, event):
        self.updater.close()
        self.updater = None
        self.refresh.setText("↻")
        self.refresh.setToolTip(self.update_tip)
        self.refresh.setEnabled(bool(self.session) and not self.busy)
        t, kind = self.t, event["type"]
        if kind == "available":
            box = G.QMessageBox
            versions = (event["current"] + " · " + Path(event["from"]).stem + "\n→ " +
                        event["version"] + " · " + Path(event["build"]).stem)
            note = t("Установить обновление Fontspector?", "Install the Fontspector update?")
            note += "\n\n" + versions + "\n\n" + t(
                "Новая сборка заработает при следующем открытии окна. Текущие результаты сохранятся.",
                "The new build takes effect next time you open this window. Current results stay available.")
            if box.question(self.window, "Fontspector", note, box.Yes | box.No, box.No) == box.Yes:
                if not self.closed_flag:
                    self.begin_update("--install=" + event["token"])
                return
            message = t("Обновление отменено.", "Update cancelled.")
        elif kind in ("installed", "restored"):
            message = "Fontspector " + event["version"] + t(" · Откройте окно скрипта заново.",
                                                            " · Reopen the script window.")
        elif kind == "published" and event.get("same"):
            message = t("Установлена последняя сборка.", "The latest build is installed.")
        elif kind == "unavailable":
            message = t("Совместимая сборка пока не опубликована.", "No compatible build is available yet.")
        elif event.get("reason") == "restore":
            message = t("Нет доступной предыдущей сборки.", "No previous build available.")
        elif event.get("reason") == "network":
            message = t("Нет связи с источником обновлений.", "Cannot reach the update server.")
        else:
            message = t("Сборка не прошла проверку. Текущая версия сохранена.",
                        "Build verification failed. Current version retained.")
        if not self.closed_flag:
            self.message(message)

    def message(self, text):
        self.status.setText(text)
        self.status.setToolTip(escape(text))

    def start(self):
        self.profiles = []
        self.starting = True
        self.session = self.session_class(self.lang, self.receive)
        self.present()
        self.session.start()

    def send(self, op, **params):
        if self.session and self.profiles:
            self.session.send(op=op, **params, **self.book.current.context())

    def clear_requests(self):
        self.pending_views.clear()
        self.requests.clear()

    def discard(self, *panels):
        for panel in panels:
            self.requests.pop(panel, None)
            self.pending_views.pop(panel, None)

    def request(self, panel, callback, **params):
        # Coalesce keystrokes, and reject replies from an old tab or search.
        self.serial += 1
        self.requests[panel] = self.serial, callback
        self.pending_views[panel] = dict(panel=panel, serial=self.serial, **params)

    def tick(self):
        if self.closed_flag or not self.window.visible or not self.profiles:
            return
        try:
            self.refresh_page()
        except Exception as error:
            self.message(str(error))

    def refresh_page(self):
        key = self.window.palette.cacheKey()
        if self.palette_key != key:
            self.palette_key = key
            self.restyle()
            self.present()
        self.spacing()
        if self.stack.currentIndex < len(self.pages):
            self.pages[self.stack.currentIndex].resize()
        requests = list(self.pending_views.values())
        self.pending_views.clear()
        for request in requests:
            self.send("view", **request)

    def populate_tabs(self):
        b = self.book
        self.files.blockSignals(True)
        while value(self.files, "count"):
            self.files.removeTab(0)
        for tab in b.tabs:
            name = self.t("Набор", "Set") + " · " + str(len(tab.members)) if tab.members else tab.name
            if any(f != tab and f.name == tab.name for f in b.tabs):
                name += "  ·  " + str(tab.key)
            index = self.files.addTab(name.replace("&", "&&"))
            hint = self.member_names(tab) if tab.members else tab.path or tab.name
            self.files.setTabToolTip(index, escape(hint))
        if b.tabs:
            self.files.setCurrentIndex(b.tabs.index(b.current))
            style.inherit_palette(self.files)
        self.files.blockSignals(False)
        self.files.setVisible(bool(b.tabs))

    def member_names(self, tab):
        return "\n".join(self.book.find(key).name for key in tab.members)

    def choose_file(self, index):
        if not 0 <= index < len(self.book.tabs):
            return
        self.book.current = self.book.tabs[index]
        self.present()

    def close_file(self, index):
        if not 0 <= index < len(self.book.tabs):
            return
        tab = self.book.tabs[index]
        if not tab.members:
            self.dismiss_group()
        self.remove(tab)
        self.populate_tabs()
        self.present()
        self.pump()

    def remove(self, tab):
        if self.session:
            self.session.send(op="drop", **tab.context())
        self.book.remove(tab)

    def dismiss_group(self):
        group = self.book.group()
        if group:
            self.remove(group)

    def browse(self):
        selected = G.QFileDialog.getOpenFileNames(self.window, self.t("Открыть шрифты", "Open fonts"), "",
            self.t("Шрифты", "Fonts") + " (*.ttf *.otf *.woff *.woff2 *.TTF *.OTF *.WOFF *.WOFF2)")
        if isinstance(selected, tuple) and selected and isinstance(selected[0], (list, tuple)):
            selected = selected[0]
        if isinstance(selected, str):
            selected = [selected]
        if selected:
            self.open_paths([str(p) for p in selected if p])

    def open_paths(self, paths):
        if not paths or self.exporting or self.book.running:
            return
        self.dismiss_group()
        added = []
        for path in paths:
            tab = next((f for f in self.book.tabs if f.path == path), None)
            if tab is None:
                tab = self.book.add(path=path)
                tab.request(fresh=True)
            elif tab.error and not tab.queued:
                tab.request(fresh=True)
            added.append(tab)
        self.book.current = added[0]
        self.populate_tabs()
        self.present()
        self.pump()

    def choose_document(self):
        try:
            tab = self.book.current
            doc = self.describe(self.lang)
            previous = tab.meta if tab.export and tab.export[0] == doc else None
            selection = ExportDialog(self.window, doc, self.t, previous).choose()
            if selection:
                self.export_current(doc, *selection)
        except Exception as error:
            self.message(str(error))

    def export_current(self, document, export_profile, instance=None, reuse=None):
        if self.busy:
            return
        self.dismiss_group()
        plan = (document, export_profile, instance)
        tab = reuse or self.book.add(export=plan)
        self.book.current = tab
        tab.request(fresh=True)
        self.exporting = True
        self.populate_tabs()
        self.present()
        try:
            snapshot = self.build_snapshot(*plan, self.lang)
            if not self.closed_flag and tab in self.book.tabs:
                tab.snapshot, tab.meta = snapshot, snapshot.meta
                tab.name = tab.meta["name"]
        except Exception as error:
            tab.queued = False
            tab.error = str(error)
        finally:
            self.exporting = False
        if not self.closed_flag:
            self.populate_tabs()
            self.present()
            self.pump()

    def repeat(self):
        tab = self.book.current
        if self.busy or not tab.key:
            return
        if tab.export:
            self.export_current(*tab.export, reuse=tab)
            return
        if not tab.members:
            self.dismiss_group()
        tab.request(fresh=True)
        self.present()
        self.pump()

    def check_all(self):
        if self.busy:
            return
        try:
            members = self.book.members(self.t)
        except ValueError as error:
            self.message(str(error))
            return
        profile = self.book.current.profile
        primary = self.save.primary().key
        self.dismiss_group()
        tab = self.book.add(members=members)
        tab.options["primary"] = primary
        self.book.current = tab
        tab.profile = profile
        tab.request()
        self.populate_tabs()
        self.present()
        self.pump()

    def choose_profile(self, index):
        if self.busy or not 0 <= index < len(self.profiles):
            return
        tab = self.book.current
        profile = self.profiles[index]
        self.profile.setToolTip(profile["purpose"])
        if tab.profile != profile["id"]:
            tab.profile = profile["id"]
            if tab.summary or tab.members:
                tab.request()
                self.present()
                self.pump()

    def pump(self):
        if self.closed_flag or self.busy:
            return
        if not self.session:
            if any(f.queued for f in self.book.tabs):
                self.start()
            return
        tab = self.book.take()
        self.controls()
        if not tab:
            return
        params = dict(op="check", retain=True, **tab.context())
        if tab.members:
            params["members"] = tab.members
        elif not tab.summary:
            params["path"] = tab.path
        try:
            self.session.send(snapshot=tab.snapshot, **params)
        except Exception as error:
            self.finish(tab, str(error))
        finally:
            tab.snapshot = None

    def stop(self):
        tab = self.book.running
        if tab:
            self.session.send(op="cancel", **tab.context())
            tab.error = self.t("Проверка отменена.", "Check cancelled.")
            self.cancel.setEnabled(False)

    def finish(self, tab, error=""):
        self.book.running = None
        tab.queued = False
        if error or tab.error:
            tab.error = tab.error or error
            tab.report = None
        if tab is self.book.current:
            if tab.members or tab.error:
                self.present()
            else:
                self.header()
                if self.stack.currentIndex == 1:
                    self.quality.open()
                elif self.stack.currentIndex == 0:
                    self.overview.summary()
        self.pump()

    def failed(self, reason):
        self.save.close()
        self.starting = False
        self.session = None
        self.profiles = []
        self.book.running = None
        self.dismiss_group()
        self.populate_tabs()
        for tab in self.book.tabs:
            tab.request(fresh=True)
            tab.queued = False
            tab.error = reason
        self.engine.setText("Fontspector")
        self.method.clear()
        self.present()
        self.message(reason)

    def verdict(self, tab):
        if not tab.report:
            return tab.error or ""
        if tab.report["notice"]:
            return tab.report["notice"]
        if tab.report["score"]["incomplete"]:
            return self.t("Неполная оценка. Показана верхняя граница.", "Incomplete score. Upper bound shown.")
        return self.t("Проверка завершена", "Check complete")

    def header(self):
        tab, t = self.book.current, self.t
        self.source.setVisible(bool(tab.summary or tab.members))
        self.source.setToolTip("")
        if not tab.key:
            title = t("Каталог проверок", "Check catalog")
            meta = t("Откройте файлы TTF, OTF, WOFF, WOFF2 или проверьте шрифт из FontLab.",
                     "Open TTF, OTF, WOFF or WOFF2 files, or check a font from FontLab.")
        elif tab.members:
            title = t("Проверка набора", "Set check") + "   ·   " + str(len(tab.members))
            names = self.member_names(tab)
            meta = names.replace("\n", "   ·   ")
            self.source.setText(t("Общий результат Fontspector для этих файлов", "Combined Fontspector report for these files"))
            self.source.setToolTip(escape(names))
        elif tab.summary:
            info = tab.summary
            title = info["title"]
            fields = [
                (t("Глифов", "Glyphs"), str(info["glyphs"])),
                (t("Языков", "Languages"), str(info["languages"] if info["languages"] is not None else "—")),
                ("OpenType", str(info["features"]) + ("+" if info["featuresIncomplete"] else ""))]
            version = info["version"].split(";")[0][:36]
            meta = "   ·   ".join([info["format"], *[key + "  " + num for key, num in fields], version]).rstrip(" ·")
            if tab.meta:
                origin = tab.meta
                target = origin["instance"] or ("" if origin["exportProfile"].startswith("Variable") else origin["layer"])
                parts = [t("По экспорту от ", "Exported at ") + tab.time, origin["exportProfile"], target]
            else:
                parts = [t("С диска", "On disk"), tab.time]
            self.source.setText("   ·   ".join(filter(None, parts)))
            self.source.setToolTip(escape((tab.path or (tab.name + "\n" + self.source.text)) + "\n" + info["version"] + "\nSHA-256  " + info["sha256"]))
        else:
            title = tab.name
            meta = tab.export[1] if tab.export else t("Файл с диска", "File on disk")
        self.title.setText(title)
        self.title.setToolTip(escape(title))
        if tab.summary:
            def strong(text):
                return '<b style="color:%s">%s</b>' % (self.theme["text"], escape(text))
            pieces = [strong(info["format"])] + [k + "&nbsp; " + strong(n) for k, n in fields]
            if version:
                pieces.append(escape(version))
            self.meta.setText("&nbsp;&nbsp; · &nbsp;&nbsp;".join(pieces))
        else:
            self.meta.setText(escape(meta))
        self.meta.setToolTip(escape(meta))
        self.score.setText("")
        self.scale.setVisible(False)
        self.maximum.setVisible(False)
        if tab.report:
            score = tab.report["score"]
            points = score["value"]
            if points is None:
                self.score.setText(t("Нет оценки", "No score"))
            else:
                self.score.setText(("≤ " if score["incomplete"] else "") + self.number(points))
                self.maximum.setVisible(True)
                self.scale.setValue(int(points * 2))
                self.scale.setVisible(True)
            self.score.setToolTip(self.verdict(tab))

    def controls(self):
        b, t = self.book, self.t
        tab = b.current
        self.save.update()
        self.open_file.setEnabled(not self.busy)
        self.open_document.setEnabled(not self.busy and sys.platform == "darwin")
        if sys.platform == "win32":
            self.open_document.setToolTip(t("На Windows откройте экспортированный файл с диска.",
                                            "On Windows open the exported file from disk."))
        self.files.setEnabled(not self.exporting)
        self.vline.setVisible(bool(tab.key) and not self.narrow)
        self.profile.setEnabled(bool(self.profiles) and not self.busy)
        self.again.setVisible(bool(tab.key))
        self.again.setEnabled(not self.busy)
        self.again.setToolTip(t("Собрать новую копию того же документа", "Export the same document again") if tab.export
                              else t("Проверить те же файлы вместе", "Check these same files together") if tab.members else
                              t("Перечитать файл с диска", "Read the file from disk again"))
        self.all.setVisible(len(b.tabs) > 1 and not tab.members)
        self.all.setEnabled(not self.busy and bool(self.profiles))
        self.refresh.setEnabled(bool(self.updater) or (bool(self.profiles) and not self.busy))
        self.cancel.setVisible(bool(b.running) and not self.exporting)
        self.cancel.setEnabled(bool(b.running and not b.running.error))
        if self.exporting:
            note = t("Собираю временную копию…", "Exporting a temporary copy…")
        elif self.starting:
            note = t("Запускаю Fontspector…", "Starting Fontspector…")
        elif b.running:
            count = sum(f.queued for f in b.tabs)
            note = t("Проверяю  ", "Checking  ") + (b.running.name or t("набор", "set"))
            if count:
                note += t("   ·   В очереди  ", "   ·   Queued  ") + str(count)
        else:
            note = self.verdict(tab) or t("Готово к проверке", "Ready")
        self.message(note)

    def present(self):
        tab = self.book.current
        self.header()
        self.controls()
        if self.profiles:
            i = next((i for i, p in enumerate(self.profiles) if p["id"] == tab.profile), 0)
            select(self.profile, i)
            self.profile.setToolTip(self.profiles[i]["purpose"])
        self.navbar.setVisible(bool(tab.summary or tab.members))
        self.navigation.setVisible(bool(tab.summary))
        self.save.sources()
        if not tab.key:
            self.select_page(1)
        elif tab.summary or tab.report:
            self.select_page(tab.page)
        else:
            self.clear_requests()
            self.stack.setCurrentIndex(len(self.pages))
            self.waiting.setText(tab.error or (self.t("В очереди", "Queued") if tab.queued and self.book.running
                                              else self.t("Подготовка…", "Preparing…")))

    def select_page(self, index):
        if not 0 <= index < len(self.pages):
            return
        tab = self.book.current
        self.clear_requests()
        tab.page = index
        select(self.navigation, index)
        self.stack.setCurrentIndex(index)
        self.pages[index].open()

    def receive(self, event):
        kind = event["type"]
        b = self.book
        if kind == "archive":
            self.save.receive(event)
            return
        if kind == "ready":
            self.profiles = event["profiles"]
            self.starting = False
            PANES["populate"](self.profile, [p["label"] for p in self.profiles])
            self.engine.setText("Fontspector " + event["version"])
            self.engine.setToolTip(event["build"])
            self.method.setText(self.t("Методика ", "Method ") + event["method"])
            self.populate_tabs()
            self.present()
            self.pump()
            return
        if kind == "error" and "job" not in event:
            self.failed(event["message"])
            return
        tab = b.find(event.get("file")) if event.get("file") else b.empty
        if not tab or not tab.matches(event):
            return
        if kind == "view":
            pending = self.requests.get(event["panel"])
            if tab is b.current and pending and pending[0] == event["serial"]:
                _, callback = self.requests.pop(event["panel"])
                if event.get("message"):
                    self.message(event["message"])
                else:
                    try:
                        callback(event["data"])
                    except Exception as error:
                        self.message(str(error))
            return
        if kind in ("list", "detail"):
            if kind == "list":
                tab.cache[event["section"]] = event["items"]
            if tab is b.current and self.stack.currentIndex == 1:
                self.quality.receive(event)
            return
        if tab is not b.running:
            if kind == "error" and tab is b.current:
                self.message(event["message"])
            return
        if kind == "error" or kind == "cancelled":
            self.finish(tab, event.get("message") or self.t("Проверка отменена.", "Check cancelled."))
        elif kind == "summary":
            if not tab.summary:
                tab.summary = event
                tab.time = (datetime.fromisoformat(tab.meta["time"]) if tab.meta else datetime.now()).strftime("%H:%M:%S")
            if tab is b.current:
                self.present()
        elif kind == "result":
            tab.report = event
            tab.cache["text"] = event["text"]
            self.finish(tab)
