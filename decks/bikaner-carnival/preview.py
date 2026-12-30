#!/usr/bin/env python3
"""Approximate PNG renderer for the deck — layout sanity check only.

Renders each slide of the .pptx to PNG using DejaVu fonts (Devanagari text is drawn as
a proportional grey bar because no Devanagari font is available offline). Also prints
per-shape overflow warnings where estimated text height exceeds the shape box.

Run: python3 decks/bikaner-carnival/preview.py [outdir]
"""
import os
import sys

from PIL import Image, ImageDraw, ImageFont
from pptx import Presentation
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.util import Emu

HERE = os.path.dirname(os.path.abspath(__file__))
PPTX = os.path.join(HERE, "Carnival-at-Bikaner-2027-Event-Plan.pptx")
OUT = sys.argv[1] if len(sys.argv) > 1 else "/tmp/deckpreview"

DPI = 140
PX = DPI  # px per inch
EMU = 914400

SERIF = "/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf"
SERIF_B = "/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf"
SANS = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
SANS_B = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"

_cache = {}


def font_for(name, bold, pt):
    serif = name and "georgia" in name.lower()
    path = (SERIF_B if bold else SERIF) if serif else (SANS_B if bold else SANS)
    size = max(4, int(round(pt * DPI / 72)))
    key = (path, size)
    if key not in _cache:
        _cache[key] = ImageFont.truetype(path, size)
    return _cache[key]


def is_hindi(name, text):
    return (name and "nirmala" in name.lower()) or any("\u0900" <= ch <= "\u097F" for ch in text)


def run_width(r, pt):
    text = r.text
    if is_hindi(r.font.name, text):
        return len(text) * pt * 0.52 * DPI / 72
    f = font_for(r.font.name, bool(r.font.bold), pt)
    return f.getlength(text)


def color_of(fmt, default=(30, 26, 23)):
    try:
        if fmt is None or fmt.type is None:
            return default
        target = fmt.fore_color if hasattr(fmt, "fore_color") else fmt
        if target.type is None:
            return default
        c = target.rgb
        return (c[0], c[1], c[2])
    except Exception:
        return default


def emu_px(v):
    return v / EMU * PX


def wrap_runs(runs, width_px, pt_of):
    """Greedy wrap of runs; returns list of lines, each a list of (text, font, color, bold_hindi)."""
    lines, cur, cur_w = [], [], 0.0
    for r in runs:
        text = r.text
        if text == "":
            continue
        pt = pt_of(r)
        hindi = is_hindi(r.font.name, text)
        f = None if hindi else font_for(r.font.name, bool(r.font.bold), pt)
        col = color_of(r.font.color)
        parts = text.split(" ")
        for i, word in enumerate(parts):
            piece = word + (" " if i < len(parts) - 1 else "")
            if not piece:
                continue
            w = len(piece) * pt * 0.52 * DPI / 72 if hindi else f.getlength(piece)
            if cur and cur_w + w > width_px:
                lines.append(cur)
                cur, cur_w = [], 0.0
                piece = piece.lstrip()
                if not piece:
                    continue
                w = len(piece) * pt * 0.52 * DPI / 72 if hindi else f.getlength(piece)
            cur.append((piece, f, col, hindi, pt))
            cur_w += w
    if cur:
        lines.append(cur)
    return lines


warnings = []


