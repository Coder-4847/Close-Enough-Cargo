# CLOSE ENOUGH CARGO: Master Build Prompt

You are the lead developer, physics programmer, technical artist and UI designer on **CLOSE ENOUGH CARGO**, a side-view physics delivery tycoon for the browser. Build it in the 10 phases below, one phase at a time.

**Tagline:** *We deliver. Mostly.*

---

## 1. RULES THAT APPLY TO EVERY PHASE

### Stop after every phase
1. Do only the current phase. Never start the next one early.
2. At the end of a phase: test, commit, push, deploy, check the live link, report, then **STOP**.
3. Continue only when I reply **"next"**. If I give feedback instead, fix it, redeploy, report again, and stop again.

### Commit, push and deploy
1. Commit in small working steps with clear messages. Never commit a broken build.
2. At the end of the phase, push everything to `main`. GitHub Actions must build the game and deploy it to GitHub Pages.
3. Wait for the deployment to finish. Then confirm that the live `github.io` page loads the **new** version. Show a small build label on the main menu, such as `Phase 3 · a1b2c3d`, so we can both check.
4. If you can't push to `main`, can't enable Pages, or can't open the live link, say exactly what is blocked and what I must click. Never claim a deployment worked if you haven't confirmed it.
5. Tag each finished phase: `phase-1`, `phase-2`, and so on.

### Phase report (use this format, keep it short)
- **Live link**
- **What's new:** up to 6 bullets
- **Test this:** 3 to 5 specific things for me to try
- **Checked:** what you really tested, and how
- **Not checked / known problems:** be honest, including anything that needs a real phone or controller
- End with: `Phase X complete. Reply "next" to start Phase Y.`

### Memory between sessions
- Save this prompt in the repo as `MASTER_PROMPT.md`.
- Keep `PROGRESS.md` updated with the current phase, decisions, known bugs and tuning notes.
- At the start of every session, read both files before touching code.

### Quality bar
- **Feel comes before content.** One perfect hill beats ten boring routes.
- No placeholder art, dead buttons, "coming soon" screens or unfinished features in a completed phase, except where the phase says greybox is fine.
- After each phase, play the game with an automated browser, take screenshots, look at them, and fix what looks wrong.
- Never break a feature from an earlier phase. Old saves must keep working.
- If a feature isn't fun after honest tuning, tell me and suggest a change.

---

## 2. THE GAME

You own a tiny delivery company with one tired pickup truck. Load cargo with a crane, drive it somewhere difficult, and get paid for whatever survives. Grow from a one-door garage into a company with trucks, boats and cargo planes.

### Core loop (2 to 4 minutes)
**Pick a contract → load with the crane → make the trip → unload and get paid → upgrade → take a harder contract**

### What makes it special
1. **Greed.** You choose how much to load. Going over the safe weight pays a growing multiplier, but the vehicle sags, struggles and becomes unstable.
2. **How you load matters.** Cargo is real physics, never glued down. Load too far back and the truck wheelies. Load too high and it tips. Load a plane tail-heavy and it wants to climb.
3. **Failure is funny, not annoying.** Losing cargo costs money but rarely ends the trip. Restarting is instant.
4. **Every vehicle feels different.** The truck fights hills, the boat fights waves, and the plane fights its own balance.

### Vehicles

| Class | Starter | Upgrade model | Loaded at | Main challenge |
|---|---|---|---|---|
| Pickup | Old pickup | Off-road pickup | Garage | Bounce, hills, small bed |
| Truck | Flatbed | Articulated lorry | Warehouse | Weight, momentum, trailer swing |
| Boat | Small cargo boat | Container barge | Dock | Waves, rolling, water coming in |
| Plane | Propeller cargo plane | Heavy cargo plane | Hangar | Balance, birds, other aircraft, landing |

All vehicles, logos and brands must be original. Do not copy real manufacturers or existing games.

### Payment
`base pay × cargo condition × overload multiplier + time bonus + style bonus`

- Condition is tracked for each item from 0 to 100%. Lost items pay nothing.
- Style bonuses: big air, clean landing, near miss, no brakes, nothing lost.
- One to three stars per delivery. The stars must have clear requirements shown before the trip.

