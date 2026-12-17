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
- Powered by `globe.gl@2.41.4` with dynamic **Esri World Imagery** satellite tile streaming (`globeTileEngineUrl`, up to zoom level 14) on top of the Blue Marble base layer and high-DPI rendering.
- **Zoom-adaptive airport markers**: Red airport dots smoothly fade in opacity and shrink in radius/altitude as you zoom in so city and airport imagery remain clear.
- **Top year filter**: Syncs across the 3D globe, **Upcoming / Past** flight lists, counts, and summary bar.

### 2. Flight Logbook & Smart Layover Grouping
- **24-hour layover grouper**: Chronologically groups connecting legs departing from the previous leg's arrival airport within 24 hours (e.g., `IAH → CDG` + `CDG → LHR` displays under **Houston → London** with a spanning date header like `Jan 23 – Jan 24, 2027 · 2 flights` and computed layover duration). Works for both past and upcoming flights regardless of how each leg was added.
- **Upcoming day-of-travel cards**: Displays countdown badges (`TODAY`, `TOMORROW · CHECK-IN OPEN`, `IN X DAYS`), seat, aircraft, and a one-tap **PNR copy** button.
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
- **Flight Wrapped**: Shareable Year-in-Review modal (accessible from **Flight Stats** and **Travel Ranks & Scopes**) with flights, miles, hours, Earth laps, top airline/aircraft/route, longest flight, and one-tap **Copy Recap**.
- **Nearby Airport Tab**: Uses browser geolocation (with manual airport fallback) to show nearby airports.
- **User-specific Captain Avatar**: Automatically switches between Dmitriy's and Brittany's custom golden retriever icons on login, with tap-to-enlarge profile modal.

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
