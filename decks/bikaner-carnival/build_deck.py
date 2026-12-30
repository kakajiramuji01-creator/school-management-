#!/usr/bin/env python3
"""Builds "Carnival at Bikaner 2027" — event plan & proposal deck (Hindi + English).

Run:  python3 decks/bikaner-carnival/build_deck.py
Out:  decks/bikaner-carnival/Carnival-at-Bikaner-2027-Event-Plan.pptx
"""

import os

from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.oxml.ns import qn
from pptx.util import Inches, Pt

OUT_DIR = os.path.dirname(os.path.abspath(__file__))
OUT_FILE = os.path.join(OUT_DIR, "Carnival-at-Bikaner-2027-Event-Plan.pptx")

# ---------------------------------------------------------------- palette
MAROON = RGBColor(0x2E, 0x0D, 0x1B)
PLUM = RGBColor(0x46, 0x14, 0x28)
TERRA = RGBColor(0xB5, 0x43, 0x2A)
GOLD = RGBColor(0xE3, 0xA4, 0x3B)
GOLD_LT = RGBColor(0xF2, 0xCF, 0x8A)
CREAM = RGBColor(0xFD, 0xF6, 0xEC)
SAND = RGBColor(0xEC, 0xDC, 0xC4)
INK = RGBColor(0x1F, 0x1A, 0x17)
MUTED = RGBColor(0x6E, 0x5E, 0x54)
WHITE = RGBColor(0xFF, 0xFF, 0xFF)

F_DISPLAY = "Georgia"
F_BODY = "Segoe UI"
F_HI = "Nirmala UI"

W, H = 13.333, 7.5
LEFT = 0.75
CW = W - 2 * LEFT
FOOT_Y = 6.93


# ---------------------------------------------------------------- helpers
def set_font(run_obj, name):
    """Set latin + east-asian + complex-script typeface so Devanagari renders right."""
    run_obj.font.name = name
    rPr = run_obj._r.get_or_add_rPr()
    for tag in ("a:latin", "a:ea", "a:cs"):
        el = rPr.find(qn(tag))
        if el is None:
            el = rPr.makeelement(qn(tag), {})
            rPr.append(el)
        el.set("typeface", name)


def rect(slide, x, y, w, h, fill=None, line=None, line_w=1.0, shape=MSO_SHAPE.RECTANGLE, radius=None):
    shp = slide.shapes.add_shape(shape, Inches(x), Inches(y), Inches(w), Inches(h))
    shp.shadow.inherit = False
    if fill is None:
        shp.fill.background()
    else:
        shp.fill.solid()
        shp.fill.fore_color.rgb = fill
    if line is None:
        shp.line.fill.background()
    else:
        shp.line.color.rgb = line
        shp.line.width = Pt(line_w)
    if radius is not None and shape == MSO_SHAPE.ROUNDED_RECTANGLE:
        shp.adjustments[0] = radius
    shp.text_frame.word_wrap = True
    return shp


def textbox(slide, x, y, w, h, anchor=MSO_ANCHOR.TOP):
    tb = slide.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
    tf = tb.text_frame
    tf.word_wrap = True
    tf.vertical_anchor = anchor
    tf.margin_left = tf.margin_right = 0
    tf.margin_top = tf.margin_bottom = 0
    return tf


def para(tf, first=False, space_before=0, space_after=0, line=None, align=PP_ALIGN.LEFT):
    p = tf.paragraphs[0] if first else tf.add_paragraph()
    p.alignment = align
    p.space_before = Pt(space_before)
    p.space_after = Pt(space_after)
    if line:
        p.line_spacing = line
    return p


PUNCT = set(" .,;:·—–-()/‘’“”\"'|%")


def _is_dev(ch):
    o = ord(ch)
    return 0x0900 <= o <= 0x097F


def split_scripts(text):
    """Split a mixed Hindi/English string into same-script chunks."""
    chunks = []
    for ch in text:
        if _is_dev(ch):
            dev = True
        elif ch in PUNCT:
            if chunks:
                chunks[-1][0] += ch
                continue
            dev = False
        else:
            dev = False
        if chunks and chunks[-1][1] == dev:
            chunks[-1][0] += ch
        else:
            chunks.append([ch, dev])
    return [(c, d) for c, d in chunks if c]


def run(p, text, size, color=INK, bold=False, font=F_BODY, italic=False):
    r = p.add_run()
    r.text = text
    r.font.size = Pt(size)
    r.font.bold = bold
    r.font.italic = italic
    r.font.color.rgb = color
    set_font(r, font)
    return r


def run_text(p, text, size, color=INK, bold=False, font=F_BODY):
    """Add text as runs, switching to the Devanagari face for Hindi chunks."""
    for chunk, dev in split_scripts(text):
        run(p, chunk, size, color, bold, F_HI if dev else font)


def txt(slide, x, y, w, h, text, size, color=INK, bold=False, font=F_BODY,
        align=PP_ALIGN.LEFT, anchor=MSO_ANCHOR.TOP, line=None):
    tf = textbox(slide, x, y, w, h, anchor)
    p = para(tf, first=True, align=align, line=line)
    run_text(p, text, size, color, bold, font)
    return tf


def bilingual(slide, x, y, w, h, en, hi, en_size=14, hi_size=11.5, en_color=INK, hi_color=MUTED,
              en_bold=True, gap=2, font_en=F_BODY, anchor=MSO_ANCHOR.TOP, align=PP_ALIGN.LEFT):
    tf = textbox(slide, x, y, w, h, anchor)
    p = para(tf, first=True, align=align, space_after=gap, line=0.95)
    run_text(p, en, en_size, en_color, en_bold, font_en)
    p2 = para(tf, align=align, line=0.95)
    run(p2, hi, hi_size, hi_color, False, F_HI)
    return tf


def header(slide, eyebrow, en, hi):
    rect(slide, LEFT, 0.62, 0.11, 0.5, fill=GOLD)
    txt(slide, LEFT + 0.26, 0.6, CW - 0.3, 0.25, eyebrow.upper(), 9.5, TERRA, True)
    txt(slide, LEFT + 0.26, 0.82, CW - 0.3, 0.5, en, 27, MAROON, True, F_DISPLAY)
    txt(slide, LEFT + 0.26, 1.35, CW - 0.3, 0.32, hi, 15, MUTED, False, F_HI)
    rect(slide, LEFT, 1.78, CW, 0.012, fill=SAND)
    rect(slide, LEFT, 1.775, 1.9, 0.025, fill=GOLD)


def footer(slide, num):
    rect(slide, LEFT, FOOT_Y, CW, 0.01, fill=SAND)
    txt(slide, LEFT, FOOT_Y + 0.12, 8.0, 0.22, "Carnival at Bikaner 2027  ·  Event Plan & Proposal", 8.5, MUTED)
    txt(slide, W - LEFT - 1.2, FOOT_Y + 0.12, 1.2, 0.22, f"{num:02d}", 9, MAROON, True,
        align=PP_ALIGN.RIGHT)


