# Progress

**Current phase:** 1 (Foundation and driving feel). Waiting for the owner to say "next" before starting Phase 2.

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

## Tuning notes (Phase 1)
- Gravity is 11, slightly heavy, so jumps don't feel floaty.
- Static spring sag is about 15 cm. Squat is about 2° at full throttle, dive about 3.5° under full braking.
- Proving Ground times: about 55 s careful, 44 s normal, 36 s fast with air control. Holding the gas flips the truck.

## Known issues
- Tag `phase-1` could not be pushed from the cloud session (HTTP 403). It belongs on commit `187eeed`, the deployed build.
- No gameplay bugs confirmed. Real phones, real controllers, rumble, Firefox and Safari are untested.
