"""The system save dialog and the lifetime of a single ZIP export."""
from html import escape
from pathlib import Path
from runpy import run_path
from PythonQt import QtCore as C, QtGui as G

archive = run_path(str(Path(__file__).with_name("archive.py")))


class SaveReport:
    def __init__(self, owner, panes):
        self.owner = owner
        self.t = t = owner.t
        self.pending = None
        self.cancelled = False
        self.choosing = False
        self.choose = self.dialog
        self.directory = None
        self.button = panes["button"](self.clicked, False)
        self.button.setToolTip(t("Сохранить PDF и JSON одним архивом", "Save PDF and JSON in one archive"))
        self.license = G.QCheckBox(t("Текст по ссылке", "Linked license"))
        self.license.connect("clicked(bool)", self.confirm)
        self.caption = panes["label"](t("Данные и лицензия", "Metadata and license"))
        self.file = panes["combo"](self.caption.text)
        self.file.setMinimumWidth(140)
        self.file.setSizePolicy(G.QSizePolicy.Ignored, G.QSizePolicy.Fixed)
        self.file.connect("activated(int)", self.selected)
        self.populate = panes["populate"]

    def primary(self):
        tab = self.owner.book.current
        return self.owner.book.find(tab.options.get("primary", tab.members[0])) if tab.members else tab

    def selected(self, index):
        tab = self.owner.book.current
        if tab.members and 0 <= index < len(tab.members):
            tab.options["primary"] = tab.members[index]
            self.update()

    def sources(self):
        tab = self.owner.book.current
        self.caption.setVisible(bool(tab.members))
        self.file.setVisible(bool(tab.members))
        if tab.members:
            names = [self.owner.book.find(key).name for key in tab.members]
            self.populate(self.file, names, tab.members.index(self.primary().key))
            self.file.setToolTip(escape(self.primary().name))

    def update(self):
        tab = self.owner.book.current
        primary = self.primary()
        active = bool(self.pending)
        available = bool(tab.report and primary and primary.summary and self.owner.session)
        self.button.setVisible(available or active)
        self.button.setEnabled(not self.choosing and (not self.cancelled if active else available))
        self.button.setText(self.t("Отменить ZIP", "Cancel ZIP") if active else
                            self.t("Сохранить отчёт · ZIP…", "Save report · ZIP…"))
        url = primary.summary.get("licenseURL") if available else None
        star = available and primary.summary.get("catalogLicense", {}).get("kind") == "STAR"
        self.license.setText(self.t("Текст STAR", "STAR text") if star else self.t("Текст по ссылке", "Linked license"))
        self.license.setVisible(bool(url) and not active)
        self.license.setChecked(bool(url) and primary.options.get("license") == url)
        self.license.setToolTip(escape(url or ""))

    def confirm(self, checked):
        item = self.primary()
        url = item.summary.get("licenseURL")
        item.options.pop("license", None)
        if checked and url:
            t = self.t
            caption = t("Загрузить лицензию при сохранении?", "Fetch the license when saving?")
            note = t("Будет отправлен только запрос по адресу из шрифта. Без файла и отчёта.",
                     "Only the URL in the font will be requested. No font or report is sent.")
            if item.summary.get("catalogLicense", {}).get("kind") == "STAR":
                note = t("При каждом сохранении Шрифтотестер получит русский текст STAR из вкладки «Текстом» "
                         "и добавит его в PDF и JSON. Шрифт и отчёт останутся на компьютере.",
                         "Each save will fetch the English STAR license from the As text tab and include it in "
                         "the PDF and JSON. Your font and report stay on this computer.")
            answer = G.QMessageBox.question(self.owner.window, caption, note + "\n\n" + url,
                                             G.QMessageBox.Yes | G.QMessageBox.No, G.QMessageBox.No)
            if answer == G.QMessageBox.Yes:
                item.options["license"] = url
        self.update()

    def dialog(self, name):
        folder = self.directory or Path.home() / "Documents"
        start = str((folder if folder.is_dir() else Path.home()) / name)
        result = G.QFileDialog.getSaveFileName(self.owner.window,
            self.t("Сохранить отчёт", "Save report"), start, "ZIP (*.zip)")
        if isinstance(result, (tuple, list)):
            result = result[0] if result else ""
        return str(result or "")

    def clicked(self):
        if self.pending:
            self.cancelled = True
            self.update()
            self.owner.message(self.t("Сохранение отменено.", "Save cancelled."))
            return
        tab = self.owner.book.current
        if not tab.report or self.choosing:
            return
        item = self.primary()
        context = tab.context()
        score = tab.report["score"]["value"]
        digest = item.summary["sha256"]
        url = item.options.get("license") if self.license.isChecked() else None
        self.choosing = True
        try:
            name = archive["suggested"](item.name, tab.profile)
            if tab.members:
                name = self.t("Набор-", "Set-") + name
            chosen = self.choose(name)
            if not chosen or self.owner.closed_flag:
                return
            # The native dialog confirms replacement for exactly the selected
            # path. Never extend that confirmation to a different filename.
            exact = chosen.lower().endswith(".zip")
            target = Path(chosen if exact else chosen + ".zip")
            if (not tab.matches(context) or not tab.report or tab not in self.owner.book.tabs
                    or item is not self.primary() or tab is not self.owner.book.current
                    or item.summary.get("sha256") != digest):
                raise ValueError(self.t("Проверка изменилась.", "The check has changed."))
            self.pending = archive["Archive"](target, context, digest, score, replace=exact)
            self.pending.star_tab = item if url and item.summary.get("catalogLicense", {}).get("kind") == "STAR" else None
            self.owner.session.send(**self.pending.request(item.key, url))
            self.owner.message(self.t("Собираю PDF и JSON…", "Preparing PDF and JSON…"))
        except Exception as error:
            self.close()
            self.error(error)
        finally:
            self.choosing = False
            if not self.owner.closed_flag:
                self.update()

    def receive(self, event):
        task = self.pending
        if not task or event.get("token") != task.token:
            return
        try:
            if not self.cancelled:
                task.commit(event)
                self.directory = task.target.parent
                self.owner.message(self.t("Сохранено  ", "Saved  ") + task.target.name)
                if task.star_tab:
                    item = task.star_tab
                    if item.summary and item.summary.get("sha256") == task.digest:
                        item.cache["star"] = task.star
                        if item is self.owner.book.current and item.page == 0:
                            self.owner.overview.details()
                    if not task.star.get("text"):
                        self.owner.message(self.t("ZIP сохранён без текста STAR", "ZIP saved without STAR text"))
                self.owner.status.setToolTip(escape(str(task.target)))
        except Exception as error:
            self.error(error)
        finally:
            self.close()
            self.update()

    def error(self, error):
        if isinstance(error, FileExistsError):
            text = self.t("Файл уже существует или изменился. Выберите другое имя.",
                          "The file exists or was changed. Choose a different name.")
        else:
            text = self.t("Не удалось сохранить ZIP. ", "Could not save ZIP. ") + str(error)
        self.owner.message(text)

    def close(self):
        if self.pending:
            self.pending.close()
        self.pending = None
        self.cancelled = False
