# ZenFlow Racer — Three Circuit Edition

Reference-driven floating-island arcade racer with three selectable circuits, twenty distinct division chassis, twenty signature powers, 24 equippable add-ons, and six items. See [abilities](docs/abilities.md), [verification](docs/upgrade-verification.md) and the original visual references in references/.

## Velocity Festival

[See the in-game captures and test results](docs/velocity/README.md).

- **Perfect Drift** gives an extra 0.20 seconds of boost. Hold through the corner and release within a quarter second of a clean tier change. Cross a cyan pad at 8 m/s or faster to accelerate. Each of the 15 pads recharges for your next lap.
- **Time Trial** gives you a solo circuit, consistent Signal Burst pickups and a cyan replay of your fastest lap. The clock compares each quarter against your best complete lap. Records stay on this device, separate from pack races. Turn ghost playback off in Race Settings. Earn career credits and wins in Quick Race or Grand Prix.
- **Grand Prix** keeps the same rivals between rounds. To resume an unfinished series, choose the same driver and difficulty and select the next circuit shown in the mode description. Starting a different Grand Prix replaces the current one. You can practice in either other mode without losing the series.
- **Photo Mode** pauses the action. Drag or use the arrow keys to orbit. Zoom with the wheel or the plus and minus buttons. Save PNG exports only the scene. On a controller use the left stick, bumpers, A to save and B to return.
- **Presentation** adds circuit-specific aircraft, new road markings, reactive engine audio, directional pass cues and adaptive music. Adjust the music in Race Settings. Reduced motion and Performance mode omit the flyover.
- **Blender** runs offline. On Linux x64, run `bash tools/setup-blender.sh` then `npm run blender:festival` to rebuild the aircraft and its runtime mesh data. The generated project stays in `.tools/skylark.blend`.

## AAA upgrade (v2.0)
- **Grand Prix** — a championship over all three circuits with F1-style points (25 for a win), live standings on the results screen, a champion decision after round three, and progress saved on the device so a championship survives a reload. Grand Prix titles are counted in Race Settings → Career.
- **Time Trial + live timing** — quarter-lap split checkpoints compare against your stored best-lap splits for that circuit/racer/difficulty and show a green/red delta in-race; a best lap banks new splits. Race awards (Fastest Lap, Top Overtaker, Cleanest Race) are handed out on every results screen.
- **AAA presentation settings** — Graphics quality (Performance drops the bloom chain and caps resolution, Balanced keeps shipped defaults, Cinematic raises the pixel-ratio cap and rebuilds HDR bloom), camera-shake slider layered on the reduced-motion comfort scale, large-HUD option, FPS + quality meter, and a reduce-flash option.
- **Photo mode** — open from the pause menu to frame your kart, save a PNG and return with Back or Esc.
- Pure championship/timing logic lives in `aaa.js` (`AAALogic`) and is covered by `tests/aaa-upgrade.cjs`; the module ships in the offline build like every other runtime file.

## Play
Start from the live 3D title menu. Choose Select Division to pick a director, circuit, and difficulty, then Enter Race. The character select shows the selected director's actual race chassis on a 360° holographic turntable: it turns continuously, can be dragged to spin, and the arrow buttons or keyboard arrows step through the roster. Twelve directors compete across three complete laps. Hop then hold to drift and release for a surge boost; tuck in behind rivals for a slipstream; collect tokens and items. Results list best lap and gap to the leader; Next Circuit cycles the three maps.

- Keyboard: W/Up accelerate, S/Down brake/reverse, A/D or arrows steer, Shift/Space drift, E/Ctrl use item, Q director power, Escape pause, R restart (pause/results), M sound.
- Touch: automatic acceleration; steering, brake, drift, item and POWER buttons; vibration on hits where supported. Touch controls can also be enabled manually.
- Gamepad: triggers accelerate/brake, left stick steer, shoulder buttons drift, X use item, Y director power, Start pause. Requires a standard-mapped controller/browser. Rumble on hits and boosts where the browser exposes vibrationActuator.
- Auto throttle is optional on desktop. Fullscreen appears in supported browsers.
- Best times are stored on this device per circuit, director, and difficulty. Original records migrate to Cherry Blossom Skyway.

## Install
Open the HTTPS site and use your browser's Install App / Add to Home Screen action (iOS: Safari Share → Add to Home Screen). Desktop and mobile run as an installable web app, not a native executable. Core game files cache for later offline play after the first successful online visit. Online fonts are optional and have system fallbacks.

