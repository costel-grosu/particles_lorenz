export function length2(x, z) {
  return x * x + z * z;
}

export function length(x, z) {
  return Math.sqrt(length2(x, z));
}

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function normalize(x, z) {
  const len = length(x, z);
  if (len === 0) {
    return { x: 0, z: 0 };
  }
  return { x: x / len, z: z / len };
}

export function randomUnit() {
  const a = Math.random() * Math.PI * 2;
  return { x: Math.cos(a), z: Math.sin(a) };
}

export function randomColor(index = 0) {
  const goldenAngle = 137.50776405003785;
  const h = Math.floor((index * goldenAngle) % 360);
  return `hsl(${h}, 85%, 62%)`;
}
