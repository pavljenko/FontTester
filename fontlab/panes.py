"""Native FontLab panes. Shared data and shaping live in views.mjs."""
from html import escape
from pathlib import Path
from runpy import run_path
from types import SimpleNamespace
from PythonQt import QtCore as C, QtGui as G
try:
    from unicodedata import name as unicode_name
except ImportError:
    unicode_name = None

draw = SimpleNamespace(**run_path(str(Path(__file__).with_name("preview.py"))))
style = SimpleNamespace(**run_path(str(Path(__file__).with_name("appearance.py"))))


def label(text="", large=False):
    item = G.QLabel(text)
    item.setTextFormat(C.Qt.PlainText)
    if large:
        style.font(item, 4, True)
    return item


def flexible(item, both=False):
    item.setMinimumWidth(1)
    item.setSizePolicy(G.QSizePolicy.Ignored, G.QSizePolicy.Ignored if both else G.QSizePolicy.Preferred)
    return item


def button(action, flat=False, title="", hint=""):
    item = G.QPushButton()
    item.setAutoDefault(False)
    item.setDefault(False)
    item.setFlat(flat)
    item.setText(title)
    if hint:
        item.setAccessibleName(hint)
        item.setToolTip(hint)
    item.clicked.connect(lambda *_: action())
    return item


def row(layout, *items):
    band = G.QHBoxLayout()
    band.setSpacing(9)
    for item in items:
        if item is None:
            band.addStretch(1)
        elif isinstance(item, tuple):
            band.addWidget(*item)
        else:
            band.addWidget(item)
    layout.addLayout(band)
    return band


def page():
    widget = G.QWidget()
    layout = G.QVBoxLayout(widget)
    layout.setContentsMargins(0, 0, 0, 0)
    layout.setSpacing(8)
    return widget, layout


def select(box, index):
    box.blockSignals(True)
    box.setCurrentIndex(index)
    box.blockSignals(False)


def populate(box, items, index=0):
    box.blockSignals(True)
    box.clear()
    box.addItems(list(items))
    box.setCurrentIndex(index if items else -1)
    box.blockSignals(False)


def combo(name, items=()):
    box = G.QComboBox()
    box.setSizeAdjustPolicy(G.QComboBox.AdjustToContents)
    box.setAccessibleName(name)
    box.setToolTip(name)
    box.addItems(list(items))
    box.connect("currentIndexChanged(int)", lambda *_: box.setToolTip(escape(name + "   ·   " + box.currentText)))
    return box


def tabs(names, action):
    bar = G.QTabBar()
    bar.setExpanding(False)
    bar.setDrawBase(False)
    bar.setUsesScrollButtons(True)
    for name in names:
        bar.addTab(name)
    bar.connect("currentChanged(int)", action)
    return bar


def field(hint, length=128):
    item = G.QLineEdit()
    item.setClearButtonEnabled(True)
    item.setMaxLength(length)
    item.setPlaceholderText(hint)
    item.setAccessibleName(hint)
    item.setMinimumWidth(86)
    return item


def edit(item, text):
    item.blockSignals(True)
    item.setText(text)
    item.blockSignals(False)


def browser():
    widget = G.QTextBrowser()
    widget.setFrameShape(G.QFrame.NoFrame)
    widget.document.setDocumentMargin(12)
    widget.setOpenExternalLinks(False)
    widget.setOpenLinks(False)
    widget.setMinimumSize(125, 62)
    return widget


def split(layout, left, right, widths=(455, 385)):
    widget = G.QSplitter(C.Qt.Horizontal)
    widget.setChildrenCollapsible(False)
    widget.setHandleWidth(14)
    widget.addWidget(left)
    widget.addWidget(right)
    widget.setSizes(list(widths))
    layout.addWidget(widget, 1)
    return widget


def tree(caption, widths):
    item = G.QTreeWidget()
    item.setColumnCount(len(widths) + 1)
    item.setHeaderHidden(True)
    item.setRootIsDecorated(False)
    item.setItemsExpandable(False)
    item.setUniformRowHeights(True)
    item.setAlternatingRowColors(True)
    item.setMinimumSize(195, 72)
    item.setStyleSheet("QTreeView::item {padding: 6px 6px;}")
    item.setAccessibleName(caption)
    for i, width in enumerate(widths):
        item.setColumnWidth(i, width)
    return item


def fill(tree, rows, picked=0):
    tree.blockSignals(True)
    tree.clear()
    colors = style.colors(tree)
    for columns in rows:
        item = G.QTreeWidgetItem(tree, columns)
        if columns[1] in ("ERROR", "FATAL", "FAIL", "WARN"):
            item.setForeground(1, G.QBrush(G.QColor(colors["amber" if columns[1] == "WARN" else "red"])))
        tip = escape("   ·   ".join(c for c in columns if c))
        for i in range(len(columns)):
            item.setToolTip(i, tip)
    tree.blockSignals(False)
    if rows:
        tree.setCurrentItem(tree.topLevelItem(max(0, min(picked, len(rows) - 1))))


def html(text):
    return escape(str(text)).replace("\n", "<br>")


def heading_html(widget, heading):
    size = max(13, widget.font.pointSize()+2)
    return '<b style="font-size:%dpt">%s</b>' % (size, html(heading))


def article(widget, heading, sections, symbol=""):
    mark = '<span style="font-size:27pt">%s</span>  ' % html(symbol) if symbol else ""
    body = ['<div>' + mark + heading_html(widget, heading)]
    for title, text in sections:
        if text:
            prefix = '<b>' + html(title) + '</b><br>' if title else ''
            body.append('<p style="margin-top:10px; margin-bottom:0">' + prefix + html(text) + '</p>')
    widget.setHtml("".join(body) + "</div>")


def canvas(height):
    area = flexible(label(), True)
    area.setAlignment(C.Qt.AlignCenter)
    area.setMinimumHeight(height)
    area.setAutoFillBackground(True)
    area.setBackgroundRole(G.QPalette.Base)
    area.setForegroundRole(G.QPalette.Text)
    return area