## Run and deploy
Node 24.x. Run `npm ci` to install the pinned Three.js and Anime.js toolchain. Browser runtime dependencies are also vendored for a self-contained release.

```sh
npm run dev
npm test
npm run build
npm run test:release
```

Vercel uses the checked-in vercel.json configuration. The build outputs dist/. Three r128 is vendored with its MIT license to preserve compatibility with the original renderer, GLTFLoader, and EffectComposer. Do not bump the runtime Three version in a Vercel deploy — `outputEncoding` / example postprocessing paths are pinned. Anime.js 4.2.2 animates menus and simulation-timed contact effects. Rendering modules are separated from game rules for ongoing work.

## Improvements
Signed race-distance tracking prevents reverse lap shortcuts. Correct finish ordering, brake priority, source-aware input clearing, pause/visibility lifecycle, remembered settings, record persistence, responsive UI, drift feedback, audio limiting/cleanup, detailed correctly oriented karts, reduced draw calls, improved track geometry, mobile graphics settings, and WebGL recovery.

A Canvas compatibility renderer automatically activates if WebGL is unavailable, using the same physics/AI/items and stabilized road visuals. Normal capable devices use the Three.js 3D circuit.

## Immersive worlds
Each circuit is a full 3D world you drive through, not a backdrop:

- **Cherry Blossom Skyway** — pagodas, lantern avenues, a pale moon, falling petals, shader waterfalls and ponds.
- **Nexus Stormforge** — ribbed forge portal, turbines, ember weather and lightning in the sky dome.
- **Vital Canopy Run** — conservatories, the ancient tree, bioluminescent caps, circling fauna and a rolling sea.

Weather, pulsing rails and mist are rebuilt with the map and disposed on switch. See [docs/3d-reconstruction/immersion-pass.md](docs/3d-reconstruction/immersion-pass.md).

## Verification and limits
Node/Three regression cases pass: full forward laps, reverse exploit prevention, braking, pause/countdown, frozen simulation, blur release, finish ranking and result labels, plus boost surge, hop-to-drift, slipstream, angle-based wall scrub, lap splits and best lap, AI power and item rules, rubber-band caps, mine cap, results board, Next Circuit, text-field-safe key handling, kart materials, rig animation, Blender clips, race FX pools, and the immersion layer. Rendering is stubbed in those tests.
Browser checked: director selection, desktop layout, 390×844 portrait and 844×390 landscape layouts, countdown, acceleration/rank updates, pause/resume, touch button events and mute. This cloud browser has no WebGL, so visual checks exercised Canvas compatibility mode. WebGL track frame math and vehicle construction passed numerical/runtime checks; GPU performance, real-device multi-touch, physical gamepads, PWA install/offline lifecycle and full GPU visual appearance still need hardware verification. Awards, zero bugs and universal device performance are not claimed.

## Art tools

Anime.js 4.2.2 animates menus and simulation-timed contact effects. Three.js r128 stays pinned to preserve original renderer compatibility; EffectComposer, UnrealBloomPass and final gamma conversion are vendored. Distinct power effects use pooled instancing and analytic shader motion informed by the Zukan Arena effect implementation.

Blender 5.3.1 is an optional offline art/review tool; run `bash tools/setup-blender.sh` on Linux to install a portable copy. The img2threejs skill assessment and gated reconstruction evidence are retained in `.img2threejs/vehicle`. These tools are not included in the browser bundle and are not run on Vercel.

## Reference art edition

All nine approved source images are retained in `references/art/`; optimized runtime artwork lives in `assets/art/`. The title screen now uses the live 3D grid with accessible controls, and the six HUD item illustrations use the original atlas. The Circuit Library shows the kart and power reference sheets.

- Cherry Blossom Skyway: floating gardens, temples, waterfall islands, banked anti-gravity segment.
- Nexus Stormforge: separate technical circuit, animated turbines, foundries, cranes and ribbed hangar.
- Vital Canopy Run: separate flowing circuit, conservatories, vine tunnel, ancient tree and turquoise sea.

Quick Race and Grand Prix use twelve of the twenty division chassis on each grid. The images are visual targets; procedural scenery and shaders are not pixel-identical to the rendered concept art. Canvas compatibility mode is a simpler renderer for devices without WebGL.

