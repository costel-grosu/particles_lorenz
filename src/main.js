import * as THREE from "https://unpkg.com/three@0.162.0/build/three.module.js";
import { OrbitControls } from "https://unpkg.com/three@0.162.0/examples/jsm/controls/OrbitControls.js?module";
import { VRButton } from "https://unpkg.com/three@0.162.0/examples/jsm/webxr/VRButton.js?module";
import { CONFIG } from "./config.js";
import { createSimulation } from "./model/simulation.js";
import { length } from "./model/math.js";
import { lorentzTransform2p1 } from "./view/lorentz.js";

const app = document.getElementById("app");
const pauseBtn = document.getElementById("pauseBtn");
const renderBtn = document.getElementById("renderBtn");
const speedDownBtn = document.getElementById("speedDownBtn");
const speedUpBtn = document.getElementById("speedUpBtn");
const addParticleBtn = document.getElementById("addParticleBtn");
const removeParticleBtn = document.getElementById("removeParticleBtn");
const simSpeedLabel = document.getElementById("simSpeedLabel");
const speedTableBody = document.getElementById("speedTableBody");
const xrStatus = document.getElementById("xrStatus");
const sim = createSimulation();

const frameSelect = document.getElementById("frameSelect");
const frameTimeOffsetInput = document.getElementById("frameTimeOffset");

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType("local-floor");
app.appendChild(renderer.domElement);
document.body.appendChild(VRButton.createButton(renderer));

const scene = new THREE.Scene();
scene.background = new THREE.Color("#04070f");

const contentRoot = new THREE.Group();
scene.add(contentRoot);

const camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.1, 500);
const sceneSpan = Math.max(CONFIG.boundingBoxSize, CONFIG.boundingBoxHeight);
camera.position.set(0, CONFIG.boundingBoxHeight * 0.35, sceneSpan * 1.45);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.enabled = true;

const ambient = new THREE.AmbientLight(0xffffff, 0.6);
scene.add(ambient);
const dir = new THREE.DirectionalLight(0xffffff, 0.7);
dir.position.set(4, 10, 6);
scene.add(dir);

const axes = new THREE.AxesHelper(5);
contentRoot.add(axes);

const grid = new THREE.GridHelper(24, 24, 0x444444, 0x222222);
contentRoot.add(grid);

function createBoundingBox() {
  const width = CONFIG.boundingBoxSize;
  const height = CONFIG.boundingBoxHeight;
  const depth = CONFIG.boundingBoxSize;
  const boxGeometry = new THREE.BoxGeometry(width, height, depth);
  const edges = new THREE.EdgesGeometry(boxGeometry);
  const material = new THREE.LineBasicMaterial({
    color: "#6e7a96",
    transparent: true,
    opacity: 0.45,
    depthWrite: false
  });
  const box = new THREE.LineSegments(edges, material);
  box.position.set(0, 0, 0);
  contentRoot.add(box);
}

createBoundingBox();

const particleGroup = new THREE.Group();
const worldlineGroup = new THREE.Group();
const rayGroup = new THREE.Group();
const speedArrowGroup = new THREE.Group();
contentRoot.add(worldlineGroup);
contentRoot.add(rayGroup);
contentRoot.add(speedArrowGroup);
contentRoot.add(particleGroup);

const worldlineMeshes = [];
let rayLineSegments = null;

// Current-time plane and selected-frame origin marker
const timePlane = new THREE.Mesh(
  new THREE.PlaneGeometry(CONFIG.boundingBoxSize, CONFIG.boundingBoxSize),
  new THREE.MeshBasicMaterial({
    color: 0x2a9df4,
    transparent: true,
    opacity: 0.12,
    side: THREE.DoubleSide,
    depthTest: false,
    depthWrite: false
  })
);
timePlane.rotation.x = -Math.PI / 2;
timePlane.position.y = 0;
timePlane.renderOrder = 0;
contentRoot.add(timePlane);

const originSphereGeom = new THREE.SphereGeometry(0.14, 12, 12);
const originSphereMat = new THREE.MeshStandardMaterial({ color: 0xffdd57, metalness: 0.2, roughness: 0.6 });
const originMarker = new THREE.Mesh(originSphereGeom, originSphereMat);
originMarker.renderOrder = 5;
originMarker.visible = false;
contentRoot.add(originMarker);

