# Close Enough Cargo

*We deliver. Mostly.*

A physics delivery game for the browser. Stack a load with the crane, get it there over hills, broken bridges, storms and geese, and get paid for what's left.

**[Play it now](https://coder-4847.github.io/Close-Enough-Cargo/)**. Free, no download, no account.

[![The title screen, with an overloaded pickup setting off](docs/title.jpg)](https://coder-4847.github.io/Close-Enough-Cargo/)

| | |
|---|---|
| ![Loading the truck with the crane](docs/load.jpg) | ![A lorry with two statues and a car in the snow](docs/drive.jpg) |
| ![A loaded boat near some sea stacks](docs/sail.jpg) | ![A cargo plane over the mountains](docs/fly.jpg) |

## What's in it
- 24 routes over seven regions: 12 roads, 6 crossings and 6 flights
- Eight vehicles to own, from a pickup to a heavy cargo plane, each with its own upgrades
- 67 contracts, daily jobs, awards, paint, drivers on wages and a base that grows
- Cargo with opinions: a sleeping bear, a cat, a wedding cake, balloons
- Instant replays of whatever just went wrong

## Controls
| | Keyboard and mouse | Controller | Touch |
|---|---|---|---|
| Crane | Mouse, or W A S D | Left stick | Drag |
| Grab, let go | Click, or Space | A | Grab |
| Turn cargo | Q and E | LB and RB | Arrow buttons |
| Drive, sail | D and A | RT and LT | Gas and Brake |
| Tilt, fly | W and S | Left stick | Arrow buttons, or the stick |
| Pause | Esc | Start | Pause button |

Keys can be changed in Settings, along with sound, picture, button size, large text and a calm mode without shaking or slow motion. Phones need to be held sideways.

## Work on it
```bash
npm install
npm run dev
```

| | |
|---|---|
| `npm test` | Rules, physics, pace and balance. Drives, sails and flies every route and delivers every contract |
| `npm run build` | Type-checks and builds to `dist` |
| `node scripts/playtest.mjs [url] [outDir] [scenario]` | Plays the built game in Chromium and takes screenshots |
| `node scripts/menus.mjs [url]` | Opens every menu, buys every part for every vehicle, hides the tab and takes the graphics away |
| `node scripts/soak.mjs [url]` | Visits every route three times, looking for leaks |
| `node scripts/browsers.mjs firefox\|webkit <driver> <browser> [url]` | A short session in Firefox or Safari's engine |
| `bash scripts/measure.sh` | Measures every contract for the balance tests. Run it after changing physics, routes or contracts |
| `node scripts/pictures.mjs [url]` | Retakes the pictures above, the social preview and the icons |

Add `?debug` to the address for live tuning, or `?autopilot` to watch it drive.

**Layout.** `src/sim` and `src/physics` are the game and know nothing about the screen. `src/company` is the business. `src/render`, `src/audio`, `src/ui` and `src/input` show, sound and steer it. `src/platform` is everything the host site provides: a version for a game portal replaces `web.ts` and nothing else.

Pushing to `main` tests, builds and deploys to GitHub Pages. `PROGRESS.md` records the decisions, `CREDITS.md` the few downloaded assets, all CC0.