def bg(slide, color=CREAM):
    rect(slide, 0, 0, W, H, fill=color)


def notes(slide, text):
    slide.notes_slide.notes_text_frame.text = text


def new(prs, color=CREAM):
    s = prs.slides.add_slide(prs.slide_layouts[6])
    bg(s, color)
    return s


def card(slide, x, y, w, h, fill=WHITE, line=SAND, top_rule=GOLD):
    rect(slide, x, y, w, h, fill=fill, line=line, line_w=0.75,
         shape=MSO_SHAPE.ROUNDED_RECTANGLE, radius=0.06)
    if top_rule is not None:
        rect(slide, x, y, w, 0.055, fill=top_rule)


def table(slide, x, y, w, rows, col_w, row_h=0.32, head_h=0.36):
    shape = slide.shapes.add_table(rows, len(col_w), Inches(x), Inches(y), Inches(w),
                                   Inches(head_h + row_h * (rows - 1)))
    tbl = shape.table
    tbl.first_row = False
    tbl.horz_banding = False
    for i, cw in enumerate(col_w):
        tbl.columns[i].width = Inches(cw)
    tbl.rows[0].height = Inches(head_h)
    for r in range(1, rows):
        tbl.rows[r].height = Inches(row_h)
    return tbl


def cell(tbl, r, c, en, hi=None, size=10.5, color=INK, bold=False, fill=None,
         align=PP_ALIGN.LEFT, hi_size=None, hi_color=None):
    cl = tbl.cell(r, c)
    cl.margin_left = Inches(0.12)
    cl.margin_right = Inches(0.08)
    cl.margin_top = Inches(0.03)
    cl.margin_bottom = Inches(0.03)
    cl.vertical_anchor = MSO_ANCHOR.MIDDLE
    if fill is not None:
        cl.fill.solid()
        cl.fill.fore_color.rgb = fill
    tf = cl.text_frame
    tf.word_wrap = True
    p = tf.paragraphs[0]
    p.alignment = align
    p.line_spacing = 0.92
    run_text(p, en, size, color, bold)
    if hi:
        run(p, "  " + hi, hi_size or size - 1.5, hi_color or MUTED, False, F_HI)
    return cl


# ---------------------------------------------------------------- content
BUDGET = [
    ("Venue, ground rent, permissions, electricity", "स्थान व अनुमतियाँ", "₹1,20,000"),
    ("Stage, sound, lights, LED screen", "मंच व ध्वनि", "₹1,80,000"),
    ("Decor & heritage theme panels", "सजावट", "₹1,10,000"),
    ("Stall frames, tables, chairs, shamiana", "स्टॉल व फर्नीचर", "₹90,000"),
    ("Artists, band, folk performers, anchor", "कलाकार", "₹1,60,000"),
    ("Games material, prizes, coupons", "खेल व पुरस्कार", "₹70,000"),
    ("Food court setup, water, ice", "फूड कोर्ट", "₹60,000"),
    ("Printing, hoardings, social media ads", "प्रचार", "₹85,000"),
    ("Security, first aid, fire, insurance", "सुरक्षा व बीमा", "₹75,000"),
    ("Volunteer kits, IDs, stationery, misc", "स्वयंसेवक किट", "₹40,000"),
    ("Contingency buffer (10%)", "आकस्मिक व्यय", "₹1,00,000"),
]
BUDGET_TOTAL = 1090000

REVENUE = [
    ("Stall rentals", "स्टॉल किराया", "32 stalls × ₹12,500", "₹4,00,000"),
    ("Entry passes", "प्रवेश पास", "4,500 × ₹60 (under-5 free)", "₹2,70,000"),
    ("Sponsorship", "प्रायोजन", "Title ₹1.5L + 2 Gold × ₹75k", "₹3,00,000"),
    ("Food court commission", "कमीशन", "15% of vendor sales", "₹60,000"),
    ("Games coupon margin", "गेम कूपन", "sale − prizes", "₹50,000"),
    ("Camel & ride revenue share", "राइड हिस्सा", "operator tie-up", "₹40,000"),
    ("Evening show tickets", "शो टिकट", "600 × ₹100", "₹60,000"),
]
REVENUE_TOTAL = 1180000

SCHEDULE = [
    ("10:00", "Gates open · pass counter, registration", "मुख्य द्वार"),
    ("11:00", "Inauguration · lamp lighting, chief guest", "मुख्य मंच"),
    ("11:30", "All zones open — food, games, kids, culture", "पूरा मैदान"),
    ("13:00", "Folk performance · live food counters", "फूड स्ट्रीट"),
    ("15:00", "Inter-school competitions begin", "संस्कृति कोना"),
    ("17:00", "Camel & costume parade", "सेंट्रल वॉकवे"),
    ("18:30", "Evening show · band, dance, DJ", "मुख्य मंच"),
    ("20:30", "Prize distribution & lucky draw", "मुख्य मंच"),
    ("21:30", "Closing & fireworks · gates close 22:00", "मुख्य मंच"),
]

TEAM = [
    ("Convener", "संयोजक", "1", "Approvals, schedule, final calls on event day"),
    ("Finance & sponsorship", "वित्त व प्रायोजन", "2", "Budget, cash counters, sponsor deals & receipts"),
    ("Stalls & vendors", "स्टॉल व विक्रेता", "3", "Applications, allotment, fee collection, vendor rules"),
    ("Stage & entertainment", "मंच व मनोरंजन", "3", "Artists, sound, run-of-show, stage discipline"),
    ("Marketing & media", "प्रचार व मीडिया", "3", "Posters, social media, press invites, live coverage"),
    ("Logistics & venue", "व्यवस्था व स्थल", "3", "Ground setup, furniture, power, water, parking"),
    ("Safety & medical", "सुरक्षा व चिकित्सा", "4", "Police liaison, guards, first aid, fire safety"),
    ("Volunteers & guests", "स्वयंसेवक व अतिथि", "30", "Gate, zones, hospitality, lost & found"),
]

RISKS = [
    ("Cold or rain on event day", "मौसम", "Medium / High",
     "Covered kids zone, tents over stalls, 24 Jan kept as reserve date"),
    ("Footfall below plan", "कम भीड़", "Medium / High",
     "Pre-sale passes, 60-school outreach, sponsor & staff guest lists"),
    ("Vendor or artist dropout", "विक्रेता/कलाकार", "Medium / Medium",
     "20% advance, 5 waitlisted vendors, 2 local backup artists"),
    ("Crowd surge at the gate", "भीड़", "Low / High",
     "2 gates + 4 counters, 5,000 capacity cap, police support on call"),
    ("Cost overrun", "खर्च बढ़ना", "Medium / Medium",
     "10% buffer, weekly review, three quotes for every head"),
    ("Food safety incident", "खानपान", "Low / High",
     "Licensed vendors only, gloves & safe water, samples kept 24 hours"),
]

