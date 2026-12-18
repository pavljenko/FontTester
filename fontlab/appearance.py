"""FontLab typography and palette roles. Use Qt logical sizes throughout."""
from PythonQt import QtCore as C, QtGui as G


def mix(background, foreground, ratio):
    def channel(key):
        a, b = getattr(background, key)(), getattr(foreground, key)()
        return round(a + (b-a)*ratio)
    return G.QColor(channel("red"), channel("green"), channel("blue")).name()


def colors(widget):
    palette = widget.palette
    bg, fg = palette.color(G.QPalette.Window), palette.color(G.QPalette.WindowText)
    field, ink = palette.color(G.QPalette.Base), palette.color(G.QPalette.Text)
    link = palette.color(G.QPalette.Link)
    dark = bg.lightness() < fg.lightness()
    return dict(window=bg.name(), text=fg.name(), soft=mix(bg, fg, .76), faint=mix(bg, fg, .16),
                panel=mix(bg, fg, .061 if dark else .047),
                accent=mix(link, fg, .38 if dark else .18), link=link.name(),
                red="#ff9b96" if dark else "#a01c21", amber="#f7c76d" if dark else "#835003",
                field=field.name(), ink=ink.name(), selection=mix(field, link, .32 if dark else .15),
                context=mix(field, ink, .68))


def font(widget, extra=0, bold=False):
    item = widget.font
    base = G.QApplication.font()
    if base.pointSize() > 0:
        item.setPointSize(max(10, base.pointSize()+extra))
    else:
        item.setPixelSize(max(11, base.pixelSize()+extra))
    item.setBold(bold)
    widget.setFont(item)
    return widget


def tone(widget, color):
    # Scope the rule to this control, leaving native descendants alone.
    widget.setStyleSheet("color:" + color + ";")


def inherit_palette(window):
    # FontLab's global stylesheet can leave polished children on the previous
    # palette when a dialog changes appearance. Only touch this dialog's tree.
    palette = G.QPalette(window.palette)
    if hasattr(G.QPalette, "PlaceholderText"):
        hint = mix(palette.color(G.QPalette.Base), palette.color(G.QPalette.Text), .68)
        palette.setColor(G.QPalette.PlaceholderText, G.QColor(hint))
    # PythonQt proxy subclasses do not pass isinstance(item, G.QWidget).
    for item in window.findChildren("QWidget"):
        item.setPalette(palette)


def navigation(bar, theme, small=False):
    # QTabBar calculates tabRect with the bar font, ignoring :selected's
    # font weight. Reserve the bold width in every state, including hover.
    font(bar, 0, True)
    bar.setElideMode(C.Qt.ElideNone)
    horizontal, vertical = (10, 4) if small else (13, 7)
    bar.setStyleSheet(
        "QTabBar::tab { background:transparent; color:%s; padding:%dpx %dpx;"
        " border-bottom:2px solid transparent; }"
        "QTabBar::tab:!selected { font-weight:normal; }"
        "QTabBar::tab:selected { color:%s; border-bottom-color:%s; }"
        "QTabBar::tab:hover { background:%s; }" %
        (theme["soft"], vertical, horizontal, theme["text"], theme["link"], theme["panel"]))


def action_icon(widget, key):
    """Small vector symbols built from lines, independent of symbol fonts."""
    pixmap = G.QPixmap(36, 36)
    pixmap.fill(C.Qt.transparent)
    painter = G.QPainter(pixmap)
    outlines = {
        "folder": [[(2, 14), (2, 4), (7, 4), (9, 6), (15, 6), (15, 8)],
                   [(2, 14), (4, 8), (17, 8), (15, 14), (2, 14)]],
        "export": [[(9, 2), (9, 11)], [(5, 7), (9, 11), (13, 7)],
                   [(2, 10), (2, 15), (16, 15), (16, 10)]],
        "again": [[(11, 6), (15, 6), (15, 2)]],
    }
    try:
        painter.setRenderHint(G.QPainter.Antialiasing)
        painter.scale(2, 2)
        pen = G.QPen(widget.palette.color(G.QPalette.ButtonText))
        pen.setWidthF(1.35)
        pen.setCapStyle(C.Qt.RoundCap)
        pen.setJoinStyle(C.Qt.RoundJoin)
        painter.setPen(pen)
        for points in outlines[key]:
            for a, b in zip(points, points[1:]):
                painter.drawLine(C.QPointF(*a), C.QPointF(*b))
        if key == "again":
            painter.drawArc(C.QRectF(3, 3, 12, 12), 34*16, 290*16)
    finally:
        painter.end()
    widget.setIcon(G.QIcon(pixmap))
    widget.setIconSize(C.QSize(16, 16))
