# Close Enough Cargo

*We deliver. Mostly.* A side-view physics delivery game for the browser.

**Play:** https://coder-4847.github.io/Close-Enough-Cargo/

```bash
npm install
npm run dev
```

- `npm test` runs the physics, cargo, road, truck, sea, flight, odd cargo, pay, company, save, sound, replay and quality tests. They drive all twelve roads, sail all six crossings, fly all six flights and deliver every contract.
- `npm run build` type-checks and builds to `dist`.
- `node scripts/playtest.mjs [url] [outDir] [scenario]` plays the built game in Chromium and takes screenshots.
- Add `?debug` to the URL for live tuning sliders, or `?autopilot` to watch it drive.

Pushing to `main` tests, builds and deploys to GitHub Pages. See `MASTER_PROMPT.md` for the plan and `PROGRESS.md` for where it stands.
