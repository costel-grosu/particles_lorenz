import { CONFIG } from "../config.js";
import { stepMovement } from "./movement.js";
import {
  coordinateDtFromProper,
  createParticle,
  pruneWorldline,
  recordWorldlinePoint
} from "./particle.js";
import { createRay, maybeReceiveRay, pruneRays, pruneReceivedRays } from "./rays.js";

export function createSimulation(customConfig = {}) {
  const config = { ...CONFIG, ...customConfig };
  const particles = Array.from({ length: config.particleCount }, (_, i) => createParticle(i, config));
  const rays = [];
  const receivedRays = [];
  const pendingRays = Array.from({ length: config.particleCount }, () =>
    Array.from({ length: config.particleCount }, () => [])
  );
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

      const ray = createRay(particle.id, target.id, emit);
      rays.push(ray);
      pendingRays[particle.id][target.id].push(ray);
    }
  }

  function pruneHistory() {
    for (const p of particles) {
      pruneWorldline(p, currentCoordinateTime, config.historySeconds);
    }
    pruneRays(rays, currentCoordinateTime, config.historySeconds);
    pruneReceivedRays(receivedRays, currentCoordinateTime, config.historySeconds);

    const minT = currentCoordinateTime - config.historySeconds;
    while (events.length && events[0].t < minT) {
      events.shift();
    }
    while (receptions.length && receptions[0].t < minT) {
      receptions.shift();
    }
  }

  function updateRayReceipts() {
    for (let fromId = 0; fromId < particles.length; fromId += 1) {
      for (let toId = 0; toId < particles.length; toId += 1) {
        if (fromId === toId) {
          continue;
        }
        const queue = pendingRays[fromId][toId];
        if (queue.length === 0) {
          continue;
        }
        const oldestRay = queue[0];
        const receiver = particles[toId];
        const didReceive = maybeReceiveRay(oldestRay, receiver, config.c);
        if (!didReceive) {
          continue;
        }
        queue.shift();
        receivedRays.push(oldestRay);
        receptions.push({
          fromId: oldestRay.fromId,
          toId: oldestRay.toId,
          t: oldestRay.receivedT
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
    receivedRays,
    events,
    receptions,
    get currentCoordinateTime() {
      return currentCoordinateTime;
    },
    step,
    runForCoordinateSeconds
  };
}
