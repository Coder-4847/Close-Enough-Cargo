# Progress

**Current phase:** 10 (Balance, performance and release). Version 1.0.0. This was the last planned phase.

## Decisions
- Layers: `sim` and `physics` never import rendering, UI or the DOM. `render` reads the simulation and never writes to it.
- A restart builds a new `Simulation`. It takes a few milliseconds and nothing can leak between runs.
- The camera runs on the 120 Hz physics clock too, so it behaves the same at every frame rate.
- Springs are tuned in N/m and N·s/m, then converted to the frequency and damping ratio Planck expects.
- Planck wheel joints have no travel limit, so bump stops are an extra force in `Truck.drive`.
- In the air, gas lifts the nose and brake drops it (`air.pedalPitch`). This is what makes flooring it risky.
- System fonts for now. Good web fonts are usually OFL, not CC0, so ask the owner before adding any.
- Pages uses relative asset URLs (`base: './'`).

- Mill Lane is the delivery route. The Phase 1 route lives on as "Test drive".
- Leaving the yard saves a `Departure` (truck and cargo poses). Hold R mid-trip restarts from it, so the load comes back.
- Held cargo hangs straight from the trolley by one rope. The hook is only drawn, which avoids a jittery double pendulum.
- Cargo in the bed ignores the wheels. Spilled cargo only touches the ground and other spilled cargo, so it can never trap the truck.
- Damage uses the speed change of a hit (impulse / mass), minus a per-item toughness. Resting weight never counts.
- The overload multiplier uses the weight that arrives, so spilled ballast earns nothing.
- `chassis.wheelie` is a deliberate cheat: true physics alone never lifted the nose with a tail-heavy load.
- Stars are pay targets, worked out per contract from what a sensible load is worth.
- Save version 2 adds `deliveries`. Version 1 saves migrate.

## How balance and release work (Phase 10)
- The economy is tuned on measurements. `scripts/measure.sh` drives every contract in the real physics at three parts levels and writes `tests/measured.json`. `tests/career.ts` plays whole careers with those numbers as five kinds of player, and `tests/balance.test.ts` fails if the pace, the dry spells or any single job drifts. **Run `measure.sh` after changing physics, routes, cargo or contracts.**
- Levels need 0, 3, 16, 44, 62, 80, 104 and 130 stars. Save version 10 moves old companies to the same place on the new ladder.
- The off-roader was in the plan from the start and was only built now. It is the pickup's model and colliders with other measurements (`OFFROAD` in `tuning.ts`). It opens no routes: `sentOn` gives it pickup work unless the old pickup is parked outside, or the job is in Lowbridge Canyon, where a lifted one gets stuck. It is paid by the pickup's load scale, or its extra bed would earn nothing.
- The title screen is a real trip (`sim/tour.ts`) driven by the autopilot with nobody listening to its events. With Less motion on, the truck stays parked.
- `src/platform` is everything the host provides: storage, hold (hidden tab, or an ad), ready, playing and happy moments. A portal build swaps `web.ts` and the one line in `index.ts`.
- A lost graphics context pauses the game and says so. `SkyLight.relight` rebuilds what Three can't restore by itself.
- Clouds are shared between routes, and the sea's wave texture is thrown away with its route. `scripts/soak.mjs` fails if textures, shapes or memory grow over three rounds of all 24 routes.
- Vehicles and scenery are built the first time they are needed. The whole game is about 3 MB, so there is nothing to download later.

## How sound, the lesson and the replay work (Phase 9)
- `audio/Mixer.ts` has three channels (effects, engine, music) into one limiter. `Effects` holds one-shot sounds, with a ring for each material. `Engine` holds everything continuous: motor with gearbox, tyres, skids, wind, sea, crane. `Music` writes its tunes from a few rules per region and tightens with `dangerOf(sim)`. `Sound` is the only class the game talks to.
- `Simulation.onKnock` reports each bump between things, `Cargo.knock` says how hard.
- `save/settings.ts` holds every setting, key names and key swapping. Binding a taken key swaps the two, so no action is ever left without one. Arrows always drive, Escape always pauses.
- Prompts use `{gas}` style placeholders. `Ui.words` fills in whatever key is set.
- The first delivery (`FIRST_JOB`, never on the board) starts right after naming the company. `ui/lesson.ts` decides what to say and where the arrow points. Leaving it, skipping it or finishing any job sets `company.taught`.
- `sim/Drama.ts` spots a wobble that could go either way and allows slow motion at most three times a trip, 12 s apart.
- `sim/Replay.ts` records every body 30 times a second for the last 4 s and keeps the best moment. Playback moves the real bodies, then puts them back, so it works in the middle of a paused trip.
- Less motion (`calm`) starts out as whatever the system asks for. It turns off slow motion, shake and sliding.
- Warnings carry a triangle as well as a colour.
- Save version 9 adds the settings and `company.taught`. Companies that already have a name count as taught.

