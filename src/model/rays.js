import { length } from "./math.js";

export function createRay(fromId, toId, emit, estimatedArrivalT) {
  return {
    fromId,
    toId,
    emitX: emit.x,
    emitZ: emit.z,
    emitT: emit.t,
    emitTau: emit.tau,
    estimatedArrivalT,
    received: false,
    receivedT: null
  };
}

export function pruneRays(rays, nowCoordinateTime, historySeconds) {
  const minT = nowCoordinateTime - historySeconds;
  while (rays.length && rays[0].emitT < minT) {
    rays.shift();
  }
}

export function maybeReceiveRay(ray, receiverParticle) {
  if (ray.received) {
    return false;
  }

  if (receiverParticle.coordinateTime < ray.emitT) {
    return false;
  }

  const dt = receiverParticle.coordinateTime - ray.emitT;
  const dist = length(receiverParticle.pos.x - ray.emitX, receiverParticle.pos.z - ray.emitZ);

  if (dist <= dt) {
    ray.received = true;
    ray.receivedT = receiverParticle.coordinateTime;
    return true;
  }

  return false;
}
