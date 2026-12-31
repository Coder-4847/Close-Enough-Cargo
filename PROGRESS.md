# Progress

**Current phase:** 2 (Crane, cargo and the full loop). Waiting for the owner to say "next" before starting Phase 3.

## Decisions
- Layers: `sim` and `physics` never import rendering, UI or the DOM. `render` reads the simulation and never writes to it.
- A restart builds a new `Simulation`. It takes a few milliseconds and nothing can leak between runs.
- The camera runs on the 120 Hz physics clock too, so it behaves the same at every frame rate.
- Springs are tuned in N/m and N·s/m, then converted to the frequency and damping ratio Planck expects.
- Planck wheel joints have no travel limit, so bump stops are an extra force in `Truck.drive`.
- In the air, gas lifts the nose and brake drops it (`air.pedalPitch`). This is what makes flooring it risky.
- Only the landing thud makes sound so far. Engine and the rest belong to Phase 9.
- System fonts for now. Good web fonts are usually OFL, not CC0, so ask the owner before Phase 4.
- Pages uses relative asset URLs (`base: './'`).

- Mill Lane is the delivery route. The Phase 1 route lives on as "Test drive".
- Leaving the yard saves a `Departure` (truck and cargo poses). Hold R mid-trip restarts from it, so the load comes back.
- Held cargo hangs straight from the trolley by one rope. The hook is only drawn, which avoids a jittery double pendulum.
- Cargo in the bed ignores the wheels. Spilled cargo only touches the ground and other spilled cargo, so it can never trap the truck.
- Damage uses the speed change of a hit (impulse / mass), minus a per-item toughness. Resting weight never counts.
- The overload multiplier uses the weight that arrives, so spilled ballast earns nothing.
- `chassis.wheelie` is a deliberate cheat: true physics alone never lifted the nose with a tail-heavy load.
- Stars are pay targets: $250, $600 and $1,000 on Mill Lane.
- Save version 2 adds `deliveries`. Version 1 saves migrate.

## Tuning notes (Phase 2)
- Safe weight 350 kg, "are you serious?" from 600 kg. The whole yard weighs about 900 kg.
- Same five-item stack: about $915 driven gently, about $515 driven flat out.
- Moving the rear axle forward (to -1.2) let the gas-only run survive the test route, so `air.pedalPitch` went up to 1.3.

## Tuning notes (Phase 1)
- Gravity is 11, slightly heavy, so jumps don't feel floaty.
- Static spring sag is about 15 cm. Squat is about 2° at full throttle, dive about 3.5° under full braking.
- Proving Ground times: about 55 s careful, 44 s normal, 36 s fast with air control. Holding the gas flips the truck.

## Known issues
- Tags can't be pushed from the cloud session (HTTP 403). `phase-1` belongs on `187eeed`. `phase-2` belongs on the deployed Phase 2 commit.
- The horn from the controls table isn't built yet. It needs a phase: suggest Phase 9 with the other sounds.
- No gameplay bugs confirmed. Real phones, real controllers, rumble, Firefox and Safari are untested.