## How odd cargo and the company office work (Phase 8)
- `sim/Oddities.ts` runs every reaction. An item has a `mood` (the label above it, with a meter) before anything happens, and each event also writes a `story` line for the payslip. Nothing may cost money without both.
- It only starts at departure. Listen with `sim.onOdd`, which can be set at any time.
- Uses on purpose: an awake bear holds its neighbour down, popped popcorn is worth more, balloons take weight off an overload, a sofa sends the cat to sleep, a magnet keeps metal on board and collects scrap when passing slowly.
- Twists (`modifier` on a contract) come from the board from level 2. `render/Murk.ts` draws fog and night as a veil, so no lights are added and no shaders recompile.
- The daily job depends on the local date, level and fleet. It is named after its odd guest and pays its bonus once a day.
- `company/crew.ts` pays drivers by wall clock, 8 hours at most, and ignores a clock that goes backwards. `company/style.ts` holds paint and roof ornaments, `company/awards.ts` the 22 awards.
- Save version 8 adds `crew`, `paidAt`, `awards`, `paint`, `trinket`, `wardrobe`, `daily` and `dailies`. Older saves get empty values.

## How flying works (Phase 7)
- `sim/Plane.ts` holds lift, drag, stall, balance, wheels, damage and ice. `sim/lift.ts` is the lift curve, shared with the workshop's numbers. `tailHeavy` comes from where the cargo really is at that moment.
- `sim/Air.ts` gives wind and gusts, `sim/Skies.ts` runs birds, oncoming planes, storms and icing. Traffic is only released with its warning, and always leaves a way round.
- Weight at the back makes the plane climb by itself, weight at the front makes it dive. The stick can hold a modest imbalance, and cannot hold a bad one.
- Cargo nets are soft springs over a low-friction floor (`cargo.strapSlack`), so loads sway when the nose moves and come back. Truck straps stay stiff.
- Damage goes in steps: cargo door lost, engine out, wrecked. Any flat, right-way-up stop away from the runway counts as an emergency landing for 45% of the cargo pay.
- The far wing folds near the base and in the bay (`TUCK`), because the crane has to reach the hold from above.
- `sim/autopilot.ts` flies planes too. `window.__game.autopilot` tells the playtest what a pilot would do, and the playtest does it with real keys, fingers or a stick.
- With touch, the camera keeps the plane clear of the stick (`CameraRig.thumbs`).
- Save version 7 marks the arrival of planes. Nothing is converted.

## How the sea works (Phase 6)
- `sim/Sea.ts` is the only wave system. Height depends on place and time alone, so the same moment always gives the same wave. Physics reads it directly, and `render/sea/Water.ts` samples it into a line texture every frame.
- `sim/Boat.ts` measures the water at several stations along the hull. Each station gives lift, drag and, once the rail is under, water in the bilge. Too much water sinks the boat.
- The view is from the side, so a boat lists by bow and stern, and capsizes end over end. The panel in the yard shows Stern to Bow and reads the real trim.
- `sim/Waters.ts` runs debris, whirlpools, rocks and the seabed. A hard knock (1.1 m/s or more) holes the hull. The pump copes with a small leak if you slow down.
- Whirlpools wake and rest on a clock, tides rise and fall on a clock. Every hazard can be waited out.
- Lost cargo floats if it weighs less than the water it pushes aside, otherwise it sinks. The numbers come from each item's weight and size.
- Boats and trucks share the `Craft` interface, so the camera, cargo, straps, scoring and pay did not need a second version.
- The water mirror is a second, small render of layer `MIRROR`. Low and Medium skip it and reflect the sky only. Every light must also be on that layer.
- Save version 6 marks the arrival of boats. Nothing is converted, because the fleet already allowed for more vehicles.
- The payslip ignores taps for its first 0.7 s, so a finger still on the brake can't press "New load".

