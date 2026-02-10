import { CONFIG } from "../config.js";
import { stepMovement } from "./movement.js";
import {
  coordinateDtFromProper,
  createParticle,
  pruneWorldline,
  recordWorldlinePoint
} from "./particle.js";
import { createRay, maybeReceiveRay, pruneRays } from "./rays.js";
import { length } from "./math.js";

export function createSimulation(customConfig = {}) {
  const config = { ...CONFIG, ...customConfig };
  const particles = Array.from({ length: config.particleCount }, (_, i) => createParticle(i, config));
  const rays = [];
  const events = [];
  const receptions = [];

  let currentCoordinateTime = 0;

  for (const p of particles) {
    recordWorldlinePoint(p);
  }

  function emitRays(particle) {
    const emit = {
      x: particle.pos.x,
      z: particle.pos.z,
      t: particle.coordinateTime,
      tau: particle.properTime
    };
    events.push({
      particleId: particle.id,
      t: emit.t,
      tau: emit.tau
    });

    for (const target of particles) {
      if (target.id === particle.id) {
        continue;
      }

      const dist = length(target.pos.x - emit.x, target.pos.z - emit.z);
      const approxArrival = emit.t + dist / config.c;
      rays.push(createRay(particle.id, target.id, emit, approxArrival));
    }
  }

  function pruneHistory() {
    for (const p of particles) {
      pruneWorldline(p, currentCoordinateTime, config.historySeconds);
    }
    pruneRays(rays, currentCoordinateTime, config.historySeconds);

    const minT = currentCoordinateTime - config.historySeconds;
    while (events.length && events[0].t < minT) {
      events.shift();
    }
    while (receptions.length && receptions[0].t < minT) {
      receptions.shift();
    }
  }

  function updateRayReceipts() {
    for (const ray of rays) {
      if (ray.received) {
        continue;
      }
      const receiver = particles[ray.toId];
      const didReceive = maybeReceiveRay(ray, receiver);
      if (didReceive) {
        receptions.push({
          fromId: ray.fromId,
          toId: ray.toId,
          t: ray.receivedT
        });
      }
    }
  }

  function step() {
    for (const particle of particles) {
      stepMovement(particle, config.properStep, config);
      const dt = coordinateDtFromProper(particle, config.properStep, config.c);

      particle.pos.x += particle.vel.x * dt;
      particle.pos.z += particle.vel.z * dt;
      particle.properTime += config.properStep;
      particle.coordinateTime += dt;
      currentCoordinateTime = Math.max(currentCoordinateTime, particle.coordinateTime);

      while (particle.properTime + 1e-8 >= particle.nextEventSecond) {
        emitRays(particle);
        particle.nextEventSecond += 1;
      }

      recordWorldlinePoint(particle);
    }

    updateRayReceipts();
    pruneHistory();
  }

  function runForCoordinateSeconds(seconds) {
    const target = currentCoordinateTime + seconds;
    let guard = 0;
    while (currentCoordinateTime < target && guard < 1e6) {
      step();
      guard += 1;
    }
  }

  return {
    config,
    particles,
    rays,
    events,
    receptions,
    get currentCoordinateTime() {
      return currentCoordinateTime;
    },
    step,
    runForCoordinateSeconds
  };
}