ROADMAP = [
    ("30 Dec 2026", "Committee approval — date, venue, budget", "Convener"),
    ("5 Jan", "Venue booked, NOCs filed, sponsor meetings start", "Logistics · Finance"),
    ("10 Jan", "Sponsors 60% confirmed, stall applications open", "Finance · Stalls"),
    ("15 Jan", "Vendors & artists final, marketing blitz begins", "Stalls · Marketing"),
    ("20 Jan", "Site walkthrough, safety check, volunteer briefing", "Safety · Volunteers"),
    ("22 Jan", "Setup day — stage, stalls, decor, sound check", "Logistics"),
    ("23 Jan", "EVENT DAY · gates open 10:00 AM", "All hands"),
    ("28 Jan", "Accounts closed, report & thank-you to sponsors", "Finance"),
]

ZONES = [
    ("Food Street", "फ़ूड स्ट्रीट",
     "10 stalls · Bikaneri bhujia, kachori, chaat, sweets, Chinese, mocktails"),
    ("Game Zone", "गेम ज़ोन",
     "8 stalls · hoopla, dart, ring toss, lucky wheel, VR experience"),
    ("Kids Zone", "किड्स ज़ोन",
     "Bouncy castle, magic show, tattoo & balloon art, toy train"),
    ("Culture Corner", "संस्कृति कोना",
     "Usta art demo, rangoli, kathputli, folk songs, heritage quiz"),
    ("Heritage Photo Booth", "विरासत फोटो बूथ",
     "Junagarh & camel props, instant prints, best-photo prize"),
    ("Main Stage", "मुख्य मंच",
     "Band, dance, prize distribution, sponsor branding on backdrop"),
]


# ---------------------------------------------------------------- build
prs = Presentation()
prs.slide_width = Inches(W)
prs.slide_height = Inches(H)

# ---- 1. Cover
s = new(prs, MAROON)
rect(s, 0, 0, W, 0.09, fill=GOLD)
rect(s, 0.42, 0.42, W - 0.84, H - 0.84, fill=None, line=GOLD_LT, line_w=1.0)

txt(s, 1.0, 1.02, 8.9, 0.3, "EVENT PLAN & PROPOSAL  ·  कार्यक्रम योजना एवं प्रस्ताव", 11, GOLD, True)
txt(s, 1.0, 1.5, 10.8, 0.95, "CARNIVAL AT BIKANER", 54, CREAM, True, F_DISPLAY)
txt(s, 1.0, 2.48, 10.8, 0.6, "बीकानेर कार्निवाल 2027", 34, GOLD, False, F_HI)
rect(s, 1.0, 3.3, 2.4, 0.035, fill=TERRA)
txt(s, 1.0, 3.53, 9.6, 0.4, "One day. One ground. The whole city together.", 17, CREAM, False, F_DISPLAY)
txt(s, 1.0, 3.95, 9.6, 0.35, "एक दिन, एक मैदान — पूरा शहर साथ।", 14, GOLD_LT, False, F_HI)

txt(s, 1.0, 4.62, 5.6, 0.3, "SATURDAY · 23 JANUARY 2027", 13, GOLD, True)
txt(s, 1.0, 4.95, 8.8, 0.3, "11:00 AM – 10:00 PM  ·  Karni Singh Stadium Ground, Bikaner (venue TBC)",
    12, CREAM)
txt(s, 1.0, 5.28, 8.8, 0.3, "शनिवार · 23 जनवरी 2027  ·  सुबह 11 से रात 10 बजे तक", 11, GOLD_LT, False, F_HI)

rect(s, W - 3.55, 4.5, 2.35, 0.78, fill=None, line=GOLD, line_w=0.75)
txt(s, W - 3.55, 4.55, 2.35, 0.44, "2027", 22, GOLD, True, F_DISPLAY, align=PP_ALIGN.CENTER)
txt(s, W - 3.55, 5.0, 2.35, 0.22, "BIKANER · RAJASTHAN", 7.5, GOLD_LT, align=PP_ALIGN.CENTER)

txt(s, 1.0, 6.05, 9.2, 0.26, "Prepared for the Organising Committee  ·  आयोजन समिति के समक्ष प्रस्तुत",
    10, GOLD_LT)
txt(s, 1.0, 6.33, 9.2, 0.26, "Organiser: ____________________________  (edit before sharing)",
    9.5, SAND)
notes(s, "Opening: request 2 minutes. We are asking the committee to approve the date, venue, "
         "budget and team today, so the event can happen on 23 January 2027 — 24 days from now.")

# ---- 2. Agenda
s = new(prs)
header(s, "01 · Contents", "What this deck covers", "इस प्रस्तुति में क्या है")
items = [
    ("The idea & the case for Bikaner", "संकल्पना और बीकानेर में क्यों"),
    ("Event at a glance", "एक नज़र में कार्यक्रम"),
    ("Zones & attractions", "ज़ोन और आकर्षण"),
    ("Run of show", "कार्यक्रम का क्रम"),
    ("Budget", "बजट"),
    ("Revenue & surplus", "आय और बचत"),
    ("Sponsorship packages", "प्रायोजन पैकेज"),
    ("Marketing plan", "प्रचार योजना"),
    ("Team, safety & risks", "टीम, सुरक्षा और जोखिम"),
    ("Roadmap & decisions", "समय-सारिणी और निर्णय"),
]
for i, (en, hi) in enumerate(items):
    col, row = i // 5, i % 5
    x = LEFT + col * 6.0
    y = 2.15 + row * 0.9
    txt(s, x, y, 0.6, 0.4, f"{i + 1:02d}", 17, GOLD, True, F_DISPLAY)
    bilingual(s, x + 0.62, y - 0.02, 4.9, 0.75, en, hi, en_size=13.5, hi_size=11)
footer(s, 2)
notes(s, "Ten sections, about 12 minutes. Detail-heavy slides (budget, revenue, safety) are "
         "there for reference — we do not need to read every line.")