const originArrow = new THREE.ArrowHelper(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 0), 0.5, 0xffdd57, 0.12, 0.08);
originArrow.renderOrder = 6;
originArrow.visible = false;
contentRoot.add(originArrow);

let frameParticleId = null;
let frameTimeOffset = 10;
let frameTransform = { boost: { vx: 0, vz: 0 }, anchorT: 0, originX: 0, originZ: 0 };

const sphereGeometry = new THREE.SphereGeometry(0.12, 14, 14);
const particleMeshes = [];
const speedArrows = [];
const speedRows = [];

function createParticleMesh(p) {
  const mat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: false,
    opacity: 1
  });
  const mesh = new THREE.Mesh(sphereGeometry, mat);
  mesh.renderOrder = 3;
  particleGroup.add(mesh);
  return mesh;
}

function createSpeedRow(p) {
  const tr = document.createElement("tr");
  const idTd = document.createElement("td");
  idTd.textContent = `P${p.id}`;
  const speedTd = document.createElement("td");
  speedTd.textContent = "0.000";
  tr.appendChild(idTd);
  tr.appendChild(speedTd);
  tr.style.color = p.color;
  speedTableBody?.appendChild(tr);
  return { tr, speedTd };
}

function createSpeedArrow(p) {
  const arrow = new THREE.ArrowHelper(
    new THREE.Vector3(1, 0, 0),
    new THREE.Vector3(0, 0, 0),
    0.6,
    0xffffff,
    0.2,
    0.12
  );
  if (arrow.line) {
    try {
      arrow.line.material?.dispose();
    } catch (e) {}
    arrow.line.material = new THREE.LineBasicMaterial({ color: 0xffffff, depthTest: false, depthWrite: false });
  }
  if (arrow.cone) {
    try {
      arrow.cone.material?.dispose();
    } catch (e) {}
    arrow.cone.material = new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, depthWrite: false });
  }
  arrow.renderOrder = 4;
  speedArrowGroup.add(arrow);
  return arrow;
}

function populateFrameSelect() {
  if (!frameSelect) {
    return;
  }

  const selectedValue = frameSelect.value;
  frameSelect.innerHTML = "";

  const staticOption = document.createElement("option");
  staticOption.value = "static";
  staticOption.textContent = "Static world";
  frameSelect.appendChild(staticOption);

  for (const p of sim.particles) {
    const option = document.createElement("option");
    option.value = `particle-${p.id}`;
    option.textContent = `Particle ${p.id}`;
    frameSelect.appendChild(option);
  }

  const validValue = sim.particles.some((p) => `particle-${p.id}` === selectedValue) ? selectedValue : "static";
  frameSelect.value = validValue;
  frameParticleId = validValue.startsWith("particle-") ? Number(validValue.split("-")[1]) : null;
}

function syncParticleVisuals() {
  while (particleMeshes.length < sim.particles.length) {
    const p = sim.particles[particleMeshes.length];
    particleMeshes.push(createParticleMesh(p));
    speedArrows.push(createSpeedArrow(p));
    speedRows.push(createSpeedRow(p));
  }
  while (particleMeshes.length > sim.particles.length) {
    const mesh = particleMeshes.pop();
    particleGroup.remove(mesh);
    mesh.geometry?.dispose();
    mesh.material?.dispose();
    const arrow = speedArrows.pop();
    speedArrowGroup.remove(arrow);
    const row = speedRows.pop();
    row?.tr.remove();
  }

  populateFrameSelect();
}

syncParticleVisuals();

let inspectPaused = false;
let simPaused = false;
let renderStopped = false;
let simSpeedFactor = 1;
let renderLoopActive = false;

const xrInitialDistance = 3.8;
const xrInitialScale = 0.16;
const xrGrabRotateGain = 3.6;
const xrGrabPitchGain = 1.25;
const xrGrabMoveGain = 1.25;
const xrStickRotateSpeed = 2.6;
const xrStickZoomSpeed = 2.0;
const xrStickPanSpeed = 2.8;
const xrControllers = [];
const xrButtonStates = new WeakMap();
let activeXRGrab = null;
let pendingXRRecenter = false;