class Pane:
    def __init__(self, owner):
        self.owner, self.t = owner, owner.t
        self.widget, self.layout = page()

    @property
    def tab(self):
        return self.owner.book.current

    @property
    def opts(self):
        return self.tab.options.setdefault(type(self).__name__, {})

    def proof(self, area, **params):
        self.area = area
        self.run = None
        self.owner.request("proof", self.received, **params)

    def received(self, data):
        self.run = data
        self.paint()

    def paint(self):
        area, data = self.area, self.run
        if data is None or min(area.width, area.height) < 20:
            return
        self.size = area.width, area.height
        guided = hasattr(self, "slider")
        pixmap, pixels = draw.specimen(area, data, *self.size, size=self.opts.get("size"), guides=guided,
                                       context_ink=self.owner.theme["context"])
        area.setPixmap(pixmap)
        if not data["positions"]:
            area.setText(self.t("Нет видимых контуров", "No visible outlines"))
        if guided:
            self.readout.setText(str(pixels) + self.t(" пкс", " px"))
            if not self.opts.get("size"):
                self.slider.blockSignals(True)
                self.slider.setValue(pixels)
                self.slider.blockSignals(False)
        self.missing.setText((self.t("Нет знаков · ", "Missing · ") + str(data["missing"])) if data["missing"] else "")

    def resize(self):
        if getattr(self, "run", None) and getattr(self, "size", ()) != (self.area.width, self.area.height):
            self.paint()


class Overview(Pane):
    def __init__(self, owner):
        super().__init__(owner)
        t = self.t
        self.presets = combo(t("Образцы", "Samples"))
        self.presets.setMinimumWidth(118)
        self.presets.connect("activated(int)", self.preset)
        self.input = field(t("Введите свой текст", "Type your text"))
        self.input.connect("textChanged(QString)", self.changed)
        self.slider = G.QSlider(C.Qt.Horizontal)
        self.slider.setRange(8, 240)
        self.slider.setAccessibleName(t("Кегль в пикселях", "Size in pixels"))
        self.slider.setFixedWidth(118)
        self.slider.connect("valueChanged(int)", self.zoom)
        self.readout = label()
        self.readout.setMinimumWidth(56)
        self.missing = label()
        reset = button(self.reset, False, t("Сбросить", "Reset"), t("Вернуть образец и автоматический размер", "Reset text and fit to size"))
        row(self.layout, self.presets, (self.input, 1), self.missing, self.slider, self.readout, reset)
        self.sample = canvas(96)
        self.layout.addWidget(self.sample, 5)
        self.sections = tabs(t(["О шрифте", "Лицензия"], ["Font info", "License"]), self.change_section)
        self.analysis = button(lambda: owner.select_page(1), True, t("К проверкам  →", "View checks  →"))
        left, info_layout = page()
        right, results_layout = page()
        row(info_layout, self.sections, None)
        self.heading = style.font(label(t("Качество", "Quality")), 0, True)
        row(results_layout, self.heading, None, self.analysis)
        height = max(26, self.heading.sizeHint.height() + 10)
        self.sections.setFixedHeight(height)
        self.analysis.setFixedHeight(height)
        self.info, self.results = browser(), browser()
        info_layout.addWidget(self.info, 1)
        results_layout.addWidget(self.results, 1)
        self.split = split(self.layout, left, right, (410, 430))
        self.layout.setStretch(self.layout.count()-1, 7)

    def open(self):
        self.model = self.run = None
        if self.opts.get("size"):
            self.slider.blockSignals(True)
            self.slider.setValue(self.opts["size"])
            self.slider.blockSignals(False)
        self.info.clear()
        self.sample.clear()
        self.missing.clear()
        self.readout.clear()
        self.summary()
        select(self.sections, self.opts.get("section", 0))
        self.owner.request("overview", self.accept)

    def accept(self, data):
        self.model = data
        self.samples = data["samples"]
        populate(self.presets, [p[0] for p in self.samples] + [self.t("Свой текст", "Custom")])
        self.presets.setEnabled(bool(self.samples))
        self.details()
        self.apply(self.opts.get("text", self.samples[0][1] if self.samples else ""))

    def apply(self, text):
        edit(self.input, text)
        self.changed(text)

    def changed(self, text):
        if not self.model:
            return
        self.opts["text"] = text
        select(self.presets, next((i for i, p in enumerate(self.samples) if p[1] == text), len(self.samples)))
        self.proof(self.sample, text=text)

    def preset(self, index):
        if 0 <= index < len(self.samples):
            self.apply(self.samples[index][1])
        else:
            self.input.setFocus()
            self.input.selectAll()

    def zoom(self, pixels):
        self.opts["size"] = pixels
        self.paint()

    def reset(self):
        self.opts.pop("size", None)
        if self.model:
            self.apply(self.samples[0][1] if self.samples else "")

    def change_section(self, index):
        self.opts["section"] = index
        self.details()

    def details(self):
        data, t = self.model, self.t
        if not data:
            return
        license = data["license"]
        metrics = data["metrics"]
        keys = [("ascender", t("Верхние выносные", "Ascender")), ("capHeight", t("Прописные", "Cap height")),
                ("xHeight", t("Строчные", "x-height")), ("baseline", t("Базовая линия", "Baseline")),
                ("descender", t("Нижние выносные", "Descender"))]
        guides = [name + "  " + str(metrics[key]) for key, name in keys if metrics[key] is not None]
        self.sample.setToolTip("\n".join(guides))
        catalog = self.tab.summary.get("catalogLicense")
        if self.sections.currentIndex == 1:
            self.info.setToolTip("")
            embed = license["embedding"]
            blocks = [(rec["label"] + " · " + rec["source"], rec["value"]) for rec in license["records"]]
            if catalog:
                details = self.tab.cache.get("star") or catalog
                blocks.insert(0, (catalog["kind"] + "  ·  pavljenko.ru", details["note"] + "\n" + catalog["source"]))
                if catalog.get("warning"):
                    blocks.insert(0, ("", catalog["warning"]))
                if details.get("text"):
                    blocks.append((t("Текст STAR из сохранённого отчёта", "STAR text from the saved report"), details["text"]))
            blocks.extend([("OS/2 fsType · " + embed["code"], "\n".join(embed["lines"])), ("", data["scopeNote"])])
            article(self.info, data["caption"], blocks)
        else:
            name = "  ·  ".join(filter(None, [data["familyName"], data["styleName"]]))
            identifiers = self.tab.summary
            self.info.setToolTip(escape(identifiers["version"] + "\nSHA-256  " + identifiers["sha256"]))
            tone = self.owner.theme["soft"]

            def cell(key, val):
                number = html(val) if val is not None else "—"
                return '<td style="color:%s">%s&nbsp;&nbsp;</td><td><b>%s</b>&nbsp;&nbsp;</td>' % (tone, html(key), number)

            body = [heading_html(self.info, name or identifiers["name"]),
                    '<table cellspacing="0" cellpadding="2" width="98%" style="margin-top:7px">']
            for (a, first), (b, second) in (
                (("UPM", data["unitsPerEm"]), (t("Базовая линия", "Baseline"), metrics["baseline"])),
                ((t("Прописные", "Cap height"), metrics["capHeight"]), (t("Строчные", "x-height"), metrics["xHeight"])),
                ((t("Выносные ↑", "Ascender"), metrics["ascender"]), (t("Выносные ↓", "Descender"), metrics["descender"])),
            ):
                body.append("<tr>" + cell(a, first) + cell(b, second) + "</tr>")
            body.append('</table><p style="margin-top:8px"><b>%s</b><br>%s</p>' %
                        (t("Лицензия", "License"), html(data["caption"])))
            if catalog and catalog.get("warning"):
                body.append("<p>" + html(catalog["warning"]) + "</p>")
            elif catalog and catalog["kind"] == "SP":
                body.append("<p>" + html(catalog["note"]) + "<br>" + html(catalog["source"]) + "</p>")
            self.info.setHtml("".join(body))

    def summary(self):
        tab, t, palette = self.tab, self.t, self.owner.theme
        if not tab.report:
            self.results.setPlainText(tab.error or t("Идёт проверка…", "Checking…"))
            return
        score, rows = tab.report["score"], tab.report["text"]
        note = self.owner.verdict(tab)
        if score["value"] is not None and not score["incomplete"]:
            note = t("Вычеты  ", "Deductions  ") + self.owner.number(score["loss"])
        title = self.owner.profile.currentText + "    ·    " + note
        body = [heading_html(self.results, title)]
        if rows:
            body.append('<table cellspacing="0" cellpadding="2" width="98%" style="margin-top:7px">')
            for item in rows[:4]:
                points = item["points"]
                cost = "−" + self.owner.number(points) if points else item["status"]
                ink = palette["soft" if not points else "amber" if item["status"] == "WARN" else "red"]
                body.append('<tr><td width="38" style="color:%s"><b>%s</b></td><td>%s</td></tr>' %
                            (ink, html(cost), html(item["label"])))
            body.append("</table>")
            if len(rows) > 4:
                body.append('<p style="margin-top:7px;color:%s">%s %s</p>' %
                            (palette["soft"], t("Ещё замечаний", "More findings"), len(rows)-4))
        elif not tab.report["notice"]:
            body.append("<p>" + t("Замечаний нет.", "No findings.") + "</p>")
        self.results.setHtml("".join(body))