---

## 3. TECHNOLOGY

- **TypeScript (strict) + Vite.**
- **Three.js for rendering. Planck.js for 2D physics.** Gameplay happens on a flat 2D plane, but the world is drawn with real 3D models, lights and materials seen from the side. This is what makes HDRI lighting, reflections, bloom and anisotropic filtering useful.
- Keep physics and rendering separate, with physics behind a small wrapper so it can be tested alone.
- HTML/CSS for menus and HUD, layered over the canvas.
- Web Audio for sound.
- Static site only: no server and no accounts. Set the Vite base path so assets load correctly from a GitHub Pages project URL.
- Save in `localStorage` with a version number, migrations, corrupted-save recovery, and export/import.
- Use only original, procedural or CC0 assets. List every outside asset and its licence in `CREDITS.md`. If you can't download an HDRI or texture, generate a good procedural version and tell me.

### Physics requirements
- Fixed 120 Hz physics step, with interpolated rendering. The game must behave the same at 30, 60 and 144 fps.
- Wheels use real wheel joints with spring, damping and motor torque.
- Put all tuning values in one config file. Add a debug panel, opened with `?debug`, with live sliders.
- Keep mass differences sensible so stacks stay stable. Resting cargo must not jitter.
- Fast objects must not pass through the ground or the truck bed.
- Cargo is damaged by impact force, not by small touches. Ignore tiny resting contacts.

### What "weighty" means here
- Vehicles visibly squat when accelerating, dive when braking, and sag when loaded.
- A full load must clearly change acceleration, braking distance and hill climbing.
- Landings compress the suspension and add a small camera dip, dust and a deep thud.
- Input responds immediately, but heavy things take time to move.

---

## 4. ART DIRECTION

**Style: retro-modern diorama.** Imagine a beautifully lit 1970s travel poster built as a detailed miniature world. It is retro through shape, colour and design. **It is not pixel art, not low-poly, and not photorealistic.**

- **Vehicles:** chunky, rounded, 1960s to 80s-inspired shapes with bevelled edges, painted metal, chrome, rubber, glass, worn paint, dirt, working lights and moving suspension.
- **World:** at least 5 layers of depth, from foreground grass and signs to distant hills, clouds and sky.
- **Colour:** each region has its own limited palette. Warm highlights, cool shadows.
- **Lighting:** HDRI-based environment lighting matched to the art style, one strong sun, soft shadows, contact shadows and atmospheric haze.
- **Effects:** controlled bloom on lights, sun glints and sparks only. Filmic tone mapping, light vignette, subtle grain. No heavy blur, and bloom must never wash out the image.
- **Textures:** maximum supported anisotropic filtering on roads, ground and water, with a sensible limit on mobile.
- **Life:** moving trees and grass, birds, distant traffic, smoke, dust, tyre tracks, splashes, clouds.
- The player's vehicle and cargo must always be easy to see against the background.

### UI
Clean, restrained and confident, inspired by vintage shipping labels, tickets and dashboard gauges. Two fonts at most, one accent colour, generous spacing. Smooth 150 to 250 ms transitions. No clutter, and no generic mobile-game buttons or glossy badges.

The driving HUD shows only: route progress, speed, cargo condition, items left, current pay, and warnings when they matter.

---

## 5. CONTROLS

Every screen must work fully with every input type. Detect the device in use and switch the on-screen prompts instantly.

| Action | Keyboard / mouse | Controller | Mobile |
|---|---|---|---|
| Accelerate / brake or reverse | D / A or arrows | RT / LT | Two large pedals |
| Tilt in the air / plane pitch | W / S | Left stick | Pitch slider or buttons |
| Plane and boat throttle | D / A | RT / LT | Throttle lever |
| Move crane and raise / lower hook | Mouse, or WASD | Left stick | Drag |
| Grab / release | Click or Space | A | Tap button |
| Rotate cargo | Q / E or wheel | LB / RB | Two buttons |
| Horn | H | Y | Small button |
| Restart | Hold R | Hold View | Pause menu |
| Pause | Esc | Menu | Pause button |

