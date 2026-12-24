# Flight By Schwarz

A personal, installable Progressive Web App (PWA) flight logbook, 3D globe visualizer, automated Gmail itinerary sync, and partner flight-sharing app built for **Dmitriy** (`dschwarz2011`) and **Brittany** (`bbschwarz17`).

Live app: **https://dschwarz2011.github.io/flight_by_schwarz/**

---

## Architecture Overview

```text
┌───────────────────────────┐        Bearer HMAC Token        ┌──────────────────────────────────┐
│   PWA Frontend (GitHub    │ ──────────────────────────────► │   Cloudflare Worker Proxy        │
│   Pages · index.html)     │ ◄────────────────────────────── │   (cloudflare-worker.js)         │
└───────────────────────────┘                                 ├──────────────────────────────────┤
                                                              │ • /auth/login  (90-day HMAC)     │
                                                              │ • /flights     (Gist pull/push)  │
                                                              │ • /lookup      (AeroDataBox)     │
                                                              │ • /collaborators/* (share inbox) │
                                                              └───────────┬──────────────────────┘
                                                                          │ GH_PAT + GIST_ID*
                                                                          ▼
┌───────────────────────────┐   Scheduled / Manual Sync       ┌──────────────────────────────────┐
│   GitHub Actions          │ ──────────────────────────────► │   Private GitHub Gist per User   │
│   (gmail-flight-sync.yml) │   Reads label:FlightSync        │   (flight-by-schwarz-db.json)    │
└───────────────────────────┘   + AeroDataBox Backfill        └──────────────────────────────────┘
```

### Key Components
- **[index.html](index.html)**: Single-file mobile-first PWA UI (Tailwind CSS + `globe.gl` 3D Earth + Tesseract OCR / IATA BCBP scanner).
- **[cloudflare-worker.js](cloudflare-worker.js)**: Serverless API proxy & cron dispatcher that keeps all secrets (`GH_PAT`, per-user Gist IDs, passwords, `SESSION_SECRET`, and `RAPIDAPI_KEY`) off the public frontend.
- **[.github/workflows/gmail-flight-sync.yml](.github/workflows/gmail-flight-sync.yml)**: Scheduled & manual Python workflow that parses `label:FlightSync` emails from each user's Gmail, resolves airports/airlines/aircraft via OurAirports + OpenFlights + AeroDataBox, and safely merges flights into each user's private Gist.
- **[manifest.json](manifest.json)** & **[sw.js](sw.js)**: PWA manifest and network-first service worker (`flight-by-schwarz-v7`).
- **Avatars**: Captain golden retriever ([icon-192.png](icon-192.png) / [icon-512.png](icon-512.png)) for Dmitriy, and flamenco golden retriever ([icon-brittany-192.png](icon-brittany-192.png) / [icon-brittany-512.png](icon-brittany-512.png)) for Brittany.

---

## Features

### 1. Interactive 3D Globe
- Powered by `globe.gl@2.41.4` with a **Satellite / Night Globe** switcher (`Esri World Imagery` up to zoom 11 or dark Earth-at-night).
- **Smart Auto-Rotate**: Spins automatically and pauses for 10 seconds whenever you drag or zoom.
- **Interactive Pins & Fly-To**: Tap any airport pin to peek visit counts and jump to lounges/flights; tap 🌍 on any flight card or detail view to fly to and highlight that route (with `← Back` or drag-up to return).
- **Animated Year Replay & Live Planes**: Pick a year to replay routes chronologically with an extending arc and directional ✈️ animation, plus live ✈️ markers for active flights in the air.
- **Synced Filters & Zoom Styling**: Year, class, airline, aircraft, airport, work/leisure, and search filters update both the list and the 3D globe; thin flight arcs and dots adapt smoothly on zoom.

### 2. Flight Logbook & Smart Layover Grouping
- **24-hour layover grouper**: Chronologically groups connecting legs departing from the previous leg's arrival airport within 24 hours (e.g., `IAH → CDG` + `CDG → LHR` displays under **Houston → London** with a spanning date header like `Jan 23 – Jan 24, 2027 · 2 flights` and computed layover duration). Works for both past and upcoming flights regardless of how each leg was added.
- **Upcoming day-of-travel cards**: Displays countdown badges (`TODAY`, `TOMORROW · CHECK-IN OPEN`, `IN X DAYS`), perforated boarding-pass footer with seat, aircraft, and one-tap **PNR copy**, time-zone shift pills (`+6h`), and an **Inbound** aircraft check on FR24.
- **Pixel / Material 3 Expressive UI**: Layered tonal dark surfaces (`#0D0F14` → `#161922` → `#1E2330`), Pixel **At a Glance** next-flight / year-pace banner, segmented `Active / Finished` switcher, expanding bottom dock pills, and `tabular-nums` instrument typography.
- **Cabin class badges**: Color-coded badges for Economy, Premium Economy, Business, First Class, and Private.
- **Work / Business trip indicator**: Separate from cabin class — flights with `reason === 'Business'` show a `💼` briefcase badge, editable via a **Work / Business Trip** checkbox in the flight detail modal and Add/Edit form (defaults to `Leisure`).
- **Duplicate protection**: Keyed off normalized `flightNo` + `date` (including leading-zero normalization like `KL0661` ≡ `KL661`).

