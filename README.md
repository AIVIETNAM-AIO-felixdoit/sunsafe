<p align="center"><img src="docs/banner.jpg" alt="SunSafe" width="100%"></p>

# SunSafe

**SunSafe tells families who disinfect drinking water with sunlight the exact time their bottle is safe, using the live solar forecast for where they live.**

[![Live demo](https://img.shields.io/badge/demo-live-f59e0b)](https://aivietnam-aio-felixdoit.github.io/sunsafe/)
[![React](https://img.shields.io/badge/React-TypeScript-38bdf8)](https://react.dev)
[![Open-Meteo](https://img.shields.io/badge/data-Open--Meteo-34d399)](https://open-meteo.com)
[![Innovate for Impact 2026](https://img.shields.io/badge/Innovate%20for%20Impact-2026-0b1d2a)](https://devpost.com)
[![License: MIT](https://img.shields.io/badge/license-MIT-lightgrey)](LICENSE)

- **[Live demo](https://aivietnam-aio-felixdoit.github.io/sunsafe/)**: runs in the browser, no install, no account
- **Demo video**: link added on the Devpost page
- **[Source code](https://github.com/AIVIETNAM-AIO-felixdoit/sunsafe)**: React + TypeScript, MIT licensed
- Built from scratch during **Innovate for Impact 2026** (Devpost, December 2026)

## The problem

About 2 billion people use drinking water that may be contaminated. Solar water disinfection (SODIS) is one of the cheapest fixes there is: fill a clear PET bottle, leave it in the sun, and UV-A light plus heat inactivate the bacteria and viruses that cause diarrhoea. The WHO lists it as a household treatment method.

The weak point is timing. People are taught a fixed rule: 6 hours if it is sunny, 2 days if it is cloudy. Real sunlight changes with latitude, season, haze and cloud. A December morning in Dhaka delivers far less energy than a clear noon in Nairobi. If the bottle comes in too early, people drink water that has not been treated enough. If it stays out too long, they lose a day of safe water. Existing SODIS helpers are hardware UV meters that a family has to buy.

## What it does

Open the page and pick a place, either a city button or any point on the map. SunSafe downloads the hourly solar forecast for that spot, adds up the energy the bottle will receive from the time you put it out, and shows the minute it crosses the safe dose. A bottle on screen fills hour by hour as the forecast plays forward.

![Nairobi: a bottle put out at 07:00 is ready at 12:23, after 5.4 hours](docs/01-nairobi-ready.png)

Other things you can do:

- Change the time the bottle goes out. The answer updates at once.
- Compare against the fixed rule. A card shows how much of the dose six hours really deliver. In Dhaka on 19 December 2026 from 07:00, six hours give 2.67 kWh/m², 89% of the dose, so SunSafe says to wait until 13:36.
- Mark the water as clear, slightly hazy or muddy. Muddy water blocks light, so SunSafe tells you to filter it first instead of giving a time.
- If 48 hours of forecast never reach the dose, SunSafe says to boil or chlorinate that batch.

![Dhaka: the 6-hour rule falls short](docs/02-dhaka-rule-fails.png)

## How it works

```mermaid
flowchart LR
  A[Pick a place on the map] --> B[Open-Meteo hourly forecast<br/>shortwave radiation, UV, cloud]
  B --> C[Sum W/m² x 1 h from the start hour]
  C --> D{Sum >= 3000 Wh/m²?}
  D -- yes --> E[Interpolate the minute it crossed<br/>Safe to drink at HH:MM]
  D -- no within 48 h --> F[Not enough sun:<br/>boil or chlorinate]
```

The SODIS guideline from Eawag/SANDEC asks for 6 hours of sunlight at an intensity of at least 500 W/m². That is a total of 500 × 6 = 3,000 Wh/m², or 3 kWh/m². SunSafe treats that total as the target dose. Open-Meteo's `shortwave_radiation` is the mean global horizontal irradiance over the previous hour, so one hourly value in W/m² equals that hour's energy in Wh/m². The app keeps a running sum from the start hour and, in the hour where the sum passes 3,000, interpolates linearly to get the minute.

The model is in [src/dose.ts](src/dose.ts). The interface is in [src/App.tsx](src/App.tsx). The map uses MapLibre GL with OpenFreeMap tiles.

## What is real and what is estimated

| Part | Status |
|---|---|
| Solar forecast | Real, fetched live from Open-Meteo for the chosen coordinates |
| Dose target (3 kWh/m²) | From the published SODIS guideline, not measured by me |
| Time of safety | Estimate from forecast irradiance. Not a lab test of the water |
| Water clarity | Self-reported by the user |
| Bottle temperature bonus (water above 50 °C) | Not modelled yet |

## Run it locally

Requires Node.js 20 or newer.

```bash
git clone https://github.com/AIVIETNAM-AIO-felixdoit/sunsafe.git
cd sunsafe
npm install
npm run dev        # http://localhost:5173
npm test -- run    # or: npx vitest run
npm run build      # static site in dist/
```

No `.env` file and no API key are needed. The GitHub Actions workflow in `.github/workflows/pages.yml` runs the tests, builds the site and deploys it to GitHub Pages.

## Testing

[src/dose.test.ts](src/dose.test.ts) has 6 unit tests for the dose model. All 6 pass.

| Case | Expected | Result |
|---|---|---|
| Clear sky, 500 W/m² every hour | Safe after exactly 6.0 h | Pass |
| Strong tropical sun, 800 W/m² | Safe after 3.75 h, earlier than the fixed rule | Pass |
| Overcast, 200 W/m² for 12 h | Six hours give 1.2 kWh/m²; not safe in the window | Pass |
| Three night hours, then 1,000 W/m² | Night adds nothing; safe after 6.0 h counted from the start | Pass |

I also ran the live app for a few places on 18 December 2026 and wrote down what six hours of sun would deliver:

| Place | Bottle out at | Six hours deliver | SunSafe says |
|---|---|---|---|
| Nairobi | 09:00, 18 Dec | 4.93 kWh/m² (164%) | Safe at 12:47, after 3.8 h |
| Lima | 07:00, 18 Dec | 3.43 kWh/m² (114%) | Safe at 12:32, after 5.5 h |
| Dhaka | 07:00, 19 Dec | 2.67 kWh/m² (89%) | Wait until 13:36, after 6.6 h |
| Point in Bihar, India | 07:00, 19 Dec | 2.38 kWh/m² (79%) | Wait until 15:19, after 8.3 h |
| Hanoi | 13:00, 18 Dec | 0.57 kWh/m² (19%) | Not enough sun in 48 h; boil instead |

On the same day the fixed rule was longer than needed in two places and too short in three.

## Problems I hit

The map was blank even though the page loaded. MapLibre's own stylesheet sets `.maplibregl-map { position: relative }`. That overrode my `absolute inset-0` class, so the map container had a height of zero. Setting the position inline fixed it.

In the production build, the map's web worker failed to load ("Worker failed to load"). MapLibre 6 loads its worker as a separate ES module, and Vite did not copy it into `dist/`. I now ship `maplibre-gl-worker.mjs` and `maplibre-gl-shared.mjs` from `public/assets/`.

Units on screen showed up as "mÂ²" after I edited the source file from a Windows shell that re-saved it in the wrong encoding. I converted the file back to UTF-8 and now write files without a byte-order mark.

One detail that matters for the maths: Open-Meteo gives each hourly radiation value for the hour that ends at its timestamp, not the hour that starts there. `startIndexFor` and the interpolation in `computeDose` follow that convention, and a unit test checks it.

## Limitations

- The target dose is the guideline value. It is not calibrated against field measurements of E. coli.
- Global horizontal irradiance is used as a proxy for UV-A. The real UV share changes with ozone, aerosols and altitude.
- The model assumes the bottle lies flat in full sun with no shade. A tilted or shaded bottle gets a different dose.
- Bottle heating, which speeds up disinfection above about 50 °C, is not modelled.
- Users without internet or a smartphone cannot use it yet.

## What's next

- Compare predictions with field data from SODIS programmes.
- Send the time by SMS for families with basic phones.
- Add offline caching so a forecast fetched in the morning still works without signal.
- Translate the interface into Bengali, Swahili, Spanish and Vietnamese.

## Credits and licenses

- Forecast data: [Open-Meteo](https://open-meteo.com) (CC BY 4.0)
- Map tiles: [OpenFreeMap](https://openfreemap.org), © [OpenMapTiles](https://openmaptiles.org), data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)
- Libraries: React, Vite, Tailwind CSS, MapLibre GL JS, Vitest
- SODIS guidance: Eawag/SANDEC, "SODIS manual" and WHO household water treatment guidance

Code is released under the [MIT License](LICENSE).
