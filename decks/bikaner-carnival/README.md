# Carnival at Bikaner 2027 — event plan & proposal deck

Bilingual (Hindi + English) deck for a one-day carnival in Bikaner on **Saturday, 23 January 2027**.
Written for a school/community organising committee: what the event is, what it costs, how it earns,
who runs it, and what has to be approved today.

## Files

| File | What it is |
|------|------------|
| `Carnival-at-Bikaner-2027-Event-Plan.pptx` | The deck — 17 slides, 16:9, editable, speaker notes on every slide |
| `build_deck.py` | Generator (python-pptx). Edit the content data at the top of the file and re-run |
| `preview.py` | Rough PNG preview + overflow check, for quick layout sanity checks |

Google Slides copy (editable, share with the committee):
<https://docs.google.com/presentation/d/14gbWrZ8HdZ_DamhKOLlsBzfh-xc35AcWQhEApm9z4tw/edit>

## Rebuild

```bash
pip install --break-system-packages python-pptx
python3 decks/bikaner-carnival/build_deck.py            # writes the .pptx
python3 decks/bikaner-carnival/preview.py /tmp/preview  # optional: PNGs + overflow warnings
```

## Deck contents

01 Cover · 02 Agenda · 03 Why Bikaner · 04 Event at a glance · 05 Six zones · 06 Run of show ·
07 Programme highlights · 08 Budget ₹10.90 lakh · 09 Revenue ₹11.80 lakh & ₹90,000 surplus ·
10 Sponsorship packages · 11 Marketing plan · 12 Team & responsibilities · 13 Safety & operations ·
14 Risks & mitigation · 15 Roadmap to 23 January · 16 Decisions needed today · 17 Thank you

## Numbers at a glance

- Expected footfall 4,500–5,000 · 32 stalls · 6 zones · 11 hours (11 AM–10 PM)
- Spend ₹10,90,000 · income ₹11,80,000 · net surplus ₹90,000 (8%) to the school development fund
- Break-even ≈ 3,700 visitors; 60% of income pre-sold through stalls and sponsors

## Before you share it

The deck is deliberately generic (no school name). Fill in the blanks on the cover and the last
slide — organiser name, convener, phone, email — and confirm the venue, which is marked `TBC`.
Budget lines are Bikaner vendor estimates and should be replaced with three real quotes per head.
