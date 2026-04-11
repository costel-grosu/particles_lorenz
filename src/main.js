import * as THREE from "https://unpkg.com/three@0.162.0/build/three.module.js";
import { OrbitControls } from "https://unpkg.com/three@0.162.0/examples/jsm/controls/OrbitControls.js?module";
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
const sim = createSimulation();

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color("#04070f");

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
scene.add(axes);

const grid = new THREE.GridHelper(24, 24, 0x444444, 0x222222);
scene.add(grid);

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
  box.position.set(0, -height * 0.5, 0);
  scene.add(box);
}

createBoundingBox();

const particleGroup = new THREE.Group();
const worldlineGroup = new THREE.Group();
const rayGroup = new THREE.Group();
const speedArrowGroup = new THREE.Group();
scene.add(worldlineGroup);
scene.add(rayGroup);
scene.add(speedArrowGroup);
scene.add(particleGroup);

const sphereGeometry = new THREE.SphereGeometry(0.12, 14, 14);
const particleMeshes = [];
const speedArrows = [];
const speedRows = [];

function createParticleMesh(p) {
  const mat = new THREE.MeshStandardMaterial({
    color: p.color,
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
  const color = new THREE.Color(p.color);
  const arrow = new THREE.ArrowHelper(
    new THREE.Vector3(1, 0, 0),
    new THREE.Vector3(0, 0, 0),
    0.6,
    color.getHex(),
    0.2,
    0.12
  );
  arrow.renderOrder = 4;
  speedArrowGroup.add(arrow);
  return arrow;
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
}

syncParticleVisuals();

let inspectPaused = false;
let simPaused = false;
let renderStopped = false;
let simSpeedFactor = 1;
let rafId = null;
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
  if (!renderStopped && rafId === null) {
    renderFrame(performance.now());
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

function transformedEvent(x, z, t) {
  return lorentzTransform2p1({ x, z, t }, { vx: 0, vz: 0 }, CONFIG.c);
}

function updateCamera(nowSec) {
  controls.target.set(0, -CONFIG.boundingBoxHeight * 0.5, 0);
  controls.update();
}

function buildWorldlines() {
  clearGroup(worldlineGroup);
  const nowT = sim.currentCoordinateTime;

  for (const p of sim.particles) {
    if (p.worldline.length < 2) {
      continue;
    }

    const pts = [];
    for (const pt of p.worldline) {
      const e = transformedEvent(pt.x, pt.z, pt.t);
      pts.push(new THREE.Vector3(e.x, e.t - nowT, e.z));
    }

    const curve = new THREE.CatmullRomCurve3(pts);
    const tubularSegments = Math.max(12, pts.length * 2);
    const geo = new THREE.TubeGeometry(curve, tubularSegments, 0.08, 8, false);
    const age = Math.max(0, nowT - p.worldline[0].t);
    const opacity = Math.max(0.75, 1 - age / CONFIG.verticalWindowSeconds);
    const particleColor = particleMeshes[p.id].material.color.getHex();
    const mat = new THREE.MeshBasicMaterial({
      color: particleColor,
      transparent: true,
      opacity,
      depthWrite: false,
      depthTest: false
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = 2;
    worldlineGroup.add(mesh);
  }
}

function buildRays() {
  clearGroup(rayGroup);
  const nowT = sim.currentCoordinateTime;
  const visibleRays = sim.receivedRays.filter((r) => nowT - r.receivedT <= CONFIG.historySeconds);

  for (const ray of visibleRays) {
    const start = transformedEvent(ray.emitX, ray.emitZ, ray.emitT);
    const end = transformedEvent(ray.receiveX, ray.receiveZ, ray.receivedT);

    const points = [
      new THREE.Vector3(start.x, start.t - nowT, start.z),
      new THREE.Vector3(end.x, end.t - nowT, end.z)
    ];
    const geo = new THREE.BufferGeometry().setFromPoints(points);
    const opacity = Math.max(0.08, 1 - (nowT - ray.receivedT) / CONFIG.historySeconds);
    const emitterColor = particleMeshes[ray.fromId].material.color.getHex();
    const mat = new THREE.LineBasicMaterial({
      color: emitterColor,
      transparent: true,
      opacity,
      depthWrite: false,
      depthTest: false
    });
    const line = new THREE.Line(geo, mat);
    line.renderOrder = 1;
    rayGroup.add(line);
  }
}

function updateSpeedTable() {
  for (let i = 0; i < sim.particles.length; i += 1) {
    const p = sim.particles[i];
    const speedOverC = length(p.vel.x, p.vel.z) / CONFIG.c;
    speedRows[i].speedTd.textContent = speedOverC.toFixed(3);
  }
}

function updateSpeedArrows(nowT) {
  for (let i = 0; i < sim.particles.length; i += 1) {
    const p = sim.particles[i];
    const speed = length(p.vel.x, p.vel.z);
    const arrow = speedArrows[i];
    const e = transformedEvent(p.pos.x, p.pos.z, p.coordinateTime);

    arrow.position.set(e.x, e.t - nowT, e.z);
    if (speed < 1e-4) {
      arrow.visible = false;
      continue;
    }

    arrow.visible = true;
    arrow.setDirection(new THREE.Vector3(p.vel.x, 0, p.vel.z).normalize());
    arrow.setLength(0.35 + speed * 1.2, 0.18, 0.1);
  }
}

function updateSimSpeedLabel() {
  if (simSpeedLabel) {
    simSpeedLabel.textContent = `Sim speed: ${simSpeedFactor.toFixed(2)}x`;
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

  const nowT = sim.currentCoordinateTime;
  for (let i = 0; i < sim.particles.length; i += 1) {
    const p = sim.particles[i];
    const e = transformedEvent(p.pos.x, p.pos.z, p.coordinateTime);
    particleMeshes[i].position.set(e.x, e.t - nowT, e.z);
  }

  updateSpeedTable();
  updateSpeedArrows(nowT);
  buildWorldlines();
  buildRays();
  updateCamera(nowMs / 1000);
  renderer.render(scene, camera);
}

function animate(nowMs) {
  renderFrame(nowMs);
  rafId = requestAnimationFrame(animate);
}

function startAnimationLoop() {
  if (rafId !== null) {
    return;
  }
  prev = performance.now();
  targetCoordinateTime = sim.currentCoordinateTime;
  rafId = requestAnimationFrame(animate);
}

function stopAnimationLoop() {
  if (rafId === null) {
    return;
  }
  cancelAnimationFrame(rafId);
  rafId = null;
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