function resetXRContentTransform() {
  contentRoot.position.set(0, 1.35, -xrInitialDistance);
  contentRoot.rotation.set(-0.06, 0, 0);
  contentRoot.scale.setScalar(xrInitialScale);
  activeXRGrab = null;
}

function restoreDesktopContentTransform() {
  contentRoot.position.set(0, 0, 0);
  contentRoot.rotation.set(0, 0, 0);
  contentRoot.scale.setScalar(1);
}

function angleAroundY(point, center) {
  return Math.atan2(point.x - center.x, point.z - center.z);
}

function normalizeAngle(angle) {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

function addXRController(index) {
  const controller = renderer.xr.getController(index);
  controller.userData.index = index;
  controller.addEventListener("selectstart", () => {
    const startPosition = new THREE.Vector3().setFromMatrixPosition(controller.matrixWorld);
    const rootPosition = contentRoot.position.clone();
    activeXRGrab = {
      controller,
      startPosition,
      rootPosition,
      rootRotation: contentRoot.rotation.clone(),
      startAngle: angleAroundY(startPosition, rootPosition)
    };
  });
  controller.addEventListener("selectend", () => {
    if (activeXRGrab?.controller === controller) {
      activeXRGrab = null;
    }
  });

  const rayGeometry = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 0, -1)
  ]);
  const rayMaterial = new THREE.LineBasicMaterial({ color: 0x8fd3ff, transparent: true, opacity: 0.65 });
  const ray = new THREE.Line(rayGeometry, rayMaterial);
  ray.name = "controller-ray";
  ray.scale.z = 2;
  controller.add(ray);
  scene.add(controller);
  xrControllers.push(controller);
}

addXRController(0);
addXRController(1);

function getStickAxes(gamepad) {
  if (!gamepad || !gamepad.axes || gamepad.axes.length < 2) {
    return null;
  }
  const offset = gamepad.axes.length >= 4 ? 2 : 0;
  const x = gamepad.axes[offset] ?? 0;
  const y = gamepad.axes[offset + 1] ?? 0;
  const deadzone = 0.15;
  return {
    x: Math.abs(x) > deadzone ? x : 0,
    y: Math.abs(y) > deadzone ? y : 0
  };
}

function updateXRControls(dtSec) {
  if (!renderer.xr.isPresenting) {
    return;
  }

  if (pendingXRRecenter) {
    resetXRContentTransform();
    pendingXRRecenter = false;
  }

  if (activeXRGrab) {
    const currentPosition = new THREE.Vector3().setFromMatrixPosition(activeXRGrab.controller.matrixWorld);
    const deltaPosition = currentPosition.clone().sub(activeXRGrab.startPosition);
    const currentAngle = angleAroundY(currentPosition, activeXRGrab.rootPosition);
    const yawDelta = normalizeAngle(currentAngle - activeXRGrab.startAngle) * xrGrabRotateGain;
    const pitchDelta = THREE.MathUtils.clamp(
      -(currentPosition.y - activeXRGrab.startPosition.y) * xrGrabPitchGain,
      -0.65,
      0.65
    );

    contentRoot.position.copy(activeXRGrab.rootPosition).addScaledVector(deltaPosition, xrGrabMoveGain);
    contentRoot.rotation.set(
      THREE.MathUtils.clamp(activeXRGrab.rootRotation.x + pitchDelta, -1.15, 1.15),
      activeXRGrab.rootRotation.y + yawDelta,
      activeXRGrab.rootRotation.z
    );
  }

  const session = renderer.xr.getSession();
  for (const inputSource of session?.inputSources ?? []) {
    const gamepad = inputSource.gamepad;
    const buttons = gamepad?.buttons ?? [];
    const buttonState = xrButtonStates.get(inputSource) ?? { exitPressed: false, recenterPressed: false };
    const exitPressed = inputSource.handedness === "right" && Boolean(buttons[5]?.pressed);
    const recenterPressed = buttons.some((button, index) => index >= 3 && index !== 5 && button.pressed);
    if (exitPressed && !buttonState.exitPressed) {
      session?.end();
    }
    if (recenterPressed && !buttonState.recenterPressed) {
      pendingXRRecenter = true;
    }
    buttonState.exitPressed = exitPressed;
    buttonState.recenterPressed = recenterPressed;
    xrButtonStates.set(inputSource, buttonState);

    if (activeXRGrab) {
      continue;
    }

    const axes = getStickAxes(inputSource.gamepad);
    if (!axes || (axes.x === 0 && axes.y === 0)) {
      continue;
    }

    if (inputSource.handedness === "right") {
      contentRoot.rotation.y += axes.x * dtSec * xrStickRotateSpeed;
      const zoomFactor = Math.exp(-axes.y * dtSec * xrStickZoomSpeed);
      const nextScale = THREE.MathUtils.clamp(contentRoot.scale.x * zoomFactor, 0.04, 1.2);
      contentRoot.scale.setScalar(nextScale);
    } else if (inputSource.handedness === "left") {
      const panSpeed = xrStickPanSpeed * Math.max(0.3, contentRoot.scale.x / xrInitialScale);
      contentRoot.position.x += axes.x * dtSec * panSpeed;
      contentRoot.position.z += axes.y * dtSec * panSpeed;
    }
  }
}

