# liftlog

**A local-first workout log with progression suggestions and training analytics.**

Live demo: https://tanishqtule.github.io/liftlog/ — designed for phone use and add-to-home-screen installation.

<p><img src="docs/today.png" width="260" alt="Workout logging screen"> <img src="docs/body.png" width="260" alt="Body-weight trend screen"></p>

Log sets during a session, review personal records, inspect weekly training volume and use the previous session to plan the next one. The app is designed to remain useful offline after it has been loaded.

## Features

- Fast session logging with unfinished-session autosave.
- Double-progression suggestions using exercise-specific rep ranges.
- A simple stall signal that can suggest a lighter session after repeated lack of progress.
- Personal records for load, estimated one-rep max and training volume.
- Weekly volume summaries by muscle group and activity type.
- Body-weight history with a trailing seven-day average and weekly rate-of-change estimate.
- Rest timer, plate calculator and JSON backup/restore.
- Progressive Web App manifest and service worker for installability and offline caching.

## Training calculations

Estimated one-rep max uses the Epley formula: `weight × (1 + reps / 30)`. The app limits this estimate to lower-repetition sets because the formula becomes less dependable at higher repetitions. The progression suggestions are simple rules encoded in `lift.js`; they are not personalised coaching.

## Run locally

Open `index.html` in a browser or serve the folder with a local static server:

```bash
python3 -m http.server
```

Tests require Node.js 18 or newer:

```bash
npm install
npx playwright install chromium
npm test
```

## Architecture

| File | Responsibility |
|---|---|
| `lift.js` | Training history, records, progression, body-weight and plate calculations |
| `app.js` | Session logging, charts, tabs and persistence |
| `sw.js` | Offline cache behaviour |
| `manifest.webmanifest` | PWA installation metadata |
| `tests/` | Calculation and browser checks |

## Privacy and security

Workout and body-weight records are stored locally in the browser; there is no account or server-side sync. Export a backup before clearing browser storage. See [`SECURITY.md`](SECURITY.md) for input validation and reporting details.

## Scope and limitations

Progression suggestions are general training rules, not medical advice or a substitute for qualified coaching. Estimated one-rep max is an approximation. Stop an exercise that causes pain and seek appropriate professional guidance.

## Learning notes

See [`docs/LEARNING.md`](docs/LEARNING.md) for the progression logic, rolling averages, ISO week calculations and PWA architecture.

## Development transparency

AI-assisted code generation was used during parts of development. The repository includes learning notes and tests to support review and understanding of the implementation.

## License

MIT. See [`LICENSE`](LICENSE).
