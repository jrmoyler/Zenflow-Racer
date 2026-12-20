# Velocity Festival verification

![Three Skylarks banking above the starting grid on Cherry Blossom Skyway](flyover.jpg)

The flyover is a WebGL capture from the live race scene. The test advanced the simulation from the grid and captured the canvas without the DOM overlay. Balanced graphics and normal motion show the formation on desktop. Mobile and low effects use one aircraft. Performance, reduced motion and Canvas omit the flight.

## Driving checks

| Check | Observed result |
| --- | --- |
| Node 24, npm ci and npm run verify | Passed the gameplay and presentation suites, static build, release shell, runtime and asset tests. The gameplay regression file reported 139/139. The shell check covered 68 entry resources and 98 cache entries. |
| Chromium, three-round Grand Prix | With auto throttle, all nine laps ran to results on the same 12-driver grid. Positions 3, 1 and 1 gave 15, 40 and 65 cumulative points. The third round closed the series. |
| Chromium, offline Time Trial | After service worker activation, the browser context was set offline. A reload, three laps, a second reload and playback succeeded. The best lap, fourth split and saved ghost all measured 39.923661 s on Cherry with ZenFlow. The solo run issued no career reward. |
| Photo Mode | Orbit, zoom, PNG download and return to pause worked. The desktop PNG download was 1,026,327 bytes. The regression test checks the restored pose and FOV. |
| Controls and HUD | Chromium with simulated controller presses, keyboard and touch-sized 390 × 844 and 844 × 390 layouts. The pad test holds, releases and presses A to detect repeats and missed edges. |
| Audio | A 14-second stereo OfflineAudioContext render at 48 kHz exercised countdown, driving, overtakes, boosts, impacts, final lap, pause and mute. Peak amplitude was about 0.244. A live browser run checked mute, pause and music slider persistence. |

Browser runs accelerated simulation with 120 Hz steps, skipped films and sampled rendering at selected points. They establish progression, timing and visual state. They do not measure real-time gameplay speed. To check manually, start a Grand Prix, finish the first round and choose Next Round. Switch to Time Trial from setup and finish a clean lap. Compare the cyan replay on the next lap, then restart and check for the same ghost. Press Escape during a race to open Photo Mode.

## Rendering and authoring

- Blender 5.3.1 for Linux x64 passed the release SHA-256 check. Repeating `npm run blender:festival` produced identical mesh data. A Skylark has 700 vertices and 1,360 triangles. The three-ship formation uses three WebGL draws including trails.
- In a separate working copy, Blender built the 20 rigs and exported eight animation clips, 63 tracks and 1,677 keys. The clip data matched the shipped data after normalizing Blender version metadata. The world motion, stone and crowd authoring commands also ran. The existing exported models and legacy art remain in place.
- In a fixed 870 × 510 Cherry low-effects view with no karts, Chromium SwiftShader submitted 4,582,672 triangles before scenery optimization and 2,014,008 after it, with 261 draws in both captures.
- In forced Canvas mode, 10-frame starting grid samples at 1024 × 600 with a 480 × 281 raster gave the following median rendering costs against the previous renderer on the same updated scene.

| Circuit | Previous | Updated |
| --- | ---: | ---: |
| Cherry Blossom Skyway | 273.5 ms | 134 ms |
| Nexus Stormforge | 524.5 ms | 175 ms |
| Vital Canopy Run | 633 ms | 187.5 ms |

Software rendering is still slow here. Hardware frame rates, physical controllers, multitouch, speaker balance and installed phone behavior require device checks.

## Browser captures

![Desktop main menu](title.jpg)

![Paused race with camera controls](photo.jpg)

![Touch steering and slipstream indicator in landscape](landscape.jpg)

![Phone main menu in portrait](portrait.jpg)
