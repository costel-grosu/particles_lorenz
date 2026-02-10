# Description
This project uses Three.js.

The animation represents particles moving in Minkowski 2-space + 1-time. Light speed is `c = 1`.
The result is represented in 3D, with time being the vertical dimension.

The particles move easily up to `0.95c`, so use Lorentz transforms.

# Implementation
In code, separate clearly the model and visualization/representation.

# Model
All happens in one reference frame, but compute the proper time for each particle because they move at high speed.
Use special relativity in flat spacetime (2+1D), with proper-time update based on:
`d_tau = dt * sqrt(1 - v^2)` where `c = 1`.

## Time and stepping
- Simulation runs in real time: `1 sec simulation / 1 sec wall clock`.
- Update each particle in its own proper time.
- Use simulation step: `delta_tau = 0.1 sec` for each particle.
- Assume speed is constant during each step.
- For representation, apply Lorentz transform as needed.

## Movement
The particles are moving randomly on curved trajectories slower than light speed.
The particles are confined to a circle around the origin.

- Circle radius: `10 sec`.
- Number of particles is configurable.
- Movement is controlled by a separate module.
- Movement modes are config-only (no runtime UI toggle):
  - Random confined motion
  - Explosion in all directions

For confined movement, particles slowly accelerate in random directions so trajectories look curved while staying inside the circle.
Use soft steering near the boundary (for example, a boundary repulsion field), not hard reflection/clamping.

### Tests
Add basic informal tests for the model implementation:
- Particles do not go outside the circle.
- Proper time is computed correctly.
- Each second in proper time is detected correctly.

## Light rays
Particles communicate with each other via light rays.
Each particle sends rays to all other particles at 1-second intervals in that particle's proper time.
This send is an event for that particle.

Keep a history for particle world lines and all light rays/events.
Use an approximate discrete model for light propagation/arrival (exact analytic null-line solving is not required).

Implementation:
When a ray is emmited, it is impossible to know when it will be received, because the other particles will move in the future.
So for each partic

### Tests
Compute/verify the number of rays received for each particle pair.

## Simulation
At each simulation step:
1. Update current position for all particles using the selected movement.
2. Send new light rays if needed.
3. Update timelines and events for all particles.

History retention:
- Keep an additional `20 sec` of history for world lines and events.

# Representation
Represent all this as a 3D scene; time is the vertical dimension.
The camera rotates slowly around the scene.
While the mouse is pressed, animation freezes and the user rotates the scene with the mouse.

Because time is always increasing, move the camera also in time so the center of mass of particles stays near screen center.
Use about `20 sec` visible extent in the vertical (time) dimension.

Particles are colored, each with a random color at initialization.
Draw the past timeline for each particle in the same color.
Slowly fade away timelines and rays as they go to the bottom/past.

Draw all light rays sent by particles to each other.