Mobile is landscape-first with touch targets of at least 48 px, safe-area support, and a clear "rotate your phone" screen. Add controller rumble where supported, remappable keys, and adjustable touch control size.

---

## 6. THE 10 PHASES

### PHASE 1: Foundation and driving feel
**Goal: driving an empty pickup over hills is already fun.** Greybox visuals are fine in this phase only.

- Set up the project, physics wrapper, tests, GitHub Actions, Pages deployment and build label.
- Pickup with wheel joints, suspension, engine torque, grip, braking and air tilt.
- Smooth terrain with hills, dips, bumps and one jump.
- Camera that looks ahead with speed, zooms out in the air and reacts to landings.
- Keyboard, controller and basic touch input. Instant restart. Debug panel.

**Done when:** the truck squats, dives, bounces and lands with weight. It never shakes or falls through the ground during a 5-minute automated drive.

### PHASE 2: Crane, cargo and the full loop
**Goal: load, drive, deliver, get a result, retry.**

- Garage loading area with a crane: moving trolley, swinging cable, hook, grab, rotate and gentle release.
- 8 cargo types with different weight, shape, grip, bounce and fragility: crate, barrel, sofa, watermelon, tyre stack, fridge, glass vase, piano.
- Live weight meter showing safe, overloaded and "are you serious?" zones, plus a balance marker.
- Damage per item, lost cargo, delivery zone, payment formula and results screen.
- A landing guide showing where the held item will go.

**Done when:** a badly packed load behaves clearly worse than a well-packed one, a stack can sit still for 60 seconds, and a new player can finish a delivery without reading instructions.

### PHASE 3: The visual target
**Goal: one route that looks like the finished game.** This sets the standard for everything after it.

- Full rendering setup: HDRI lighting, shadows, tone mapping, bloom, anisotropic filtering, haze and quality presets.
- Final-quality pickup, garage, crane and all 8 cargo items.
- One complete region, **Green Valley**, with all depth layers, animated plants, road details and time-of-day lighting.
- Dust, exhaust, tyre marks, debris, impact effects and visible cargo damage.
- Low, Medium, High and Ultra presets, plus automatic quality adjustment.

**Done when:** you've compared at least 6 screenshots against the art direction and fixed the weak points. Show me your best 3.

### PHASE 4: The tycoon
**Goal: always want one more delivery.**

- Main menu, company base, contract board, vehicle workshop, route map, settings and results screen, all in the final UI style.
- Money, company level, reputation, saves and company naming.
- Six upgrade lines with 5 levels each: engine, suspension, grip, brakes, capacity and cargo straps. Every level must change how the vehicle **looks and feels**, not just a number.
- Before-and-after stats on every upgrade.
- A base that visibly grows as the company levels up.

**Done when:** the first upgrade is affordable after 1 or 2 deliveries, its effect is noticeable straight away, and saves survive a refresh.

### PHASE 5: Pickup campaign and trucks
**Goal: a proper road game.**

- 6 handcrafted pickup routes and 6 truck routes across Green Valley, **Red Desert** and **Frost Pass**.
- Flatbed, then articulated lorry with a real trailer joint, so it can sway and jackknife.
- Route features: broken bridge, mud, ice, steep climb, low tunnel, loose rocks, railway crossing, collapsing road.
- 8 more cargo types suited to trucks, including logs, pipes, a car and a giant statue.
- Each route teaches or tests one clear idea.

**Done when:** all 12 routes can be completed, trucks feel far heavier than pickups, and no route feels like a copy.

### PHASE 6: Boats
**Goal: the sea is a completely different challenge.**

- Dock loading area, where the boat moves in the water and leans as cargo lands on it.
- One wave system shared by physics and visuals, so the boat always sits on the water you see.
- Buoyancy measured at several points along the hull, with drag, thrust, rolling and water coming over the sides.
- Small cargo boat and container barge. 6 routes in **Coral Coast** and **Storm Sea**.
- Swells, rocks, floating debris, tides, whirlpools and storms. Lost cargo floats or sinks based on its weight and size.
- High-quality water: reflections, foam, spray, depth colour and wakes.

