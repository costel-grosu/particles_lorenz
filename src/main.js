import * as THREE from "https://unpkg.com/three@0.162.0/build/three.module.js";
import { OrbitControls } from "https://unpkg.com/three@0.162.0/examples/jsm/controls/OrbitControls.js?module";
import { CONFIG } from "./config.js";
import { createSimulation } from "./model/simulation.js";
import { lorentzTransform2p1 } from "./view/lorentz.js";

const app = document.getElementById("app");
const pauseBtn = document.getElementById("pauseBtn");
const renderBtn = document.getElementById("renderBtn");
const sim = createSimulation();

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color("#04070f");

const camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.1, 500);
camera.position.set(0, 7, 20);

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
scene.add(worldlineGroup);
scene.add(rayGroup);
scene.add(particleGroup);

const sphereGeometry = new THREE.SphereGeometry(0.12, 14, 14);
const particleMeshes = sim.particles.map((p) => {
  const mat = new THREE.MeshStandardMaterial({
    color: p.color,
    transparent: false,
    opacity: 1
  });
  const mesh = new THREE.Mesh(sphereGeometry, mat);
  mesh.renderOrder = 3;
  particleGroup.add(mesh);
  return mesh;
});

let inspectPaused = false;
let simPaused = false;
let renderStopped = false;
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
  if (!inspectPaused && !simPaused) {
    const orbitRadius = 20;
    const angle = nowSec * CONFIG.autoOrbitSpeed;
    const targetY = 0;
    camera.position.x = Math.cos(angle) * orbitRadius;
    camera.position.z = Math.sin(angle) * orbitRadius;
    camera.position.y += (7 + targetY - camera.position.y) * 0.05;
  }
  controls.target.set(0, -3, 0);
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
  const visibleRays = sim.rays.filter((r) => nowT - r.emitT <= CONFIG.historySeconds);

  for (const ray of visibleRays) {
    const receiver = sim.particles[ray.toId];
    const endT = ray.received ? ray.receivedT : Math.min(nowT, ray.estimatedArrivalT);
    const start = transformedEvent(ray.emitX, ray.emitZ, ray.emitT);
    const end = transformedEvent(receiver.pos.x, receiver.pos.z, endT);

    const points = [
      new THREE.Vector3(start.x, start.t - nowT, start.z),
      new THREE.Vector3(end.x, end.t - nowT, end.z)
    ];
    const geo = new THREE.BufferGeometry().setFromPoints(points);
    const opacity = Math.max(0.08, 1 - (nowT - ray.emitT) / CONFIG.historySeconds);
    const mat = new THREE.LineBasicMaterial({
      color: "#9aa0ad",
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

let prev = performance.now();
let targetCoordinateTime = sim.currentCoordinateTime;
function renderFrame(nowMs) {
  const dtSec = (nowMs - prev) / 1000;
  prev = nowMs;

  if (!inspectPaused && !simPaused) {
    targetCoordinateTime += dtSec;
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

startAnimationLoop();