# ---- 3. Why
s = new(prs)
header(s, "02 · The idea", "Why a carnival — and why Bikaner", "कार्निवाल क्यों — और बीकानेर में क्यों")
bullets = [
    ("Bikaner has 300+ schools and colleges, yet very few large family events in the winter season.",
     "बीकानेर में 300 से अधिक स्कूल-कॉलेज हैं, पर सर्दियों में बड़े पारिवारिक आयोजन बहुत कम होते हैं।"),
    ("January weather is ideal — 10–24°C — so an open-ground event works from morning to night.",
     "जनवरी का मौसम आदर्श है (10–24°C) — खुले मैदान में सुबह से रात तक कार्यक्रम संभव।"),
    ("One event does three jobs: raises funds, showcases student talent, builds community goodwill.",
     "एक आयोजन से तीन लाभ: फंड जुटाना, विद्यार्थी प्रतिभा दिखाना और सामुदायिक साख बनाना।"),
    ("Heritage hook nobody else uses: Junagarh Fort, Usta art, camel country, Bikaneri food.",
     "विरासत का जुड़ाव: जूनागढ़ किला, उस्ता कला, ऊँट और बीकानेरी स्वाद।"),
]
for i, (en, hi) in enumerate(bullets):
    y = 2.1 + i * 1.13
    rect(s, LEFT, y + 0.05, 0.34, 0.34, fill=GOLD, shape=MSO_SHAPE.OVAL)
    txt(s, LEFT, y + 0.1, 0.34, 0.25, str(i + 1), 11, WHITE, True, align=PP_ALIGN.CENTER)
    bilingual(s, LEFT + 0.52, y, 7.1, 0.95, en, hi, en_size=12.5, hi_size=11)

cx = LEFT + 7.95
txt(s, cx, 2.05, 3.8, 0.25, "WHAT SUCCESS LOOKS LIKE", 9.5, TERRA, True)
cards = [
    ("4,500+", "visitors through the gate", "आगंतुक"),
    ("32", "stalls across 6 zones", "स्टॉल · 6 ज़ोन"),
    ("₹0.9 L", "surplus for the school fund", "शेष राशि"),
]
for i, (big, en, hi) in enumerate(cards):
    y = 2.4 + i * 1.32
    card(s, cx, y, 3.85, 1.15)
    txt(s, cx + 0.25, y + 0.18, 1.6, 0.5, big, 24, MAROON, True, F_DISPLAY)
    txt(s, cx + 0.25, y + 0.66, 3.4, 0.24, en, 11, INK)
    txt(s, cx + 0.25, y + 0.9, 3.4, 0.22, hi, 10, MUTED, False, F_HI)
footer(s, 3)
notes(s, "This is not a school fun-fair. It is a city-level winter carnival with a heritage theme, "
         "run by the school — which is exactly the gap in Bikaner's event calendar.")

# ---- 4. At a glance
s = new(prs)
header(s, "03 · Snapshot", "Event at a glance", "एक नज़र में कार्यक्रम")
kpis = [
    ("DATE", "23 Jan 2027", "शनिवार · Saturday", 15),
    ("VENUE", "Karni Singh Ground", "स्थल · venue TBC", 14),
    ("FOOTFALL", "4,500 – 5,000", "अपेक्षित आगंतुक", 15),
    ("HOURS", "11 AM – 10 PM", "11 घंटे", 15),
]
kw = (CW - 3 * 0.25) / 4
for i, (label, value, hi, vsize) in enumerate(kpis):
    x = LEFT + i * (kw + 0.25)
    card(s, x, 2.0, kw, 1.3)
    txt(s, x + 0.22, 2.14, kw - 0.4, 0.22, label, 9, TERRA, True)
    txt(s, x + 0.22, 2.39, kw - 0.4, 0.44, value, vsize, MAROON, True, F_DISPLAY)
    txt(s, x + 0.22, 2.92, kw - 0.4, 0.24, hi, 9.5, MUTED, False, F_HI)

rows = [
    ("Entry pass", "₹60 per person · under-5 free", "प्रवेश: ₹60, 5 वर्ष से कम निःशुल्क"),
    ("Stalls", "32 total — food 10, games 8, crafts 6, services 8", "कुल 32 स्टॉल"),
    ("Stages", "1 main stage (day + evening show), 1 activity corner", "मुख्य मंच व गतिविधि कोना"),
    ("Parking", "400 two-wheelers · 150 cars, marshals on duty", "पार्किंग व मार्शल"),
    ("Manpower", "30 volunteers · 20 security · 8 core staff", "स्वयंसेवक व सुरक्षा"),
    ("Capacity", "5,000 people on the ground at a time", "एक समय में 5,000 लोग"),
    ("Power & water", "60 kVA supply + full generator backup · 4 water points", "बिजली व पानी"),
]
tbl = table(s, LEFT, 3.52, CW, len(rows) + 1, [2.5, 6.6, 2.73], row_h=0.4, head_h=0.36)
for c, (head, head_hi) in enumerate([("Item", "मद"), ("Plan", "योजना"), ("Details", "विवरण")]):
    cell(tbl, 0, c, head, head_hi, size=10, color=CREAM, bold=True, fill=MAROON,
         hi_color=GOLD_LT)
for r, (item, plan, hi) in enumerate(rows, start=1):
    fill = WHITE if r % 2 else CREAM
    cell(tbl, r, 0, item, size=10.5, bold=True, color=MAROON, fill=fill)
    cell(tbl, r, 1, plan, size=10.5, fill=fill)
    cell(tbl, r, 2, hi, size=9.5, color=MUTED, fill=fill)
footer(s, 4)
notes(s, "Karni Singh Stadium ground is our first choice — central, open, known parking. "
         "If permission is delayed, Sadul Club ground is the fallback. Venue is the decision we need first.")

# ---- 5. Zones
s = new(prs)
header(s, "04 · Attractions", "Six zones, one ticket", "छह ज़ोन, एक टिकट")
cw2 = (CW - 2 * 0.3) / 3
for i, (en, hi, desc) in enumerate(ZONES):
    col, row = i % 3, i // 3
    x = LEFT + col * (cw2 + 0.3)
    y = 2.05 + row * 2.12
    card(s, x, y, cw2, 1.86)
    rect(s, x + 0.24, y + 0.28, 0.36, 0.36, fill=MAROON, shape=MSO_SHAPE.OVAL)
    txt(s, x + 0.24, y + 0.34, 0.36, 0.24, str(i + 1), 11, GOLD, True, align=PP_ALIGN.CENTER)
    txt(s, x + 0.72, y + 0.27, cw2 - 0.95, 0.3, en, 13.5, MAROON, True, F_DISPLAY)
    txt(s, x + 0.72, y + 0.57, cw2 - 0.95, 0.24, hi, 11, TERRA, False, F_HI)
    txt(s, x + 0.24, y + 0.97, cw2 - 0.48, 0.76, desc, 10.5, INK, line=1.15)
rect(s, LEFT, 6.3, CW, 0.46, fill=PLUM, shape=MSO_SHAPE.ROUNDED_RECTANGLE, radius=0.3)
txt(s, LEFT + 0.3, 6.4, 6.9, 0.28,
    "Plus camel & tonga rides, mehndi counters, hourly lucky draw", 10, CREAM)
