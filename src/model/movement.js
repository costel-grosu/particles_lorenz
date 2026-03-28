import { clamp, length, randomUnit } from "./math.js";
import { confinementAccel } from "./particle.js";

function applySpeedCap(vel, maxSpeed) {
  const v = length(vel.x, vel.z);
  if (v <= maxSpeed) {
    return vel;
  }
  const s = maxSpeed / Math.max(v, 1e-8);
  return { x: vel.x * s, z: vel.z * s };
}

function confinedStep(particle, deltaTau, config) {
  const speed = length(particle.vel.x, particle.vel.z);
  if (particle.speedTarget == null) {
    particle.speedTarget = config.minCruiseSpeed + Math.random() * (config.maxSpeed - config.minCruiseSpeed);
  }
  if (Math.random() < deltaTau * config.speedTargetChangeRate) {
    particle.speedTarget = config.minCruiseSpeed + Math.random() * (config.maxSpeed - config.minCruiseSpeed);
  }

  const randomDir = randomUnit();
  const accelMagnitude = config.randomAccel * Math.pow(Math.random(), config.randomAccelBias ?? 1);
  const aRandom = {
    x: randomDir.x * accelMagnitude,
    z: randomDir.z * accelMagnitude
  };

  const dir =
    speed > 1e-6
      ? { x: particle.vel.x / speed, z: particle.vel.z / speed }
      : randomDir;
  const speedError = particle.speedTarget - speed;
  const speedControl = {
    x: dir.x * speedError * config.speedControlGain,
    z: dir.z * speedError * config.speedControlGain
  };

  const aBoundary = confinementAccel(particle.pos, config);
  const ax = aRandom.x + speedControl.x + aBoundary.x - particle.vel.x * config.drag;
  const az = aRandom.z + speedControl.z + aBoundary.z - particle.vel.z * config.drag;

  particle.vel.x += ax * deltaTau;
  particle.vel.z += az * deltaTau;
  const capped = applySpeedCap(particle.vel, config.maxSpeed);
  particle.vel.x = capped.x;
  particle.vel.z = capped.z;
}

function explosionStep(particle, deltaTau, config) {
  if (particle.properTime === 0) {
    const dir = randomUnit();
    particle.vel.x = dir.x * config.explosionSpeed;
    particle.vel.z = dir.z * config.explosionSpeed;
  }
  const damp = Math.max(0, 1 - config.drag * deltaTau);
  particle.vel.x *= damp;
  particle.vel.z *= damp;
}

export function stepMovement(particle, deltaTau, config) {
  if (config.movementMode === "explosion") {
    explosionStep(particle, deltaTau, config);
  } else {
    confinedStep(particle, deltaTau, config);
  }

  const speed = length(particle.vel.x, particle.vel.z);
  if (speed > config.maxSpeed) {
    const ratio = config.maxSpeed / speed;
    particle.vel.x = clamp(particle.vel.x * ratio, -config.maxSpeed, config.maxSpeed);
    particle.vel.z = clamp(particle.vel.z * ratio, -config.maxSpeed, config.maxSpeed);
  }
}