renderer.domElement.addEventListener("pointerdown", () => {
  inspectPaused = true;
});
window.addEventListener("pointerup", () => {
  inspectPaused = false;
});

window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  if (!renderStopped && !renderLoopActive) {
    renderFrame(performance.now());
  }
});

renderer.xr.addEventListener("sessionstart", () => {
  controls.enabled = false;
  resetXRContentTransform();
  prev = performance.now();
  targetCoordinateTime = sim.currentCoordinateTime;
  if (xrStatus) {
    xrStatus.textContent = "VR active: trigger grabs, right stick zooms/rotates, left stick pans, stick click recenters.";
  }
});

renderer.xr.addEventListener("sessionend", () => {
  controls.enabled = true;
  activeXRGrab = null;
  restoreDesktopContentTransform();
  prev = performance.now();
  targetCoordinateTime = sim.currentCoordinateTime;
  if (xrStatus) {
    xrStatus.textContent = "Quest 3: Enter VR. Trigger grabs, right stick zooms/rotates, left stick pans.";
  }
});

function clearGroup(group) {
  while (group.children.length) {
    const child = group.children[0];
    group.remove(child);
    child.geometry?.dispose();
    child.material?.dispose();
  }
}

function getFrameOriginEvent(anchorOriginalTime) {
  // If a particle frame is selected, sample its recorded worldline
  // to find position and velocity at the requested anchor time.
  if (frameParticleId !== null && sim.particles[frameParticleId]) {
    const p = sim.particles[frameParticleId];
    const sampled = sampleParticleState(p, anchorOriginalTime);
    return { x: sampled.x, z: sampled.z, t: sampled.t, velX: sampled.velX, velZ: sampled.velZ };
  }

  return { x: 0, z: 0, t: anchorOriginalTime, velX: 0, velZ: 0 };
}