txt(s, LEFT + 7.4, 6.4, 4.2, 0.28,
    "साथ में: ऊँट व तांगा राइड, मेहंदी, लकी ड्रॉ", 10, GOLD_LT, False, F_HI)
footer(s, 5)
notes(s, "Zone leads are separate volunteers, so no single person manages more than one zone. "
         "Food and games are revenue zones; culture and kids are goodwill zones.")

# ---- 6. Run of show
s = new(prs)
header(s, "05 · Run of show", "How the day runs", "दिन का कार्यक्रम क्रम")
tbl = table(s, LEFT, 1.98, CW, len(SCHEDULE) + 1, [1.5, 7.6, 2.73], row_h=0.42, head_h=0.38)
for c, (head, hhi) in enumerate([("Time", "समय"), ("Activity", "गतिविधि"), ("Zone", "ज़ोन")]):
    cell(tbl, 0, c, head, hhi, size=10, color=CREAM, bold=True, fill=MAROON, hi_color=GOLD_LT)
for r, (time, act, zone) in enumerate(SCHEDULE, start=1):
    fill = WHITE if r % 2 else CREAM
    cell(tbl, r, 0, time, size=11, bold=True, color=TERRA, fill=fill)
    cell(tbl, r, 1, act, size=10.5, fill=fill)
    cell(tbl, r, 2, zone, size=10, color=MUTED, fill=fill)
rect(s, LEFT, 6.28, CW, 0.44, fill=SAND, shape=MSO_SHAPE.ROUNDED_RECTANGLE, radius=0.3)
txt(s, LEFT + 0.28, 6.37, CW - 0.56, 0.26,
    "Peak hours 5–9 PM: extra gate counters, 6 extra guards, food stalls restocked at 4 PM.   "
    "व्यस्त समय: शाम 5–9 बजे।", 9.5, MAROON)
footer(s, 6)
notes(s, "Run of show is owned by the stage lead, with a printed copy at each gate and zone. "
         "Evening is the money window — plan staffing for 5–9 PM, not for the average.")

# ---- 7. Highlights
s = new(prs)
header(s, "06 · Programme", "What people will talk about", "मुख्य आकर्षण")
cols = [
    ("Cultural stage", "सांस्कृतिक मंच", [
        "School bands, dance groups, solo singers",
        "Folk artists — Kalbeliya, kathputli, bhajan",
        "Open mic hour for college students",
        "Evening DJ and laser-lighting finale",
    ]),
    ("Competitions", "प्रतियोगिताएँ", [
        "Rangoli and Usta art on paper",
        "Best out of waste, clay modelling",
        "Solo song & dance — junior / senior",
        "Bikaner heritage quiz for schools",
        "₹25,000 prize pool · ₹50 per entry",
    ]),
    ("Family attractions", "परिवार के लिए", [
        "Camel and tonga rides",
        "Heritage photo booth, instant prints",
        "Mehndi, tattoo and face-painting",
        "Hourly lucky draw on the main stage",
        "Kids play area with trained attendants",
    ]),
]
cw3 = (CW - 2 * 0.35) / 3
for i, (en, hi, pts) in enumerate(cols):
    x = LEFT + i * (cw3 + 0.35)
    card(s, x, 2.02, cw3, 3.95)
    txt(s, x + 0.28, 2.24, cw3 - 0.5, 0.3, en, 15, MAROON, True, F_DISPLAY)
    txt(s, x + 0.28, 2.58, cw3 - 0.5, 0.24, hi, 11.5, TERRA, False, F_HI)
    rect(s, x + 0.28, 2.9, 0.7, 0.02, fill=SAND)
    for j, pt in enumerate(pts):
        yy = 3.08 + j * 0.55
        rect(s, x + 0.3, yy + 0.07, 0.1, 0.1, fill=GOLD, shape=MSO_SHAPE.OVAL)
        txt(s, x + 0.52, yy, cw3 - 0.85, 0.52, pt, 10.5, INK, line=1.1)
rect(s, LEFT, 6.2, CW, 0.44, fill=PLUM, shape=MSO_SHAPE.ROUNDED_RECTANGLE, radius=0.3)
txt(s, LEFT + 0.3, 6.29, 7.2, 0.26,
    "Register at the school office or the entry form · entries close 20 Jan", 9.5, CREAM)
txt(s, LEFT + 7.8, 6.29, 3.7, 0.26, "पंजीकरण 10 जनवरी से", 9.5, GOLD_LT, False, F_HI)
footer(s, 7)
notes(s, "Competitions bring the schools in — every participating school sends parents too. "
         "Registrations open two weeks before through the school office and an online form.")

# ---- 8. Budget
s = new(prs)
header(s, "07 · Money out", "Budget — ₹10.90 lakh", "बजट — ₹10.90 लाख")
tbl = table(s, LEFT, 1.95, CW, len(BUDGET) + 2, [7.5, 2.3, 2.03], row_h=0.305, head_h=0.34)
for c, (head, hhi) in enumerate([("Expense head", "व्यय मद"), ("Amount", "राशि"), ("Share", "हिस्सा")]):
    cell(tbl, 0, c, head, hhi, size=9.8, color=CREAM, bold=True, fill=MAROON, hi_color=GOLD_LT,
         align=PP_ALIGN.RIGHT if c else PP_ALIGN.LEFT)
for r, (item, hi, amt) in enumerate(BUDGET, start=1):
    fill = WHITE if r % 2 else CREAM
    cell(tbl, r, 0, item, hi, size=9.8, fill=fill)
    cell(tbl, r, 1, amt, size=9.8, fill=fill, align=PP_ALIGN.RIGHT)
    share = int(amt.replace("₹", "").replace(",", "")) / BUDGET_TOTAL * 100
    cell(tbl, r, 2, f"{share:.0f}%", size=9.8, fill=fill, color=MUTED, align=PP_ALIGN.RIGHT)
last = len(BUDGET) + 1
cell(tbl, last, 0, "Total expenditure", "कुल व्यय", size=11, color=CREAM, bold=True, fill=PLUM)
cell(tbl, last, 1, "₹10,90,000", size=11, color=GOLD, bold=True, fill=PLUM, align=PP_ALIGN.RIGHT)
cell(tbl, last, 2, "100%", size=9.8, color=GOLD_LT, bold=True, fill=PLUM, align=PP_ALIGN.RIGHT)
rect(s, LEFT, 6.14, CW, 0.52, fill=SAND, shape=MSO_SHAPE.ROUNDED_RECTANGLE, radius=0.25)
txt(s, LEFT + 0.28, 6.22, CW - 0.56, 0.38,
    "Rates are Bikaner vendor estimates; three quotes per head. The 10% contingency is spent only "
    "with written committee approval.   सभी दरें अनुमानित हैं।", 9.5, MAROON, line=1.05)
