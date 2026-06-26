# Particles Lorenz

Three.js visualization of particles in flat spacetime (2 space dimensions + 1 time dimension), with relativistic proper time and light-ray signaling.

## What It Shows
- Time is the vertical axis (`Y`).
- Particles move in the `X-Z` plane inside a soft circular boundary.
- Each particle has:
  - a colored sphere,
  - a same-color worldline (thick tube),
  - a same-color speed arrow.
- Rays are emitted between particles and rendered after reception.
- Rays use the emitter particle color and fade with age.

## Physics / Model
- Units use `c = 1` by default.
- Simulation uses one shared coordinate time step (`t`) for all particles.
- Each particle tracks its own proper time:
  - `d_tau = dt * sqrt(1 - v^2 / c^2)`
- Emission events happen every 1 second of each particle's proper time.

### Ray Reception Model
- For each ordered pair `(from, to)`, pending emitted rays are stored in a FIFO queue.
- At each simulation step, only the oldest pending ray in each queue is checked.
- A ray is considered received when the receiver reaches timelike/null separation from emission in this discrete model (`dist <= dt * c`).
- On reception, ray endpoint/time are stored and the ray moves to `receivedRays` history.

## Runtime Controls
- `Pause simulation`: freezes simulation time, keeps rendering active.
- `Stop rendering`: stops the animation loop.
- `Speed -50%`: multiply simulation speed factor by `0.5`.
- `Speed +50%`: multiply simulation speed factor by `1.5`.
- `Add particle`: add one particle at runtime.
- `Remove particle`: remove the last added particle (minimum 1 kept).
- `Enter VR`: starts an immersive WebXR session on compatible headsets such as Quest 3.
- `Space`: shortcut for pause/resume simulation.
- Mouse (OrbitControls): inspect scene manually.

## HUD
- Speed table shows per-particle speed in units of `c` (`v/c`), color-coded by particle.
- A simulation speed label shows current global speed multiplier.

## Current Default Configuration (`src/config.js`)
- `particleCount: 3`
- `maxSpeed: 0.98`
- `properStep: 0.1` (also used as coordinate step unless overridden)
- `boundaryRadius: 15`
- `historySeconds: 30`
- `verticalWindowSeconds: 30`
- `movementMode: "confined"`
- Bounding box:
  - `boundingBoxSize: 24`
  - `boundingBoxHeight: 20`

## Rendering Notes
- Camera default framing scales with bounding-box size/height.
- Orbit target is set to bounding-box center.
- Worldlines and rays render with depth test disabled for visibility in the box.

## Project Structure
- `src/model/*`: simulation state and physics logic
- `src/view/lorentz.js`: Lorentz transform helper
- `src/main.js`: Three.js scene, rendering, HUD wiring, runtime controls
- `tests/model.test.js`: informal model tests

## Run (no npm required)
From the project root `c:\work\particles_lorenz`:

```bash
python -m http.server 8000
```

Then open:
- `http://localhost:8000`

> If you have Python 2 (not recommended): `python -m SimpleHTTPServer 8000`

## Quest 3 / WebXR
Open the app in Meta Quest Browser and press `Enter VR`.

WebXR requires a secure origin. `localhost` is allowed, but opening a plain `http://<your-pc-ip>:8000` page from the headset usually is not. For headset testing from another device, serve the app over HTTPS or tunnel it through an HTTPS URL.

In VR, the scene starts in front of you at a smaller scale:
- Hold either trigger and move your hand around the visualization to grab and rotate it.
- Use the right thumbstick left/right to rotate and up/down to zoom.
- Use the left thumbstick to pan the visualization.
- Click a thumbstick or face button to reset the visualization to its starting VR position.
- Press `B` on the right controller to exit VR.

## Tests
```bash
npm test
```