// Generic sampler for any particle's worldline state at time t (coordinate time)
function sampleParticleState(particle, t) {
  const w = particle.worldline;
  if (!w || w.length === 0) {
    return { x: particle.pos.x, z: particle.pos.z, t: particle.coordinateTime, velX: particle.vel.x, velZ: particle.vel.z };
  }

  // If before first point, extrapolate backward from first two points (or use first point)
  if (t <= w[0].t) {
    if (w.length === 1) {
      return { x: w[0].x, z: w[0].z, t: w[0].t, velX: particle.vel.x, velZ: particle.vel.z };
    }
    const a = w[0];
    const b = w[1];
    const dt = b.t - a.t || 1e-8;
    const vx = (b.x - a.x) / dt;
    const vz = (b.z - a.z) / dt;
    return { x: a.x + vx * (t - a.t), z: a.z + vz * (t - a.t), t, velX: vx, velZ: vz };
  }

  // If after last point, extrapolate forward from last two points
  const last = w[w.length - 1];
  if (t >= last.t) {
    if (w.length === 1) {
      return { x: last.x, z: last.z, t: last.t, velX: particle.vel.x, velZ: particle.vel.z };
    }
    const a = w[w.length - 2];
    const b = last;
    const dt = b.t - a.t || 1e-8;
    const vx = (b.x - a.x) / dt;
    const vz = (b.z - a.z) / dt;
    return { x: b.x + vx * (t - b.t), z: b.z + vz * (t - b.t), t, velX: vx, velZ: vz };
  }

  // Otherwise interpolate between two surrounding samples
  for (let i = 0; i < w.length - 1; i += 1) {
    const a = w[i];
    const b = w[i + 1];
    if (t >= a.t && t <= b.t) {
      const dt = b.t - a.t || 1e-8;
      const alpha = (t - a.t) / dt;
      const x = a.x + (b.x - a.x) * alpha;
      const z = a.z + (b.z - a.z) * alpha;
      const vx = (b.x - a.x) / dt;
      const vz = (b.z - a.z) / dt;
      return { x, z, t, velX: vx, velZ: vz };
    }
  }

  // Fallback: return last
  return { x: last.x, z: last.z, t: last.t, velX: particle.vel.x, velZ: particle.vel.z };
}

function updateFrameTransform() {
  const offset = Math.max(0, frameTimeOffset);
  const anchorOriginalTime = Math.max(0, sim.currentCoordinateTime - offset);

  const originEvent = getFrameOriginEvent(anchorOriginalTime);
  const boost = frameParticleId !== null && sim.particles[frameParticleId]
    ? { vx: originEvent.velX ?? 0, vz: originEvent.velZ ?? 0 }
    : { vx: 0, vz: 0 };

  const originTransformed = lorentzTransform2p1(originEvent, boost, CONFIG.c);
  
  // Compute gamma and normalized boost direction for relativity of simultaneity
  const v2 = boost.vx * boost.vx + boost.vz * boost.vz;
  const beta2 = v2 / (CONFIG.c * CONFIG.c);
  const gamma = 1 / Math.sqrt(Math.max(1e-12, 1 - beta2));
  
  frameTransform = {
    boost,
    anchorT: originTransformed.t,
    originX: originTransformed.x,
    originZ: originTransformed.z,
    gamma,
    v: Math.sqrt(v2),
    boostNx: v2 > 1e-12 ? boost.vx / Math.sqrt(v2) : 0,
    boostNz: v2 > 1e-12 ? boost.vz / Math.sqrt(v2) : 0,
    anchorOriginalTime
  };
}

function interpolateWorldlineEvent(a, b, alpha) {
  const dt = b.t - a.t || 1e-8;
  return {
    x: a.x + (b.x - a.x) * alpha,
    z: a.z + (b.z - a.z) * alpha,
    t: a.t + dt * alpha,
    velX: (b.x - a.x) / dt,
    velZ: (b.z - a.z) / dt
  };
}

function sampleParticleEventAtFrameTime(particle, targetAnchorT) {
  const w = particle.worldline;
  if (!w || w.length === 0) {
    return { x: particle.pos.x, z: particle.pos.z, t: particle.coordinateTime, velX: particle.vel.x, velZ: particle.vel.z };
  }

  let best = null;
  let bestDiff = Infinity;
  let bestIndex = 0;

  for (let i = 0; i < w.length - 1; i += 1) {
    const a = w[i];
    const b = w[i + 1];
    const ta = lorentzTransform2p1(a, frameTransform.boost, CONFIG.c).t;
    const tb = lorentzTransform2p1(b, frameTransform.boost, CONFIG.c).t;
    const dt = tb - ta;
    if (Math.abs(dt) > 1e-9) {
      const alpha = (targetAnchorT - ta) / dt;
      if (alpha >= 0 && alpha <= 1) {
        return interpolateWorldlineEvent(a, b, alpha);
      }
    }

    const diffA = Math.abs(targetAnchorT - ta);
    if (diffA < bestDiff) {
      bestDiff = diffA;
      best = a;
      bestIndex = i;
    }
    const diffB = Math.abs(targetAnchorT - tb);
    if (diffB < bestDiff) {
      bestDiff = diffB;
      best = b;
      bestIndex = i + 1;
    }
  }

  if (!best) {
    const first = w[0];
    return { x: first.x, z: first.z, t: first.t, velX: 0, velZ: 0 };
  }

  // Use local segment to estimate velocity
  const idx = Math.min(bestIndex, w.length - 2);
  const next = w[idx + 1] || w[idx];
  const prev = w[idx - 1] || w[idx];
  const dt = next.t - prev.t || 1e-8;
  return {
    x: best.x,
    z: best.z,
    t: best.t,
    velX: (next.x - prev.x) / dt,
    velZ: (next.z - prev.z) / dt
  };
}

