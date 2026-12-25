# GetCar image prompts (luxury showroom)

The site looks for each file below at build time (`src/lib/images.ts`). Until a file exists, the page shows a fallback (a gold line drawing), so you can add images one at a time. Save each file at the exact path and restart `npm run dev`.

**Style for every image** (append to each prompt):
> Photorealistic, dark luxury showroom mood, warm golden spotlights from above, near-black background (#0B0A08), polished dark floor with soft reflections, no text, no logos on screens or walls, no readable licence plates.

**Model:** Nano Banana 3 (supports transparent PNG) or GPT Image 2.6 in Higgsfield. A free account has 10 credits, so start with the first row; it changes the home page the most.

AI images of real models often get grilles, badges and proportions wrong. For the 12 car photos, licensed stock photos or manufacturer press images are safer for a public site.

## Home page (priority order)

| File | Ratio | Prompt |
|---|---|---|
| `public/images/hero-lineup.png` | 21:9 (e.g. 1600×560), **transparent background** | Five luxury cars parked side by side in a shallow arc, viewed from the front at eye level: a silver supercar in the centre with headlights on, flanked by an orange supercar, a graphite sports coupé, a red grand tourer and a dark grey sports car. Cars only, no floor, no walls, soft contact shadows. |
| `public/images/mountains.jpg` | 21:9 | A black luxury SUV on a winding mountain road above Almaty at golden hour, snow on the Trans-Ili Alatau peaks, the left third darker for text. |
| `public/images/included.jpg` | 4:3 | A silver luxury SUV in a dark showroom under a single warm spotlight, front three-quarter view. |
| `public/images/why.jpg` | 4:3 | Close-up of a gloved hand holding a car key fob above the quilted leather seat of a luxury car, warm low light. |
| `public/images/categories/electric.png` | 16:9, transparent | Side profile of a generic sleek electric luxury saloon in graphite, isolated, soft ground shadow. |
| `public/images/categories/suv.png` | 16:9, transparent | Side profile of a generic large luxury SUV in black, isolated, soft ground shadow. |
| `public/images/categories/sedan.png` | 16:9, transparent | Side profile of a generic long-wheelbase luxury limousine in deep blue-black, isolated, soft ground shadow. |
| `public/images/categories/sports.png` | 16:9, transparent | Side profile of a generic mid-engined sports car in silver, isolated, soft ground shadow. |

`public/images/preview.jpg` (1200 × 630) is the picture people see when a GetCar link is shared. It is a photo of the home page hero, not a generated image. Replace it if the hero changes.

## Car photos (`public/cars/{slug}.jpg`, 8:5, about 1600 px wide)

Template: *"A {colour} {car name}, front three-quarter view, in a dark showroom under warm spotlights, reflections on a polished floor."*

| File | Car | Suggested colour |
|---|---|---|
| `rolls-royce-cullinan.jpg` | Rolls-Royce Cullinan | black over silver |
| `porsche-911-turbo-s.jpg` | Porsche 911 Turbo S | GT silver |
| `mercedes-maybach-s-680.jpg` | Mercedes-Maybach S 680 | obsidian black |
| `porsche-taycan-turbo.jpg` | Porsche Taycan Turbo | volcano grey |
| `lamborghini-urus.jpg` | Lamborghini Urus | orange |
| `ferrari-roma.jpg` | Ferrari Roma | rosso red |
| `bentley-flying-spur.jpg` | Bentley Flying Spur | dark green |
| `mercedes-amg-g-63.jpg` | Mercedes-AMG G 63 | matte black |
| `bmw-i7.jpg` | BMW i7 xDrive60 | two-tone black and grey |
| `rolls-royce-ghost.jpg` | Rolls-Royce Ghost | arctic white |
| `mclaren-artura.jpg` | McLaren Artura | graphite |
| `mercedes-eqs-580.jpg` | Mercedes-Benz EQS 580 | silver |

Keep files under about 300 KB (JPEG/WebP quality around 80; PNGs compressed).