footer(s, 8)
notes(s, "Biggest three heads: stage & sound, artists, venue. Each of those has at least two "
         "alternatives quoted. Contingency is not spent without written approval.")

# ---- 9. Revenue
s = new(prs)
header(s, "08 · Money in", "Revenue — ₹11.80 lakh", "आय — ₹11.80 लाख")
tbl = table(s, LEFT, 1.98, 8.55, len(REVENUE) + 2, [3.1, 2.35, 3.1], row_h=0.4, head_h=0.36)
for c, (head, hhi) in enumerate([("Stream", "स्रोत"), ("Basis", "आधार"), ("Amount", "राशि")]):
    cell(tbl, 0, c, head, hhi, size=9.6, color=CREAM, bold=True, fill=MAROON, hi_color=GOLD_LT,
         align=PP_ALIGN.RIGHT if c == 2 else PP_ALIGN.LEFT)
for r, (item, hi, basis, amt) in enumerate(REVENUE, start=1):
    fill = WHITE if r % 2 else CREAM
    cell(tbl, r, 0, item, hi, size=10, fill=fill)
    cell(tbl, r, 1, basis, size=9.2, color=MUTED, fill=fill)
    cell(tbl, r, 2, amt, size=10.5, bold=True, fill=fill, align=PP_ALIGN.RIGHT)
last = len(REVENUE) + 1
cell(tbl, last, 0, "Total revenue", "कुल आय", size=11, color=CREAM, bold=True, fill=PLUM)
cell(tbl, last, 1, "before expenses", size=8.8, color=GOLD_LT, fill=PLUM)
cell(tbl, last, 2, "₹11,80,000", size=11, color=GOLD, bold=True, fill=PLUM, align=PP_ALIGN.RIGHT)

px = LEFT + 8.85
card(s, px, 1.98, CW - 8.85, 3.1, fill=MAROON, line=None, top_rule=GOLD)
txt(s, px + 0.3, 2.18, 2.6, 0.24, "NET SURPLUS", 9.5, GOLD, True)
txt(s, px + 0.3, 2.42, 2.6, 0.55, "₹90,000", 30, CREAM, True, F_DISPLAY)
txt(s, px + 0.3, 2.98, 2.5, 0.24, "आय से अधिक बचत (8%)", 10, GOLD_LT, False, F_HI)
rect(s, px + 0.3, 3.3, 2.2, 0.02, fill=GOLD)
txt(s, px + 0.3, 3.45, 2.5, 0.26, "Earmarked for:", 9.5, GOLD_LT, True)
txt(s, px + 0.3, 3.7, 2.5, 0.9,
    "School development fund — library books, science kits, sports gear", 10, CREAM, line=1.15)
rect(s, px + 0.3, 4.62, 2.3, 0.26, fill=TERRA, shape=MSO_SHAPE.ROUNDED_RECTANGLE, radius=0.4)
txt(s, px + 0.3, 4.66, 2.3, 0.2, "Break-even ≈ 3,700 visitors", 8.5, CREAM, True, align=PP_ALIGN.CENTER)
txt(s, px, 5.25, CW - 8.85, 1.5,
    "Every stream is pre-sold: stalls and sponsors cover 60% of cost before the gate opens.",
    9.5, MUTED, line=1.2)
rect(s, LEFT, 6.1, CW, 0.46, fill=SAND, shape=MSO_SHAPE.ROUNDED_RECTANGLE, radius=0.3)
txt(s, LEFT + 0.3, 6.2, 7.0, 0.28,
    "Assumptions: 4,500 visitors · 32 stalls sold out · 2 Gold sponsors closed", 9.5, MAROON)
txt(s, LEFT + 7.6, 6.2, 3.9, 0.28,
    "आधार: 4,500 आगंतुक, सभी स्टॉल बुक", 9.5, TERRA, False, F_HI)
footer(s, 9)
notes(s, "Revenue is deliberately conservative: 4,500 visitors, not 8,000. Sixty per cent of income "
         "is locked in before event day through stalls and sponsors, so weather cannot sink us.")

# ---- 10. Sponsorship
s = new(prs)
header(s, "09 · Partners", "Sponsorship packages", "प्रायोजन पैकेज")
tiers = [
    ("TITLE", "₹1,50,000", "1 available", [
        "Event named with sponsor: “___ Carnival at Bikaner”",
        "Logo on stage backdrop, passes, hoardings",
        "2 premium stalls + 60 passes",
        "10 social posts + 3-min address at inauguration",
    ], MAROON),
    ("GOLD", "₹75,000", "2 available", [
        "Logo on backdrop and banner wall",
        "1 stall + 30 passes",
        "5 social posts and LED thank-you slide",
        "Brand mention in press note",
    ], PLUM),
    ("SILVER", "₹40,000", "4 available", [
        "Logo on banner wall",
        "15 passes",
        "2 social posts",
        "Thank-you on LED screen",
    ], TERRA),
]
cw4 = (CW - 2 * 0.3) / 3
for i, (name, price, avail, pts, color) in enumerate(tiers):
    x = LEFT + i * (cw4 + 0.3)
    card(s, x, 2.0, cw4, 3.85)
    rect(s, x + 0.01, 2.0, cw4 - 0.02, 0.42, fill=color)
    txt(s, x + 0.24, 2.09, cw4 - 0.5, 0.26, name, 12, CREAM, True)
    txt(s, x + cw4 - 1.5, 2.11, 1.25, 0.24, avail, 8.5, GOLD_LT, align=PP_ALIGN.RIGHT)
    txt(s, x + 0.24, 2.55, cw4 - 0.5, 0.45, price, 21, MAROON, True, F_DISPLAY)
    rect(s, x + 0.24, 3.05, 1.1, 0.02, fill=SAND)
    for j, pt in enumerate(pts):
        yy = 3.2 + j * 0.7
        rect(s, x + 0.26, yy + 0.08, 0.08, 0.08, fill=GOLD, shape=MSO_SHAPE.OVAL)
        txt(s, x + 0.45, yy, cw4 - 0.7, 0.62, pt, 9.8, INK, line=1.1)
rect(s, LEFT, 6.05, CW, 0.55, fill=SAND, shape=MSO_SHAPE.ROUNDED_RECTANGLE, radius=0.25)
txt(s, LEFT + 0.28, 6.13, CW - 0.56, 0.4,
    "In-kind partners (₹10,000+ value): printing, packaged water, sound, prizes — logo + 5 passes.   "
    "Target: 6 sponsor meetings by 8 Jan, 60% confirmed by 15 Jan.", 9.5, MAROON, line=1.1)
footer(s, 10)
notes(s, "Sponsor ask is simple: local businesses want footfall and a family audience. Title sponsor "
         "gets naming rights — that is the easiest ₹1.5 lakh to raise if we start this week.")