`npm run verify` includes gameplay/effect regression tests, build/offline checks, and real Three.js geometry/lifecycle checks across all maps and karts. See [docs/reference-review.md](docs/reference-review.md) for visual review and environment limitations.

## Blender chassis workflow

Blender 5.3.1 (installed by `bash tools/setup-blender.sh` into the gitignored `.tools/`) is the animation authoring tool for all twenty division karts. `npm run blender:karts` runs the whole reproducible pipeline headlessly:

1. `node tools/export-kart-rig.cjs` walks the real `buildKart()` hierarchy for every ROSTER division (with today's `vehicles.js` rig: `body` > `pilot` > `torso`/`head`/`arm-l`/`arm-r`, `steering-wheel`, `exhaust-l/r`, `wheel-*` > `spin`, ...) and writes per-kart JSON (node tree, local transforms, local-space meshes, PBR material parameters) to `.tools/kart-rig/`. Three `(x,y,z)` maps to Blender `(x,-z,y)`.
2. `tools/build-kart-rig-blender.py` rebuilds the twenty rigs in Blender (Empties for Groups, meshes with Principled BSDF materials, emission for glow parts, alpha for the pilot) in a grid of named collections; contract nodes missing from an in-progress rig get placeholder Empties.
3. `tools/author-kart-clips.py` authors one slotted Action per clip on the named nodes with real Blender keyframes (Bezier/SINE/BACK/BOUNCE easing, anticipation, overshoot, secondary motion, cyclic loops): `idle`, `drive`, `drift`, `boost`, `spinout`, `hit`, `victory`, `defeat`.
4. `tools/export-kart-clips.py` samples the f-curves at 30 fps into additive rest-relative deltas, converts back to the kart's Three frame (with a coordinate round-trip self-check), simplifies redundant keys and writes `kart-clips.js`, which `vehicles.js` layers onto the procedural pose per racer state. The file is plain script so the offline cache precaches it.
5. `tools/render-karts-blender.sh` renders `docs/kart-review/` (a lit three-quarter still per kart and an eight-frame contact sheet per clip). EEVEE is attempted first; on this GPU-less host Blender aborts without EGL, so the driver falls back per process to Cycles CPU with denoising, which is what produced the committed images.

The earlier review captures were rendered with Blender 4.5.0 (see `docs/kart-review/README.md` and `render-manifest.json` for the engine, samples and timings). The renders are geometry and animation evidence, not WebGL-identical shading. The older `tools/export-kart-meshes.cjs` / `tools/import-karts-blender.py` pair still exports a flattened world-space mesh lineup for material review. `tests/kart-clips-regression.cjs` guards the generated clip file against the rig contract.

## Chassis tiers

Each of the 20 divisions has three chassis. **Factory** (Tier I) is available from the start.
**Nightfall Spec** (Tier II) costs 650 Zen Credits. **Apex Pearl** (Tier III) unlocks after Nightfall
plus a career of 8 finished races and 2 wins, and costs 1,400 Zen Credits. Buy and equip them in the
Garage's **Chassis** tab. The 40 new models are reconstructed from their reference images and fitted
to the live kart rig. See [chassis tiers](docs/chassis-tiers.md) for the pipeline, the evidence and
the known limits.

## Wave 2 and equippable add-ons

Select any of **20 divisions** for a twelve-kart race. Quantum Ledger, Terra Axis, Obsidian Arc, Civic Core, Cognara Mind, Gaia Synthesis, Nomad Nexus and Eon Core each have a distinct chassis, dressed pilot and signature power.

On character select, open **ADD-ON LOADOUT** and equip one of **24 powers** with its **ADD ON** button, or keep the slot empty. Your loadout is saved separately for each division. Confirm the racer, choose a circuit, then enter the race. Use **F**, **left-stick press**, or the touch **ADD-ON** button; **Q / Y / POWER** remains the division power and **E / X / ITEM** uses track pickups. Every add-on has its own cooldown.

In the race the signature power and the equipped add-on share one dock: each shows its behaviour glyph, its name, its live state, its key and a cooldown bar. An effect rail above the HUD lists every buff and debuff currently on you with the time left, and the running order flags rivals your powers are holding.

See [divisional rules](docs/abilities.md), [add-on catalog and source mapping](docs/addon-powers.md), and the [supplied specs](references/specs/). Reference artwork guides geometry and effects; it is excluded from the playable release. Both upstream projects are credited in `references/upstream/`.
