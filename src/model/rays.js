import { length } from "./math.js";

export function createRay(fromId, toId, emit) {
  return {
    fromId,
    toId,
    emitX: emit.x,
    emitZ: emit.z,
    emitT: emit.t,
    emitTau: emit.tau,
    received: false,
    receivedT: null,
    receiveX: null,
    receiveZ: null
  };
}

export function pruneRays(rays, nowCoordinateTime, historySeconds) {
  const minT = nowCoordinateTime - historySeconds;
  while (rays.length && rays[0].emitT < minT) {
    rays.shift();
  }
}

export function pruneReceivedRays(receivedRays, nowCoordinateTime, historySeconds) {
  const minT = nowCoordinateTime - historySeconds;
  while (receivedRays.length && receivedRays[0].receivedT < minT) {
    receivedRays.shift();
  }
}

export function maybeReceiveRay(ray, receiverParticle, c = 1) {
  if (ray.received) {
    return false;
  }

  if (receiverParticle.coordinateTime < ray.emitT) {
    return false;
  }

  const dt = receiverParticle.coordinateTime - ray.emitT;
  const dist = length(receiverParticle.pos.x - ray.emitX, receiverParticle.pos.z - ray.emitZ);

  if (dist <= dt * c) {
    ray.received = true;
    ray.receivedT = receiverParticle.coordinateTime;
    ray.receiveX = receiverParticle.pos.x;
    ray.receiveZ = receiverParticle.pos.z;
    return true;
  }

  return false;
}
