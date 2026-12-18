# GetCar image prompts

The site looks for each file below at build time (`src/lib/images.ts`). Until a file exists, the page shows a fallback, so you can add images one at a time. Save each file at the exact path and restart `npm run dev`.

**Style for every image** (append to each prompt):
> Photorealistic, natural light, muted and desaturated colours close to black, graphite and light grey, no text, no logos, no visible licence plate numbers, no people's faces in focus unless stated.

**Suggested model:** Nano Banana 3 or GPT Image 2.6 in Higgsfield. The connector in this session is read-only, so generate in Higgsfield. A free account has 10 credits, so start with the first three rows; they change the home page the most.

AI images of real models may get badges and details wrong. For the 12 car photos, licensed stock photos or manufacturer press images are a safer choice for a public site.

## Home page (priority order)

| File | Ratio | Prompt |
|---|---|---|
| `public/images/hero.jpg` | 21:9, 2k+ | A dark grey modern electric fastback sedan driving on an empty mountain road above Almaty at dusk, the Trans-Ili Alatau peaks behind, low camera angle from the side, the car in the right half of the frame, deep shadows on the left half for text. |
| `public/images/mountains.jpg` | 21:9 | Aerial view of a winding mountain road through snowy pine forest in the Trans-Ili Alatau near Almaty, one dark SUV on the road, overcast winter light, darker on the left third. |
| `public/images/included.jpg` | 4:3 | A white compact SUV parked on clean asphalt at a mountain viewpoint near Almaty, front three-quarter view, soft overcast light, plain grey sky. |
| `public/images/why.jpg` | 4:3 | Hands passing a car key across the open door of a dark sedan in a city street in Almaty, shallow depth of field, faces out of frame. |
| `public/images/categories/electric.png` | 16:9, transparent | Side profile of a generic modern electric hatchback in dark grey, isolated on a transparent background, soft ground shadow. |
| `public/images/categories/suv.png` | 16:9, transparent | Side profile of a generic large SUV in silver, isolated on a transparent background, soft ground shadow. |
| `public/images/categories/sedan.png` | 16:9, transparent | Side profile of a generic mid-size sedan in white, isolated on a transparent background, soft ground shadow. |
| `public/images/categories/compact.png` | 16:9, transparent | Side profile of a generic small city hatchback in light grey, isolated on a transparent background, soft ground shadow. |

## Car photos (`public/cars/{slug}.jpg`, 8:5)

Prompt template: *"A {colour} {car name}, front three-quarter view, parked on a quiet street in Almaty with mountains in the background, overcast light."*

| File | Car | Suggested colour |
|---|---|---|
| `polestar-2.jpg` | Polestar 2 | dark grey |
| `toyota-yaris-cross.jpg` | Toyota Yaris Cross | white |
| `range-rover-velar.jpg` | Range Rover Velar | black |
| `hyundai-ioniq-5.jpg` | Hyundai Ioniq 5 | matte grey |
| `toyota-camry.jpg` | Toyota Camry | silver |
| `toyota-land-cruiser-prado.jpg` | Toyota Land Cruiser Prado | white |
| `kia-k5.jpg` | Kia K5 | graphite |
| `hyundai-tucson.jpg` | Hyundai Tucson | dark grey |
| `mercedes-benz-e-class.jpg` | Mercedes-Benz E-Class | black |
| `kia-rio.jpg` | Kia Rio | white |
| `chevrolet-cobalt.jpg` | Chevrolet Cobalt | silver |
| `byd-seal.jpg` | BYD Seal | dark grey |

Keep files under ~300 KB (JPEG quality ~80, 1600 px wide for cars, 2400 px for the hero).
