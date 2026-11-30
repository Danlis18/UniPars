"""PDF прикладу: титулка, звіт і вбудована позначка «Приклад оформлення · UniPars» на кожній сторінці.

Файл не покидає сервер: власник бачить сторінки картинками (render_page). Шрифт Tinos метрично сумісний з Times New Roman."""
from __future__ import annotations

import io
import logging
import re
import threading
from pathlib import Path

from fpdf import FPDF
from fpdf.fonts import FontFace

from app.repositories.store import Row

FONTS = Path(__file__).resolve().parents[1] / "assets" / "fonts"
logging.getLogger("fontTools").setLevel(logging.ERROR)  # інакше сотні рядків у журналі на кожен PDF
MARK = "Приклад оформлення · UniPars"
SIZE = 14
PT = 25.4 / 72
_pdfium = threading.Lock()  # PDFium не потокобезпечний


class _Doc(FPDF):
    def footer(self):
        # поверх тексту й рисунків, щоб позначку не закрила картинка
        self.set_text_color(15, 90, 70)
        self.set_font("body", "", 20)
        with self.local_context(fill_opacity=0.13):
            for y in (65, 135, 205, 275):
                for x in (18, 112):
                    with self.rotation(24, x, y):
                        self.text(x, y, MARK)
        self.set_font("body", "", 9)
        self.set_text_color(110)
        self.text(20, self.h - 9, MARK)
        self.set_text_color(0)


def _runs(text: str):
    for p in re.split(r"(\*\*[^*]+\*\*|__[^_]+__|\*[^*]+\*)", text):
        if p.startswith("**") and len(p) > 4:
            yield p[2:-2], "B"
        elif p.startswith("__") and len(p) > 4:
            yield p[2:-2], "U"
        elif p.startswith("*") and p.endswith("*") and len(p) > 2:
            yield p[1:-1], "I"
        elif p:
            yield p, ""


def _plain(text) -> str:
    return "".join(t for t, _ in _runs(str(text)))


def _para(pdf: FPDF, text, *, leading: float, align: str = "J", first: float = 0, indent: float = 0, after: float = 0,
          base: str = "", size: float = SIZE, lead_mark: str = "") -> None:
    with pdf.text_columns(text_align=align) as cols:
        with cols.paragraph(text_align=align, line_height=leading, first_line_indent=first, indent=indent, bottom_margin=after) as p:
            if lead_mark:
                pdf.set_font("body", base, size)
                p.write(lead_mark)
            for t, st in _runs(str(text)):
                pdf.set_font("body", "".join(sorted(set(base + st))), size)
                p.write(t)
    pdf.set_font("body", "", SIZE)
    pdf.set_x(pdf.l_margin)


def _heading(pdf: FPDF, text, style: str, leading: float) -> None:
    if pdf.get_y() > pdf.h - pdf.b_margin - 22:  # заголовок не лишаємо внизу сторінки
        pdf.add_page()
    pdf.ln(2)
    text = _plain(text)
    _para(pdf, text.upper() if style == "bold-caps" else text, leading=leading, after=1, align="C" if style == "bold-center" else "L",
          base="B" + {"bold-underline": "U", "bold-italic": "I"}.get(style, ""))


def _table(pdf: FPDF, rows: list, kind: str) -> None:
    rows = [[_plain(c) for c in r] for r in rows if isinstance(r, list) and r]
    if not rows:
        return
    n = max(map(len, rows))
    header = kind == "header" and len(rows) > 1
    pdf.set_font("body", "", 12)
    pdf.ln(1)
    with pdf.table(borders_layout="HORIZONTAL_LINES" if kind == "lines" else "ALL", first_row_as_headings=header,
                   headings_style=FontFace(emphasis="BOLD", fill_color=(235, 235, 235)), line_height=12 * PT * 1.25,
                   text_align="LEFT", padding=1) as t:
        for r in rows:
            row = t.row()
            for c in r + [""] * (n - len(r)):
                row.cell(c)
    pdf.ln(2)
    pdf.set_font("body", "", SIZE)


def _figure(pdf: FPDF, data: bytes | None) -> None:
    from PIL import Image

    if not data:
        return
    try:
        im = Image.open(io.BytesIO(data))
        im.load()
    except Exception:
        return  # пошкоджена картинка не має зривати весь звіт
    if im.mode not in ("RGB", "L"):
        rgba = im.convert("RGBA")
        im = Image.new("RGB", rgba.size, "white")
        im.paste(rgba, mask=rgba.split()[3])
    k = min(pdf.epw / im.width, 110 / im.height, 25.4 / 96)
    w, h = im.width * k, im.height * k
    if pdf.get_y() + h + 2 > pdf.h - pdf.b_margin:
        pdf.add_page()
    pdf.ln(2)
    pdf.image(im, x=pdf.l_margin + (pdf.epw - w) / 2, w=w, h=h)
    pdf.ln(2)