function transformedEvent(x, z, t) {
  const tr = lorentzTransform2p1({ x, z, t }, frameTransform.boost, CONFIG.c);
  return {
    x: tr.x - (frameTransform.originX ?? 0),
    z: tr.z - (frameTransform.originZ ?? 0),
    t: tr.t
  };
}

function updateCamera(nowSec) {
  if (renderer.xr.isPresenting) {
    return;
  }
  controls.target.set(0, 0, 0);
  controls.update();
}

class LinearWorldlineCurve extends THREE.Curve {
  constructor(points) {
    super();
    this.points = points;
  }

  getPoint(t) {
    const count = this.points.length;
    if (count === 0) {
      return new THREE.Vector3();
    }
    if (count === 1) {
      return this.points[0].clone();
    }

    const scaled = t * (count - 1);
    const index = Math.min(Math.floor(scaled), count - 2);
    const alpha = scaled - index;
    return this.points[index].clone().lerp(this.points[index + 1], alpha);
  }
}

function buildWorldlines() {
  const nowT = frameTransform.anchorT;

  for (let i = 0; i < sim.particles.length; i += 1) {
    const p = sim.particles[i];
    let mesh = worldlineMeshes[i];

    if (p.worldline.length < 2) {
      if (mesh) {
        mesh.visible = false;
      }
      continue;
    }

    const pts = [];
    for (const pt of p.worldline) {
      const e = transformedEvent(pt.x, pt.z, pt.t);
      pts.push(new THREE.Vector3(e.x, e.t - nowT, e.z));
    }

    const age = Math.max(0, nowT - p.worldline[0].t);
    const opacity = 1;
    const curve = new LinearWorldlineCurve(pts);
    const tubularSegments = Math.max(1, pts.length - 1) * 2;
    const radius = 0.08;

    if (!mesh) {
      const geo = new THREE.TubeGeometry(curve, tubularSegments, radius, 4, false);
      const mat = new THREE.MeshStandardMaterial({
        color: p.color,
        emissive: p.color,
        emissiveIntensity: 0.18,
        roughness: 0.5,
        transparent: false,
        opacity,
        depthWrite: true,
        depthTest: true
      });
      mesh = new THREE.Mesh(geo, mat);
      mesh.renderOrder = 2;
      worldlineGroup.add(mesh);
      worldlineMeshes[i] = mesh;
    } else {
      mesh.geometry.dispose();
      mesh.geometry = new THREE.TubeGeometry(curve, tubularSegments, radius, 4, false);
      mesh.material.color.set(p.color);
      mesh.material.emissive?.set(p.color);
      mesh.material.opacity = opacity;
      mesh.material.transparent = false;
      mesh.visible = true;
    }
  }

  while (worldlineMeshes.length > sim.particles.length) {
    const mesh = worldlineMeshes.pop();
    if (mesh) {
      worldlineGroup.remove(mesh);
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  }
}

function buildRays() {
  const nowT = frameTransform.anchorT;
  const visibleRays = sim.receivedRays.filter((r) => nowT - r.receivedT <= CONFIG.historySeconds);

  if (visibleRays.length === 0) {
    if (rayLineSegments) {
      rayLineSegments.visible = false;
    }
    return;
  }

  const positionArray = new Float32Array(visibleRays.length * 6);
  const colorArray = new Float32Array(visibleRays.length * 6);

  visibleRays.forEach((ray, index) => {
    const start = transformedEvent(ray.emitX, ray.emitZ, ray.emitT);
    const end = transformedEvent(ray.receiveX, ray.receiveZ, ray.receivedT);
    const alpha = Math.max(0.08, 1 - (nowT - ray.receivedT) / CONFIG.historySeconds);
    const emitterColor = new THREE.Color(sim.particles[ray.fromId]?.color ?? 0xffffff).multiplyScalar(alpha);
    const base = index * 6;

    positionArray[base] = start.x;
    positionArray[base + 1] = start.t - nowT;
    positionArray[base + 2] = start.z;
    positionArray[base + 3] = end.x;
    positionArray[base + 4] = end.t - nowT;
    positionArray[base + 5] = end.z;

    colorArray[base] = emitterColor.r;
    colorArray[base + 1] = emitterColor.g;
    colorArray[base + 2] = emitterColor.b;
    colorArray[base + 3] = emitterColor.r;
    colorArray[base + 4] = emitterColor.g;
    colorArray[base + 5] = emitterColor.b;
  });

  if (!rayLineSegments) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positionArray, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(colorArray, 3));

    const mat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 1,
      depthWrite: false,
      depthTest: false
    });

    rayLineSegments = new THREE.LineSegments(geo, mat);
    rayLineSegments.renderOrder = 1;
    rayGroup.add(rayLineSegments);
  } else {
    const geo = rayLineSegments.geometry;
    geo.setAttribute("position", new THREE.BufferAttribute(positionArray, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(colorArray, 3));
    geo.attributes.position.needsUpdate = true;
    geo.attributes.color.needsUpdate = true;
  }

  rayLineSegments.visible = true;
}

