import assert from "node:assert/strict";
import { createSimulation } from "../src/model/simulation.js";
import { coordinateDtFromProper } from "../src/model/particle.js";

function almostEqual(a, b, eps = 1e-6) {
  return Math.abs(a - b) <= eps;
}

function testBoundaryConfinement() {
  const sim = createSimulation({
    particleCount: 8,
    movementMode: "confined",
    randomAccel: 0.04,
    boundaryRepulsion: 0.5,
    boundarySoftBand: 2,
    properStep: 0.1,
    maxSpeed: 0.95
  });

  for (let i = 0; i < 400; i += 1) {
    sim.step();
  }

  for (const p of sim.particles) {
    const r = Math.hypot(p.pos.x, p.pos.z);
    assert.ok(r <= sim.config.boundaryRadius + 0.8, `particle ${p.id} escaped boundary: ${r.toFixed(3)}`);
  }
}

function testProperTimeFormula() {
  const c = 1;
  const particle = {
    vel: { x: 0.8, z: 0 }
  };
  const deltaTau = 0.1;
  const dt = coordinateDtFromProper(particle, deltaTau, c);
  const expected = deltaTau / Math.sqrt(1 - 0.8 * 0.8);
  assert.ok(almostEqual(dt, expected, 1e-9), `expected ${expected}, got ${dt}`);
}

function testEventEachSecondProperTime() {
  const sim = createSimulation({
    particleCount: 1,
    movementMode: "explosion",
    explosionSpeed: 0,
    properStep: 0.1
  });

  for (let i = 0; i < 25; i += 1) {
    sim.step();
  }

  assert.equal(sim.events.length, 2, `expected 2 events after 2.5s proper time, got ${sim.events.length}`);
}

function testRayCountsPerPair() {
  const sim = createSimulation({
    particleCount: 3,
    movementMode: "explosion",
    explosionSpeed: 0,
    properStep: 0.1
  });

  for (const p of sim.particles) {
    p.vel.x = 0;
    p.vel.z = 0;
  }

  for (let i = 0; i < 12; i += 1) {
    sim.step();
  }

  // Each of 3 particles emits once at tau=1s to 2 others => 6 rays.
  assert.equal(sim.rays.length, 6, `expected 6 rays, got ${sim.rays.length}`);
}

const tests = [
  testBoundaryConfinement,
  testProperTimeFormula,
  testEventEachSecondProperTime,
  testRayCountsPerPair
];

for (const t of tests) {
  t();
}

console.log(`ok - ${tests.length} informal model tests passed`);