## How the roads and trucks work (Phase 5)
- `config/vehicles.ts` holds the three vehicles: size, axles, crane height and the tuning that differs from the pickup. `vehicleTuning(id)` gives the full tuning.
- `sim/routes.ts` holds all twelve roads. Each plan names its vehicle, region, surface, one-line idea and hazards. `sim/Hazards.ts` runs the hazards, `render/HazardView.ts` draws them.
- The lorry's trailer is a real joint. In a side view it can only fold up or down, so a jackknife is the joint lifting: `strain` builds while the trailer shoves harder than the tyres can hold, faster on ice.
- `straighten()` in `PhysicsWorld` merges ground points that lie on one line. Without it, long cargo on a flat yard touched dozens of tiny edges and a physics step took up to 49 ms.
- Rocks crumble after half a second under a wheel, and a gap that wedges the truck counts as a fall. Nothing can trap a trip for good.
- Upgrades belong to a vehicle. The board shows three jobs: always one for the newest vehicle, and the others take turns.
- Save version 5 turns `company.upgrades` into `company.fleet`. Older saves keep their pickup and its parts.
- Regions change colours, plants, skyline and landmarks through `biome`. Valley, desert and frost share the same shaders.
- The big yards don't fit a phone at a useful size, so with touch or a controller the view follows the hook.
- Holes add their exact edges to the ground mesh. Otherwise sky shows through where two meshes meet.

## How the company works (Phase 4)
- `src/company` is pure rules: `company.ts` (money, stars, reputation, six levels), `upgrades.ts` (six lines, five levels), `contracts.ts` (a board of three that changes after every delivery).
- Stars from every delivery add up and set the company level (0, 3, 8, 16, 28, 44). Levels open roads and add to the base.
- Reputation (0 to 100, starts at 40) moves with the stars earned and adds up to 20% to the pay.
- `fit(base, levels, out)` turns base tuning plus upgrades into the truck's tuning. The debug sliders change the base.
- Capacity adds overload leaves that only push once the truck sags below its empty height. A stiffer spring instead made the piano land hard.
- Roads have a surface: dry tarmac 1.0, damp tarmac 0.6, loose gravel 0.32. That is what makes tyres worth buying.
- Straps are capped springs in `CargoItem.holdDown`. Past the limit they snap for the rest of the trip.
- `truckKit.ts` holds the parts you can see, `baseStages.ts` the buildings. Tyres get wider and blockier but never taller, so the drawn wheel is the wheel that rolls.
- Changing road rebuilds the scenery behind a title card (`ui.veil`).
- Menus move the highlight to the nearest control in the pressed direction, measured on screen. The `company` playtest proves arrow keys reach every button.
- Save version 4 adds `company`. Older saves get their best delivery pay as starting money and up to three stars.

## How the look works (Phase 3)
- `Mood` blends three times of day: morning (0), golden hour (1), dusk (2). Deliveries run from 0.1 to 1.2, the test drive from 0.6 to 2. The menu holds 0.8.
- The tone curve and colour grade live in Three's own tone-mapping hook (`installGrade`), so Low and Ultra match exactly. Post adds only bloom, vignette and grain.
- Bloom threshold is 1.75. Lit white paint peaks near 1.3, so only lamps, sparks and glints pass.
- The sun is clipped out of the HDRIs, because the game's own sun provides it.
- `Baker` welds small parts into one mesh per material and per stretch of route. `scatter` does the same for instances. Never add loose meshes in a loop.
- Surface wear, grain, cracks and dirt are worked out in shaders from one noise texture.
- Cargo has three models per item (from 85% and 45% condition) plus a damage shader that changes smoothly.
- Quality: Low, Medium, High, Ultra. Auto steps down below about 47 fps, climbs slowly to High at most, and never goes back to a level that failed.
- Save version 3 adds `settings.quality`. Older saves start on auto.
- `?quality=ultra` forces a preset for one visit. `?fast` draws small and only every tenth frame, for the automated playtest.
- Run playtest scenarios at most two at a time here. More, and they starve each other and fail.

## Tuning notes (Phase 10)
- Simulated careers, in minutes, for a steady player: flatbed 26, coaster 55, lorry 75, barge 92, prop 114, heavy 174. Bold: 22, 46, 67, 84, 106, 145. Beginner: 43, 88, 118, 147, 187. Nobody goes more than five trips without a level, a part or a vehicle, except a saver by choice.
- Prices: off-roader $3,200 (level 4), flatbed $2,400, coaster $4,000, lorry $6,000, barge $9,000, prop $14,000, heavy $26,000. Parts $300, $600, $1,100, $1,900, $3,200, times the vehicle's own factor. Older prices further down are out of date.
- The off-roader earns about 13% more than the pickup on the same jobs when a robot loads it in one layer.
- High draws 380 to 470 batches and 730,000 to 950,000 triangles on every route. A physics step takes 0.1 to 0.15 ms and preparing a frame 2.4 to 3.6 ms here. The graphics card's share can't be measured without one.

## Tuning notes (Phase 9)
- Loudest 100 ms at the default sliders: engines 0.07 to 0.12 flat out, music 0.11 to 0.15, hard landing 0.17, horns and the train about 0.08.
- Crane keys start at a fifth of full speed and reach it in half a second. At full speed from the start, one tap moved the hook 0.6 m.
- Screen shake 7 is the strength the game had before the slider.