function updateSpeedTable() {
  for (let i = 0; i < sim.particles.length; i += 1) {
    const p = sim.particles[i];
    const speedOverC = length(p.vel.x, p.vel.z) / CONFIG.c;
    speedRows[i].speedTd.textContent = speedOverC.toFixed(3);
  }
}

function updateSpeedArrows(nowT, targetAnchorT) {
  const tiny = Math.max(1e-3, CONFIG.properStep * 0.1);
  for (let i = 0; i < sim.particles.length; i += 1) {
    const p = sim.particles[i];
    const arrow = speedArrows[i];
    const sampled = sampleParticleEventAtFrameTime(p, targetAnchorT);
    const e = transformedEvent(sampled.x, sampled.z, sampled.t);

    arrow.position.set(e.x, e.t - nowT, e.z);
    const speed = Math.hypot(sampled.velX ?? 0, sampled.velZ ?? 0);
    if (speed < 1e-4) {
      arrow.visible = false;
      continue;
    }

    const sampledNext = sampleParticleEventAtFrameTime(p, targetAnchorT + tiny);
    const trNext = transformedEvent(sampledNext.x, sampledNext.z, sampledNext.t);
    const dir = new THREE.Vector3(trNext.x - e.x, 0, trNext.z - e.z);
    if (dir.lengthSq() > 1e-8) {
      dir.normalize();
      arrow.visible = true;
      arrow.setDirection(dir);
      arrow.setLength(0.35 + speed * 1.2, 0.18, 0.1);
    } else {
      arrow.visible = false;
    }
  }
}

function updateSimSpeedLabel() {
  if (simSpeedLabel) {
    simSpeedLabel.textContent = `Sim speed: ${simSpeedFactor.toFixed(2)}x`;
  }
}

function updateFrameControls() {
  if (frameSelect) {
    populateFrameSelect();
  }
  if (frameTimeOffsetInput) {
    frameTimeOffsetInput.value = frameTimeOffset.toFixed(1);
  }
}

