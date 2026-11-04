# SaaraKaam image prompts (ChatGPT image generation)

Put every finished file in `frontend/public/img/` using the exact file name given below.
The website picks them up by itself. If a file is missing, that picture is simply not shown, so nothing breaks.
Save as **.webp** (or convert from PNG at https://squoosh.app). Keep each file under 200 KB.

## Paste this STYLE block at the start of every prompt (keeps all images looking like one brand)

> Style: premium, clean, modern Indian service-marketplace photography, soft natural daylight, shallow depth of field,
> warm and trustworthy mood, color accents of deep navy blue (#01345E) and fresh mint green (#01C5A5), uncluttered
> background, real Indian people and homes, no text, no logos, no watermark, no brand names, realistic hands and faces.

## 1. Hero (home page)
File: `hero-home.webp` (1600 x 900, landscape; keep the left 40% calm and empty)
Prompt: A friendly Indian home-service professional in a navy uniform shaking hands with a smiling homeowner at a bright
apartment doorway, toolbox on the floor, warm morning light, space on the left side of the frame.

## 2. Service category photos (small round icons on the home page)
Folder: `trades/` (800 x 800, square, subject centered, simple blurred background). One prompt each:

| File | Prompt (add the STYLE block before it) |
|---|---|
| `trades/plumber.webp` | Indian plumber fixing a kitchen sink pipe with a wrench, close-up on hands and tools |
| `trades/electrician.webp` | Indian electrician checking a wall switchboard with a tester, safety gloves |
| `trades/carpenter.webp` | Carpenter sanding a wooden door frame, wood shavings, workshop light |
| `trades/painter.webp` | Painter rolling fresh paint on a living-room wall, drop cloth on the floor |
| `trades/photographer.webp` | Wedding photographer holding a camera at an Indian event, soft bokeh lights |
| `trades/ac-repair.webp` | Technician servicing a split AC unit on a wall, gauges in hand |
| `trades/cleaner.webp` | Home cleaning professional wiping a glossy kitchen counter, spotless interior |
| `trades/mover.webp` | Two movers carrying a sofa through a doorway, cardboard boxes stacked behind |
| `trades/tutor.webp` | Young Indian tutor teaching a school student at a study table, notebooks and a lamp |
| `trades/cook.webp` | Home cook plating a hot Indian meal in a tidy kitchen, steam rising |
| `trades/gardener.webp` | Gardener trimming plants on a sunny balcony garden, pots and green leaves |
| `trades/event-helper.webp` | Event helper arranging flowers and chairs for a small celebration hall |

## 3. Trust and onboarding illustrations (flat, friendly vector look; transparent or white background)
Use this style instead of the STYLE block: *flat vector illustration, rounded shapes, navy #01345E and mint #01C5A5
palette, soft shadows, minimal detail, no text.*

| File | Size | Prompt |
|---|---|---|
| `onboard-1-find.webp` | 1200x900 | A person searching on a phone and seeing a verified worker card with a green tick |
| `onboard-2-book.webp` | 1200x900 | A calendar and clock beside a phone confirming a booking with a mint check mark |
| `onboard-3-pay.webp` | 1200x900 | A shield with a lock protecting a rupee coin and a phone showing a UPI payment success |
| `onboard-4-done.webp` | 1200x900 | A happy customer giving five stars to a worker who is packing his toolbox |
| `empty-bookings.webp` | 900x700 | An empty calendar with a small friendly toolbox, calm and inviting |
| `empty-jobs.webp` | 900x700 | A shop door with an open sign and a job notice board, calm and inviting |
| `empty-notifications.webp` | 900x700 | A quiet bell with a small sleeping moon, calm |
| `success-booked.webp` | 900x700 | A celebration scene: confetti, a phone showing a confirmed booking, a toolbox |
| `refund-processing.webp` | 900x700 | A coin returning to a wallet along a dotted path, with a small clock |

## 4. Jobs / hiring (naukri-style) section
| File | Size | Prompt (with STYLE block) |
|---|---|---|
| `jobs-hero.webp` | 1600x700 | Smiling young Indian shop staff at a modern retail counter, welcoming customers, warm light |
| `business-hero.webp` | 1600x700 | An Indian shop owner reviewing a hiring list on a tablet inside a neat shop, team in background |
| `jobs/retail.webp` | 800x500 | Retail store associate arranging products on a shelf |
| `jobs/delivery.webp` | 800x500 | Delivery partner with a helmet and a bag next to a scooter, city street |
| `jobs/kitchen.webp` | 800x500 | Restaurant kitchen helper preparing food in a clean commercial kitchen |
| `jobs/office.webp` | 800x500 | Office assistant working at a tidy desk with a laptop and files |
| `jobs/security.webp` | 800x500 | Security guard at a building gate in a neat uniform, friendly posture |
| `jobs/events.webp` | 800x500 | Event staff welcoming guests at a registration desk |

## 5. Brand and sharing
| File | Size | Prompt |
|---|---|---|
| `og-share.png` | 1200x630 | Clean horizontal banner: soft navy-to-mint gradient background, subtle tool and house icons, large empty area at left for the logo (add the logo yourself). No text. |
| `auth-side.webp` | 1000x1400 | Portrait photo of a smiling Indian family at the door welcoming a technician, soft window light |

## Tips for ChatGPT
- Generate one image at a time and say "keep the same style as before".
- Ask for "no text in the image". Add your own text and logo later.
- If a face looks odd, ask: "regenerate with natural, realistic faces and hands".
- For the round category photos, ask for "centered subject with enough empty margin" so the circle crop looks good.
