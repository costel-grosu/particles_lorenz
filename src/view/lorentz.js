import { clamp } from "../model/math.js";

export function lorentzTransform2p1(event, boost, c = 1) {
  const vx = boost?.vx ?? 0;
  const vz = boost?.vz ?? 0;
  const v2 = vx * vx + vz * vz;
  if (v2 < 1e-12) {
    return { x: event.x, z: event.z, t: event.t };
  }

  const beta2 = clamp(v2 / (c * c), 0, 0.999999);
  const gamma = 1 / Math.sqrt(1 - beta2);
  const v = Math.sqrt(v2);
  const nx = vx / Math.max(v, 1e-8);
  const nz = vz / Math.max(v, 1e-8);

  const rPar = event.x * nx + event.z * nz;
  const rxPerp = event.x - rPar * nx;
  const rzPerp = event.z - rPar * nz;
  const tPrime = gamma * (event.t - (v * rPar) / (c * c));
  const rParPrime = gamma * (rPar - v * event.t);

  return {
    x: rxPerp + rParPrime * nx,
    z: rzPerp + rParPrime * nz,
    t: tPrime
  };
}