# ---- 11. Marketing
s = new(prs)
header(s, "10 · Reach", "Marketing & promotions", "प्रचार योजना")
phases = [
    ("4–6 weeks out", "लॉन्च चरण", [
        "Posters in 60 schools, coaching centres, cafés",
        "WhatsApp broadcast to parent groups",
        "Launch reel on Instagram & Facebook",
        "Newspaper listing — Dainik Bhaskar, Patrika",
        "3 hoardings on Jaipur Road, Gangashahar, Station Road",
    ]),
    ("Final week", "अंतिम सप्ताह", [
        "Countdown reels with artist lineup",
        "LED van across 5 localities",
        "Nukkad natak at 3 busy markets",
        "Sponsor cross-posts & staff forwards",
        "College ambassador programme — 10 campuses",
    ]),
    ("Event day", "कार्यक्रम दिवस", [
        "Live stories and reels every hour",
        "Photo contest #BikanerCarnival2027",
        "Local news & blogger invites",
        "Stage announcements for sponsors",
        "Thank-you post within 24 hours",
    ]),
]
for i, (en, hi, pts) in enumerate(phases):
    x = LEFT + i * (cw3 + 0.35)
    card(s, x, 2.0, cw3, 3.85)
    txt(s, x + 0.26, 2.2, cw3 - 0.5, 0.28, en, 14, MAROON, True, F_DISPLAY)
    txt(s, x + 0.26, 2.5, cw3 - 0.5, 0.24, hi, 11, TERRA, False, F_HI)
    rect(s, x + 0.26, 2.82, 0.7, 0.02, fill=SAND)
    for j, pt in enumerate(pts):
        yy = 2.98 + j * 0.57
        txt(s, x + 0.26, yy, 0.18, 0.25, "—", 10, GOLD, True)
        txt(s, x + 0.5, yy, cw3 - 0.75, 0.55, pt, 10, INK, line=1.1)
kpis = [("1.5 lakh", "people reached"), ("4,500", "visitors"),
        ("1,500", "pre-sale passes"), ("8+", "media mentions")]
kw2 = (CW - 3 * 0.22) / 4
for i, (big, label) in enumerate(kpis):
    x = LEFT + i * (kw2 + 0.22)
    rect(s, x, 6.1, kw2, 0.62, fill=PLUM, shape=MSO_SHAPE.ROUNDED_RECTANGLE, radius=0.15)
    txt(s, x + 0.2, 6.15, kw2 - 0.3, 0.28, big, 15, GOLD, True, F_DISPLAY)
    txt(s, x + 0.2, 6.42, kw2 - 0.3, 0.24, label, 9, CREAM)
footer(s, 11)
notes(s, "Everything funnels to one pre-sale link and one phone number. Marketing budget is ₹85,000, "
         "of which half is digital — cheapest reach for a Bikaner family audience.")

# ---- 12. Team
s = new(prs)
header(s, "11 · People", "Team & responsibilities", "टीम और ज़िम्मेदारियाँ")
tbl = table(s, LEFT, 1.98, CW, len(TEAM) + 1, [3.15, 1.0, 7.68], row_h=0.46, head_h=0.4)
for c, (head, hhi) in enumerate([("Role", "भूमिका"), ("Team", "टीम"), ("Key responsibility", "मुख्य कार्य")]):
    cell(tbl, 0, c, head, hhi, size=10, color=CREAM, bold=True, fill=MAROON, hi_color=GOLD_LT,
         align=PP_ALIGN.CENTER if c == 1 else PP_ALIGN.LEFT)
for r, (role, hi, size, duty) in enumerate(TEAM, start=1):
    fill = WHITE if r % 2 else CREAM
    cell(tbl, r, 0, role, size=10.5, bold=True, color=MAROON, fill=fill)
    cell(tbl, r, 1, size, size=10.5, bold=True, color=TERRA, fill=fill, align=PP_ALIGN.CENTER)
    cell(tbl, r, 2, hi + "  ·  " + duty, size=9.8, fill=fill)
footer(s, 12)
notes(s, "One convener with clear authority, seven leads with written checklists, 30 volunteers. "
         "Each lead reports at a 15-minute daily huddle; no decisions by committee on event day.")

# ---- 13. Safety
s = new(prs)
header(s, "12 · Operations", "Safety, permissions & operations", "सुरक्षा, अनुमतियाँ और व्यवस्था")
ops = [
    ("Permissions & NOC", "अनुमतियाँ",
     "Police, municipal and fire NOC filed by 8 Jan; sound allowed till 10 PM."),
    ("Crowd & security", "भीड़ व सुरक्षा",
     "20 guards, 2 gates, 4 counters, CCTV at gates, capacity cap 5,000."),
    ("Medical", "चिकित्सा",
     "2 first-aid posts, ambulance on standby, doctor on ground 11 AM–10 PM."),
    ("Fire safety", "अग्नि सुरक्षा",
     "Extinguishers in every zone, no open flame near stalls, fire officer briefing."),
    ("Power & water", "बिजली व पानी",
     "60 kVA supply with full generator backup; 4 water points, 20 washrooms."),
    ("Sanitation & waste", "साफ-सफाई",
     "10 cleaning staff, 20 bins, segregated waste, full cleanup by 6 AM next day."),
]
cw5 = (CW - 2 * 0.3) / 3
for i, (en, hi, desc) in enumerate(ops):
    col, row = i % 3, i // 3
    x = LEFT + col * (cw5 + 0.3)
    y = 2.05 + row * 1.75
    card(s, x, y, cw5, 1.55)
    txt(s, x + 0.26, y + 0.2, cw5 - 0.5, 0.3, en, 12.5, MAROON, True, F_DISPLAY)
    txt(s, x + 0.26, y + 0.5, cw5 - 0.5, 0.22, hi, 10, TERRA, False, F_HI)
    txt(s, x + 0.26, y + 0.79, cw5 - 0.5, 0.64, desc, 10, INK, line=1.15)
rect(s, LEFT, 5.68, CW, 0.62, fill=MAROON, shape=MSO_SHAPE.ROUNDED_RECTANGLE, radius=0.2)
txt(s, LEFT + 0.3, 5.77, 7.4, 0.44,
    "Public liability insurance of ₹50 lakh · emergency card (police, fire, hospital, convener) "
    "in every volunteer's pocket", 9.5, CREAM, line=1.1)
txt(s, LEFT + 8.1, 5.86, 3.4, 0.26, "दुर्घटना बीमा अनिवार्य", 9.5, GOLD_LT, False, F_HI)
footer(s, 13)
notes(s, "Safety is the one area where we do not compress the plan. NOC and insurance come before "
         "any marketing spend — no NOC, no event.")

