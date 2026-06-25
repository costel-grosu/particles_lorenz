import { CONFIG } from "../config.js";
import { stepMovement } from "./movement.js";
import {
  createParticle,
  properDtFromCoordinate,
  pruneWorldline,
  recordWorldlinePoint
} from "./particle.js";
import { createRay, maybeReceiveRay, pruneRays, pruneReceivedRays } from "./rays.js";

export function createSimulation(customConfig = {}) {
  const config = { ...CONFIG, ...customConfig };
  const coordinateStep = config.coordinateStep ?? config.properStep;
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
    let removeCount = 0;
    while (removeCount < events.length && events[removeCount].t < minT) {
      removeCount += 1;
    }
    if (removeCount > 0) {
      events.splice(0, removeCount);
    }
    removeCount = 0;
    while (removeCount < receptions.length && receptions[removeCount].t < minT) {
      removeCount += 1;
    }
    if (removeCount > 0) {
      receptions.splice(0, removeCount);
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
    currentCoordinateTime += coordinateStep;

    for (const particle of particles) {
      stepMovement(particle, coordinateStep, config);
      const dTau = properDtFromCoordinate(particle, coordinateStep, config.c);

      particle.pos.x += particle.vel.x * coordinateStep;
      particle.pos.z += particle.vel.z * coordinateStep;
      particle.properTime += dTau;
      particle.coordinateTime = currentCoordinateTime;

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

  function addParticle() {
    const id = particles.length;
    const particle = createParticle(id, { ...config, particleCount: id + 1 });
    particle.coordinateTime = currentCoordinateTime;
    recordWorldlinePoint(particle);
    particles.push(particle);

    for (const row of pendingRays) {
      row.push([]);
    }
    pendingRays.push(Array.from({ length: particles.length }, () => []));
    config.particleCount = particles.length;
    return particle;
  }

  function filterOutParticleRefs(arr, removedId, keyA, keyB) {
    for (let i = arr.length - 1; i >= 0; i -= 1) {
      const item = arr[i];
      if (item[keyA] === removedId || item[keyB] === removedId) {
        arr.splice(i, 1);
      }
    }
  }

  function removeLastParticle() {
    if (particles.length <= 1) {
      return null;
    }

    const removedId = particles.length - 1;
    const removed = particles.pop();

    pendingRays.pop();
    for (const row of pendingRays) {
      row.pop();
    }

    filterOutParticleRefs(rays, removedId, "fromId", "toId");
    filterOutParticleRefs(receivedRays, removedId, "fromId", "toId");
    filterOutParticleRefs(receptions, removedId, "fromId", "toId");
    for (let i = events.length - 1; i >= 0; i -= 1) {
      if (events[i].particleId === removedId) {
        events.splice(i, 1);
      }
    }

    config.particleCount = particles.length;
    return removed;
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
    runForCoordinateSeconds,
    addParticle,
    removeLastParticle
  };
}
