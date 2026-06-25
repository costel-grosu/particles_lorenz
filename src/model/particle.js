import { clamp, length, normalize, randomColor, randomUnit } from "./math.js";

export function createParticle(id, config) {
  let pos;
  let vel;

  if (id === 0) {
    pos = { x: 0, z: 0 };
    vel = { x: 0, z: 0 };
  } else {
    const angle = (id / Math.max(1, config.particleCount)) * Math.PI * 2;
    const r = config.boundaryRadius * 0.3;
    pos = { x: Math.cos(angle) * r, z: Math.sin(angle) * r };
    const dir = randomUnit();
    vel = {
      x: dir.x * 0.15,
      z: dir.z * 0.15
    };
  }

  return {
    id,
    color: randomColor(id),
    pos,
    vel,
    properTime: 0,
    coordinateTime: 0,
    nextEventSecond: 1,
    worldline: []
  };
}

export function coordinateDtFromProper(particle, deltaTau, c) {
  const v = length(particle.vel.x, particle.vel.z);
  const beta = clamp(v / c, 0, 0.999999);
  const factor = Math.sqrt(1 - beta * beta);
  return deltaTau / Math.max(1e-8, factor);
}

export function properDtFromCoordinate(particle, deltaT, c) {
  const v = length(particle.vel.x, particle.vel.z);
  const beta = clamp(v / c, 0, 0.999999);
  const factor = Math.sqrt(1 - beta * beta);
  return deltaT * factor;
}

export function recordWorldlinePoint(particle) {
  particle.worldline.push({
    x: particle.pos.x,
    z: particle.pos.z,
    t: particle.coordinateTime,
    tau: particle.properTime
  });
}

export function pruneWorldline(particle, nowCoordinateTime, historySeconds) {
  const minT = nowCoordinateTime - historySeconds;
  let removeCount = 0;
  while (removeCount < particle.worldline.length && particle.worldline[removeCount].t < minT) {
    removeCount += 1;
  }
  if (removeCount > 0) {
    particle.worldline.splice(0, removeCount);
  }
}

export function confinementAccel(pos, config) {
  const radius = length(pos.x, pos.z);
  const threshold = config.boundaryRadius - config.boundarySoftBand;
  if (radius <= threshold) {
    return { x: 0, z: 0 };
  }

  const n = normalize(pos.x, pos.z);
  const strength = (radius - threshold) / config.boundarySoftBand;
  return {
    x: -n.x * config.boundaryRepulsion * strength,
    z: -n.z * config.boundaryRepulsion * strength
  };
}