# ---- 14. Risks
s = new(prs)
header(s, "13 · Risks", "What could go wrong — and our answer", "जोखिम और उपाय")
tbl = table(s, LEFT, 1.98, CW, len(RISKS) + 1, [4.0, 1.9, 5.93], row_h=0.6, head_h=0.4)
for c, (head, hhi) in enumerate([("Risk", "जोखिम"), ("Likelihood / impact", "संभावना"),
                                 ("Mitigation", "उपाय")]):
    cell(tbl, 0, c, head, hhi, size=9.6, color=CREAM, bold=True, fill=MAROON, hi_color=GOLD_LT)
for r, (risk, hi, level, fix) in enumerate(RISKS, start=1):
    fill = WHITE if r % 2 else CREAM
    cell(tbl, r, 0, risk, hi, size=10, bold=True, color=MAROON, fill=fill)
    cell(tbl, r, 1, level, size=9, color=TERRA, fill=fill)
    cell(tbl, r, 2, fix, size=9.5, fill=fill)
footer(s, 14)
notes(s, "Six risks tracked weekly by the convener. The two that matter: weather and footfall — both "
         "have a reserve date and pre-sale plan attached.")

# ---- 15. Roadmap
s = new(prs)
header(s, "14 · Timeline", "Roadmap to 23 January", "23 जनवरी तक की समय-सारिणी")
tbl = table(s, LEFT, 1.98, CW, len(ROADMAP) + 1, [2.1, 7.9, 1.83], row_h=0.48, head_h=0.38)
for c, (head, hhi) in enumerate([("By when", "कब तक"), ("Milestone", "पड़ाव"), ("Owner", "ज़िम्मेदार")]):
    cell(tbl, 0, c, head, hhi, size=9.8, color=CREAM, bold=True, fill=MAROON, hi_color=GOLD_LT)
for r, (when, mile, owner) in enumerate(ROADMAP, start=1):
    fill = WHITE if r % 2 else CREAM
    is_event = "EVENT DAY" in mile
    bgc = GOLD_LT if is_event else fill
    cell(tbl, r, 0, when, size=10, bold=True, color=TERRA, fill=bgc)
    cell(tbl, r, 1, mile, size=10, bold=is_event, color=MAROON if is_event else INK, fill=bgc)
    cell(tbl, r, 2, owner, size=9.5, color=MUTED, fill=bgc)
footer(s, 15)
notes(s, "Eight milestones, each with one owner. If we get approval today, the critical path is "
         "venue NOC by 8 Jan — everything else can slide by two days, that cannot.")

# ---- 16. Decisions
s = new(prs)
header(s, "15 · The ask", "What we need decided today", "आज जो निर्णय चाहिए")
asks = [
    ("Approve the date", "शनिवार 23 जनवरी 2027", "Saturday 23 January 2027, with 24 Jan as reserve"),
    ("Approve the budget", "₹10.90 लाख व्यय", "₹10.90 lakh spend, ₹2.0 lakh seed advance released now"),
    ("Confirm the venue", "कार्नी सिंह मैदान", "Karni Singh Stadium Ground (fallback: Sadul Club ground)"),
    ("Name the core team", "संयोजक व 7 लीड", "Convener plus seven leads, and 30 volunteers by 10 Jan"),
    ("Approve sponsor rates", "प्रायोजन दरें", "Title ₹1.5L, Gold ₹75k, Silver ₹40k as per slide 9"),
    ("Open stall applications", "स्टॉल आवेदन", "Applications open 10 Jan with 30% advance and vendor rules"),
]
for i, (en, hi, detail) in enumerate(asks):
    y = 2.0 + i * 0.75
    rect(s, LEFT, y, 0.4, 0.4, fill=GOLD_LT, shape=MSO_SHAPE.OVAL)
    txt(s, LEFT, y + 0.06, 0.4, 0.25, str(i + 1), 12, MAROON, True, align=PP_ALIGN.CENTER)
    txt(s, LEFT + 0.58, y - 0.01, 3.4, 0.28, en, 12.5, MAROON, True)
    txt(s, LEFT + 4.0, y - 0.01, 3.0, 0.28, hi, 11.5, TERRA, False, F_HI)
    txt(s, LEFT + 7.25, y - 0.01, 4.6, 0.5, detail, 10, INK, line=1.05)
txt(s, LEFT, 6.62, CW, 0.26, "If these six are approved today, the event happens in 24 days.",
    10, MAROON, True)
footer(s, 16)
notes(s, "Read the six asks slowly and take each one as a yes/no. Two are time-critical: the venue "
         "NOC and the ₹2 lakh advance — nothing can be booked without both.")

# ---- 17. Closing
s = new(prs, MAROON)
rect(s, 0, 0, W, 0.09, fill=GOLD)
rect(s, 0.42, 0.42, W - 0.84, H - 0.84, fill=None, line=GOLD_LT, line_w=1.0)
txt(s, 1.0, 2.1, 11.0, 0.9, "धन्यवाद", 46, GOLD, False, F_HI)
txt(s, 1.0, 3.0, 11.0, 0.7, "Thank you", 40, CREAM, True, F_DISPLAY)
txt(s, 1.0, 3.95, 9.8, 0.4, "Let's give Bikaner a carnival it will remember.", 16, CREAM, False, F_DISPLAY)
txt(s, 1.0, 4.36, 9.8, 0.35, "चलिए, बीकानेर को एक यादगार कार्निवाल दें।", 13, GOLD_LT, False, F_HI)
rect(s, 1.0, 4.95, 2.4, 0.03, fill=TERRA)
txt(s, 1.0, 5.2, 6.4, 0.28, "CARNIVAL AT BIKANER  ·  23 JANUARY 2027", 11, GOLD, True)
txt(s, 1.0, 5.52, 6.4, 0.26, "Next review: 5 January 2027  ·  अगली समीक्षा: 5 जनवरी", 10, SAND)
txt(s, 1.0, 5.96, 6.4, 0.26, "Convener: ____________________   ·   Phone: ______________", 9.5, CREAM)
txt(s, 1.0, 6.23, 6.4, 0.26, "Email: ______________________________   (edit before sharing)", 9.5, GOLD_LT)
rect(s, W - 3.55, 5.1, 2.35, 0.78, fill=None, line=GOLD, line_w=0.75)
txt(s, W - 3.55, 5.16, 2.35, 0.44, "2027", 22, GOLD, True, F_DISPLAY, align=PP_ALIGN.CENTER)
txt(s, W - 3.55, 5.61, 2.35, 0.22, "BIKANER · RAJASTHAN", 7.5, GOLD_LT, align=PP_ALIGN.CENTER)
notes(s, "Close by asking for the six decisions on the previous slide, then fix the next review date.")

prs.save(OUT_FILE)
print("saved:", OUT_FILE, os.path.getsize(OUT_FILE), "bytes")