def _title_page(pdf: FPDF, tp: Row) -> None:
    pdf.add_page()
    for line in tp.get("top", []):
        _para(pdf, line, leading=1.5, align="C", base="B")
    pdf.set_y(max(pdf.get_y() + 10, 105))
    for i, line in enumerate(tp.get("center", [])):
        _para(pdf, line, leading=1.5, align="C", base="B" if i == 0 or re.fullmatch("«.*»", line) else "", size=16 if i == 0 else SIZE)
    pdf.set_y(max(pdf.get_y() + 10, 175))
    for line in tp.get("right", []):
        _para(pdf, line, leading=1.5, align="R")
    bottom = tp.get("bottom", [])
    pdf.set_y(max(pdf.get_y(), pdf.h - pdf.b_margin - 8 * len(bottom) - 2))
    for line in bottom:
        _para(pdf, line, leading=1.5, align="C", base="B")


def build_pdf(result: Row, style: Row, figures: list[bytes | None]) -> bytes:
    pdf = _Doc(format="A4")
    pdf.set_margins(20, 20, 20)
    pdf.set_auto_page_break(True, 20)
    for st, f in (("", "400-normal"), ("I", "400-italic"), ("B", "700-normal"), ("BI", "700-italic")):
        pdf.add_font("body", st, FONTS / f"Tinos-{f}.ttf")
    pdf.add_font("mono", "", FONTS / "Cousine-400-normal.ttf")
    pdf.add_font("fallback", "", FONTS / "DejaVuSans.ttf")  # → ≤ √ ✓ ├ та інші символи, яких немає в Tinos
    pdf.set_fallback_fonts(["fallback"], exact_match=False)
    pdf.set_title(MARK)
    pdf.set_font("body", "", SIZE)
    if result.get("title_page"):
        _title_page(pdf, result["title_page"])
    pdf.add_page()
    leading = style.get("leading", 1.5)
    para = style.get("paragraph", "indent")
    first = {"indent": 12.5, "small-indent": 8}.get(para, 0)
    if not result.get("title_page") and result.get("title"):
        _para(pdf, result["title"], leading=leading, align="C", base="B", after=2)
    for s in result["sections"]:
        if s.get("heading"):
            _heading(pdf, s["heading"], result.get("heading_style") or "bold", leading)
        for b in s.get("blocks") or []:
            kind = b.get("type")
            if kind == "paragraph":
                _para(pdf, b.get("text", ""), leading=leading, first=first, after=3 if para == "spaced" else 0.5)
            elif kind == "list":
                start = b.get("start") if isinstance(b.get("start"), int) else 1
                for i, item in enumerate(b.get("items") or []):
                    _para(pdf, item, leading=leading, align="L", indent=max(first, 8),
                          lead_mark=f"{start + i}. " if b.get("ordered") else style.get("bullet", "•") + " ")
                pdf.ln(1)
            elif kind == "code":
                pdf.set_font("mono", "", 10)
                pdf.set_fill_color(244, 244, 244)
                pdf.multi_cell(0, 10 * PT * 1.3, str(b.get("text", "")).expandtabs(4), fill=True, align="L", new_x="LMARGIN", new_y="NEXT")
                pdf.set_font("body", "", SIZE)
                pdf.ln(2)
            elif kind == "table":
                _table(pdf, b.get("rows") or [], style.get("table", "grid"))
            elif kind == "figure":
                n = b.get("n")
                _figure(pdf, figures[n - 1] if isinstance(n, int) and 1 <= n <= len(figures) else None)
    return bytes(pdf.output())


def page_count(data: bytes) -> int:
    from pypdf import PdfReader

    return len(PdfReader(io.BytesIO(data)).pages)


def render_page(data: bytes, n: int) -> bytes | None:
    import pypdfium2

    with _pdfium:
        doc = pypdfium2.PdfDocument(data)
        try:
            if not 1 <= n <= len(doc):
                return None
            im = doc[n - 1].render(scale=1.9).to_pil().copy()
        finally:
            doc.close()
    out = io.BytesIO()
    im.save(out, "WEBP", quality=84)
    return out.getvalue()