**Done when:** the boat floats steadily when idle, lists when loaded badly, can capsize for understandable reasons, and big waves are exciting without being random.

### PHASE 7: Planes
**Goal: the reward the whole game builds towards.**

- Hangar loading with a clear balance guide. The cargo's position must change how the plane flies.
- Side-view flight with throttle, pitch, lift, drag, stall, take-off, turbulence and landing. Easy to fly, hard to fly perfectly.
- Propeller cargo plane and heavy cargo plane. 6 routes in **Cloud Line** and **High Peaks**.
- Occasional birds and oncoming planes, always with a visual and audio warning at least 1.5 seconds ahead. Also storms, wind, mountains and icing.
- Loose cargo slides inside the visible cutaway hold when the plane tilts.
- Damage affects flight. An emergency landing can still earn partial pay.

**Done when:** a new player can take off within 2 tries, balance clearly matters, every collision was avoidable, and landing a heavy plane feels tense and satisfying.

### PHASE 8: Strange cargo and a living company
**Goal: surprises that keep the game fresh.**

- Cargo that reacts, always with a clear warning first:
  - **Sleeping bear:** wakes after hard bumps.
  - **Popcorn:** expands when it gets hot.
  - **Helium balloons:** reduce weight, and too many lift the vehicle.
  - **Cat and fishbowl:** the cat climbs across the load towards the fish.
  - **Giant magnet:** holds metal cargo and grabs passing metal.
  - **Wedding cake:** hates everything.
- Contract modifiers: fog, night, rush job, no brakes, double weight, fragile only, mystery box.
- Special clients with short, funny messages. Daily contract based on the date.
- Hired drivers who earn a small income, capped at 8 hours offline. Playing must always earn much more.
- Achievements, company paint colours and cosmetic parts.

**Done when:** reactions can be used on purpose to help a delivery, and no loss feels random.

### PHASE 9: Sound, onboarding and polish
**Goal: every second feels professional.**

- Engine sound that follows RPM and load. Separate sounds for each material, tyres, suspension, crane, water, wind and warnings.
- Music for the base and each region that responds to danger. Separate volume sliders.
- Playable first delivery that teaches through action, using very little text. It can be skipped.
- Brief slow motion for near misses and final wobbles, used rarely. Instant replay of the best crash or landing.
- Final pass on every transition, button, empty state, loading screen and animation.
- Finish keyboard, controller and touch support on every screen.
- Accessibility: reduced motion, screen-shake slider, colour-blind-safe warnings, larger text, hold/toggle options.

**Done when:** the entire game can be played start to finish with only a keyboard, only a controller, or only touch.

### PHASE 10: Balance, performance and release
**Goal: ready for strangers to play.**

- Balance the full game using simulated playthroughs. Targets: truck at about 25 minutes, boat at about 60, plane at about 2 hours. No forced grinding and no single best money route.
- Performance targets: 60 fps at High on a mid-range laptop, 30 fps or better on a mid-range phone, first playable load under 25 MB. Load later regions only when needed.
- Fix memory leaks, long loads, tab switching, resizing, audio unlock and lost graphics context.
- Test Chrome, Edge, Firefox and Safari's engine. List anything that still needs a real device.
- Bug pass over all 24 routes, 8 vehicles, every upgrade and every menu.
- Strong opening screen, icon, social preview image, README, credits and version 1.0 tag.
- Keep platform-specific code separate so a CrazyGames version can be made later. Don't add ads or their SDK now.

**Done when:** a new player can open the link, understand the game within 30 seconds, and play to the end without hitting a serious bug.

---

## 7. START NOW

1. Read this whole prompt.
2. Check the repo and confirm you can push and deploy.
3. Reply with a Phase 1 plan of no more than 10 lines, plus any real blocker.
4. If nothing is blocked, start Phase 1 straight away.
5. Finish it, test it, push it, check the live link, report, and **STOP. Wait for me to say "next".**