let prev = performance.now();
let targetCoordinateTime = sim.currentCoordinateTime;
function renderFrame(nowMs) {
  const dtSec = (nowMs - prev) / 1000;
  prev = nowMs;

  if (!inspectPaused && !simPaused) {
    targetCoordinateTime += dtSec * simSpeedFactor;
    let guard = 0;
    while (sim.currentCoordinateTime < targetCoordinateTime && guard < 200) {
      sim.step();
      guard += 1;
    }
  } else {
    targetCoordinateTime = sim.currentCoordinateTime;
  }

  updateFrameTransform();
  const nowT = frameTransform.anchorT;
  const anchorOriginalTime = frameTransform.anchorOriginalTime;
  // Update origin marker and arrow for selected frame
  if (frameParticleId !== null && sim.particles[frameParticleId]) {
    const sampled = getFrameOriginEvent(anchorOriginalTime);
    const tr = transformedEvent(sampled.x, sampled.z, sampled.t);
    originMarker.visible = true;
    originMarker.position.set(tr.x, tr.t - nowT, tr.z);

    // small forward sample to compute direction in transformed frame
    const tiny = Math.max(1e-3, CONFIG.properStep * 0.1);
    const sampledNext = getFrameOriginEvent(anchorOriginalTime + tiny);
    const trNext = transformedEvent(sampledNext.x, sampledNext.z, sampledNext.t);
    const dir = new THREE.Vector3(trNext.x - tr.x, 0, trNext.z - tr.z);
    if (dir.lengthSq() > 1e-8) {
      dir.normalize();
      originArrow.visible = true;
      originArrow.position.set(tr.x, tr.t - nowT, tr.z);
      originArrow.setDirection(dir);
      originArrow.setLength(0.35 + Math.hypot(sampled.velX ?? 0, sampled.velZ ?? 0) * 1.2, 0.12, 0.06);
    } else {
      originArrow.visible = false;
    }
  } else {
    originMarker.visible = false;
    originArrow.visible = false;
  }
  for (let i = 0; i < sim.particles.length; i += 1) {
    const p = sim.particles[i];
    const sampled = sampleParticleEventAtFrameTime(p, frameTransform.anchorT);
    const e = transformedEvent(sampled.x, sampled.z, sampled.t);
    particleMeshes[i].position.set(e.x, e.t - nowT, e.z);
  }

  updateSpeedTable();
  updateSpeedArrows(nowT, frameTransform.anchorT);
  buildWorldlines();
  buildRays();
  updateCamera(nowMs / 1000);
  updateXRControls(dtSec);
  renderer.render(scene, camera);
}

function animate(nowMs) {
  renderFrame(nowMs);
}

function startAnimationLoop() {
  if (renderLoopActive) {
    return;
  }
  prev = performance.now();
  targetCoordinateTime = sim.currentCoordinateTime;
  renderer.setAnimationLoop(animate);
  renderLoopActive = true;
}

function stopAnimationLoop() {
  if (!renderLoopActive) {
    return;
  }
  renderer.setAnimationLoop(null);
  renderLoopActive = false;
}

pauseBtn?.addEventListener("click", () => {
  simPaused = !simPaused;
  pauseBtn.textContent = simPaused ? "Resume simulation" : "Pause simulation";
});

speedDownBtn?.addEventListener("click", () => {
  simSpeedFactor = Math.max(0.03125, simSpeedFactor * 0.5);
  updateSimSpeedLabel();
});

speedUpBtn?.addEventListener("click", () => {
  simSpeedFactor = Math.min(32, simSpeedFactor * 1.5);
  updateSimSpeedLabel();
});

frameSelect?.addEventListener("change", () => {
  const selected = frameSelect.value;
  frameParticleId = selected.startsWith("particle-") ? Number(selected.split("-")[1]) : null;
});

frameTimeOffsetInput?.addEventListener("input", () => {
  const offset = Number(frameTimeOffsetInput.value);
  frameTimeOffset = Number.isFinite(offset) && offset >= 0 ? offset : 0;
});

addParticleBtn?.addEventListener("click", () => {
  sim.addParticle();
  syncParticleVisuals();
});

removeParticleBtn?.addEventListener("click", () => {
  sim.removeLastParticle();
  syncParticleVisuals();
});

window.addEventListener("keydown", (event) => {
  if (event.code !== "Space") {
    return;
  }
  const tag = event.target?.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || event.target?.isContentEditable) {
    return;
  }
  event.preventDefault();
  pauseBtn?.click();
});

renderBtn?.addEventListener("click", () => {
  renderStopped = !renderStopped;
  renderBtn.textContent = renderStopped ? "Resume rendering" : "Stop rendering";
  if (renderStopped) {
    stopAnimationLoop();
    return;
  }
  startAnimationLoop();
});

updateSimSpeedLabel();
startAnimationLoop();