## Tuning notes (Phase 8)
- All reaction numbers are in `ODD` in `src/sim/Oddities.ts`. Every reaction gives at least about 1.5 s of notice.
- Drivers: $12 to $450 an hour each, $898 for all six. One good late delivery pays more than a full 8 hours of most of them. Judge again in Phase 10.
- The cat will not walk while the truck shakes, so driving fast over rough ground keeps it still, at the usual cost.

## Tuning notes (Phase 7)
- Planes cost $22,000 (prop, level 7 at 60 stars) and $48,000 (heavy, level 8 at 80 stars). Flights pay about $2,000 to $7,500. Judge pacing in Phase 10.
- Take-off needs 45 to 90 m with a sensible load. Six simulated beginner styles all got airborne first try.
- Hands off for five seconds from 24 m: a level load stays roughly level, a rear load climbs over 12 m and then may stall, a front load loses over 12 m.
- A held load can bump the plane's tail on the way to the hold, and gets damaged. Lift it over.

## Tuning notes (Phase 6)
- Boats cost $5,000 (coaster, level 4) and $14,000 (barge, level 6).
- A sensible run finishes all six crossings with a full load. Full throttle all the way sinks the boat on five of the six; Lagoon Run only costs an item.
- Cargo rarely gets scratched at sea. The danger is losing it or the boat, so careful sailing pays well. Judge again in Phase 10.
- The boats were bow-heavy when empty until the centre of mass moved aft.

## Tuning notes (Phase 5)
- 0 to 50 km/h, stock and empty: pickup 2.4 s, flatbed 5.4 s, lorry 6.0 s. Stopping from 50: 11.5 m, 15.0 m, 14.9 m.
- Trucks cost $2,500 (level 3) and $9,000 (level 5).
- Lorry fold: under 0.06 rad when driven calmly, 0.27 to 0.40 rad braking hard on ice from 50 to 65 km/h. It counts as a jackknife from 0.24 rad.
- Big Grade first used ice-like snow and steeper slopes. A stock flatbed at its rated load could not climb it, so grip went up to 0.4 and the slopes came down.

## Tuning notes (Phase 4)
- Upgrades cost $350, $750, $1,500, $2,800 and $5,000 in every line. A stock Mill Lane run pays about $600.
- Starter grip went from 1.35 to 1.1 so tyres matter. At 1.0 the gas-only run finished the test route, which breaks a Phase 1 rule.
- Brakes past the tyres' grip do nothing, so the brake steps stay small (16% each). The stats test fails if any level stops helping.

## Tuning notes (Phase 2)
- Safe weight 350 kg, "are you serious?" from 600 kg. The whole yard weighs about 900 kg.
- Same five-item stack: about $915 driven gently, about $515 driven flat out.
- Moving the rear axle forward (to -1.2) let the gas-only run survive the test route, so `air.pedalPitch` went up to 1.3.

## Tuning notes (Phase 1)
- Gravity is 11, slightly heavy, so jumps don't feel floaty.
- Static spring sag is about 15 cm. Squat is about 2° at full throttle, dive about 3.5° under full braking.
- Proving Ground times: about 55 s careful, 44 s normal, 36 s fast with air control. Holding the gas flips the truck.

## Known issues
- Tags can't be pushed from the cloud session (HTTP 403). `phase-1` belongs on `187eeed`. `phase-2` belongs on the deployed Phase 2 commit, `8335dc1`. `phase-3` belongs on `f697398`. `phase-4` belongs on `d9bc37f`. `phase-5` belongs on `beed0e4`. `phase-6` belongs on `cfb6d87`. `phase-7` belongs on `9350cba`. `phase-8` belongs on `eb58cef`. `phase-9` belongs on `ea77e68`. `phase-10` and `v1.0` belong on the deployed Phase 10 commit.
- Nobody has listened to the sound yet: levels were measured offline (`OfflineAudioContext`), not heard. Judge the mix by ear.
- Real frame rates are unmeasured: the cloud machine has no graphics card.
- Firefox 162 and WebKit 2.52 (Safari's engine, on Linux) run a short session without errors. Edge uses the same engine as Chrome. Real Safari, iPhones, Android phones, controllers and rumble are untested.
- A prop plane with no upgrades, loaded right up to its limit, can stall on the climb. The robot pilot crashed two such trips. Less cargo or one engine part fixes it.
- Cargo is rarely damaged at sea; the danger there is losing it or the boat. A bow-heavy barge can sink late in a trip.