class Glyphs(Pane):
    def __init__(self, owner):
        super().__init__(owner)
        t = self.t
        self.group = combo(t("Группа глифов", "Glyph group"))
        self.group.setMinimumWidth(150)
        self.group.connect("activated(int)", self.filter)
        self.search = field(t("Знак, имя, U+0410 или GID 12", "Character, name, U+0041 or GID 12"))
        self.search.connect("textChanged(QString)", self.filter)
        self.range = label()
        self.prev = button(lambda: self.move(-1), False, "‹", t("Назад", "Previous page"))
        self.next = button(lambda: self.move(1), False, "›", t("Дальше", "Next page"))
        self.prev.setFixedWidth(30)
        self.next.setFixedWidth(30)
        row(self.layout, self.group, (self.search, 1), self.range, self.prev, self.next)
        self.grid = G.QListWidget()
        self.grid.setViewMode(G.QListWidget.IconMode)
        self.grid.setMovement(G.QListWidget.Static)
        self.grid.setResizeMode(G.QListWidget.Adjust)
        self.grid.setUniformItemSizes(True)
        self.grid.setHorizontalScrollBarPolicy(C.Qt.ScrollBarAlwaysOff)
        self.grid.setVerticalScrollBarPolicy(C.Qt.ScrollBarAlwaysOff)
        self.grid.setWrapping(True)
        self.grid.setSpacing(0)
        self.grid.setMinimumWidth(210)
        self.grid.setAccessibleName(t("Глифы", "Glyphs"))
        self.grid.connect("currentRowChanged(int)", self.pick)
        right, layout = page()
        right.setMinimumWidth(225)
        self.name = flexible(label("", True))
        layout.addWidget(self.name)
        self.image = canvas(65)
        layout.addWidget(self.image, 3)
        self.metrics = flexible(label())
        layout.addWidget(self.metrics)
        self.variants = combo(t("Перейти к варианту", "Go to alternate"))
        self.variants.setMinimumWidth(1)
        self.variants.setSizePolicy(G.QSizePolicy.Ignored, G.QSizePolicy.Fixed)
        self.variants.connect("activated(int)", self.alternate)
        layout.addWidget(self.variants)
        self.input = field(t("Контекст, | обозначает глиф", "Context, | marks the glyph"))
        self.input.setToolTip(t("Введите текст вокруг |. На его месте будет выбранный глиф.", "Type around | to see the selected glyph in context."))
        self.input.connect("textChanged(QString)", self.changed)
        self.missing = label()
        row(layout, (self.input, 1), self.missing)
        self.sample = canvas(52)
        layout.addWidget(self.sample, 2)
        self.split = split(self.layout, self.grid, right, (570, 285))
        self.rows = []
        self.sections = [""]

    def selection(self, theme):
        # A QIcon contains the actual outline ink. A conventional selection
        # would change the label colour but leave dark paths on a dark tile.
        self.grid.setStyleSheet(
            "QListView::item {border:1px solid transparent; border-radius:2px;}"
            "QListView::item:selected {background:%s; color:%s; border-color:%s;}" %
            (theme["selection"], theme["ink"], theme["link"]))

    def open(self):
        self.run = None
        self.rows = []
        self.grid.clear()
        self.clear()
        self.geometry = None
        edit(self.search, self.opts.get("query", ""))
        edit(self.input, self.opts.get("proof", ""))
        self.resize()

    def clear(self):
        self.owner.discard("proof", "alternates")
        self.run = None
        for widget in (self.name, self.image, self.metrics, self.sample, self.missing):
            widget.clear()
        self.variants.setEnabled(False)
        populate(self.variants, [self.t("Нет вариантов", "No alternates")])
        self.alts = []
        self.current = None

    def resize(self):
        super().resize()
        viewport = self.grid.viewport()
        w, h = max(120, viewport.width-10), max(64, viewport.height-8)
        cols, rows = max(1, min(20, w//80)), max(1, min(5, h//76))
        cell = (cols, rows, w//cols, min(130, h//rows))
        if self.geometry != cell:
            self.geometry = cell
            self.limit = cols * rows
            self.grid.setGridSize(C.QSize(cell[2], cell[3]))
            self.grid.setIconSize(C.QSize(cell[2]-16, cell[3]-27))
            self.fetch(self.opts.get("gid"))
        self.paint_glyph()

    def filter(self, *_):
        self.opts.update(group=self.sections[max(0, self.group.currentIndex)], query=self.search.text, offset=0)
        self.opts.pop("gid", None)
        self.fetch()

    def move(self, step):
        self.opts["offset"] = max(0, self.opts.get("offset", 0) + step * self.limit)
        self.opts.pop("gid", None)
        self.fetch()

    def fetch(self, target=None):
        self.owner.request("glyphs", self.accept, query=self.search.text, section=self.opts.get("group", ""),
                           limit=self.limit, offset=self.opts.get("offset", 0), target=target)

    def accept(self, data):
        self.sections = [""] + [s[0] for s in data["sections"]]
        names = [self.t("Все глифы", "All glyphs")] + ["PUA" if k == "pua" else name for k, name in data["sections"]]
        populate(self.group, names, self.sections.index(self.opts.get("group", "")))
        self.clear()
        self.rows = data["rows"]
        edit(self.input, self.opts.get("proof", data["context"]))
        start, total = data["start"], data["total"]
        self.opts["offset"] = start
        end = start + len(self.rows)
        self.prev.setEnabled(start > 0)
        self.next.setEnabled(end < total)
        counter = ("%s–%s / %s" % (start+1, end, total)) if total else self.t("Ничего не найдено", "No matches")
        self.range.setText(counter + ("  ·  cmap…" if data["incomplete"] else ""))
        self.grid.blockSignals(True)
        self.grid.clear()
        self.grid.setUpdatesEnabled(False)
        selected = 0
        try:
            for index, g in enumerate(self.rows):
                icon = draw.glyph(self.grid, g["outline"], self.geometry[2]-16, self.geometry[3]-27, data)
                name = g["name"]
                text = name if len(name) <= 9 else name[:8] + "…"
                item = G.QListWidgetItem(G.QIcon(icon), text)
                item.setToolTip(escape(name + "   ·   GID " + str(g["gid"]) + "\n" + (g["codes"] or g["reason"])))
                item.setTextAlignment(int(C.Qt.AlignCenter))
                self.grid.addItem(item)
                if g["gid"] == self.opts.get("gid"):
                    selected = index
        finally:
            self.grid.setUpdatesEnabled(True)
            self.grid.blockSignals(False)
        if self.rows:
            self.grid.setCurrentRow(selected)

    def pick(self, index):
        if not 0 <= index < len(self.rows):
            return
        self.clear()
        g = self.current = self.rows[index]
        self.opts["gid"] = g["gid"]
        self.name.setText(g["name"] + "   ·   GID " + str(g["gid"]))
        self.name.setToolTip(escape(self.name.text))
        codes = g["codes"] or self.t("Без Unicode", "Unencoded")
        width = self.t("Ширина  ", "Width  ") + str(g["advanceWidth"] if g["advanceWidth"] is not None else "—")
        self.metrics.setText(codes + "   ·   " + width)
        self.metrics.setToolTip(escape(self.metrics.text))
        self.image_size = None
        self.paint_glyph()
        self.owner.request("alternates", self.choices, gid=g["gid"])
        self.changed(self.input.text)

    def paint_glyph(self):
        if not self.current:
            return
        size = self.image.width, self.image.height
        if size == self.image_size or min(size) < 16:
            return
        self.image_size = size
        if self.current["outline"]:
            self.image.setPixmap(draw.glyph(self.image, self.current["outline"], *size))
        else:
            self.image.setText(self.current["reason"])

    def choices(self, data):
        self.alts = data["rows"]
        if self.alts:
            self.variants.setEnabled(True)
            labels = [self.t("Варианты", "Alternates") + "   ·   " + str(len(self.alts))]
            for g in self.alts:
                tag = g.get("feature") or ""
                source = "GSUB" if g["source"] == "GSUB" else self.t("по имени", "by name")
                labels.append("   ·   ".join(filter(None, (g["name"], tag, source))))
            populate(self.variants, labels)

    def alternate(self, index):
        if 0 < index <= len(self.alts):
            gid = self.alts[index-1]["gid"]
            self.opts.update(gid=gid, group="", query="")
            edit(self.search, "")
            self.fetch(gid)

    def changed(self, text):
        if self.current:
            self.opts["proof"] = text
            self.proof(self.sample, text=text, gid=self.current["gid"])


def rank_characters(records):
    """Group only complete one-character gains, across all matching orthographies."""
    grouped = {}
    for r in records:
        gap = r.get("lastGap")
        if not gap:
            continue
        cp = gap["cp"]
        if cp not in grouped:
            grouped[cp] = dict(id=gap["code"], cp=cp, character=gap["character"],
                               name=unicode_name(chr(cp), "").lower() if unicode_name else "",
                               new={}, extra=[])
        item = grouped[cp]
        if gap["newLanguage"]:
            item["new"].setdefault(r["language"], []).append(r)
        else:
            item["extra"].append(r)
    return sorted(grouped.values(), key=lambda item: (-len(item["new"]), item["cp"]))


class Directory(Pane):
    GAINS = 4

    @property
    def ranking(self):
        return not self.features and self.filters.currentIndex == self.GAINS

    def __init__(self, owner, features):
        super().__init__(owner)
        self.features = features
        self.key = "features" if features else "languages"
        t = self.t
        self.current = self.data = None
        self.stats = flexible(label())
        if features:
            self.names = t(["В шрифте", "Подсказки", "Каталог"], ["In this font", "Suggestions", "Registry"])
            self.filters = self.mode = tabs(self.names, self.reload)
            self.mode.setTabToolTip(1, t("Возможные функции по именам глифов. Шрифт не изменится.",
                                         "Possible features based on glyph names. No edits to the font."))
            row(self.layout, (self.filters, 1))
            orders = t(["По тегу", "По группе", "По названию"], ["Tag", "Group", "Name"])
        else:
            self.names = t(["Все", "Полностью", "Частично", "Нет", "Что добавить"],
                           ["All", "Complete", "Partial", "None", "What to add"])
            self.filters = tabs(self.names, self.filter)
            self.filters.setTabToolTip(self.GAINS, t("Какие знаки дадут полную поддержку наибольшего числа языков",
                                                     "Which characters complete the most languages"))
            self.mode = combo(t("Какие знаки проверять", "Characters to check"),
                              t(["Основные знаки", "Расширенный набор"], ["Core characters", "Extended set"]))
            self.mode.connect("activated(int)", self.reload)
            row(self.layout, (self.filters, 1))
            orders = t(["По поддержке", "Меньше пропусков", "По алфавиту", "По проценту"],
                       ["By support", "Fewest missing", "Alphabetical", "By percentage"])
        self.filters.setAccessibleName(t("Функции OpenType", "OpenType features") if features else
                                       t("Поддержка языков", "Language support"))
        self.group = combo(t("Группа", "Group") if features else t("Письменность", "Script"))
        self.group.setMinimumWidth(155)
        self.group.setMaximumWidth(212)
        self.group.connect("activated(int)", self.filter)
        self.order = combo(t("Сортировка", "Sort"), orders)
        self.order.connect("activated(int)", self.filter)
        self.search = field(t("Тег или название", "Tag or name") if features else t("Язык или письменность", "Language or script"))
        self.search.connect("textChanged(QString)", self.filter)
        row(self.layout, (self.search, 1), self.group, self.order)
        self.copy = button(self.copy_codes, title=t("Скопировать коды", "Copy codes"),
                           hint=t("Скопировать коды Unicode недостающих знаков", "Copy missing Unicode codes"))
        self.copy.setVisible(not features)
        self.copy.setEnabled(False)
        self.effect = flexible(label())
        self.effect.setVisible(features)
        self.effect.setAlignment(C.Qt.AlignRight | C.Qt.AlignVCenter)
        if features:
            row(self.layout, (self.stats, 1), (self.effect, 1))
        else:
            row(self.layout, self.mode, (self.stats, 1), self.copy)
        self.tree = tree("OpenType" if features else t("Языки", "Languages"), [62, 100] if features else [68, 78])
        self.tree.setHeaderHidden(False)
        self.tree.header().setSectionsClickable(False)
        self.tree.connect("currentItemChanged(QTreeWidgetItem*,QTreeWidgetItem*)", self.pick)
        right, layout = page()
        self.detail = browser()
        layout.addWidget(self.detail, 3)
        self.input = field(t("Пробный набор", "Type to preview"))
        self.input.connect("textChanged(QString)", self.changed)
        self.toggle = G.QCheckBox()
        self.toggle.connect("toggled(bool)", lambda *_: self.changed(self.input.text))
        self.missing = label()
        row(layout, (self.input, 1), self.toggle, self.missing)
        self.sample = canvas(64)
        layout.addWidget(self.sample, 1)
        self.split = split(self.layout, self.tree, right, (423, 417))
        self.clear_selection()

    @property
    def opts(self):
        return self.tab.options.setdefault(self.key, {})

    def open(self):
        select(self.mode, self.opts.get("mode", 0))
        if not self.features:
            select(self.filters, self.opts.get("filter", 0))
        select(self.order, self.opts.get("order", 0))
        edit(self.search, self.opts.get("query", ""))
        self.reload()

    def clear_selection(self):
        self.owner.discard("proof", "repertoire")
        self.run = self.current = None
        self.codes = ""
        self.copy.setEnabled(False)
        self.copy.setText(self.t("Скопировать коды", "Copy codes"))
        for item in (self.sample, self.missing, self.detail, self.effect):
            item.clear()
        edit(self.input, "")
        self.preview_controls(False)

    def preview_controls(self, active):
        for item in (self.input, self.missing, self.sample):
            item.setVisible(active)
        self.toggle.setVisible(active and self.features)

    def reload(self, *_):
        self.clear_selection()
        if self.ranking and self.mode.currentIndex != self.opts.get("mode", 0):
            self.opts.pop("character", None)
        self.opts["mode"] = self.mode.currentIndex
        self.data = None
        self.rows = []
        self.tree.clear()
        self.stats.clear()
        if self.features:
            self.owner.request("features", self.accept, catalog=self.mode.currentIndex == 2)
        else:
            self.coverage = "strict" if self.mode.currentIndex else "relaxed"
            self.owner.request("languages", self.accept, mode=self.coverage)

    def numbers(self, counts):
        for i, count in enumerate(counts):
            self.filters.setTabText(i, self.names[i] + "  " + str(count))

    def accept(self, data):
        self.data = data
        t = self.t
        if self.features:
            self.numbers([data["presentCount"], len(data["hints"]), data["registryCount"]])
            self.records = data["hints"] if self.mode.currentIndex == 1 else data["rows"]
            groups = [(key, name) for key, name in data["groups"] if any(r["group"] == key for r in self.records)]
            title = t("Все группы", "All groups")
            middle = t("Основа", "Input") if self.mode.currentIndex == 1 else t("Таблица", "Table")
            self.tree.setHeaderLabels([t("Тег", "Tag"), middle, t("Функция", "Feature")])
        else:
            self.records = data["rows"]
            groups = sorted({r["script"]: r["writing"] for r in self.records}.items(), key=lambda item: item[1])
            title = t("Все письменности", "All scripts") + "  " + str(len(groups))
        self.groups = dict(groups)
        self.keys = [""] + list(self.groups)
        group = self.opts.get("group", "")
        populate(self.group, [title, *self.groups.values()], self.keys.index(group) if group in self.keys else 0)
        self.filter()

    def filter(self, *_):
        if not self.data:
            return
        self.clear_selection()
        group = self.keys[self.group.currentIndex]
        order = self.order.currentIndex
        reset = order != self.opts.get("order", 0) or (not self.features and
                self.filters.currentIndex != self.opts.get("filter", 0))
        if self.ranking and (group != self.opts.get("group", "") or self.search.text != self.opts.get("query", "")):
            reset = True
        self.opts.update(group=group, order=order, query=self.search.text, filter=self.filters.currentIndex)
        query = self.search.text.strip().casefold()
        if self.features:
            columns, note = self.feature_list(query, group, order)
        else:
            columns, note = self.language_list(query, group, order)
        self.stats.setText(note)
        self.stats.setToolTip(note)
        key = "tag" if self.features else "id"
        selected = self.opts.get("character" if self.ranking else "selected")
        idx = next((i for i, r in enumerate(self.rows) if r[key] == selected), 0)
        fill(self.tree, columns, 0 if reset else idx)
        if self.rows:
            self.tree.scrollToItem(self.tree.currentItem())
        if not self.rows:
            t = self.t
            message = t("Нет совпадений. Измените поиск или фильтр.", "No matches. Change your search or filters.")
            if self.features and not self.records and self.mode.currentIndex == 1:
                message = (t("Неполные данные OpenType. Подсказки недоступны.", "Incomplete OpenType data. Suggestions unavailable.")
                           if self.data["incomplete"] else
                           t("По именам глифов нет подходящих подсказок. При экспорте имена могли быть удалены. "
                             "Проверьте доступные функции в панели Features в FontLab.",
                             "No suggestions from glyph names. Names may be stripped on export. Check the Features panel in FontLab."))
            elif not self.features and self.data["status"] != "ready":
                message = note
            elif self.ranking:
                message = t("Ни одному языку в этой выборке не хватает ровно одного знака. "
                            "Попробуйте другую письменность или посмотрите список «Частично».",
                            "No language in this selection is missing exactly one character. "
                            "Try another script or see Partial.")
            self.detail.setPlainText(message)

    def language_list(self, query, group, order):
        t = self.t
        records = [r for r in self.records if (not group or group == r["script"])
                   and query in " ".join(r[k] for k in ("name", "title", "id", "writing", "scriptName")).casefold()]
        statuses = ("SUPPORTED", "PARTIAL", "UNSUPPORTED")
        buckets = [records] + [[r for r in records if r["status"] == s] for s in statuses]
        self.numbers([len(items) for items in buckets])
        self.order.setVisible(not self.ranking)
        if self.ranking:
            self.tree.setHeaderLabels(t(["Языков", "Знак", "Unicode  ·  Название"], ["Languages", "Character", "Unicode  ·  Name"]))
            self.rows = rank_characters(records)
            columns = [["+" + str(len(r["new"])), r["character"], r["id"] + ("  ·  " + r["name"] if r["name"] else "")]
                       for r in self.rows]
            note = t("Один знак до полной поддержки", "One character away from full coverage")
            if self.data["status"] != "ready":
                note = t("Для оценки нужна полная таблица cmap", "A complete cmap is required")
            return columns, note
        self.tree.setHeaderLabels(t(["Есть", "Не хватает", "Язык  ·  Письменность"], ["Present", "Missing", "Language  ·  Script"]))
        self.rows = buckets[self.filters.currentIndex]

        def rank(r):
            gap = r["total"] - r["hits"]
            name = r["title"].casefold()
            if order == 1:
                return gap, name
            if order == 2:
                return (name,)
            if order == 3:
                return -r["hits"]/r["total"], name
            return (not any(query == r[k].casefold() for k in ("title", "language", "name", "id")),
                    statuses.index(r["status"]), gap, name)

        self.rows.sort(key=rank)
        columns = [[str(r["hits"]) + "/" + str(r["total"]), str(r["total"]-r["hits"]) if r["total"] != r["hits"] else "—",
                    r["title"] + "  ·  " + r["writing"]] for r in self.rows]
        note = (t("Основные знаки, дополнительные символы и диакритика", "Core characters, extra symbols and diacritics")
                if self.mode.currentIndex else t("Только обязательные знаки языка, как в сводке", "Required characters only, as in the summary"))
        if self.data["status"] != "ready":
            note = t("Для оценки нужна полная таблица cmap", "A complete cmap is required")
        return columns, note

    def feature_list(self, query, group, order):
        t = self.t
        self.rows = [r for r in self.records if (not group or group == r["group"]) and query in
                     " ".join((r["label"], r["title"], r["name"], r["tables"], self.groups[r["group"]], *r["evidence"])).casefold()]
        if order == 1:
            self.rows.sort(key=lambda r: (self.keys.index(r["group"]), r["tag"]))
        elif order == 2:
            self.rows.sort(key=lambda r: r["title"].casefold())
        else:
            self.rows.sort(key=lambda r: (r["tag"].casefold() != query, r["tag"]))
        mode = self.mode.currentIndex
        columns = [[r["label"], (r["evidence"][0].split(" → ")[0] if mode == 1 else
                    r["tables"] or ("?" if r.get("presence") == "unknown" else t("Нет", "Absent"))),
                    r["name"] or r["title"] or t("Авторский тег", "Custom tag")] for r in self.rows]
        note = [t("Проверка на образце  ·  выключено → включено", "Sample comparison  ·  off → on"),
                t("По именам глифов  ·  шрифт не изменится", "From glyph names  ·  read only"),
                t("Зарегистрированные функции OpenType", "Registered OpenType features")][mode]
        if self.data["incomplete"]:
            note = t("Данные OpenType неполные", "Incomplete OpenType data")
        return columns, note

    def pick(self, *_):
        if not self.tree.currentItem():
            return
        i = self.tree.indexOfTopLevelItem(self.tree.currentItem())
        if not 0 <= i < len(self.rows):
            return
        self.clear_selection()
        r = self.current = self.rows[i]
        if self.ranking:
            self.opts["character"] = r["id"]
            self.character(r)
            return
        self.opts["selected"] = r["tag" if self.features else "id"]
        if self.features:
            self.feature(r)
        else:
            self.owner.request("repertoire", self.language, mode=self.coverage, id=r["id"])

    def feature(self, r):
        t = self.t
        title = r["name"] or r["title"] or t("Авторский тег", "Custom tag")
        types = []
        if "GSUB" in r["tables"]:
            types.append(t("GSUB · Подстановка", "GSUB · Substitution"))
        if "GPOS" in r["tables"]:
            types.append(t("GPOS · Позиционирование", "GPOS · Positioning"))
        state = "   /   ".join(types) or (t("Наличие неизвестно", "Presence unknown") if r.get("presence") == "unknown"
                                         else t("Нет в файле", "Absent from this file"))
        sections = [("", state + "   ·   " + self.groups[r["group"]]), ("", r["description"])]
        if r["evidence"]:
            sections.extend([
                (t("Возможные подстановки по именам", "Possible substitutions based on names"), "\n".join(r["evidence"])),
                ("FontLab 9", t("В панели Features нажмите «+» и проверьте, предлагает ли FontLab создать %s. "
                                "Проверьте правила, выполните Compile Features и повторите экспорт.",
                                "In the Features panel, click + and check whether FontLab offers to generate %s. "
                                "Review the rules, compile the features and export again.") % r["tag"])])
        elif r["tag"] == "kern":
            sections.append(("FontLab 9", t("Проверьте кернинг пар и классов, а также экспорт кернинга в GPOS в выбранном профиле.",
                                           "Check pair and class kerning and GPOS kerning in the selected export profile.")))
        elif r["tag"] in ("mark", "mkmk"):
            sections.append(("FontLab 9", t("Проверьте якоря для диакритики и генерацию mark и mkmk в профиле экспорта.",
                                           "Check mark anchors and mark and mkmk generation in the export profile.")))
        if r["note"] and r["note"] != title:
            sections.append(("", r["note"]))
        article(self.detail, r["label"] + "   ·   " + title, sections)
        if r["tables"]:
            self.toggle.setText(r["label"])
            self.toggle.setToolTip(t("Применить функцию к образцу", "Apply the feature to the sample"))
            self.toggle.blockSignals(True)
            self.toggle.setChecked(self.opts.get("enabled", {}).get(r["tag"], True))
            self.toggle.blockSignals(False)
            self.apply(self.opts.get("samples", {}).get(r["tag"], r["examples"] or "AV fi 123"))

    def character(self, r):
        t = self.t
        self.codes = r["id"]
        self.copy.setText(t("Скопировать код", "Copy code"))
        self.copy.setEnabled(True)
        by_script = {}
        for entries in r["new"].values():
            for entry in entries:
                by_script.setdefault(entry["writing"], []).append(entry["title"])
        extra = [x["title"] + "  ·  " + x["writing"] for x in r["extra"]]
        title = r["id"] + "    ·    " + t("Новых языков", "New languages") + "  +" + str(len(r["new"]))
        sections = [("", r["name"])]
        for writing, names in sorted(by_script.items()):
            sections.append((t("Полная поддержка", "Full coverage") + "  ·  " + writing,
                             ", ".join(sorted(names, key=str.casefold))))
        sections.extend([
            (t("Уже поддерживаются в другой письменности", "Already covered in another script"),
             "\n".join(sorted(extra, key=str.casefold))),
            ("", t("Назначьте глифу этот код Unicode в FontLab и повторите проверку.",
                   "Assign this Unicode code to a glyph in FontLab and check again."))])
        article(self.detail, title, sections, symbol=r["character"])

    def language(self, data):
        r, t = self.current, self.t
        if not r:
            return
        self.codes = " ".join(data["missingCodes"])
        self.copy.setEnabled(bool(self.codes))
        state = {"SUPPORTED": t("Полностью", "Complete"),
                 "PARTIAL": t("Частично", "Partial"),
                 "UNSUPPORTED": t("Нет знаков", "No characters")}[r["status"]]
        percent = ("%.1f" % (100*r["hits"]/r["total"])).rstrip("0").rstrip(".").replace(".", t(",", "."))
        sections = [("", state + "   ·   " + percent + "%   ·   " + r["writing"] + "   ·   " + r["id"])]
        if self.codes:
            gaps = data["missing"]
            if len(gaps) <= 3 and unicode_name:
                details = []
                for entry, code in zip(gaps, data["missingCodes"]):
                    name = unicode_name(chr(int(code[2:], 16)), "")
                    details.append(entry + ("   ·   " + name.lower() if name else ""))
                absent = "\n".join(details)
            else:
                absent = "  ".join(gaps)
            sections.append((t("Не хватает", "Missing") + "  ·  " + str(len(gaps)), absent))
        sections.extend([(t("Есть в шрифте", "Present in the font") + "  ·  " + str(r["hits"]), data["presentChars"]),
                         ("", t("Проверяем знаки по Unicode. Набор и положение диакритики проверьте на образце.",
                                "Coverage uses Unicode mappings. Check shaping and mark placement in the sample."))])
        article(self.detail, r["title"] + "   ·   " + str(r["hits"]) + " / " + str(r["total"]), sections)
        self.apply(self.opts.get("samples", {}).get(r["id"], data["sample"]))

    def copy_codes(self):
        if self.codes:
            G.QApplication.clipboard().setText(self.codes)
            self.copy.setText(self.t("Скопировано", "Copied"))

    def apply(self, text):
        self.preview_controls(True)
        edit(self.input, text)
        self.show(text)

    def changed(self, *_):
        if self.current:
            key = self.opts["selected"]
            self.opts.setdefault("samples", {})[key] = self.input.text
            if self.features:
                self.opts.setdefault("enabled", {})[key] = self.toggle.isChecked()
            self.show(self.input.text)

    def show(self, text):
        r = self.current
        settings = (dict(tag=r["tag"], enabled=self.toggle.isChecked())
                    if self.features else dict(language=r["language"]))
        self.effect.clear()
        self.proof(self.sample, text=text, **settings)

    def received(self, data):
        super().received(data)
        comparison = data.get("comparison")
        if not comparison:
            return
        t = self.t
        result = {"same": t("На этом тексте без изменений", "No change in this sample"),
                  "position": t("Меняются интервалы или положение", "Spacing or position changes"),
                  "substitution": t("Подстановка глифов", "Glyph substitution")}[comparison["effect"]]
        if comparison["off"] != comparison["on"]:
            result += "   ·   %d → %d" % (comparison["off"], comparison["on"])
        self.effect.setText(result)
        self.effect.setToolTip(result)

class Quality(Pane):
    sections = ("text", "release", "checks", "catalog", "about")

    def __init__(self, owner):
        super().__init__(owner)
        t = self.t
        self.tabs = combo(t("Что показать", "View"),
                          t(["Замечания", "К выпуску", "Все проверки", "Каталог проверок", "О профиле и балле"],
                            ["Findings", "Release", "All checks", "Check catalog", "Profile and score"]))
        self.tabs.connect("currentIndexChanged(int)", self.section_changed)
        self.mode = combo(t("Статус проверки", "Status"), [t("Статус", "Status"), "FAIL", "WARN", "INFO", "ERROR", "FATAL", "PASS", "SKIP"])
        self.mode.connect("activated(int)", self.filter)
        self.search = field(t("Поиск по названию, ID или статусу", "Search by name, ID or status"))
        self.search.connect("textChanged(QString)", self.filter)
        self.explain = button(lambda: self.tabs.setCurrentIndex(4), True, t("О профиле и балле", "Profile and score"))
        row(self.layout, self.tabs, self.mode, (self.search, 1), self.explain)
        self.stats = flexible(label())
        self.layout.addWidget(self.stats)
        self.tree = tree(t("Проверки", "Checks"), [42, 67])
        self.tree.connect("currentItemChanged(QTreeWidgetItem*,QTreeWidgetItem*)", self.pick)
        self.detail = browser()
        self.split = split(self.layout, self.tree, self.detail)
        self.visible = []
        self.selected = None
        self.section = "catalog"

    def open(self):
        tab = self.tab
        index = self.opts.get("section", 0) if tab.report else 3
        self.tabs.setVisible(bool(tab.report))
        select(self.tabs, index)
        self.read(index)

    def section_changed(self, index):
        if index < 0:
            return
        self.opts["section"] = index
        self.read(index)

    def read(self, index):
        self.selected = None
        self.section = self.sections[index]
        self.tree.clear()
        self.detail.clear()
        self.stats.clear()
        about = self.section == "about"
        self.tree.setVisible(not about)
        self.explain.setVisible(bool(self.tab.report) and not about)
        self.mode.setVisible(self.section not in ("catalog", "about"))
        self.search.setVisible(not about)
        if about:
            self.about()
            return
        edit(self.search, self.opts.get(self.section + "_search", ""))
        select(self.mode, self.opts.get(self.section + "_status", 0))
        if self.section in self.tab.cache:
            self.filter()
        elif self.owner.profiles:
            self.owner.send("list", section=self.section)

    def about(self):
        t = self.t
        self.stats.setText(self.owner.profile.currentText)
        blocks = [(t("О профиле", "About this profile"), self.owner.profile.toolTip),
                  (t("Как получился балл", "How the score works"),
                   t("Начинаем со 100. За каждую причину учитываем один наибольший вычет. "
                     "FAIL снимает 6, 4 или 2 балла, WARN — 1 или 0,5. Для ISO 15008 применяются 20 и 10 баллов. "
                     "Требования к выпуску и сообщения INFO, PASS и SKIP не уменьшают балл.",
                     "Start at 100. Only the largest deduction for each cause counts. "
                     "FAIL costs 6, 4 or 2 points, WARN costs 1 or 0.5. ISO 15008 uses 20 and 10 points. "
                     "Release requirements, INFO, PASS and SKIP do not reduce the score.")),
                  ("≤", t("Проверка неполная. Число показывает верхнюю границу оценки.",
                          "The check is incomplete. The number is an upper bound."))]
        if self.tab.members:
            blocks.insert(0, (t("Состав набора", "Files in this set"), self.owner.member_names(self.tab)))
        article(self.detail, self.owner.method.text, blocks)

    def filter(self, *_):
        self.selected = None
        self.detail.clear()
        self.visible = []
        self.opts[self.section + "_search"] = self.search.text
        self.opts[self.section + "_status"] = self.mode.currentIndex
        query = self.search.text.casefold().strip()
        items = self.tab.cache.get(self.section, [])
        rows = []
        for i, item in enumerate(items):
            status = item.get("status", "")
            if self.mode.currentIndex > 0 and self.mode.currentText != status:
                continue
            if query not in " ".join((status, item["label"], item["id"], item.get("group", ""))).casefold():
                continue
            self.visible.append(i)
            points = item.get("points", 0)
            rows.append(["−" + self.owner.number(points) if points else "", status, item["label"]])
        self.tree.setColumnHidden(0, self.section != "text")
        self.tree.setColumnHidden(1, self.section == "catalog")
        prev = self.opts.get(self.section + "_pick")
        fill(self.tree, rows, self.visible.index(prev) if prev in self.visible else 0)
        t = self.t
        count = str(len(rows)) + (" / " + str(len(items)) if query or self.mode.currentIndex else "")
        if self.section == "catalog":
            note = t("Правила всех профилей", "Rules across all profiles") + "   ·   " + count
        elif self.section == "release":
            note = t("Требования к выпуску без вычета баллов", "Release requirements without deductions") + "   ·   " + count
        elif self.tab.report:
            score = self.tab.report["score"]
            note = "    ".join("%s  %s" % (key, n) for key, n in score["counts"].items() if n)
            if self.section == "text" and score["value"] is not None:
                note = t("Вычеты  ", "Deductions  ") + self.owner.number(score["loss"]) + "     ·     " + note
        else:
            note = ""
        self.stats.setText(note)
        self.stats.setToolTip(escape(note))
        if not rows:
            self.detail.setPlainText(t("Нет совпадений.", "No matches.") if query or self.mode.currentIndex else
                                     (self.tab.report or {}).get("notice") or t("Замечаний нет.", "No findings."))

    def pick(self, *_):
        if not self.visible or not self.tree.currentItem():
            return
        index = self.tree.indexOfTopLevelItem(self.tree.currentItem())
        if not 0 <= index < len(self.visible):
            return
        i = self.visible[index]
        self.opts[self.section + "_pick"] = i
        self.selected = self.section, i
        self.detail.clear()
        self.owner.send("detail", section=self.section, index=i)

    def receive(self, event):
        if event["type"] == "list" and self.section == event["section"]:
            self.filter()
        elif event["type"] == "detail" and self.selected == (event["section"], event["index"]):
            title, _, rest = event["text"].partition("\n")
            article(self.detail, title, [("", rest)])