def draw_text_frame(d, tf, x, y, w, h, slide_no, tag):
    total_lines = []
    for p in tf.paragraphs:
        pt_of = lambda r: float(r.font.size.pt) if r.font.size else 12.0
        runs = [r for r in p.runs if r.text]
        if not runs:
            total_lines.append(([], p))
            continue
        size_px = (pt_of(runs[0]) * DPI / 72) * 1.22 * (p.line_spacing or 1.0)
        lines = wrap_runs(runs, w - 2, pt_of)
        for ln in lines:
            total_lines.append((ln, p, size_px))

    est_h = sum(e[2] if len(e) > 2 else 14 for e in total_lines)
    if est_h > h + 2:
        warnings.append(f"slide {slide_no}: {tag} overflow est {est_h:.0f}px > box {h:.0f}px :: "
                        f"{tf.text[:60]!r}")

    anchor = tf.vertical_anchor
    cy = y
    if anchor == MSO_ANCHOR.MIDDLE:
        cy = y + (h - est_h) / 2
    elif anchor == MSO_ANCHOR.BOTTOM:
        cy = y + (h - est_h)
    for item in total_lines:
        if len(item) == 2:
            ln, p = item
            lh = 16
        else:
            ln, p, lh = item
        lw = 0
        for piece, f, col, hindi, pt in ln:
            lw += len(piece) * pt * 0.52 * DPI / 72 if hindi else f.getlength(piece)
        if p.alignment == PP_ALIGN.CENTER:
            sx = x + (w - lw) / 2
        elif p.alignment == PP_ALIGN.RIGHT:
            sx = x + w - lw
        else:
            sx = x
        for piece, f, col, hindi, pt in ln:
            if hindi:
                ph = pt * DPI / 72 * 0.72
                d.rectangle([sx, cy + lh * 0.18, sx + len(piece) * pt * 0.52 * DPI / 72,
                             cy + lh * 0.18 + ph], fill=(150, 140, 130))
                sx += len(piece) * pt * 0.52 * DPI / 72
            else:
                d.text((sx, cy), piece, font=f, fill=col)
                sx += f.getlength(piece)
        cy += lh


def render(slide, idx):
    img = Image.new("RGB", (int(13.333 * PX), int(7.5 * PX)), (253, 246, 236))
    d = ImageDraw.Draw(img)
    for shp in slide.shapes:
        x, y = emu_px(shp.left), emu_px(shp.top)
        w, h = emu_px(shp.width), emu_px(shp.height)
        if shp.has_table:
            tbl = shp.table
            cy = y
            for r_i, row in enumerate(tbl.rows):
                cx = x
                rh = emu_px(row.height)
                # estimate row height from content
                need = rh
                for c_i, col in enumerate(tbl.columns):
                    cw = emu_px(col.width)
                    cell = tbl.cell(r_i, c_i)
                    pt = 10.5
                    for p in cell.text_frame.paragraphs:
                        if p.runs:
                            pt = float(p.runs[0].font.size.pt)
                    est = (len(cell.text) * pt * 0.55 * DPI / 72) / max(1, cw - 12) + 1
                    need = max(need, est * (pt * DPI / 72 * 1.3) + 6)
                rh = need
                for c_i, col in enumerate(tbl.columns):
                    cw = emu_px(col.width)
                    cell = tbl.cell(r_i, c_i)
                    fill = None
                    try:
                        if cell.fill.type is not None:
                            fill = color_of(cell.fill)
                    except Exception:
                        pass
                    d.rectangle([cx, cy, cx + cw, cy + rh], fill=fill, outline=(220, 210, 195))
                    draw_text_frame(d, cell.text_frame, cx + 6, cy, cw - 12, rh, idx,
                                    f"table[{r_i},{c_i}]")
                    cx += cw
                cy += rh
            continue
        st = getattr(shp, "shape_type", None)
        fill = None
        try:
            if shp.fill.type is not None and str(shp.fill.type) != "MSO_FILL_TYPE.BACKGROUND (5)":
                fill = color_of(shp.fill, None)
        except Exception:
            fill = None
        line = None
        try:
            if shp.line.color and shp.line.color.type is not None:
                line = color_of(shp.line)
        except Exception:
            line = None
        sname = str(st)
        if fill or line:
            box = [x, y, x + w, y + h]
            if "OVAL" in sname:
                d.ellipse(box, fill=fill, outline=line)
            elif "ROUNDED" in sname:
                r = min(w, h) * 0.22
                d.rounded_rectangle(box, radius=r, fill=fill, outline=line)
            else:
                d.rectangle(box, fill=fill, outline=line)
        if shp.has_text_frame and shp.text_frame.text.strip():
            draw_text_frame(d, shp.text_frame, x + 1, y + 1, w - 2, h - 2, idx, "shape")
    img.save(os.path.join(OUT, f"slide-{idx:02d}.png"))


def main():
    os.makedirs(OUT, exist_ok=True)
    prs = Presentation(PPTX)
    for i, s in enumerate(prs.slides, start=1):
        render(s, i)
    print(f"rendered {len(prs.slides.__iter__.__self__._sldIdLst)} slides to {OUT}")
    if warnings:
        print("\nOVERFLOW WARNINGS:")
        for w in sorted(set(warnings)):
            print(" -", w)
    else:
        print("no overflow warnings")


if __name__ == "__main__":
    main()