### 3. Automated Gmail Sync (`gmail-flight-sync.yml`)
- Triggered automatically by Cloudflare Worker cron or manually in GitHub Actions (with optional `lookback_days` override).
- Queries `label:FlightSync` in both Dmitriy's and Brittany's Gmail accounts.
- Parses multi-leg itineraries (including Air France / KLM, Southwest, United, Delta, American, etc.), city-name routes, and `DD Mon YYYY` dates.
- Enriches missing aircraft/times for upcoming flights via the Worker's `/lookup` AeroDataBox proxy and preserves `sharedInbox` in each user's Gist.

### 4. Quick Scan & Manual Entry / Import
- **Quick Scan**: Upload a boarding pass or airline app screenshot — decodes IATA BCBP QR/barcodes and runs OCR to extract flight number, route, date, seat, cabin class, and PNR, automatically merging into an existing `flightNo + date` flight when present.
- **AeroDataBox / OpenFlights Lookup**: Enter a flight number and date in the Add/Edit modal to auto-fill route, times, and aircraft.
- **Universal Importer**: Supports MyFlights, MyFlightradar24, Aviate CSV/TSV, and JSON backups, normalizing 12h/24h times and cabin class names automatically.

### 5. Collaborators (Partner Flight Sharing)
- Dedicated **Collaborators** tab with an unread badge on the bottom dock.
- **Filtered multi-select sharing**: Filter your flights by **All / Upcoming / Finished**, **Year**, and search query, select one or multiple flights, choose the collaborator (**Brittany** `@bbschwarz17` or **Dmitriy** `@dschwarz2011`), and send.
- **Privacy by default**: Strips confirmation numbers (`pnr` / `conf`) and seat numbers (`seat` / `seatType`) before sharing.
- **Recipient inbox**:
  - New flights can be inspected and **Accepted** (added directly to your diary) or **Rejected**.
  - Flights that already exist in the recipient's diary (`flightNo` + `date`) hide Accept/Reject, display `"Flight already exists in your diary · auto-clears after 5m"`, and provide a **Clear** button (or auto-prune after 5 minutes).

### 6. Profile, Passport, Flight Stats & Milestones
- **Dynamic US State Resolution**: Reads `iso_region` (`US-XX`) from OurAirports CSV so all US airports (including regional airports) count toward **US States Explored**.
- **14 Adventure Scopes & Ranks**: Clickable scope cards (Continents, Countries, US States, Mediterranean, LatAm/Caribbean, Islands, Arctic, Southern Hemisphere, Safari, Desert & Canyon, Transatlantic, Widebody, Fleet Variety, Front of Cabin) showing completed items vs. what remains, filterable by year.
- **Flight Wrapped & Story Sharing**: Year-in-Review modal (accessible from **Flight Stats** and **Travel Ranks & Scopes**) with flights, miles, hours, Earth laps, International vs. Domestic split, Peak Month, New Countries & Airports unlocked (clickable), Top 3 Airlines, Top 3 Longest Flights, Top 3 Domestic & International Airports, inline card preview, and one-tap **Share** for Instagram Stories (with a live globe backdrop).
- **Passport Country View**: Clicking any country in **Passport** shows a country map watermark and scrollable list of all visited airports in that country.
- **Airports & Lounge Lookup**: Geolocation-aware nearby airports tab with quick links to **Chase Sapphire Lounge**, **AA Admirals Club**, and **Priority Pass** (plus direct layover lounge shortcuts on multi-leg trips).
- **Expanded Profile & Settings Gear**: Profile displays a 2×2 travel snapshot (completed flights, miles/Earth laps, hours/days aloft, airports/airlines/states) and Career & Year Highlights, while Cloud Sync, CSV/JSON Import, Full Backup Export, and Clear Data live cleanly under the Pixel-style Settings gear (`⚙️`).

---

## Setup & Secrets Reference

### Cloudflare Worker (`flight-sync-dispatcher`)
Deploy [cloudflare-worker.js](cloudflare-worker.js) and configure these **Variables & Secrets**:
- `GH_OWNER` — GitHub username (`dschwarz2011`)
- `GH_REPO` — Repository name (`flight_by_schwarz`)
- `GH_WORKFLOW` — Workflow filename (`gmail-flight-sync.yml`)
- `GH_REF` — Branch (`main`)
- `GH_PAT` — GitHub Personal Access Token (`gist` + `workflow` scopes)
- `GIST_ID` — Dmitriy's private Gist ID
- `GIST_ID_BRITTANY` — Brittany's private Gist ID
- `PASSWORD_DMITRIY` — App login password for `dschwarz2011`
- `PASSWORD_BRITTANY` — App login password for `bbschwarz17`
- `SESSION_SECRET` — Random secret string for signing 90-day HMAC session tokens
- `RAPIDAPI_KEY` — RapidAPI key for AeroDataBox (`/lookup`)

### GitHub Actions Repository Secrets
- `GH_PAT` — GitHub PAT with `gist` scope
- `GIST_ID` / `GIST_ID_BRITTANY` — Private Gist IDs
- `GMAIL_CLIENT_ID` / `GMAIL_CLIENT_SECRET` — Google OAuth client credentials
- `GMAIL_REFRESH_TOKEN` / `GMAIL_REFRESH_TOKEN_BRITTANY` — Per-account Gmail read-only refresh tokens
