// render3d.js – 3D-Darstellung (2.5D) für Levels mit `view: "3d"`
//
// Physik und Spiellogik bleiben unverändert zweidimensional (x/y in Pixeln).
// Dieses Modul liest nur den Spielzustand und baut daraus eine 3D-Szene:
//   Welt-X = Spiel-x,  Welt-Y = 400 − Spiel-y (nach oben positiv),
//   Welt-Z = Tiefe (Spielebene liegt bei z = 0, Kamera schaut von +z).
//
// Unterstützt aktuell: Plattformen (normal, Eis, Sand, Trampolin), Münzen,
// Lern-Trigger, Zielflagge, Stickman. Themes: "normal", "ice", "tower",
// "junkyard" (eigener Roboter "Schrotti" als Spielfigur, "Lumi" als Ziel),
// "voxel" (Klötzchen-Bergarbeiter "Kumpel", Schatztruhe), "moon" (Astronaut,
// Mondbasis über einem Krater), "temple" (eigener Ninja, Stroh-Trainings-
// puppen als Gegner, Glockenschrein als Ziel)
// (Theme kommt aus `level.look3d` oder sonst `level.theme`).
// Gegner, Leitern, Eiszapfen usw. werden hier (noch) nicht gezeichnet –
// Levels mit solchen Elementen bleiben deshalb vorerst in 2D.

import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

const GAME_W = 800;
const GAME_H = 400;

// Münzen etwas größer als in 2D, damit sie in der Tiefe lesbar bleiben
const COIN_SCALE = 1.35;

// Spiel-y (nach unten) → Welt-Y (nach oben)
const wy = (y) => GAME_H - y;

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;

// Deterministischer Zufall, damit die Deko bei jedem Start gleich aussieht
function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// Runde, weiche Punkt-Textur für Partikel
function makeDotTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 32;
  const g = c.getContext("2d");
  const grad = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.4, "rgba(255,255,255,0.8)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 32, 32);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Text als Sprite (immer zur Kamera gedreht); `size` = Höhe in Welt-Einheiten
function makeTextSprite(text, size = 14, font = "bold") {
  const px = 64;
  const c = document.createElement("canvas");
  const g = c.getContext("2d");
  g.font = `${font} ${px}px sans-serif`;
  const w = Math.ceil(g.measureText(text).width) + 24;
  c.width = w;
  c.height = px + 24;
  g.font = `${font} ${px}px sans-serif`;
  g.fillStyle = "#fff";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(text, w / 2, c.height / 2 + 2);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(mat);
  const k = size / c.height;
  sprite.scale.set(w * k, c.height * k, 1);
  return sprite;
}

// Kanten einer Box, die nach unten hin ins Dunkle auslaufen
function fadingEdges(geo, bottomY, topY, bottomBrightness, opacity = 1) {
  const edges = new THREE.EdgesGeometry(geo);
  const pos = edges.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const t = clamp((pos.getY(i) - bottomY) / (topY - bottomY || 1), 0, 1);
    const b = lerp(bottomBrightness, 1, t);
    colors[i * 3] = colors[i * 3 + 1] = colors[i * 3 + 2] = b;
  }
  edges.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  const mat = new THREE.LineBasicMaterial({
    vertexColors: true,
    transparent: opacity < 1,
    opacity,
  });
  return new THREE.LineSegments(edges, mat);
}

// Stimmung je Level-Theme: Hintergrund/Nebel, Licht, Kulisse
const THEMES = {
  normal: {
    bg: 0x000000,
    fog: [650, 1700],
    hemi: [0xffffff, 0x202020, 0.9],
    sun: [0xffffff, 2.2],
    rim: [0xffffff, 0.6],
    grid: [0x3a3a3a, 0x1e1e1e],
    rock: { top: 0x2a2a2a, side: 0x141414, edge: 0xffffff },
    backdrop: "city",
  },
  ice: {
    bg: 0x030912,
    fog: [480, 1450],
    hemi: [0xcfeeff, 0x0a1826, 1.0],
    sun: [0xe2f4ff, 1.8],
    rim: [0x6fd0ff, 1.1],
    grid: [0x1d4560, 0x0c2030],
    rock: { top: 0x34485a, side: 0x101c27, edge: 0x9fc8e8 },
    backdrop: "icecave",
  },
  // Sprungturm: über den Wolken bei Sonnenuntergang
  tower: {
    bg: 0x8a5a7a,
    sky: ["#141c46", "#4a3a7a", "#b5607a", "#f4a25e"],
    fog: [700, 1900],
    hemi: [0xffd6b0, 0x3a2a5a, 1.0],
    sun: [0xffc890, 2.4],
    rim: [0xff8a5a, 1.2],
    grid: [0x000000, 0x000000],
    noGrid: true,
    rock: { top: 0x4a3a4c, side: 0x22182a, edge: 0xffd9b0 },
    backdrop: "sky",
    // Lageenergie: Kantenfarbe je nach Höhe (unten kühl, oben warm)
    energyEdges: { low: 0x7ab8ff, high: 0xffa24a, ground: 30, top: 270 },
    columns: true,
    // Hoch oben die Figur mittiger zeigen, damit man den Weg nach unten sieht
    camLift: { from: 30, per: 0.35, max: 80 },
    // Kinetische Energie: leuchtende Spur bei hoher Geschwindigkeit
    trail: true,
  },
};

// Schrottplatz: dunstiges Bernsteinlicht, Schrottwürfel-Türme, Roboter-Figur
// Blockwelt: alles aus Würfeln, Himmel wird beim Klettern dunkler
THEMES.voxel = {
  bg: 0x9fd6ff,
  fog: [700, 2200],
  hemi: [0xffffff, 0x5a6a4a, 1.1],
  sun: [0xfff4e0, 2.3],
  rim: [0xbfe0ff, 0.7],
  grid: [0x000000, 0x000000],
  noGrid: true,
  rock: { top: 0x2a2a2a, side: 0x141414, edge: 0xffffff },
  backdrop: "voxel",
  voxel: true,
  avatar: "miner",
  goal: "chest",
  // Himmelsfarbe nach Höhe (Welt-Y der Kamera): unten Tag, oben Abenddämmerung
  dynamicSky: { lowY: 60, highY: 900, low: 0x9fd6ff, high: 0x141c48 },
};

// Mond: schwarzer Himmel, harte Sonne, Erde am Horizont, Krater
THEMES.moon = {
  bg: 0x000000,
  fog: [4000, 9000], // kein Dunst im Vakuum
  hemi: [0x9fb4ff, 0x000000, 0.22],
  sun: [0xffffff, 3.2],
  rim: [0x6f9bff, 0.45], // blasses Erdlicht
  grid: [0x000000, 0x000000],
  noGrid: true,
  rock: { top: 0xffffff, side: 0xbcbcbc, edge: 0xffffff, map: "moon", edgeOpacity: 0.25 },
  backdrop: "moon",
  moonRocks: true,
  avatar: "astronaut",
  goal: "moonbase",
  footprints: true,
  jetpack: true,
  // Staub ohne Luft: keine Bremsung, gleiche Schwerkraft wie die Figur
  dust: { grav: 0.15, drag: 1, life: 70 },
};

// Tempel bei Nacht: Mondlicht, Nebelberge, Laternen, Kirschblüten
THEMES.temple = {
  bg: 0x1a1d3a,
  sky: ["#04061a", "#0e1638", "#26285a", "#4a3a5e"],
  fog: [600, 2000],
  hemi: [0x8090c0, 0x100c18, 0.75],
  sun: [0xbfd0ff, 1.7], // Mondlicht
  rim: [0xffa060, 0.7], // warmer Laternenschein
  grid: [0x000000, 0x000000],
  noGrid: true,
  rock: { top: 0xffffff, side: 0x8a8070, edge: 0xffd9a0, map: "stone", edgeOpacity: 0.35 },
  backdrop: "temple",
  pavilions: true,
  trampolineLook: "pad",
  avatar: "ninja",
  goal: "bell",
  spinFx: true,
};

THEMES.junkyard = {
  bg: 0xb07a48,
  sky: ["#2e2219", "#6e4a2e", "#c48a4e", "#f0c27c"],
  fog: [520, 1600],
  hemi: [0xffe0b8, 0x3a2614, 1.0],
  sun: [0xffd49a, 2.3],
  rim: [0xffb070, 0.9],
  grid: [0x000000, 0x000000],
  noGrid: true,
  rock: { top: 0xffffff, side: 0xb08a70, edge: 0xffc890, map: "rust", edgeOpacity: 0.55 },
  backdrop: "junkyard",
  iceLook: "metal", // "Eis" ist hier glattes Stahlblech
  avatar: "robot",
  goal: "friend",
};

// Farbtöne für Partikel (Multiplikatoren auf die Helligkeit)
const TINT = {
  spark: [1.3, 0.75, 0.3],
  white: [1, 1, 1],
  ice: [0.75, 0.95, 1.1],
  sand: [1.1, 0.85, 0.55],
};

// Eistextur: helle Frostschleier und feine Risse auf transparentem Blau
function makeIceTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d");
  g.fillStyle = "#7fbfe0";
  g.fillRect(0, 0, 256, 256);
  const rnd = seeded(777);
  // Frostschleier
  for (let i = 0; i < 40; i++) {
    const x = rnd() * 256;
    const y = rnd() * 256;
    const r = 20 + rnd() * 60;
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, "rgba(235,250,255,0.35)");
    grad.addColorStop(1, "rgba(235,250,255,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 256, 256);
  }
  // Risse: verzweigte, dünne Linien
  g.lineWidth = 1;
  for (let i = 0; i < 14; i++) {
    let x = rnd() * 256;
    let y = rnd() * 256;
    let a = rnd() * Math.PI * 2;
    g.strokeStyle = `rgba(255,255,255,${0.35 + rnd() * 0.4})`;
    g.beginPath();
    g.moveTo(x, y);
    for (let k = 0; k < 8; k++) {
      a += (rnd() - 0.5) * 1.2;
      x += Math.cos(a) * (6 + rnd() * 14);
      y += Math.sin(a) * (6 + rnd() * 14);
      g.lineTo(x, y);
    }
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

// Himmel als senkrechter Farbverlauf (Bildschirm-Hintergrund)
function makeSkyTexture(stops) {
  const c = document.createElement("canvas");
  c.width = 2;
  c.height = 256;
  const g = c.getContext("2d");
  const grad = g.createLinearGradient(0, 0, 0, 256);
  stops.forEach((col, i) => grad.addColorStop(i / (stops.length - 1), col));
  g.fillStyle = grad;
  g.fillRect(0, 0, 2, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Weiche Wolke aus mehreren überlagerten Kreisen
function makeCloudTexture() {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 128;
  const g = c.getContext("2d");
  const rnd = seeded(99);
  for (let i = 0; i < 16; i++) {
    const x = 50 + rnd() * 156;
    const y = 50 + rnd() * 40;
    const r = 25 + rnd() * 35;
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, "rgba(255,255,255,0.55)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 256, 128);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Leuchtende Spur hinter der Figur – Breite & Helligkeit ∝ v² (kinetische Energie)
class Trail {
  constructor(n = 22) {
    this.n = n;
    this.pts = [];
    this.level = 0;
    const geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(n * 2 * 3);
    this.col = new Float32Array(n * 2 * 3);
    geo.setAttribute("position", new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(this.col, 3));
    const idx = [];
    for (let i = 0; i < n - 1; i++) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    geo.setIndex(idx);
    this.mesh = new THREE.Mesh(
      geo,
      new THREE.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    );
    this.mesh.frustumCulled = false;
  }

  reset() {
    this.pts = [];
    this.level = 0;
    this.mesh.visible = false;
  }

  update(x, y, speed) {
    // erst oberhalb der Laufgeschwindigkeit (3,5) sichtbar, voll ab ~9 px/Frame
    const target = clamp((speed * speed - 16) / 65, 0, 1);
    this.level = lerp(this.level, target, 0.15);
    this.pts.unshift([x, y]);
    if (this.pts.length > this.n) this.pts.pop();
    this.mesh.visible = this.level > 0.02 && this.pts.length > 2;
    if (!this.mesh.visible) return;

    const m = this.pts.length;
    for (let i = 0; i < this.n; i++) {
      const p = this.pts[Math.min(i, m - 1)];
      const q = this.pts[Math.min(i + 1, m - 1)];
      let dx = p[0] - q[0];
      let dy = p[1] - q[1];
      const len = Math.hypot(dx, dy) || 1;
      // Querrichtung zur Bewegung in der Spielebene
      const nx = -dy / len;
      const ny = dx / len;
      const f = i < m ? 1 - i / this.n : 0;
      const w = 7 * f * this.level;
      this.pos.set([p[0] + nx * w, p[1] + ny * w, 0, p[0] - nx * w, p[1] - ny * w, 0], i * 6);
      const b = f * f * this.level * 0.85;
      this.col.set([b, b * 0.7, b * 0.4, b, b * 0.7, b * 0.4], i * 6);
    }
    this.mesh.geometry.attributes.position.needsUpdate = true;
    this.mesh.geometry.attributes.color.needsUpdate = true;
  }
}

// 16×16-Pixeltextur ohne Glättung (Voxel-Look). `draw(px, rnd)` setzt Pixel.
function pixelTexture(seed, draw) {
  const c = document.createElement("canvas");
  c.width = c.height = 16;
  const g = c.getContext("2d");
  const rnd = seeded(seed);
  const px = (x, y, [r, gr, b], v = 0) => {
    const n = (rnd() - 0.5) * v;
    g.fillStyle = `rgb(${clamp(r + n, 0, 255)},${clamp(gr + n, 0, 255)},${clamp(b + n, 0, 255)})`;
    g.fillRect(x, y, 1, 1);
  };
  draw(px, rnd);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  return tex;
}

const fill = (px, col, v) => {
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) px(x, y, col, v);
};

function makeVoxelTextures() {
  const GRASS = [96, 168, 62];
  const DIRT = [128, 92, 60];
  const STONE = [132, 132, 136];
  return {
    grassTop: pixelTexture(1, (px) => fill(px, GRASS, 34)),
    grassSide: pixelTexture(2, (px, rnd) => {
      fill(px, DIRT, 30);
      for (let x = 0; x < 16; x++) {
        const d = 2 + Math.floor(rnd() * 3);
        for (let y = 0; y < d; y++) px(x, y, GRASS, 30);
      }
    }),
    dirt: pixelTexture(3, (px) => fill(px, DIRT, 30)),
    stone: pixelTexture(4, (px, rnd) => {
      fill(px, STONE, 26);
      for (let i = 0; i < 10; i++) px(Math.floor(rnd() * 16), Math.floor(rnd() * 16), [90, 90, 96], 10);
    }),
    brick: pixelTexture(5, (px) => {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const mortar = y % 8 === 7 || (x + (Math.floor(y / 8) % 2 ? 4 : 0)) % 8 === 7;
          px(x, y, mortar ? [86, 86, 92] : [150, 150, 156], mortar ? 6 : 22);
        }
      }
    }),
    sand: pixelTexture(6, (px) => fill(px, [222, 204, 146], 22)),
    ice: pixelTexture(7, (px) => {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const streak = (x + y) % 7 === 0 || (x - y + 16) % 11 === 0;
          px(x, y, streak ? [235, 248, 255] : [150, 204, 242], 14);
        }
      }
    }),
    jelly: pixelTexture(8, (px) => {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const border = x === 0 || y === 0 || x === 15 || y === 15;
          const inner = x > 4 && x < 11 && y > 4 && y < 11;
          px(x, y, border ? [70, 150, 60] : inner ? [150, 235, 120] : [110, 205, 90], 12);
        }
      }
    }),
    log: pixelTexture(9, (px) => {
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) px(x, y, x % 4 === 0 ? [80, 56, 34] : [112, 80, 50], 14);
    }),
    leaves: pixelTexture(10, (px, rnd) => {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) px(x, y, rnd() < 0.15 ? [40, 90, 30] : [70, 140, 50], 30);
      }
    }),
    plank: pixelTexture(11, (px) => {
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) px(x, y, y % 4 === 3 ? [100, 70, 40] : [168, 122, 74], 16);
    }),
    snow: pixelTexture(12, (px) => fill(px, [244, 248, 255], 12)),
  };
}

// Mondstaub: graues Rauschen mit kleinen Kratern
function makeMoonTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d");
  g.fillStyle = "#8e8e8e";
  g.fillRect(0, 0, 256, 256);
  const rnd = seeded(2024);
  for (let i = 0; i < 6000; i++) {
    const l = 100 + rnd() * 90;
    g.fillStyle = `rgba(${l},${l},${l},0.5)`;
    g.fillRect(rnd() * 256, rnd() * 256, 1 + rnd() * 2, 1 + rnd() * 2);
  }
  for (let i = 0; i < 40; i++) {
    const x = rnd() * 256;
    const y = rnd() * 256;
    const r = 3 + rnd() * 14;
    g.fillStyle = "rgba(60,60,60,0.45)";
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = "rgba(200,200,200,0.45)";
    g.lineWidth = 1.5;
    g.beginPath();
    g.arc(x - 0.8, y - 0.8, r, Math.PI * 0.9, Math.PI * 1.9);
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

// Erde: Ozeane, Kontinente aus Rauschen, Polkappen und Wolken
function makeEarthTexture() {
  const W = 512;
  const H = 256;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d");
  const img = g.createImageData(W, H);
  const rnd = seeded(31337);
  // Wertrauschen auf groben Gittern, weich interpoliert, mehrere Oktaven
  const grid = (n) => Array.from({ length: (n + 1) * (n + 1) }, () => rnd());
  const octs = [8, 16, 32, 64].map((n) => ({ n, v: grid(n) }));
  const noise = (u, v) => {
    let sum = 0;
    let amp = 1;
    let tot = 0;
    for (const { n, v: gv } of octs) {
      const x = u * n;
      const y = v * n;
      const x0 = Math.floor(x) % n;
      const y0 = Math.floor(y);
      const fx = x - Math.floor(x);
      const fy = y - y0;
      const at = (xx, yy) => gv[Math.min(n, yy) * (n + 1) + (xx % n)];
      const sx = fx * fx * (3 - 2 * fx);
      const sy = fy * fy * (3 - 2 * fy);
      const a = lerp(at(x0, y0), at(x0 + 1, y0), sx);
      const b = lerp(at(x0, y0 + 1), at(x0 + 1, y0 + 1), sx);
      sum += lerp(a, b, sy) * amp;
      tot += amp;
      amp *= 0.5;
    }
    return sum / tot;
  };
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const u = x / W;
      const v = y / H;
      const lat = Math.abs(v - 0.5) * 2;
      const land = noise(u, v);
      const cloud = noise((u + 0.37) % 1, (v * 1.7) % 1);
      let col;
      if (lat > 0.86) col = [240, 245, 250];
      else if (land > 0.56) col = land > 0.66 ? [150, 130, 90] : [70, 130, 60];
      else col = [20, 60 + land * 60, 140 + land * 60];
      if (cloud > 0.6) {
        const k = Math.min(1, (cloud - 0.6) * 4);
        col = col.map((cc) => lerp(cc, 255, k * 0.85));
      }
      const i = (y * W + x) * 4;
      img.data[i] = col[0];
      img.data[i + 1] = col[1];
      img.data[i + 2] = col[2];
      img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Tempelhof: große Steinplatten
function makeStoneTileTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  const rnd = seeded(808);
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 4; x++) {
      const l = 120 + rnd() * 30;
      g.fillStyle = `rgb(${l + 8},${l + 2},${l - 8})`;
      g.fillRect(x * 32 + 1, y * 32 + 1, 30, 30);
    }
  }
  for (let i = 0; i < 1500; i++) {
    g.fillStyle = `rgba(${rnd() < 0.5 ? "40,36,30" : "200,190,170"},${rnd() * 0.25})`;
    g.fillRect(rnd() * 128, rnd() * 128, 1 + rnd() * 2, 1 + rnd() * 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

// Dachziegel in Reihen (dunkles Blaugrün)
function makeRoofTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d");
  g.fillStyle = "#1e3a3e";
  g.fillRect(0, 0, 64, 64);
  for (let y = 0; y < 64; y += 8) {
    for (let x = (y / 8) % 2 ? 4 : 0; x < 64; x += 8) {
      const grad = g.createLinearGradient(x, y, x + 8, y);
      grad.addColorStop(0, "#2e5a5e");
      grad.addColorStop(0.5, "#4a7a7c");
      grad.addColorStop(1, "#1e3a3e");
      g.fillStyle = grad;
      g.fillRect(x, y, 7, 7);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

// Papierwand mit Holzgitter (leuchtet warm von innen)
function makeShojiTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d");
  g.fillStyle = "#f4e2b8";
  g.fillRect(0, 0, 64, 64);
  g.fillStyle = "#5a3220";
  for (let i = 0; i <= 64; i += 16) {
    g.fillRect(i - 1, 0, 2, 64);
    g.fillRect(0, i - 1, 64, 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

// Leuchtende Spirale für die Sprung-Pads
function makeSpiralTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  g.fillStyle = "#000";
  g.fillRect(0, 0, 128, 128);
  g.strokeStyle = "#7fe8ff";
  g.lineWidth = 5;
  g.lineCap = "round";
  g.beginPath();
  for (let a = 0; a < Math.PI * 6; a += 0.1) {
    const r = 4 + a * 3.1;
    g.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r);
  }
  g.stroke();
  g.beginPath();
  g.arc(64, 64, 60, 0, Math.PI * 2);
  g.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Rost / gepresster Schrott: Flecken, Quetschlinien, alte Lackreste
function makeRustTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  g.fillStyle = "#7a4a2a";
  g.fillRect(0, 0, 128, 128);
  const rnd = seeded(1312);
  const paints = ["#3f6f74", "#8a8a80", "#a0522d", "#5a4a3a", "#b07a3a"];
  for (let i = 0; i < 26; i++) {
    g.fillStyle = paints[Math.floor(rnd() * paints.length)];
    g.globalAlpha = 0.35 + rnd() * 0.4;
    g.fillRect(rnd() * 128, rnd() * 128, 8 + rnd() * 40, 3 + rnd() * 12);
  }
  g.globalAlpha = 1;
  for (let i = 0; i < 1800; i++) {
    const l = rnd();
    g.fillStyle = l > 0.5 ? `rgba(200,110,50,${rnd() * 0.5})` : `rgba(40,25,15,${rnd() * 0.5})`;
    g.fillRect(rnd() * 128, rnd() * 128, 1 + rnd() * 2, 1 + rnd() * 2);
  }
  g.strokeStyle = "rgba(30,18,10,0.6)";
  for (let y = 6; y < 128; y += 9 + rnd() * 8) {
    g.beginPath();
    for (let x = 0; x <= 128; x += 8) g.lineTo(x, y + (rnd() - 0.5) * 4);
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

// Gebürstetes Stahlblech mit Riffelmuster
function makeMetalTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  g.fillStyle = "#9aa4ac";
  g.fillRect(0, 0, 128, 128);
  const rnd = seeded(55);
  for (let i = 0; i < 300; i++) {
    const l = 140 + rnd() * 90;
    g.strokeStyle = `rgba(${l},${l + 5},${l + 10},0.35)`;
    const y = rnd() * 128;
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(128, y + (rnd() - 0.5) * 2);
    g.stroke();
  }
  g.fillStyle = "rgba(230,240,250,0.45)";
  for (let y = 8; y < 128; y += 16) {
    for (let x = (y / 16) % 2 ? 8 : 0; x < 128; x += 16) {
      g.save();
      g.translate(x, y);
      g.rotate(0.6);
      g.fillRect(-4, -1, 8, 2);
      g.restore();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

// Leuchtende Sonne als Sprite (vom Nebel unberührt)
function makeSunSprite(inner, mid, outer) {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, inner);
  grad.addColorStop(0.25, mid);
  grad.addColorStop(0.5, outer);
  grad.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Sprite(
    new THREE.SpriteMaterial({ map: tex, fog: false, depthWrite: false, transparent: true }),
  );
}

// Körnige Sandtextur (einmal erzeugt, pro Plattform passend gekachelt)
function makeSandTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  g.fillStyle = "#b8955c";
  g.fillRect(0, 0, 128, 128);
  const rnd = seeded(4242);
  for (let i = 0; i < 2600; i++) {
    const l = 120 + rnd() * 110;
    g.fillStyle = `rgba(${l + 30},${l + 5},${l - 40},${0.25 + rnd() * 0.5})`;
    g.fillRect(rnd() * 128, rnd() * 128, 1 + rnd() * 1.5, 1 + rnd() * 1.5);
  }
  // sanfte Wellen wie vom Wind
  g.strokeStyle = "rgba(90,65,30,0.25)";
  for (let y = 8; y < 128; y += 16) {
    g.beginPath();
    for (let x = 0; x <= 128; x += 4) g.lineTo(x, y + Math.sin(x / 10 + y) * 2.5);
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

// ─── Partikel (Staub, Funken, Konfetti) ─────────────────────
class Particles {
  constructor(texture, capacity = 500) {
    this.cap = capacity;
    this.pos = new Float32Array(capacity * 3);
    this.col = new Float32Array(capacity * 3);
    this.vel = new Float32Array(capacity * 3);
    this.life = new Float32Array(capacity);
    this.maxLife = new Float32Array(capacity);
    this.bright = new Float32Array(capacity);
    this.grav = new Float32Array(capacity);
    this.drag = new Float32Array(capacity);
    this.tint = new Float32Array(capacity * 3).fill(1);
    this.next = 0;

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(this.col, 3));
    const mat = new THREE.PointsMaterial({
      size: 5,
      map: texture,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
  }

  emit(x, y, z, vx, vy, vz, life, bright = 0.7, grav = 0, drag = 0.94, tint = TINT.white) {
    const i = this.next;
    this.tint.set(tint, i * 3);
    this.next = (this.next + 1) % this.cap;
    this.pos.set([x, y, z], i * 3);
    this.vel.set([vx, vy, vz], i * 3);
    this.life[i] = this.maxLife[i] = life;
    this.bright[i] = bright;
    this.grav[i] = grav;
    this.drag[i] = drag;
  }

  clear() {
    this.life.fill(0);
    this.col.fill(0);
    this.points.geometry.attributes.color.needsUpdate = true;
  }

  update() {
    for (let i = 0; i < this.cap; i++) {
      if (this.life[i] <= 0) continue;
      const j = i * 3;
      this.life[i]--;
      const d = this.drag[i];
      this.vel[j] *= d;
      this.vel[j + 1] = this.vel[j + 1] * d - this.grav[i];
      this.vel[j + 2] *= d;
      this.pos[j] += this.vel[j];
      this.pos[j + 1] += this.vel[j + 1];
      this.pos[j + 2] += this.vel[j + 2];
      // Additive Mischung: Schwarz = unsichtbar → Ausblenden über die Farbe
      const b = this.bright[i] * (this.life[i] / this.maxLife[i]);
      this.col[j] = b * this.tint[j];
      this.col[j + 1] = b * this.tint[j + 1];
      this.col[j + 2] = b * this.tint[j + 2];
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.color.needsUpdate = true;
  }
}

// ─── Stickman in 3D ─────────────────────────────────────────
// Gleiche Maße wie der 2D-Stickman (48 hoch, Kopf r=8, Rumpf 18, Glieder 14),
// aber mit Knie- und Ellbogengelenken und weich überblendeten Posen.
class Stickman3D {
  // opts: Farbe/Dicke anpassen, Augen weglassen, Extras anbauen (Astronaut),
  // gait = Schrittfrequenz, floaty = träge, schwebende Bewegungen
  constructor(opts = {}) {
    const o = {
      color: 0xffffff,
      emissive: 0x5a5a5a,
      limbR: 1.7,
      torsoR: 2.1,
      headR: 7,
      eyes: true,
      gait: 0.13,
      floaty: false,
      ...opts,
    };
    this.gait = o.gait;
    this.floaty = o.floaty;
    this.spinKick = !!o.spinKick;
    const mat = new THREE.MeshStandardMaterial({
      color: o.color,
      emissive: o.emissive,
      roughness: 0.45,
    });
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x000000 });
    const R = o.limbR; // Glieder-Dicke

    const limb = (len, r = R) => {
      const geo = new THREE.CapsuleGeometry(r, len, 4, 8);
      geo.translate(0, -len / 2, 0); // Drehpunkt am oberen Ende
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = true;
      return m;
    };

    // Hierarchie: root (Füße) → turn (Blickrichtung) → squash → lean → Körper
    this.root = new THREE.Group();
    this.turn = new THREE.Group();
    this.squash = new THREE.Group();
    this.lean = new THREE.Group();
    this.bob = new THREE.Group();
    this.root.add(this.turn);
    this.turn.add(this.squash);
    this.squash.add(this.lean);
    this.lean.add(this.bob);

    // Rumpf
    const torso = limb(16, o.torsoR);
    torso.position.y = 32;
    this.bob.add(torso);

    // Kopf mit Augen
    this.head = new THREE.Group();
    this.head.position.y = 40;
    const headMesh = new THREE.Mesh(new THREE.SphereGeometry(o.headR, 20, 14), mat);
    headMesh.castShadow = true;
    this.head.add(headMesh);
    for (const side of o.eyes ? [-1, 1] : []) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(1.1, 8, 6), eyeMat);
      eye.position.set(5.6, 1.6, side * 2.6);
      this.head.add(eye);
    }
    this.bob.add(this.head);

    // Beine & Arme: obere Pivot-Gruppe + Unterschenkel/Unterarm-Pivot
    const makeChain = (y, z, upperLen, lowerLen) => {
      const upper = new THREE.Group();
      upper.position.set(0, y, z);
      upper.add(limb(upperLen));
      const lower = new THREE.Group();
      lower.position.y = -upperLen;
      lower.add(limb(lowerLen));
      upper.add(lower);
      this.bob.add(upper);
      return { upper, lower };
    };
    this.legL = makeChain(15, 3, 7.5, 7.5);
    this.legR = makeChain(15, -3, 7.5, 7.5);
    this.armL = makeChain(29, 3.8, 7, 7);
    this.armR = makeChain(29, -3.8, 7, 7);

    // Aktuelle Pose (wird weich zu den Zielwinkeln gezogen)
    this.pose = {
      thighL: 0, shinL: 0, thighR: 0, shinR: 0,
      armL: 0, foreL: 0, armR: 0, foreR: 0,
      lean: 0, head: 0, spread: 0,
    };
    if (o.extras) o.extras(this, mat);
    this.reset();
  }

  // Drehung um die eigene Achse (Kick, Sprung-Pad) über `frames` Bilder
  triggerSpin(frames, turns = 1) {
    this.spinFrames = frames;
    this.spinTotal = frames;
    this.spinTurns = turns;
  }

  reset() {
    this.spinFrames = 0;
    this.spinTotal = 1;
    this.spinTurns = 1;
    this.phase = 0; // Laufzyklus
    this.t = 0;
    this.turnY = 0;
    this.sy = 1; // Squash & Stretch
    this.syV = 0;
  }

  // Impulse von außen (Landung, Absprung)
  kickSquash(amount) {
    this.syV += amount;
  }

  update(p, skidding, celebrating = false, sliding = false) {
    this.t++;
    const speed = Math.abs(p.vx);
    const target = {};
    const s = Math.sin(this.phase);
    const c = Math.cos(this.phase);
    let bob = 0;

    if (celebrating) {
      // Jubeln im Ziel: Arme hoch und winken, kleine Hüpfer
      const wave = Math.sin(this.t * 0.25) * 0.35;
      Object.assign(target, {
        thighL: 0.1, shinL: -0.1, thighR: -0.1, shinR: -0.1,
        armL: 2.9 + wave, foreL: 0.2, armR: -2.9 + wave, foreR: -0.2,
        lean: 0, head: 0.2, spread: 0.55,
      });
      bob = Math.abs(Math.sin(this.t * 0.16)) * 6;
    } else if (p.state === "kick") {
      Object.assign(target, {
        thighL: -0.2, shinL: -0.3, thighR: 1.6, shinR: -0.1,
        armL: -1.2, foreL: 0.4, armR: 0.7, foreR: 0.8, lean: 0.25, head: 0,
      });
    } else if (p.state === "jump") {
      Object.assign(target, {
        thighL: 0.95, shinL: -1.35, thighR: -0.35, shinR: -0.7,
        armL: 2.7, foreL: 0.3, armR: -2.4, foreR: 0.3, lean: -0.12, head: 0.15,
      });
    } else if (p.state === "fall") {
      // schwebend: langsames Paddeln statt hektischem Rudern
      const flail = this.floaty ? Math.sin(this.t * 0.08) * 0.45 : Math.sin(this.t * 0.35) * 0.25;
      Object.assign(target, {
        thighL: 0.45, shinL: -0.55, thighR: -0.2, shinR: -0.35,
        armL: 1.9 + flail, foreL: 0.5, armR: -1.7 - flail, foreR: 0.5,
        lean: 0.05, head: -0.1, spread: 0.35,
      });
    } else if (sliding) {
      // Auf Eis rutschen: breiter Stand, Arme zum Balancieren raus
      const wobble = Math.sin(this.t * 0.18) * 0.18;
      Object.assign(target, {
        thighL: 0.35, shinL: -0.3, thighR: -0.35, shinR: -0.3,
        armL: 1.5 + wobble, foreL: 0.3, armR: -1.3 + wobble, foreR: 0.3,
        lean: -0.05 + wobble * 0.3, head: 0.1, spread: 0.55,
      });
    } else if (skidding) {
      // Bremsen: nach hinten lehnen, vorderes Bein gestreckt
      Object.assign(target, {
        thighL: 0.75, shinL: -0.05, thighR: -0.15, shinR: -0.9,
        armL: -0.9, foreL: 0.6, armR: -0.5, foreR: 0.6, lean: 0.28, head: 0.1,
      });
    } else if (p.state === "run") {
      this.phase += speed * this.gait;
      Object.assign(target, {
        thighL: s * 0.9,
        shinL: -(0.2 + 1.15 * Math.max(0, c)),
        thighR: -s * 0.9,
        shinR: -(0.2 + 1.15 * Math.max(0, -c)),
        armL: -s * 0.85,
        foreL: 0.75,
        armR: s * 0.85,
        foreR: 0.75,
        lean: -Math.min(0.3, speed * 0.07),
        head: 0.08,
      });
      // Mond-Gang: lange, federnde Hüpfschritte
      bob = Math.abs(c) * (this.floaty ? 4.5 : 1.6);
    } else {
      // Idle: leichtes Atmen
      const breath = Math.sin(this.t * 0.05);
      Object.assign(target, {
        thighL: 0.1, shinL: -0.05, thighR: -0.1, shinR: -0.05,
        armL: 0.12 + breath * 0.04, foreL: 0.2,
        armR: -0.12 - breath * 0.04, foreR: 0.2,
        lean: 0, head: breath * 0.04,
      });
      bob = breath * 0.4;
    }

    const k = p.state === "run" ? 0.45 : 0.22;
    for (const key in this.pose) {
      this.pose[key] = lerp(this.pose[key], target[key] ?? 0, k);
    }

    const P = this.pose;
    this.legL.upper.rotation.z = P.thighL;
    this.legL.lower.rotation.z = P.shinL;
    this.legR.upper.rotation.z = P.thighR;
    this.legR.lower.rotation.z = P.shinR;
    this.armL.upper.rotation.z = P.armL;
    this.armL.lower.rotation.z = P.foreL;
    this.armR.upper.rotation.z = P.armR;
    this.armR.lower.rotation.z = P.foreR;
    this.armL.upper.rotation.x = P.spread;
    this.armR.upper.rotation.x = -P.spread;
    this.lean.rotation.z = P.lean;
    this.head.rotation.z = P.head;
    this.bob.position.y = bob;

    // Blickrichtung: Drehung läuft über die Kamera-Seite (Figur schaut
    // beim Umdrehen kurz nach vorne). Im Stand leicht zur Kamera gedreht.
    const base = p.facing === 1 ? 0 : -Math.PI;
    const idleTurn = celebrating
      ? -(Math.PI / 2) * p.facing // frontal zur Kamera
      : p.state === "idle"
        ? -0.45 * p.facing
        : -0.12 * p.facing;
    this.turnY = lerp(this.turnY, base + idleTurn, 0.2);
    // Drehimpuls: Kick mit voller Umdrehung (nur Figuren mit spinKick)
    let spin = 0;
    if (this.spinKick && p.state === "kick" && p.kickTimer > 0) {
      spin = (1 - p.kickTimer / 22) * Math.PI * 2;
    }
    if (this.spinFrames > 0) {
      const k = 1 - this.spinFrames / this.spinTotal;
      spin = (1 - Math.pow(1 - k, 2)) * Math.PI * 2 * this.spinTurns; // schnell, dann ausrollend
      this.spinFrames--;
    }
    this.turn.rotation.y = this.turnY + spin;

    // Squash & Stretch als gedämpfte Feder; in der Luft leicht gestreckt
    const airStretch = p.onGround ? 0 : Math.min(0.12, Math.abs(p.vy) * 0.012);
    this.syV += (1 + airStretch - this.sy) * 0.22;
    this.syV *= 0.74;
    this.sy += this.syV;
    const sxz = 1 / Math.sqrt(Math.max(0.3, this.sy));
    this.squash.scale.set(sxz, this.sy, sxz);
  }
}

// ─── "Schrotti": eigener Schrottroboter als Spielfigur ─────────
// Tonnen-Körper auf zwei Rädern, Kopf mit einer runden Linse, Greifarme,
// Antenne und ein Solarpanel auf dem Rücken. Im Stillstand klappt das
// Panel auf und die Brust-LEDs laden sich mit "Sonnenlicht" auf;
// Fahren und Springen verbraucht die Energie wieder.
// ─── Astronaut: Stickman-Skelett im dicken Raumanzug ─────────
function makeAstronaut(envMap) {
  return new Stickman3D({
    color: 0xf2f2f0,
    emissive: 0x262626,
    limbR: 3,
    torsoR: 5.2,
    headR: 8,
    eyes: false,
    gait: 0.085,
    floaty: true,
    extras: (self) => {
      const grey = new THREE.MeshStandardMaterial({ color: 0x8e939a, roughness: 0.6 });
      const gold = new THREE.MeshStandardMaterial({
        color: 0xffc860,
        metalness: 1,
        roughness: 0.12,
        envMap,
        emissive: 0x2a1800,
      });
      // goldenes Visier vorne am Helm
      const visor = new THREE.Mesh(
        new THREE.SphereGeometry(8.3, 22, 14, Math.PI - 0.95, 1.9, 0.85, 1.3),
        gold,
      );
      self.head.add(visor);
      // Rucksack mit zwei Düsen
      const pack = new THREE.Mesh(new THREE.BoxGeometry(7, 13, 11), grey);
      pack.position.set(-6.5, 29, 0);
      pack.castShadow = true;
      self.bob.add(pack);
      for (const z of [-3, 3]) {
        const n = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.8, 3, 8), grey);
        n.position.set(-7, 21.5, z);
        self.bob.add(n);
      }
      // Brustpanel mit kleinen Lämpchen
      const panel = new THREE.Mesh(new THREE.BoxGeometry(1.4, 5, 6), grey);
      panel.position.set(5, 26, 0);
      self.bob.add(panel);
      for (const [z, c] of [[-1.5, 0x40a0ff], [1.5, 0xff5040]]) {
        const led = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.2, 1.2), new THREE.MeshBasicMaterial({ color: c }));
        led.position.set(5.8, 27, z);
        self.bob.add(led);
      }
      // Stiefel und Handschuhe
      for (const leg of [self.legL, self.legR]) {
        const boot = new THREE.Mesh(new THREE.BoxGeometry(7, 4, 6), grey);
        boot.position.set(1, -9, 0);
        boot.castShadow = true;
        leg.lower.add(boot);
      }
      for (const arm of [self.armL, self.armR]) {
        const glove = new THREE.Mesh(new THREE.SphereGeometry(2.8, 10, 8), grey);
        glove.position.y = -8.5;
        arm.lower.add(glove);
      }
    },
  });
}

// ─── Ninja: Stickman-Skelett, dunkler Anzug, rote Stirnbinde & Gürtel ───
function makeNinja() {
  const ninja = new Stickman3D({
    color: 0x2a2f3e,
    emissive: 0x161a24,
    limbR: 2.2,
    torsoR: 3.4,
    headR: 7,
    eyes: false,
    spinKick: true,
    extras: (self) => {
      const red = new THREE.MeshStandardMaterial({ color: 0xd42a2a, emissive: 0x3a0808, roughness: 0.6 });
      const skin = new THREE.MeshStandardMaterial({ color: 0xf0c8a0, roughness: 0.7 });
      // Augenschlitz in der Maske
      const slit = new THREE.Mesh(
        new THREE.SphereGeometry(7.08, 20, 6, Math.PI - 0.8, 1.6, Math.PI / 2 - 0.42, 0.34),
        skin,
      );
      self.head.add(slit);
      for (const z of [-2.4, 2.4]) {
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.9, 8, 6), new THREE.MeshBasicMaterial({ color: 0x111111 }));
        eye.position.set(6.7, 1.3, z);
        self.head.add(eye);
      }
      // Stirnbinde mit zwei flatternden Bändern
      const band = new THREE.Mesh(new THREE.TorusGeometry(7.1, 0.9, 6, 24).rotateX(Math.PI / 2), red);
      band.position.y = 3.6;
      self.head.add(band);
      self.ribbons = [0.6, -0.6].map((z) => {
        const r = new THREE.Mesh(new THREE.PlaneGeometry(10, 1.8).translate(-5, 0, 0), red);
        r.material = red.clone();
        r.material.side = THREE.DoubleSide;
        r.position.set(-6.5, 3.6, z);
        self.head.add(r);
        return r;
      });
      // Gürtel
      const belt = new THREE.Mesh(new THREE.TorusGeometry(3.6, 1, 6, 20).rotateX(Math.PI / 2), red);
      belt.position.y = 18;
      self.bob.add(belt);
    },
  });
  // Bänder flattern je nach Tempo (über die normale update-Funktion hinaus)
  const baseUpdate = ninja.update.bind(ninja);
  ninja.update = (p, ...rest) => {
    baseUpdate(p, ...rest);
    const speed = Math.hypot(p.vx, p.vy);
    ninja.ribbons.forEach((r, i) => {
      r.rotation.z = -0.4 + Math.min(0.5, speed * 0.08) + Math.sin(ninja.t * (0.3 + speed * 0.05) + i) * (0.15 + speed * 0.03);
      r.rotation.y = (i ? -1 : 1) * 0.25;
    });
  };
  return ninja;
}

// ─── "Kumpel": eigener Klötzchen-Bergarbeiter als Spielfigur ─────
// Gelber Helm mit Stirnlampe, rote Jacke mit Reflektorstreifen, Jeans.
class Miner3D {
  constructor() {
    const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...o });
    const skin = mat(0xf0c8a0);
    const jacket = mat(0xd8542a);
    const stripe = mat(0xf2f2a0, { emissive: 0x404020 });
    const pants = mat(0x2a3f6a);
    const boots = mat(0x4a3020);
    const helmet = mat(0xf2c230, { roughness: 0.4 });
    const dark = mat(0x1a1a1a);
    this.lampMat = mat(0xfff2c0, { emissive: 0xfff0b0, emissiveIntensity: 1.5 });
    const box = (w, h, d, m, parent, x = 0, y = 0, z = 0) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      b.position.set(x, y, z);
      b.castShadow = true;
      parent.add(b);
      return b;
    };

    this.root = new THREE.Group();
    this.turn = new THREE.Group();
    this.squash = new THREE.Group();
    this.lean = new THREE.Group();
    this.bob = new THREE.Group();
    this.root.add(this.turn);
    this.turn.add(this.squash);
    this.squash.add(this.lean);
    this.lean.add(this.bob);

    const limb = (y, z, w, len, m, endMat, endH) => {
      const g = new THREE.Group();
      g.position.set(0, y, z);
      box(w, len - endH, w, m, g, 0, -(len - endH) / 2);
      box(w + 0.4, endH, w + 0.6, endMat, g, endMat === boots ? 0.6 : 0, -len + endH / 2);
      this.bob.add(g);
      return g;
    };
    this.legL = limb(14, 2.8, 5, 14, pants, boots, 4);
    this.legR = limb(14, -2.8, 5, 14, pants, boots, 4);
    box(11, 16, 7, jacket, this.bob, 0, 22);
    box(11.3, 2, 7.3, stripe, this.bob, 0, 19);
    this.armL = limb(29, 7.5, 4, 14, jacket, skin, 3);
    this.armR = limb(29, -7.5, 4, 14, jacket, skin, 3);

    this.head = new THREE.Group();
    this.head.position.y = 30;
    this.bob.add(this.head);
    box(11, 11, 11, skin, this.head, 0, 5.5);
    for (const z of [-2.4, 2.4]) box(0.6, 1.8, 1.8, dark, this.head, 5.6, 6, z);
    box(0.6, 0.8, 3.5, dark, this.head, 5.6, 2.8);
    box(12, 3.5, 12, helmet, this.head, 0, 12.3);
    box(14, 1, 13, helmet, this.head, 0.8, 10.7);
    box(1.6, 2.6, 3.2, this.lampMat, this.head, 6.4, 12.3);

    this.pose = { legL: 0, legR: 0, armL: 0, armR: 0, spread: 0, lean: 0, head: 0 };
    this.reset();
  }

  reset() {
    this.t = 0;
    this.phase = 0;
    this.turnY = 0;
    this.sy = 1;
    this.syV = 0;
  }

  kickSquash(amount) {
    this.syV += amount;
  }

  update(p, skidding, celebrating = false, sliding = false) {
    this.t++;
    const speed = Math.abs(p.vx);
    let T;
    let bob = 0;
    if (celebrating) {
      const w = Math.sin(this.t * 0.3) * 0.3;
      T = { legL: 0.1, legR: -0.1, armL: 2.9 + w, armR: 2.9 - w, spread: 0.5, lean: 0, head: 0.2 };
      bob = Math.abs(Math.sin(this.t * 0.16)) * 6;
    } else if (!p.onGround) {
      const up = p.vy < 0;
      const flail = up ? 0 : Math.sin(this.t * 0.35) * 0.3;
      T = up
        ? { legL: 0.7, legR: -0.4, armL: 2.7, armR: -0.6, spread: 0.2, lean: -0.1, head: 0.15 }
        : { legL: 0.35, legR: -0.25, armL: 1.9 + flail, armR: 1.7 - flail, spread: 0.45, lean: 0.05, head: -0.1 };
    } else if (sliding) {
      T = { legL: 0.3, legR: -0.3, armL: 1.5, armR: 1.4, spread: 0.6, lean: -0.05, head: 0.1 };
    } else if (skidding) {
      T = { legL: 0.6, legR: -0.2, armL: -0.6, armR: -0.4, spread: 0.1, lean: 0.25, head: 0.1 };
    } else if (p.state === "run") {
      this.phase += speed * 0.13;
      const sw = Math.sin(this.phase);
      T = { legL: sw * 0.8, legR: -sw * 0.8, armL: -sw * 0.8, armR: sw * 0.8, spread: 0, lean: -Math.min(0.25, speed * 0.06), head: 0.05 };
      bob = Math.abs(Math.cos(this.phase)) * 1.4;
    } else {
      const br = Math.sin(this.t * 0.05);
      T = { legL: 0, legR: 0, armL: 0.08 + br * 0.04, armR: -0.08 - br * 0.04, spread: 0.05, lean: 0, head: br * 0.05 };
      bob = br * 0.3;
    }
    const k = p.state === "run" ? 0.45 : 0.22;
    for (const key in this.pose) this.pose[key] = lerp(this.pose[key], T[key], k);
    const P = this.pose;
    this.legL.rotation.z = P.legL;
    this.legR.rotation.z = P.legR;
    this.armL.rotation.z = P.armL;
    this.armR.rotation.z = P.armR;
    this.armL.rotation.x = P.spread;
    this.armR.rotation.x = -P.spread;
    this.lean.rotation.z = P.lean;
    this.head.rotation.z = P.head;
    this.bob.position.y = bob;

    const base = p.facing === 1 ? 0 : -Math.PI;
    const off = celebrating ? -(Math.PI / 2) * p.facing : p.state === "idle" ? -0.45 * p.facing : -0.12 * p.facing;
    this.turnY = lerp(this.turnY, base + off, 0.2);
    this.turn.rotation.y = this.turnY;

    const airStretch = p.onGround ? 0 : Math.min(0.12, Math.abs(p.vy) * 0.012);
    this.syV += (1 + airStretch - this.sy) * 0.22;
    this.syV *= 0.74;
    this.sy += this.syV;
    const sxz = 1 / Math.sqrt(Math.max(0.3, this.sy));
    this.squash.scale.set(sxz, this.sy, sxz);
  }
}

class Robot3D {
  constructor(envMap) {
    const std = (color, o = {}) =>
      new THREE.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0.5, envMap, ...o });
    const bodyMat = std(0x3f7f86, { roughness: 0.6 });
    const dark = std(0x2a2a2e);
    const metal = std(0xc9ccd0, { metalness: 0.85, roughness: 0.3 });
    this.lensMat = std(0x0a0a0a, { emissive: 0x66ffcc, emissiveIntensity: 0.9, roughness: 0.1 });
    this.antMat = std(0x220000, { emissive: 0xff3a2a, emissiveIntensity: 1 });
    const mesh = (geo, mat, parent, x = 0, y = 0, z = 0) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.castShadow = true;
      parent.add(m);
      return m;
    };

    this.root = new THREE.Group();
    this.turn = new THREE.Group();
    this.squash = new THREE.Group();
    this.body = new THREE.Group(); // kippt beim Beschleunigen
    this.root.add(this.turn);
    this.turn.add(this.squash);
    this.squash.add(this.body);

    // Räder (Achse entlang z) mit Speichen, damit man das Drehen sieht
    this.wheels = [];
    const wheelGeo = new THREE.CylinderGeometry(6, 6, 3.5, 18).rotateX(Math.PI / 2);
    const spokeGeo = new THREE.BoxGeometry(10, 1.4, 0.6);
    for (const z of [-8, 8]) {
      const w = new THREE.Group();
      w.position.set(0, 6, z);
      mesh(wheelGeo, dark, w);
      const sp1 = mesh(spokeGeo, metal, w, 0, 0, z > 0 ? 1.9 : -1.9);
      const sp2 = mesh(spokeGeo, metal, w, 0, 0, z > 0 ? 1.9 : -1.9);
      sp2.rotation.z = Math.PI / 2;
      this.squash.add(w);
      this.wheels.push(w);
    }

    // Tonne mit Ringen
    mesh(new THREE.CylinderGeometry(9, 9, 18, 22), bodyMat, this.body, 0, 17);
    for (const y of [10, 24]) {
      mesh(new THREE.TorusGeometry(9.2, 0.8, 6, 26).rotateX(Math.PI / 2), dark, this.body, 0, y);
    }
    // Brust-LEDs (Ladestand)
    this.leds = [0, 1, 2].map((i) => {
      const m = mesh(
        new THREE.BoxGeometry(1.2, 2, 4.5),
        std(0x0a1a0a, { emissive: 0x44ff66, emissiveIntensity: 0 }),
        this.body, 8.9, 13 + i * 3.2,
      );
      return m;
    });

    // Solarpanel am Rücken (Scharnier oben)
    this.panel = new THREE.Group();
    this.panel.position.set(-9.4, 26, 0);
    const plate = mesh(
      new THREE.BoxGeometry(0.8, 11, 15),
      std(0x16244a, { metalness: 0.9, roughness: 0.15, emissive: 0x0a1430 }),
      this.panel, 0, -5.5, 0,
    );
    const grid = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(0.9, 11, 15, 1, 3, 4)),
      new THREE.LineBasicMaterial({ color: 0x8fb4ff, transparent: true, opacity: 0.5 }),
    );
    grid.position.copy(plate.position);
    this.panel.add(grid);
    this.body.add(this.panel);

    // Hals + Kopf mit großer runder Linse
    mesh(new THREE.CylinderGeometry(1.6, 1.6, 5, 8), metal, this.body, 0, 28.5);
    this.head = new THREE.Group();
    this.head.position.y = 31;
    this.body.add(this.head);
    mesh(new THREE.BoxGeometry(10, 8, 11), dark, this.head, 0, 4);
    mesh(new THREE.CylinderGeometry(3.8, 3.8, 2, 20).rotateZ(Math.PI / 2), this.lensMat, this.head, 5.6, 4);
    mesh(new THREE.TorusGeometry(4.1, 0.6, 6, 20).rotateY(Math.PI / 2), metal, this.head, 6.4, 4);
    // Antenne mit Blinklicht (federt nach)
    this.antenna = new THREE.Group();
    this.antenna.position.set(-2, 8, 0);
    this.head.add(this.antenna);
    mesh(new THREE.CylinderGeometry(0.4, 0.4, 7, 6), metal, this.antenna, 0, 3.5);
    mesh(new THREE.SphereGeometry(1.4, 10, 8), this.antMat, this.antenna, 0, 7.5);

    // Greifarme
    const arm = (z) => {
      const upper = new THREE.Group();
      upper.position.set(0, 21, z);
      mesh(new THREE.CylinderGeometry(1.1, 1.1, 7, 8).translate(0, -3.5, 0), metal, upper);
      const lower = new THREE.Group();
      lower.position.y = -7;
      upper.add(lower);
      mesh(new THREE.CylinderGeometry(1, 1, 6, 8).translate(0, -3, 0), metal, lower);
      mesh(new THREE.BoxGeometry(1, 3, 1).translate(0, -7, 0.9), dark, lower);
      mesh(new THREE.BoxGeometry(1, 3, 1).translate(0, -7, -0.9), dark, lower);
      this.body.add(upper);
      return { upper, lower };
    };
    this.armL = arm(10.2);
    this.armR = arm(-10.2);
    this.reset();
  }

  reset() {
    this.t = 0;
    this.turnY = 0;
    this.sy = 1;
    this.syV = 0;
    this.wheelAngle = 0;
    this.ant = 0;
    this.antV = 0;
    this.prevVx = 0;
    this.lean = 0;
    this.charge = 0.35;
    this.panelOpen = 0;
    this.arms = { l: 0, r: 0, fl: 0, fr: 0 };
  }

  kickSquash(amount) {
    this.syV += amount;
    this.antV += amount * 2.5; // Antenne wippt mit
    if (amount > 0) this.charge = Math.max(0, this.charge - 0.06); // Sprung kostet Energie
  }

  update(p, skidding, celebrating = false, sliding = false) {
    this.t++;
    const fwd = p.vx * p.facing; // Geschwindigkeit in Blickrichtung
    const accel = p.vx - this.prevVx;
    this.prevVx = p.vx;
    const idle = p.onGround && Math.abs(p.vx) < 0.3 && !celebrating;

    // Räder rollen passend zur Geschwindigkeit (Radius 6)
    this.wheelAngle += fwd / 6;
    for (const w of this.wheels) w.rotation.z = -this.wheelAngle;

    // Kippen beim Beschleunigen/Bremsen, nach hinten beim Schlittern
    const leanTarget = skidding || sliding ? 0.22 : clamp(-fwd * 0.035 - accel * p.facing * 0.25, -0.3, 0.3);
    this.lean = lerp(this.lean, leanTarget, 0.15);
    this.body.rotation.z = this.lean;

    // Arme
    let l = 0.15;
    let r = -0.1;
    let fl = 0.5;
    let fr = 0.5;
    if (celebrating) {
      l = 2.8 + Math.sin(this.t * 0.3) * 0.3;
      r = 2.8 - Math.sin(this.t * 0.3) * 0.3;
      fl = fr = 0.2;
    } else if (!p.onGround) {
      const up = p.vy < 0;
      l = up ? 2.4 : 1.6 + Math.sin(this.t * 0.4) * 0.3;
      r = up ? 2.2 : 1.4 - Math.sin(this.t * 0.4) * 0.3;
      fl = fr = 0.3;
    } else if (sliding || skidding) {
      l = 1.4;
      r = -1.2;
      fl = fr = 0.2;
    } else if (Math.abs(p.vx) > 0.5) {
      const sw = Math.sin(this.t * 0.25) * 0.5;
      l = 0.3 + sw;
      r = 0.3 - sw;
      fl = fr = 0.9;
    }
    const A = this.arms;
    A.l = lerp(A.l, l, 0.2);
    A.r = lerp(A.r, r, 0.2);
    A.fl = lerp(A.fl, fl, 0.2);
    A.fr = lerp(A.fr, fr, 0.2);
    this.armL.upper.rotation.z = A.l;
    this.armR.upper.rotation.z = A.r;
    this.armL.lower.rotation.z = A.fl;
    this.armR.lower.rotation.z = A.fr;
    const spread = celebrating ? 0.5 : !p.onGround ? 0.35 : 0;
    this.armL.upper.rotation.x = lerp(this.armL.upper.rotation.x, spread, 0.2);
    this.armR.upper.rotation.x = lerp(this.armR.upper.rotation.x, -spread, 0.2);

    // Antenne als gedämpfte Feder, angestoßen durch Beschleunigung
    this.antV += -this.ant * 0.18 + accel * p.facing * 0.06;
    this.antV *= 0.86;
    this.ant += this.antV;
    this.antenna.rotation.z = clamp(this.ant, -0.8, 0.8);

    // Kopf schaut sich im Stand um, beim Jubeln zur Kamera
    const look = idle ? Math.sin(this.t * 0.02) * 0.45 : 0;
    this.head.rotation.y = lerp(this.head.rotation.y, look, 0.05);
    this.head.position.y = 31 + (celebrating ? Math.abs(Math.sin(this.t * 0.2)) * 2 : 0);

    // Solarpanel & Ladestand
    this.panelOpen = lerp(this.panelOpen, idle ? 1 : 0, 0.06);
    this.panel.rotation.z = -1.25 * this.panelOpen;
    if (idle) this.charge = Math.min(1, this.charge + 0.004 * this.panelOpen);
    else this.charge = Math.max(0, this.charge - Math.abs(p.vx) * 0.0006);
    this.leds.forEach((led, i) => {
      const fill = clamp(this.charge * 3 - i, 0, 1);
      led.material.emissiveIntensity = 0.1 + fill * 1.6;
    });
    // Linse leuchtet heller mit mehr Energie, Antenne blinkt
    this.lensMat.emissiveIntensity = (celebrating ? 2 : 0.6) + this.charge * 0.8;
    this.antMat.emissiveIntensity = Math.floor(this.t / 25) % 2 ? 1.6 : 0.2;

    // Blickrichtung (wie beim Stickman über die Kamera-Seite)
    const base = p.facing === 1 ? 0 : -Math.PI;
    const turnOff = celebrating ? -(Math.PI / 2) * p.facing : idle ? -0.5 * p.facing : -0.15 * p.facing;
    this.turnY = lerp(this.turnY, base + turnOff, 0.18);
    this.turn.rotation.y = this.turnY;

    // Squash & Stretch
    const airStretch = p.onGround ? 0 : Math.min(0.1, Math.abs(p.vy) * 0.01);
    this.syV += (1 + airStretch - this.sy) * 0.22;
    this.syV *= 0.74;
    this.sy += this.syV;
    const sxz = 1 / Math.sqrt(Math.max(0.3, this.sy));
    this.squash.scale.set(sxz, this.sy, sxz);
  }
}

// ─── Haupt-Renderer ─────────────────────────────────────────
export class World3D {
  /**
   * @param {HTMLElement} container  #game-container
   * @param {HTMLCanvasElement} overlayCanvas  das 2D-Canvas (liegt oben, transparent)
   */
  constructor(container, overlayCanvas) {
    this.overlay = overlayCanvas;

    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setClearColor(0x000000, 1);
    const el = this.renderer.domElement;
    el.id = "gameCanvas3d";
    container.insertBefore(el, overlayCanvas);
    this.setVisible(false);

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(0x000000, 650, 1700);

    this.camera = new THREE.PerspectiveCamera(38, GAME_W / GAME_H, 5, 4000);

    // Licht: weiches Himmelslicht + Sonne mit Schatten, die dem Spieler folgt
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x202020, 0.9);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xffffff, 2.2);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -480;
    sc.right = 480;
    sc.top = 360;
    sc.bottom = -360;
    sc.near = 10;
    sc.far = 1600;
    this.sun.shadow.bias = -0.0008;
    this.sun.shadow.normalBias = 0.6;
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);
    // Kantenlicht von hinten, damit die Figur sich vom Hintergrund abhebt
    this.rim = new THREE.DirectionalLight(0xffffff, 0.6);
    this.rim.position.set(200, 300, -500);
    this.scene.add(this.rim);

    // Spiegelungen für Eis (neutrale "Raum"-Umgebung, nur auf Eis-Materialien)
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envMap = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
    this.sandTex = makeSandTexture();
    this.iceTex = makeIceTexture();

    this.dotTex = makeDotTexture();
    this.particles = new Particles(this.dotTex);
    this.scene.add(this.particles.points);

    this.trail = new Trail();
    this.scene.add(this.trail.mesh);
    this.cloudTex = makeCloudTexture();

    this.stick = new Stickman3D();
    this.scene.add(this.stick.root);
    this.robot = new Robot3D(this.envMap);
    this.miner = new Miner3D();
    this.scene.add(this.miner.root);
    this.astronaut = makeAstronaut(this.envMap);
    this.scene.add(this.astronaut.root);
    this.ninja = makeNinja();
    this.scene.add(this.ninja.root);
    this.stoneTex = makeStoneTileTexture();
    this.roofTex = makeRoofTexture();
    this.shojiTex = makeShojiTexture();
    this.spiralTex = makeSpiralTexture();
    this.moonTex = makeMoonTexture();
    this.voxTex = makeVoxelTextures();
    this.scene.add(this.robot.root);
    this.avatar = this.stick;
    this.rustTex = makeRustTexture();
    this.metalTex = makeMetalTexture();

    this.levelGroup = null;
    this.level = null;

    window.addEventListener("resize", () => this.resize());
    this.resize();
  }

  setVisible(v) {
    this.visible = v;
    this.renderer.domElement.style.display = v ? "block" : "none";
  }

  resize() {
    const rect = this.overlay.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    this.renderer.setSize(rect.width, rect.height, false);
    this.camera.aspect = rect.width / rect.height;
    this.camera.updateProjectionMatrix();
  }

  // ── Level aufbauen ──────────────────────────────────────
  build(level) {
    this.dispose();
    this.level = level;
    this.levelGroup = new THREE.Group();
    this.scene.add(this.levelGroup);
    this.applyTheme(THEMES[level.look3d || level.theme] || THEMES.normal);

    this.buildBackdrop(level);
    this.buildPlatforms(level.platforms);
    this.buildCoins(level.coins);
    this.buildTriggers(level.learnTriggers);
    this.buildGoal(level.goal);

    this.particles.clear();
    // Spielfigur je Theme: Stickman oder Roboter
    const avatars = { robot: this.robot, miner: this.miner, astronaut: this.astronaut, ninja: this.ninja };
    this.avatar = avatars[this.theme.avatar] || this.stick;
    for (const a of [this.stick, this.robot, this.miner, this.astronaut, this.ninja]) a.root.visible = a === this.avatar;
    this.avatar.reset();
    this.wasOnGround = true;
    this.prevVy = 0;
    this.prevVx = 0;
    this.lastGroundY = null;
    this.completeFrames = 0;
    this.runDust = 0;
    this.sink = 0;
    this.shake = 0;
    this.trail.reset();
    this.cam = null; // beim ersten Frame direkt einrasten
    this.resize();
  }

  applyTheme(theme) {
    this.theme = theme;
    this.renderer.setClearColor(theme.bg, 1);
    if (this.skyTex) this.skyTex.dispose();
    this.skyTex = theme.sky ? makeSkyTexture(theme.sky) : null;
    this.scene.background = this.skyTex;
    // Dynamischer Himmel: Farbe wird pro Frame nach Höhe gesetzt
    if (theme.dynamicSky) this.scene.background = new THREE.Color(theme.dynamicSky.low);
    this.scene.fog.color.setHex(theme.bg);
    [this.scene.fog.near, this.scene.fog.far] = theme.fog;
    this.hemi.color.setHex(theme.hemi[0]);
    this.hemi.groundColor.setHex(theme.hemi[1]);
    this.hemi.intensity = theme.hemi[2];
    this.sun.color.setHex(theme.sun[0]);
    this.sun.intensity = theme.sun[1];
    this.rim.color.setHex(theme.rim[0]);
    this.rim.intensity = theme.rim[1];
  }

  dispose() {
    if (!this.levelGroup) return;
    this.levelGroup.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {
        if (!m) continue;
        // Sand-Klone teilen sich das Bild mit this.sandTex – nur den Klon freigeben
        const shared = [
          this.sandTex, this.iceTex, this.cloudTex, this.rustTex, this.metalTex, this.moonTex,
          this.stoneTex, this.roofTex, this.shojiTex, this.spiralTex,
        ];
        shared.push(...Object.values(this.voxTex));
        if (m.map && !shared.includes(m.map)) m.map.dispose();
        m.dispose();
      }
    });
    this.scene.remove(this.levelGroup);
    this.levelGroup = null;
  }

  // Materialien je Untergrund: Eis glänzt und scheint durch, Sand ist körnig
  surfaceStyle(surface, w, visH, depth) {
    const faceOpts = { polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 };
    const tiled = (src, rx, ry, size) => {
      const t = src.clone();
      t.repeat.set(rx / size, ry / size);
      t.needsUpdate = true;
      return t;
    };
    if (surface === "ice" && this.theme.iceLook === "metal") {
      // Glattes Stahlblech: spiegelt, kaum Reibung
      const steel = (color, map, rough) =>
        new THREE.MeshStandardMaterial({
          color,
          map,
          metalness: 0.9,
          roughness: rough,
          envMap: this.envMap,
          envMapIntensity: 1.1,
          ...faceOpts,
        });
      return {
        top: steel(0xe6eef4, tiled(this.metalTex, w, depth, 64), 0.22),
        side: steel(0x8a949c, tiled(this.metalTex, w, visH, 64), 0.35),
        edge: 0xeef6ff,
        edgeOpacity: 0.9,
      };
    }
    if (surface === "ice") {
      const ice = (color, opacity, rough, map, envI) =>
        new THREE.MeshStandardMaterial({
          color,
          map,
          emissive: 0x06243a,
          roughness: rough,
          metalness: 0.05,
          envMap: this.envMap,
          envMapIntensity: envI,
          transparent: true,
          opacity,
          ...faceOpts,
        });
      return {
        top: ice(0xbfe6f7, 0.95, 0.04, tiled(this.iceTex, w, depth, 160), 0.9),
        // Seiten dunkler und durchscheinender: wirkt wie tiefes Eis
        side: ice(0x3f86b3, 0.72, 0.1, tiled(this.iceTex, w, visH, 200), 0.6),
        edge: 0xd8f6ff,
        edgeOpacity: 1,
      };
    }
    if (surface === "sand") {
      return {
        top: new THREE.MeshStandardMaterial({ color: 0xffffff, map: tiled(this.sandTex, w, depth, 64), roughness: 1, ...faceOpts }),
        side: new THREE.MeshStandardMaterial({ color: 0x8a6a40, map: tiled(this.sandTex, w, visH, 64), roughness: 1, ...faceOpts }),
        edge: 0xf0d49a,
        edgeOpacity: 0.7,
      };
    }
    const rock = this.theme.rock;
    const rust = rock.map === "rust";
    if (rock.map === "stone") {
      return {
        top: new THREE.MeshStandardMaterial({ color: rock.top, map: tiled(this.stoneTex, w, depth, 128), roughness: 0.9, ...faceOpts }),
        side: new THREE.MeshStandardMaterial({ color: rock.side, map: tiled(this.stoneTex, w, visH, 128), roughness: 0.95, ...faceOpts }),
        edge: rock.edge,
        edgeOpacity: rock.edgeOpacity,
      };
    }
    if (rock.map === "moon") {
      return {
        top: new THREE.MeshStandardMaterial({ color: rock.top, map: tiled(this.moonTex, w, depth, 120), roughness: 1, ...faceOpts }),
        side: new THREE.MeshStandardMaterial({ color: rock.side, map: tiled(this.moonTex, w, visH, 120), roughness: 1, ...faceOpts }),
        edge: rock.edge,
        edgeOpacity: rock.edgeOpacity,
      };
    }
    return {
      top: new THREE.MeshStandardMaterial({
        color: rock.top,
        map: rust ? tiled(this.rustTex, w, depth, 70) : null,
        roughness: 0.85,
        metalness: rust ? 0.3 : 0,
        ...faceOpts,
      }),
      side: new THREE.MeshStandardMaterial({
        color: rock.side,
        map: rust ? tiled(this.rustTex, w, visH, 70) : null,
        roughness: 0.95,
        metalness: rust ? 0.3 : 0,
        ...faceOpts,
      }),
      edge: rock.edge,
      edgeOpacity: rock.edgeOpacity ?? 1,
    };
  }

  // Würfel sammeln und pro Material als eine InstancedMesh ausgeben
  addVoxels(cubes, material, { shadow = true, tint = false } = {}) {
    if (!cubes.length) return null;
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), material, cubes.length);
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const col = new THREE.Color();
    cubes.forEach((c, i) => {
      q.setFromEuler(new THREE.Euler(0, c.ry || 0, 0));
      m4.compose(new THREE.Vector3(c.x, c.y, c.z), q, new THREE.Vector3(c.sx ?? c.s, c.sy ?? c.s, c.sz ?? c.s));
      mesh.setMatrixAt(i, m4);
      if (tint) mesh.setColorAt(i, col.setScalar(c.shade ?? 1));
    });
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    this.levelGroup.add(mesh);
    return mesh;
  }

  voxelMaterials() {
    const T = this.voxTex;
    const std = (map, o = {}) => new THREE.MeshStandardMaterial({ map, roughness: 0.9, ...o });
    const grassSide = std(T.grassSide);
    return {
      grass: [grassSide, grassSide, std(T.grassTop), std(T.dirt), grassSide, grassSide],
      dirt: std(T.dirt),
      stone: std(T.stone),
      brick: std(T.brick),
      sand: std(T.sand),
      ice: std(T.ice, { roughness: 0.15, transparent: true, opacity: 0.82, envMap: this.envMap }),
      jelly: std(T.jelly, { roughness: 0.3, transparent: true, opacity: 0.8, emissive: 0x123a0a }),
      log: std(T.log),
      leaves: std(T.leaves),
      plank: std(T.plank),
      snow: std(T.snow),
    };
  }

  // Plattformen als Würfel – exakt deckungsgleich mit den Kollisionsflächen
  buildVoxelPlatforms(platforms) {
    const M = this.voxMats;
    const lists = { grass: [], dirt: [], stone: [], sand: [], ice: [] };
    for (const p of platforms) {
      const isGround = p.y + p.h >= GAME_H;
      const n = Math.max(1, Math.round(p.w / 15));
      const s = p.w / n;
      const top = wy(p.y);

      if (p.surface === "trampolin") {
        // Glibberblock: federt beim Abprallen zusammen
        const g = new THREE.Group();
        g.position.set(p.x + p.w / 2, top - p.h, 0);
        for (let i = 0; i < n; i++) {
          for (let d = 0; d < 3; d++) {
            const c = new THREE.Mesh(new THREE.BoxGeometry(s, p.h, s), M.jelly);
            c.position.set(-p.w / 2 + s * (i + 0.5), p.h / 2, -s + s * d);
            c.castShadow = true;
            g.add(c);
          }
        }
        this.levelGroup.add(g);
        this.trampolines.push({ p, g, jelly: true, defl: 0, deflV: 0 });
        continue;
      }

      const rows = isGround ? 10 : 1;
      const depth = isGround ? 6 : 3;
      const z0 = isGround ? -4 * s : -1.5 * s;
      for (let i = 0; i < n; i++) {
        for (let r = 0; r < rows; r++) {
          for (let d = 0; d < depth; d++) {
            let type = p.surface === "sand" ? "sand" : p.surface === "ice" ? "ice" : "grass";
            if (type === "grass" && r > 0) type = r < 4 ? "dirt" : "stone";
            lists[type].push({ x: p.x + s * (i + 0.5), y: top - s * (r + 0.5), z: z0 + s * (d + 0.5), s });
          }
        }
      }
    }
    for (const k in lists) this.addVoxels(lists[k], M[k]);
  }

  buildPlatforms(platforms) {
    this.trampolines = [];
    if (this.theme.voxel) {
      this.buildVoxelPlatforms(platforms);
      return;
    }
    for (const p of platforms) {
      if (p.surface === "trampolin") {
        this.buildTrampoline(p);
        continue;
      }
      // Bodenstücke reichen tief nach unten (Schluchten wirken echt),
      // schwebende Plattformen sind flache Blöcke.
      const isGround = p.y + p.h >= GAME_H;
      const visH = isGround ? p.h + 260 : p.h;
      const depth = isGround ? 220 : 70;
      const zc = isGround ? -70 : 0;
      const style = this.surfaceStyle(p.surface, p.w, visH, depth);

      const geo = new THREE.BoxGeometry(p.w, visH, depth);
      // Reihenfolge der Box-Seiten: +x, −x, +y (oben), −y, +z, −z
      const { top, side } = style;
      const mesh = new THREE.Mesh(geo, [side, side, top, side, side, side]);
      const topY = wy(p.y);
      mesh.position.set(p.x + p.w / 2, topY - visH / 2, zc);
      mesh.castShadow = !isGround;
      mesh.receiveShadow = true;
      this.levelGroup.add(mesh);

      const edges = fadingEdges(geo, -visH / 2, visH / 2, isGround ? 0 : 0.55, style.edgeOpacity);
      edges.material.color.setHex(style.edge);
      const energy = this.theme.energyEdges;
      if (energy && !isGround) {
        // Je höher die Plattform, desto wärmer die Kante (mehr Lageenergie)
        const t = clamp((topY - energy.ground) / (energy.top - energy.ground), 0, 1);
        const col = new THREE.Color(energy.low).lerp(new THREE.Color(energy.high), t);
        edges.material.color.copy(col);
        top.emissive = col.clone().multiplyScalar(0.12);
      }
      edges.position.copy(mesh.position);
      this.levelGroup.add(edges);

      if (this.theme.moonRocks && !isGround) {
        const g = this.level.goal;
        const isBase = g.y + g.h === p.y && g.x < p.x + p.w && g.x + g.w > p.x;
        if (isBase) this.buildStilts(p, topY);
        else this.buildRockUnderside(p, topY, side);
      }

      // Schwebende Stufen stehen auf schlanken Säulen, die in den Wolken verschwinden
      if (this.theme.columns && !isGround) {
        const colH = topY - p.h + 280;
        const colGeo = new THREE.BoxGeometry(8, colH, 8);
        const column = new THREE.Mesh(colGeo, side);
        column.position.set(p.x + p.w / 2, topY - p.h - colH / 2, -18);
        column.castShadow = true;
        this.levelGroup.add(column);
        const ce = fadingEdges(colGeo, -colH / 2, colH / 2, 0, 0.5);
        ce.material.color.setHex(style.edge);
        ce.position.copy(column.position);
        this.levelGroup.add(ce);
      }
    }
  }

  // Zerklüftete Unterseite schwebender Mondbrocken. Die Verschiebung hängt
  // nur von der Position ab → gleiche Punkte bewegen sich gleich (keine Risse).
  buildRockUnderside(p, topY, mat) {
    const geo = new THREE.IcosahedronGeometry(1, 2);
    const pos = geo.attributes.position;
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      const h = Math.sin(v.x * 12.9898 + v.y * 78.233 + v.z * 37.719) * 43758.5453;
      v.multiplyScalar(0.78 + (h - Math.floor(h)) * 0.4);
      if (v.y > 0) v.y *= 0.15; // Oberseite flach unter der Lauffläche
      pos.setXYZ(i, v.x, v.y, v.z);
    }
    geo.computeVertexNormals();
    const rockMat = mat.clone();
    rockMat.flatShading = true;
    const m = new THREE.Mesh(geo, rockMat);
    m.scale.set(p.w * 0.58, 26 + p.w * 0.25, 40);
    m.position.set(p.x + p.w / 2, topY - p.h - 1, 0);
    m.castShadow = true;
    m.receiveShadow = true;
    this.levelGroup.add(m);
  }

  // Mondbasis-Plattform auf Stelzen bis zum Kraterrand
  buildStilts(p, topY) {
    const metal = new THREE.MeshStandardMaterial({ color: 0xc8ccd2, metalness: 0.8, roughness: 0.35, envMap: this.envMap });
    const len = topY - p.h + 50;
    for (const x of [p.x + 10, p.x + p.w - 10]) {
      for (const z of [-25, 25]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(2, 2.5, len, 8), metal);
        leg.position.set(x, topY - p.h - len / 2, z);
        leg.castShadow = true;
        this.levelGroup.add(leg);
      }
    }
  }

  // Bodentrampolin: Rahmen, Federn, Sprungtuch, das beim Abprallen nachfedert.
  // Die Oberkante liegt exakt auf der Kollisionskante aus den Level-Daten.
  buildTrampoline(p) {
    const g = new THREE.Group();
    const topY = wy(p.y);
    g.position.set(p.x + p.w / 2, topY, 0);
    const W = p.w;
    const D = 46;

    const metal = new THREE.MeshStandardMaterial({
      color: 0xdfe8ee,
      metalness: 0.7,
      roughness: 0.3,
      envMap: this.envMap,
    });
    // Rahmen (vier Rohre)
    const bar = (len, horizontalX) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, len, 10), metal);
      m.rotation.z = horizontalX ? Math.PI / 2 : 0;
      if (!horizontalX) m.rotation.x = Math.PI / 2;
      m.castShadow = true;
      return m;
    };
    for (const z of [-D / 2, D / 2]) {
      const b = bar(W + 3, true);
      b.position.set(0, -1, z);
      g.add(b);
    }
    for (const x of [-W / 2, W / 2]) {
      const b = bar(D + 3, false);
      b.position.set(x, -1, 0);
      g.add(b);
    }
    // Beine bis zum Boden
    const legH = Math.max(4, topY - wy(p.y + p.h) + 6);
    for (const x of [-W / 2 + 3, W / 2 - 3]) {
      for (const z of [-D / 2 + 3, D / 2 - 3]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.3, legH, 8), metal);
        leg.position.set(x, -legH / 2, z);
        leg.castShadow = true;
        g.add(leg);
      }
    }
    // Federn rundherum (kleine Zylinder, schräg zwischen Rahmen und Tuch)
    const springGeo = new THREE.CylinderGeometry(0.6, 0.6, 6, 6);
    for (let i = 0; i <= 8; i++) {
      const x = -W / 2 + 4 + (i / 8) * (W - 8);
      for (const z of [-D / 2 + 3, D / 2 - 3]) {
        const sp = new THREE.Mesh(springGeo, metal);
        sp.position.set(x, -0.5, z);
        sp.rotation.x = Math.PI / 2;
        g.add(sp);
      }
    }
    // Sprungtuch: unterteilte Fläche, deren Mitte sich durchbiegt
    const matGeo = new THREE.PlaneGeometry(W - 8, D - 10, 16, 8).rotateX(-Math.PI / 2);
    const mat = new THREE.Mesh(
      matGeo,
      new THREE.MeshStandardMaterial({ color: 0x15191d, roughness: 0.6, emissive: 0x05121a }),
    );
    mat.receiveShadow = true;
    g.add(mat);
    // leuchtender Rand, damit man das Trampolin sofort erkennt
    const ring = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(W - 8, 0.1, D - 10)),
      new THREE.LineBasicMaterial({ color: 0x7fe0ff }),
    );
    ring.position.y = 0.3;
    g.add(ring);

    this.levelGroup.add(g);
    const base = Float32Array.from(matGeo.attributes.position.array);
    this.trampolines.push({ p, g, matGeo, base, W: W - 8, D: D - 10, defl: 0, deflV: 0 });
  }

  buildBackdrop(level) {
    this.floaters = [];
    this.motes = null;
    this.snow = null;
    this.glowCrystals = [];
    this.clouds = [];
    this.windDust = null;
    this.earth = null;
    this.twinkle = null;
    this.footprints = null;
    this.torches = null;
    this.voxMats = this.theme.voxel ? this.voxelMaterials() : null;
    this.stars = null;
    this.sandGrains = null;
    if (this.theme.backdrop === "icecave") this.buildIceCave(level);
    else if (this.theme.backdrop === "sky") this.buildSky(level);
    else if (this.theme.backdrop === "junkyard") this.buildJunkyard(level);
    else if (this.theme.backdrop === "voxel") this.buildVoxelWorld(level);
    else if (this.theme.backdrop === "moon") this.buildMoonscape(level);
    else this.buildCity(level);
    if (this.theme.noGrid) return;

    // Raster tief unten – macht die Schluchten zwischen den Böden sichtbar tief
    const W = level.worldWidth;
    const [c1, c2] = this.theme.grid;
    const grid = new THREE.GridHelper(W + 3000, Math.round((W + 3000) / 60), c1, c2);
    grid.position.set(W / 2, -300, -300);
    this.levelGroup.add(grid);
  }

  // Eishöhle: Decke mit Eiszapfen, leuchtende Kristalle, Eissäulen, Schnee
  buildIceCave(level) {
    const rnd = seeded(level.id * 7919 + 17);
    const W = level.worldWidth;
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x0b1824, roughness: 1 });
    const iceMat = new THREE.MeshStandardMaterial({
      color: 0x9fdfff,
      emissive: 0x08324a,
      roughness: 0.1,
      envMap: this.envMap,
      transparent: true,
      opacity: 0.8,
    });

    // Höhlendecke und hinterer Höhlenboden
    const ceiling = new THREE.Mesh(new THREE.BoxGeometry(W + 2600, 200, 1500), rockMat);
    ceiling.position.set(W / 2, 520 + 100, -560);
    this.levelGroup.add(ceiling);
    const floor = new THREE.Mesh(new THREE.BoxGeometry(W + 2600, 60, 1300), rockMat);
    floor.position.set(W / 2, -60, -200 - 650);
    floor.receiveShadow = true;
    this.levelGroup.add(floor);

    // Eiszapfen an der Decke – nur hinter der Spielebene, damit nichts
    // wie ein Hindernis aussieht
    for (let i = 0; i < 90; i++) {
      const len = 25 + rnd() * 150;
      const r = 4 + rnd() * 12;
      const m = new THREE.Mesh(new THREE.ConeGeometry(r, len, 6), iceMat);
      m.rotation.x = Math.PI;
      m.position.set(-500 + rnd() * (W + 1000), 520 - len / 2, -90 - rnd() * 900);
      this.levelGroup.add(m);
    }

    // Kristallgruppen auf dem Höhlenboden, einige leuchten
    const crystalGeo = new THREE.OctahedronGeometry(1, 0);
    for (let i = 0; i < 34; i++) {
      const cx = -400 + rnd() * (W + 800);
      const cz = -260 - rnd() * 900;
      const glow = i % 4 === 0;
      const mat = new THREE.MeshStandardMaterial({
        color: glow ? 0xbff2ff : 0x7fc8ea,
        emissive: glow ? 0x2aa8e0 : 0x0a3550,
        emissiveIntensity: glow ? 1.2 : 1,
        roughness: 0.08,
        envMap: this.envMap,
        transparent: true,
        opacity: 0.85,
      });
      const cluster = new THREE.Group();
      const n = 3 + Math.floor(rnd() * 5);
      for (let k = 0; k < n; k++) {
        const h = 25 + rnd() * (glow ? 110 : 70);
        const r = 5 + rnd() * 9;
        const c = new THREE.Mesh(crystalGeo, mat);
        c.scale.set(r, h, r);
        c.position.set((rnd() - 0.5) * 30, h * 0.35, (rnd() - 0.5) * 30);
        c.rotation.set((rnd() - 0.5) * 0.7, rnd() * Math.PI, (rnd() - 0.5) * 0.7);
        cluster.add(c);
      }
      cluster.position.set(cx, -30, cz);
      this.levelGroup.add(cluster);
      if (glow) {
        const light = new THREE.PointLight(0x5fd4ff, 1.4, 520, 1);
        light.position.set(cx, 40, cz + 40);
        this.levelGroup.add(light);
        this.glowCrystals.push({ mat, light, ph: rnd() * Math.PI * 2 });
      }
    }

    // Mächtige Eissäulen weit hinten (Boden bis Decke)
    for (let i = 0; i < 12; i++) {
      const r = 35 + rnd() * 60;
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.7, r, 600, 8), iceMat);
      m.position.set(-300 + rnd() * (W + 600), 220, -800 - rnd() * 500);
      this.levelGroup.add(m);
    }

    // Schwebende Eissplitter (statt der Drahtwürfel)
    for (let i = 0; i < 14; i++) {
      const sz = 6 + rnd() * 14;
      const geo = new THREE.OctahedronGeometry(sz, 0);
      const e = new THREE.LineSegments(
        new THREE.EdgesGeometry(geo),
        new THREE.LineBasicMaterial({ color: 0x8fe0ff, transparent: true, opacity: 0.55 }),
      );
      geo.dispose();
      e.scale.y = 1.8;
      e.position.set(-200 + rnd() * (W + 400), 180 + rnd() * 200, -140 - rnd() * 380);
      e.userData = {
        baseY: e.position.y,
        rx: (rnd() - 0.5) * 0.006,
        ry: (rnd() - 0.5) * 0.02,
        ph: rnd() * Math.PI * 2,
      };
      this.levelGroup.add(e);
      this.floaters.push(e);
    }

    // Fallender Schnee
    const n = 420;
    const pos = new Float32Array(n * 3);
    const speed = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = -300 + rnd() * (W + 600);
      pos[i * 3 + 1] = -100 + rnd() * 620;
      pos[i * 3 + 2] = -700 + rnd() * 880;
      speed[i] = 0.25 + rnd() * 0.6;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const points = new THREE.Points(
      geo,
      new THREE.PointsMaterial({
        size: 3.2,
        map: this.dotTex,
        color: 0xdff4ff,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.levelGroup.add(points);
    this.snow = { points, speed };
  }

  // Über den Wolken: Sonne, Wolkenmeer, ferne Türme, Höhenmesser
  buildSky(level) {
    const rnd = seeded(level.id * 7919 + 17);
    const W = level.worldWidth;

    // Sonne knapp über dem Horizont (vom Nebel unberührt)
    const sun = makeSunSprite("rgba(255,240,200,1)", "rgba(255,200,120,0.9)", "rgba(255,140,90,0.25)");
    sun.scale.set(900, 900, 1);
    sun.position.set(W * 0.62, 40, -2600);
    this.levelGroup.add(sun);

    // Wolkenmeer unter den Plattformen und einzelne Wolken weiter oben
    for (let i = 0; i < 70; i++) {
      const low = i < 55;
      const mat = new THREE.SpriteMaterial({
        map: this.cloudTex,
        color: new THREE.Color().setHSL(0.03 + rnd() * 0.06, 0.6, low ? 0.78 : 0.85),
        transparent: true,
        opacity: low ? 0.55 + rnd() * 0.35 : 0.35,
        depthWrite: false,
      });
      const c = new THREE.Sprite(mat);
      const sc = low ? 220 + rnd() * 320 : 140 + rnd() * 200;
      c.scale.set(sc, sc * 0.45, 1);
      c.position.set(
        -600 + rnd() * (W + 1200),
        low ? -40 - rnd() * 220 : 380 + rnd() * 160,
        low ? 120 - rnd() * 1300 : -300 - rnd() * 900,
      );
      c.userData.speed = 0.05 + rnd() * 0.15;
      this.levelGroup.add(c);
      this.clouds.push(c);
    }

    // Ferne Türme mit Absprung-Decks als Silhouetten
    const towerMat = new THREE.MeshStandardMaterial({
      color: 0x2a1d3a,
      roughness: 1,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    });
    for (let i = 0; i < 16; i++) {
      const h = 320 + rnd() * 520;
      const w = 18 + rnd() * 30;
      const x = -400 + rnd() * (W + 800);
      const z = -450 - rnd() * 900;
      const geo = new THREE.BoxGeometry(w, h, w);
      const m = new THREE.Mesh(geo, towerMat);
      m.position.set(x, -260 + h / 2, z);
      this.levelGroup.add(m);
      const e = fadingEdges(geo, -h / 2, h / 2, 0, 0.3);
      e.material.color.setHex(0xffb27a);
      e.position.copy(m.position);
      this.levelGroup.add(e);
      const decks = 1 + Math.floor(rnd() * 3);
      for (let k = 0; k < decks; k++) {
        const dg = new THREE.BoxGeometry(w * 2.6, 6, w * 1.8);
        const d = new THREE.Mesh(dg, towerMat);
        d.position.set(x + w * 0.6, -260 + h * (0.55 + k * 0.17), z);
        this.levelGroup.add(d);
        const de = fadingEdges(dg, -3, 3, 1, 0.3);
        de.material.color.setHex(0xffb27a);
        de.position.copy(d.position);
        this.levelGroup.add(de);
      }
    }

    // Höhenmesser beim Gipfel: 20 Pixel = 1 Meter, gemessen ab dem Boden
    const energy = this.theme.energyEdges;
    const peak = level.platforms.reduce((a, p) => (p.y < a.y ? p : a));
    const rx = peak.x - 22;
    const rz = -70;
    const poleH = energy.top - energy.ground + 20;
    const poleMat = new THREE.MeshStandardMaterial({ color: 0xffe2c4, emissive: 0x553322 });
    const pole = new THREE.Mesh(new THREE.BoxGeometry(2.5, poleH, 2.5), poleMat);
    pole.position.set(rx, energy.ground + poleH / 2, rz);
    this.levelGroup.add(pole);
    for (let m = 0; m * 20 <= energy.top - energy.ground; m++) {
      const y = energy.ground + m * 20;
      const major = m % 2 === 0;
      const tick = new THREE.Mesh(new THREE.BoxGeometry(major ? 12 : 6, 1.2, 1.2), poleMat);
      tick.position.set(rx + (major ? 6 : 3), y, rz);
      this.levelGroup.add(tick);
      if (major) {
        const t = m / ((energy.top - energy.ground) / 20);
        const label = makeTextSprite(`${m} m`, 9);
        label.material.color = new THREE.Color(energy.low).lerp(new THREE.Color(energy.high), t);
        label.position.set(rx + 24, y, rz);
        this.levelGroup.add(label);
      }
    }
  }

  // Schrottplatz: Türme aus gepressten Schrottwürfeln, Reifen, Fässer,
  // ein Solarfeld und Staub im Wind unter einer dunstigen Sonne
  buildJunkyard(level) {
    const rnd = seeded(level.id * 7919 + 17);
    const W = level.worldWidth;

    const sun = makeSunSprite("rgba(255,246,220,1)", "rgba(255,214,150,0.85)", "rgba(255,170,90,0.22)");
    sun.scale.set(1000, 1000, 1);
    sun.position.set(W * 0.42, 260, -2600);
    this.levelGroup.add(sun);

    // Weiter Boden hinter dem Spielbereich
    const dirt = new THREE.Mesh(
      new THREE.BoxGeometry(W + 3000, 200, 2200),
      new THREE.MeshStandardMaterial({ color: 0x6b4a2e, roughness: 1 }),
    );
    // Oberkante bei −30, reicht tief genug, um an den Grubenboden anzuschließen
    dirt.position.set(W / 2, -130, -1290);
    dirt.receiveShadow = true;
    this.levelGroup.add(dirt);
    // Tiefer Grubenboden unter dem Spielbereich, damit unten kein Himmel
    // durchscheint. Liegt unter der "Gefallen"-Grenze (Füße bei ca. −98).
    const pit = new THREE.Mesh(
      new THREE.BoxGeometry(W + 3000, 40, 700),
      new THREE.MeshStandardMaterial({ color: 0x4a3220, roughness: 1 }),
    );
    pit.position.set(W / 2, -130, 160);
    this.levelGroup.add(pit);

    // Türme aus Schrottwürfeln (eine InstancedMesh für alle Würfel)
    const cubes = [];
    for (let t = 0; t < 22; t++) {
      const x = -500 + rnd() * (W + 1000);
      const z = -320 - rnd() * 1000;
      const size = 20 + rnd() * 12;
      const wide = rnd() < 0.5 ? 1 : 2;
      const height = 4 + Math.floor(rnd() * 14);
      for (let k = 0; k < height; k++) {
        for (let wdx = 0; wdx < wide; wdx++) {
          cubes.push({
            x: x + wdx * size * 1.02 + (rnd() - 0.5) * 4,
            y: -30 + size / 2 + k * size * 0.98,
            z: z + (rnd() - 0.5) * 4,
            s: size * (0.92 + rnd() * 0.12),
            r: (rnd() - 0.5) * 0.18,
          });
        }
      }
    }
    const cubeMat = new THREE.MeshStandardMaterial({ map: this.rustTex, roughness: 0.9, metalness: 0.3 });
    const inst = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), cubeMat, cubes.length);
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const col = new THREE.Color();
    cubes.forEach((c, i) => {
      q.setFromEuler(new THREE.Euler(0, c.r, c.r * 0.3));
      m4.compose(new THREE.Vector3(c.x, c.y, c.z), q, new THREE.Vector3(c.s, c.s, c.s));
      inst.setMatrixAt(i, m4);
      inst.setColorAt(i, col.setHSL(0.05 + rnd() * 0.08, 0.2 + rnd() * 0.3, 0.45 + rnd() * 0.3));
    });
    inst.castShadow = true;
    inst.receiveShadow = true;
    this.levelGroup.add(inst);

    // Reifen und Fässer hinter den Plattformen
    const rubber = new THREE.MeshStandardMaterial({ color: 0x1c1a18, roughness: 0.9 });
    const tireGeo = new THREE.TorusGeometry(10, 4, 8, 18);
    const barrelGeo = new THREE.CylinderGeometry(8, 8, 22, 14);
    for (let i = 0; i < 40; i++) {
      const x = -200 + rnd() * (W + 400);
      const z = -210 - rnd() * 260;
      if (rnd() < 0.5) {
        const t = new THREE.Mesh(tireGeo, rubber);
        t.position.set(x, -24 + rnd() * 6, z);
        t.rotation.set(Math.PI / 2 + (rnd() - 0.5) * 0.8, 0, rnd() * Math.PI);
        t.castShadow = true;
        this.levelGroup.add(t);
      } else {
        const b = new THREE.Mesh(
          barrelGeo,
          new THREE.MeshStandardMaterial({
            map: this.rustTex,
            color: new THREE.Color().setHSL(rnd() < 0.5 ? 0.52 : 0.06, 0.35, 0.55),
            roughness: 0.8,
            metalness: 0.4,
          }),
        );
        const lying = rnd() < 0.4;
        b.position.set(x, lying ? -22 : -19, z);
        b.rotation.set(lying ? Math.PI / 2 : 0, rnd() * Math.PI, 0);
        b.castShadow = true;
        this.levelGroup.add(b);
      }
    }

    // Solarfeld auf einer Anhöhe – Bezug zur Solarenergie-Lernkarte
    const panelMat = new THREE.MeshStandardMaterial({
      color: 0x1a2a5a,
      metalness: 0.9,
      roughness: 0.12,
      envMap: this.envMap,
      emissive: 0x0a1230,
    });
    const panelGeo = new THREE.BoxGeometry(44, 2, 26);
    for (let row = 0; row < 3; row++) {
      for (let k = 0; k < 9; k++) {
        const pnl = new THREE.Mesh(panelGeo, panelMat);
        pnl.position.set(560 + k * 52, -10 + row * 6, -620 - row * 60);
        pnl.rotation.x = -0.55;
        this.levelGroup.add(pnl);
      }
    }

    // Staub, der im Wind treibt
    const n = 300;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = -300 + rnd() * (W + 600);
      pos[i * 3 + 1] = -60 + rnd() * 520;
      pos[i * 3 + 2] = -700 + rnd() * 860;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const points = new THREE.Points(
      geo,
      new THREE.PointsMaterial({
        size: 2.6,
        map: this.dotTex,
        color: 0xffd8a0,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.levelGroup.add(points);
    this.windDust = points;
  }

  // Blockwelt: Turmmauer mit Fackeln, Tal mit Bäumen, Berge, schwebende
  // Inseln, Klötzchen-Wolken, Sterne in großer Höhe, rieselnder Sand
  buildVoxelWorld(level) {
    const rnd = seeded(level.id * 7919 + 17);
    const M = this.voxMats;
    const W = level.worldWidth;
    const summit = level.platforms.reduce((a, p) => (p.y < a.y ? p : a));
    const topY = wy(summit.y) + 40;
    const L = { brick: [], grass: [], dirt: [], stone: [], log: [], leaves: [], snow: [] };

    // Turmmauer hinter dem Aufstieg (mit Fenstern und Zinnen)
    const S = 20;
    for (let x = 130; x <= 650; x += S) {
      for (let y = 30; y < topY; y += S) {
        if (rnd() < 0.07) continue;
        // dunkler als die Plattformen, damit die Stufen vorne herausstechen
        L.brick.push({ x, y: y + S / 2, z: -80, s: S, shade: 0.5 + rnd() * 0.22 });
      }
      if (((x - 130) / S) % 2 === 0) L.brick.push({ x, y: topY + S / 2, z: -80, s: S, shade: 0.65 });
    }
    // Fackeln an der Mauer
    const torchMat = new THREE.MeshBasicMaterial({ color: 0xffc040 });
    this.torches = [];
    for (let y = 120, k = 0; y < topY; y += 110, k++) {
      const t = new THREE.Mesh(new THREE.BoxGeometry(4, 9, 4), torchMat);
      t.position.set(k % 2 ? 180 : 600, y, -68);
      this.levelGroup.add(t);
      this.torches.push(t);
    }

    // Talboden weit unter dem Plateau
    const valleyTex = this.voxTex.grassTop.clone();
    valleyTex.wrapS = valleyTex.wrapT = THREE.RepeatWrapping;
    valleyTex.repeat.set(220, 160);
    valleyTex.needsUpdate = true;
    const valley = new THREE.Mesh(
      new THREE.BoxGeometry(6000, 20, 4000),
      new THREE.MeshStandardMaterial({ map: valleyTex, roughness: 1 }),
    );
    valley.position.set(W / 2, -130, -1200);
    valley.receiveShadow = true;
    this.levelGroup.add(valley);

    // Bäume im Tal
    const tree = (x, y, z, s) => {
      const h = 4 + Math.floor(rnd() * 3);
      for (let k = 0; k < h; k++) L.log.push({ x, y: y + s * (k + 0.5), z, s });
      for (let dx = -2; dx <= 2; dx++) {
        for (let dz = -2; dz <= 2; dz++) {
          for (let dy = 0; dy < 3; dy++) {
            if (Math.abs(dx) + Math.abs(dz) + dy > 3 || rnd() < 0.12) continue;
            L.leaves.push({ x: x + dx * s, y: y + s * (h - 1 + dy + 0.5), z: z + dz * s, s });
          }
        }
      }
    };
    for (let i = 0; i < 26; i++) tree(-500 + rnd() * (W + 1000), -120, -220 - rnd() * 900, 14);

    // Berge mit Schneekappen ganz hinten (Stufenpyramiden)
    for (let m = 0; m < 7; m++) {
      const cx = -900 + m * 450 + rnd() * 200;
      const cz = -1700 - rnd() * 400;
      const S2 = 70;
      const levels = 5 + Math.floor(rnd() * 5);
      for (let lv = 0; lv < levels; lv++) {
        const r = levels - lv;
        for (let ix = -r; ix <= r; ix++) {
          for (let iz = -1; iz <= 1; iz++) {
            if (rnd() < 0.1) continue;
            (lv > levels - 3 ? L.snow : L.stone).push({ x: cx + ix * S2, y: -120 + S2 * (lv + 0.5), z: cz + iz * S2, s: S2 });
          }
        }
      }
    }

    // Schwebende Inseln in verschiedenen Höhen (zeigen, wie hoch man ist)
    for (let i = 0; i < 12; i++) {
      const s = 16;
      const cx = -350 + rnd() * (W + 700);
      const cy = 150 + rnd() * (topY - 100);
      const cz = -260 - rnd() * 500;
      if (cx > 80 && cx < 700 && cz > -330) continue;
      for (let lv = 0; lv < 4; lv++) {
        const r = 3 - lv;
        for (let ix = -r; ix <= r; ix++) {
          for (let iz = -r; iz <= r; iz++) {
            (lv === 0 ? L.grass : L.dirt).push({ x: cx + ix * s, y: cy - lv * s, z: cz + iz * s, s });
          }
        }
      }
      if (rnd() < 0.6) tree(cx, cy + s / 2, cz, 10);
    }

    const tinted = { tint: true };
    this.addVoxels(L.brick, M.brick, tinted);
    for (const k of ["grass", "dirt", "stone", "log", "leaves", "snow"]) this.addVoxels(L[k], M[k]);

    // Klötzchen-Wolken (driften)
    const cloudMat = new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.88, roughness: 1 });
    const cloudGeo = new THREE.BoxGeometry(1, 1, 1);
    for (let i = 0; i < 18; i++) {
      const c = new THREE.Group();
      const parts = 3 + Math.floor(rnd() * 5);
      for (let k = 0; k < parts; k++) {
        const b = new THREE.Mesh(cloudGeo, cloudMat);
        b.scale.set(40 + rnd() * 40, 12, 30 + rnd() * 30);
        b.position.set(k * 35 - parts * 17, (rnd() - 0.5) * 6, (rnd() - 0.5) * 30);
        c.add(b);
      }
      c.position.set(-500 + rnd() * (W + 1000), 250 + rnd() * (topY + 200), -350 - rnd() * 900);
      c.userData.speed = 0.08 + rnd() * 0.15;
      this.levelGroup.add(c);
      this.clouds.push(c);
    }

    // Sterne, die erst in großer Höhe sichtbar werden
    const n = 260;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = -1200 + rnd() * (W + 2400);
      pos[i * 3 + 1] = 400 + rnd() * 1500;
      pos[i * 3 + 2] = -1900 - rnd() * 200;
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    this.stars = new THREE.Points(
      sg,
      // feste Bildschirmgröße – sonst wären die fernen Sterne unsichtbar klein
      new THREE.PointsMaterial({
        size: 3,
        sizeAttenuation: false,
        map: this.dotTex,
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        fog: false,
      }),
    );
    this.levelGroup.add(this.stars);

    // Sand rieselt unter Sandplattformen herab (Sand & Schwerkraft)
    const sandPlats = level.platforms.filter((p) => p.surface === "sand");
    if (sandPlats.length) {
      const count = 36;
      const grains = new THREE.InstancedMesh(new THREE.BoxGeometry(2.6, 2.6, 2.6), M.sand, count);
      this.levelGroup.add(grains);
      const state = [];
      for (let i = 0; i < count; i++) {
        const p = sandPlats[i % sandPlats.length];
        state.push({ p, x: 0, y: -9999, z: 0, vy: 0, delay: Math.floor(rnd() * 120) });
      }
      this.sandGrains = { mesh: grains, state, m4: new THREE.Matrix4() };
    }
  }

  // Mondlandschaft: großer Krater zwischen Startplateau und Basis, Erde,
  // Sonne, Sterne, Milchstraße, treibende Asteroiden
  buildMoonscape(level) {
    const rnd = seeded(level.id * 7919 + 17);
    const W = level.worldWidth;

    // Gelände mit Kratern (Höhenfunktion auf einem Gitter)
    const craters = [{ x: W * 0.5, z: -120, r: 560, d: 280 }];
    for (let i = 0; i < 40; i++) {
      craters.push({ x: -1200 + rnd() * (W + 2400), z: -300 - rnd() * 2200, r: 30 + rnd() * 140, d: 10 + rnd() * 40 });
    }
    const height = (x, z) => {
      let h = 12 + Math.sin(x * 0.004) * 8 + Math.cos(z * 0.005 + x * 0.002) * 10;
      h += Math.max(0, -z - 900) * 0.12 * (0.5 + 0.5 * Math.sin(x * 0.003 + 1)); // ferne Hügel
      for (const c of craters) {
        const dx = (x - c.x) / c.r;
        const dz = (z - c.z) / (c.r * 1.1);
        const d = Math.sqrt(dx * dx + dz * dz);
        if (d < 1) h -= c.d * (1 - d * d);
        else if (d < 1.5) h += c.d * 0.18 * Math.sin(((d - 1) / 0.5) * Math.PI); // Kraterwall
      }
      return h;
    };
    const geo = new THREE.PlaneGeometry(W + 4000, 3200, 220, 140).rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i) + W / 2;
      const z = pos.getZ(i) - 1200;
      pos.setY(i, height(x, z));
    }
    geo.computeVertexNormals();
    const tex = this.moonTex.clone();
    tex.repeat.set(30, 22);
    tex.needsUpdate = true;
    const ground = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tex, color: 0xd0d0d0, roughness: 1 }));
    ground.position.set(W / 2, 0, -1200);
    ground.receiveShadow = true;
    this.levelGroup.add(ground);

    // Sterne in zwei Größen + Milchstraßen-Schleier
    const starLayer = (n, size, spread) => {
      const p = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        const a = rnd() * Math.PI * 2;
        const e = 0.05 + rnd() * 1.3;
        p[i * 3] = W / 2 + Math.cos(a) * Math.cos(e) * spread;
        p[i * 3 + 1] = Math.sin(e) * spread * 0.8;
        p[i * 3 + 2] = -Math.abs(Math.sin(a)) * Math.cos(e) * spread - 400;
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(p, 3));
      const pts = new THREE.Points(
        g,
        new THREE.PointsMaterial({ size, sizeAttenuation: false, map: this.dotTex, color: 0xffffff, transparent: true, depthWrite: false, fog: false }),
      );
      this.levelGroup.add(pts);
      return pts;
    };
    starLayer(1400, 1.6, 5000);
    this.twinkle = starLayer(220, 3.2, 5000);

    const mw = document.createElement("canvas");
    mw.width = 512;
    mw.height = 128;
    const mg = mw.getContext("2d");
    for (let i = 0; i < 2500; i++) {
      const x = rnd() * 512;
      const y = 64 + (rnd() + rnd() + rnd() - 1.5) * 50;
      mg.fillStyle = `rgba(${200 + rnd() * 55},${190 + rnd() * 50},255,${rnd() * 0.25})`;
      mg.fillRect(x, y, 1 + rnd() * 2, 1 + rnd() * 2);
    }
    const mwTex = new THREE.CanvasTexture(mw);
    mwTex.colorSpace = THREE.SRGBColorSpace;
    const milky = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: mwTex, transparent: true, opacity: 0.8, depthWrite: false, fog: false, rotation: -0.45 }),
    );
    milky.scale.set(5200, 1300, 1);
    milky.position.set(W / 2, 1500, -3800);
    this.levelGroup.add(milky);

    // Die Erde mit Atmosphären-Schein
    const earthGroup = new THREE.Group();
    earthGroup.position.set(W * 0.62, 820, -3200);
    const earth = new THREE.Mesh(
      new THREE.SphereGeometry(260, 48, 32),
      new THREE.MeshStandardMaterial({ map: makeEarthTexture(), roughness: 0.8, emissive: 0x061020, fog: false }),
    );
    earth.rotation.z = 0.4;
    earthGroup.add(earth);
    const atmo = makeSunSprite("rgba(120,180,255,0)", "rgba(120,180,255,0.0)", "rgba(110,170,255,0.35)");
    atmo.scale.set(720, 720, 1);
    earthGroup.add(atmo);
    this.levelGroup.add(earthGroup);
    this.earth = earth;

    // Sonne (klein und grell – keine Atmosphäre, die sie streut)
    const sun = makeSunSprite("rgba(255,255,255,1)", "rgba(255,250,235,0.9)", "rgba(255,240,210,0.12)");
    sun.scale.set(420, 420, 1);
    sun.position.set(-1400, 1400, -3600);
    this.levelGroup.add(sun);

    // Treibende Asteroiden in der Ferne
    const rockMat = new THREE.MeshStandardMaterial({ map: this.moonTex, color: 0x9a9a9a, roughness: 1, flatShading: true });
    for (let i = 0; i < 14; i++) {
      const a = new THREE.Mesh(new THREE.DodecahedronGeometry(6 + rnd() * 22, 0), rockMat);
      a.position.set(-600 + rnd() * (W + 1200), 220 + rnd() * 500, -500 - rnd() * 1300);
      a.userData = { baseY: a.position.y, rx: (rnd() - 0.5) * 0.01, ry: (rnd() - 0.5) * 0.01, ph: rnd() * 6 };
      this.levelGroup.add(a);
      this.floaters.push(a);
    }

    // Vorrat an Fußabdrücken (werden reihum neu gesetzt)
    const fpMat = new THREE.MeshBasicMaterial({ color: 0x2a2a2a, transparent: true, opacity: 0.55, depthWrite: false });
    const fpGeo = new THREE.PlaneGeometry(6, 3.2).rotateX(-Math.PI / 2);
    const prints = [];
    for (let i = 0; i < 70; i++) {
      const m = new THREE.Mesh(fpGeo, fpMat);
      m.visible = false;
      this.levelGroup.add(m);
      prints.push(m);
    }
    this.footprints = { prints, next: 0, dist: 0, side: 1 };
  }

  buildCity(level) {
    const rnd = seeded(level.id * 7919 + 17);
    const W = level.worldWidth;

    // Ferne Säulen/Türme für Parallaxe
    const pillarMat = new THREE.MeshStandardMaterial({
      color: 0x0c0c0c,
      roughness: 1,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    });
    for (let i = 0; i < 46; i++) {
      const w = 30 + rnd() * 80;
      const h = 220 + rnd() * 520;
      const d = 30 + rnd() * 80;
      const geo = new THREE.BoxGeometry(w, h, d);
      const m = new THREE.Mesh(geo, pillarMat);
      const x = -500 + rnd() * (W + 1000);
      const z = -380 - rnd() * 900;
      const baseY = -320;
      m.position.set(x, baseY + h / 2, z);
      this.levelGroup.add(m);
      const e = fadingEdges(geo, -h / 2, h / 2, 0, 0.28);
      e.position.copy(m.position);
      this.levelGroup.add(e);
    }

    // Schwebende Drahtwürfel, die sich langsam drehen
    for (let i = 0; i < 16; i++) {
      const s = 8 + rnd() * 22;
      const geo = new THREE.BoxGeometry(s, s, s);
      const e = new THREE.LineSegments(
        new THREE.EdgesGeometry(geo),
        new THREE.LineBasicMaterial({ color: 0x777777, transparent: true, opacity: 0.45 }),
      );
      geo.dispose();
      e.position.set(-200 + rnd() * (W + 400), 170 + rnd() * 240, -160 - rnd() * 420);
      e.userData = {
        baseY: e.position.y,
        rx: (rnd() - 0.5) * 0.01,
        ry: (rnd() - 0.5) * 0.014,
        ph: rnd() * Math.PI * 2,
      };
      this.levelGroup.add(e);
      this.floaters.push(e);
    }

    // Schwebender Staub im Raum
    const n = 260;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = -300 + rnd() * (W + 600);
      pos[i * 3 + 1] = -120 + rnd() * 600;
      pos[i * 3 + 2] = -700 + rnd() * 820;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    this.motes = new THREE.Points(
      geo,
      new THREE.PointsMaterial({
        size: 3,
        map: this.dotTex,
        color: 0x8a8a8a,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.levelGroup.add(this.motes);
  }

  buildCoins(coins) {
    const rimGeo = new THREE.TorusGeometry(6, 1.1, 10, 28);
    const faceGeo = new THREE.CylinderGeometry(5.4, 5.4, 1.4, 24).rotateX(Math.PI / 2);
    const dotGeo = new THREE.SphereGeometry(1.7, 10, 8);

    this.coinViews = coins.map((coin, i) => {
      // Eigene Materialien je Münze, damit das Ausblenden nur diese betrifft
      const rimMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0x777777,
        metalness: 0.4,
        roughness: 0.3,
        transparent: true,
      });
      const faceMat = new THREE.MeshStandardMaterial({
        color: 0x3a3a3a,
        metalness: 0.6,
        roughness: 0.35,
        transparent: true,
      });
      const g = new THREE.Group();
      const spin = new THREE.Group();
      const rim = new THREE.Mesh(rimGeo, rimMat);
      const face = new THREE.Mesh(faceGeo, faceMat);
      const dot = new THREE.Mesh(dotGeo, rimMat);
      rim.castShadow = face.castShadow = true;
      spin.add(rim, face, dot);
      g.add(spin);
      g.position.set(coin.x, wy(coin.y), 0);
      this.levelGroup.add(g);

      const label = makeTextSprite("+10", 12);
      label.visible = false;
      this.levelGroup.add(label);

      return { coin, g, spin, label, mats: [rimMat, faceMat], phase: i * 0.9, burst: false };
    });
  }

  buildTriggers(triggers) {
    this.triggerViews = triggers.map((t) => {
      const g = new THREE.Group();
      g.position.set(t.x + t.w / 2, wy(t.y + t.h / 2), 0);
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(12, 0.7, 8, 40),
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 }),
      );
      const ring2 = ring.clone();
      ring2.material = ring.material.clone();
      ring2.material.opacity = 0.35;
      const q = makeTextSprite("?", 18);
      g.add(ring, ring2, q);
      this.levelGroup.add(g);
      return { t, g, ring, ring2 };
    });
  }

  // "Lumi": schwebender goldener Samen-Roboter mit Lichtring und Keimling
  buildGoalFriend(goal) {
    const g = new THREE.Group();
    const baseY = wy(goal.y + goal.h);
    g.position.set(goal.x + 30, baseY, 0);
    this.levelGroup.add(g);
    this.goalGroup = g;

    const bot = new THREE.Group();
    g.add(bot);
    const gold = new THREE.MeshStandardMaterial({
      color: 0xe8c070,
      metalness: 0.6,
      roughness: 0.25,
      envMap: this.envMap,
    });
    const body = new THREE.Mesh(new THREE.SphereGeometry(9, 24, 18), gold);
    body.scale.y = 0.9;
    body.castShadow = true;
    bot.add(body);
    // ein rundes, warm leuchtendes Auge
    const eye = new THREE.Mesh(
      new THREE.CircleGeometry(3.4, 20),
      new THREE.MeshStandardMaterial({ color: 0x110800, emissive: 0xffb040, emissiveIntensity: 1.6 }),
    );
    eye.position.set(0, 1, 8.3);
    bot.add(eye);
    // Lichtring, der um den Körper kreist
    this.friendRing = new THREE.Mesh(
      new THREE.TorusGeometry(14, 0.7, 8, 48),
      new THREE.MeshStandardMaterial({ color: 0xffe0a0, emissive: 0xffa030, emissiveIntensity: 1.2 }),
    );
    this.friendRing.rotation.x = Math.PI / 2.4;
    bot.add(this.friendRing);
    // Keimling obendrauf
    const green = new THREE.MeshStandardMaterial({ color: 0x5fbf4a, emissive: 0x123a0a, roughness: 0.6 });
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.6, 6, 6), green);
    stem.position.y = 10.5;
    bot.add(stem);
    for (const side of [-1, 1]) {
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(2.4, 10, 8), green);
      leaf.scale.set(1.6, 0.35, 0.9);
      leaf.position.set(side * 3, 13, 0);
      leaf.rotation.z = side * 0.5;
      bot.add(leaf);
    }
    const glow = new THREE.PointLight(0xffc060, 1.6, 160, 1);
    glow.position.y = 4;
    bot.add(glow);
    this.friend = bot;

    const label = makeTextSprite("ZIEL", 10);
    label.position.set(0, 66, 0);
    g.add(label);

    this.goalRing = new THREE.Mesh(
      new THREE.RingGeometry(16, 18, 48).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color: 0xffd890,
        transparent: true,
        opacity: 0.5,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.goalRing.position.y = 0.6;
    g.add(this.goalRing);
  }

  // Schatztruhe: im Ziel springt der Deckel auf, ein Lichtstrahl schießt hoch
  buildGoalChest(goal) {
    const g = new THREE.Group();
    g.position.set(goal.x + 30, wy(goal.y + goal.h), 0);
    this.levelGroup.add(g);
    this.goalGroup = g;
    const M = this.voxMats;
    const gold = new THREE.MeshStandardMaterial({ color: 0xffd34a, metalness: 0.8, roughness: 0.3, emissive: 0x3a2800 });

    const body = new THREE.Group(); // hüpft ab und zu
    g.add(body);
    const base = new THREE.Mesh(new THREE.BoxGeometry(26, 14, 18), M.plank);
    base.position.y = 7;
    base.castShadow = true;
    body.add(base);
    for (const x of [-12, 12]) {
      const band = new THREE.Mesh(new THREE.BoxGeometry(2, 14.4, 18.4), gold);
      band.position.set(x, 7, 0);
      body.add(band);
    }
    const lid = new THREE.Group();
    lid.position.set(0, 14, -9);
    const lidBox = new THREE.Mesh(new THREE.BoxGeometry(26, 6, 18), M.plank);
    lidBox.position.set(0, 3, 9);
    lidBox.castShadow = true;
    lid.add(lidBox);
    const clasp = new THREE.Mesh(new THREE.BoxGeometry(4, 5, 1.5), gold);
    clasp.position.set(0, 1, 18.5);
    lid.add(clasp);
    body.add(lid);

    // Schatz-Glanz innen + Lichtstrahl (erst im Ziel sichtbar)
    const glow = new THREE.PointLight(0xffc040, 0, 220, 1);
    glow.position.y = 18;
    body.add(glow);
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(9, 12, 400, 20, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xffd060,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    beam.position.y = 214;
    body.add(beam);
    this.chest = { body, lid, glow, beam, open: 0 };

    const label = makeTextSprite("ZIEL", 10);
    label.position.set(0, 40, 0);
    g.add(label);

    this.goalRing = new THREE.Mesh(
      new THREE.RingGeometry(18, 20, 48).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xffe080, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false }),
    );
    this.goalRing.position.y = 0.6;
    g.add(this.goalRing);
  }

  // Mondbasis: Kuppel mit Luftschleuse, Antenne, Leuchtfeuer und Rakete.
  // Alles steht hinter der Spielebene, damit die Figur nichts durchdringt.
  buildGoalMoonbase(goal) {
    const g = new THREE.Group();
    g.position.set(goal.x + 30, wy(goal.y + goal.h), 0);
    this.levelGroup.add(g);
    this.goalGroup = g;
    const white = new THREE.MeshStandardMaterial({ color: 0xf0f0f0, roughness: 0.5, metalness: 0.2 });
    const grey = new THREE.MeshStandardMaterial({ color: 0x9aa0a8, roughness: 0.5, metalness: 0.5 });
    const red = new THREE.MeshStandardMaterial({ color: 0xe04030 });

    const dome = new THREE.Mesh(new THREE.SphereGeometry(15, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), white);
    dome.position.set(4, 0, -21);
    dome.castShadow = true;
    g.add(dome);
    const panels = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.SphereGeometry(15.05, 10, 4, 0, Math.PI * 2, 0, Math.PI / 2), 1),
      new THREE.LineBasicMaterial({ color: 0x8090a0 }),
    );
    panels.position.copy(dome.position);
    g.add(panels);
    // Schleusen-Tunnel zur Kamera hin mit Tür
    const tunnel = new THREE.Mesh(new THREE.BoxGeometry(12, 11, 10), white);
    tunnel.position.set(4, 5.5, -9);
    g.add(tunnel);
    const door = new THREE.Mesh(new THREE.BoxGeometry(8, 9, 0.8), grey);
    door.position.set(4, 4.5, -3.7);
    g.add(door);
    const doorLight = new THREE.Mesh(new THREE.BoxGeometry(8, 1, 1), new THREE.MeshBasicMaterial({ color: 0xff3020 }));
    doorLight.position.set(4, 10.3, -3.6);
    g.add(doorLight);
    // Antennenschüssel
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 24, 6), grey);
    mast.position.set(-24, 12, -24);
    g.add(mast);
    const dish = new THREE.Mesh(
      new THREE.SphereGeometry(8, 16, 8, 0, Math.PI * 2, 0, Math.PI / 3.5),
      new THREE.MeshStandardMaterial({ color: 0xe0e0e0, side: THREE.DoubleSide, metalness: 0.4, roughness: 0.4 }),
    );
    dish.position.set(-24, 25, -24);
    dish.rotation.z = -0.9;
    g.add(dish);
    // Leuchtfeuer
    const beacons = [-30, 30].map((x) => {
      const b = new THREE.Mesh(new THREE.SphereGeometry(1.8, 10, 8), new THREE.MeshBasicMaterial({ color: 0xff3020 }));
      b.position.set(x, 3, -32);
      g.add(b);
      return b;
    });
    // Kleine Rakete auf ihrer Startrampe
    const rocket = new THREE.Group();
    rocket.position.set(28, 0, -18);
    const hull = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 3.6, 24, 16), white);
    hull.position.y = 16;
    hull.castShadow = true;
    rocket.add(hull);
    const nose = new THREE.Mesh(new THREE.ConeGeometry(3.6, 8, 16), red);
    nose.position.y = 32;
    rocket.add(nose);
    for (let i = 0; i < 3; i++) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.8, 8, 5), red);
      const a = (i / 3) * Math.PI * 2;
      fin.position.set(Math.cos(a) * 4, 6, Math.sin(a) * 4);
      fin.rotation.y = -a;
      rocket.add(fin);
    }
    const porthole = new THREE.Mesh(new THREE.CircleGeometry(1.4, 12), new THREE.MeshBasicMaterial({ color: 0x80c8ff }));
    porthole.position.set(0, 20, 3.65);
    rocket.add(porthole);
    g.add(rocket);

    this.base = { dish, door, doorLight, beacons, rocket, rocketVy: 0 };

    const label = makeTextSprite("ZIEL", 10);
    label.position.set(0, 48, 0);
    g.add(label);
    this.goalRing = new THREE.Mesh(
      new THREE.RingGeometry(16, 18, 48).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x80ffb0, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false }),
    );
    this.goalRing.position.y = 0.6;
    g.add(this.goalRing);
  }

  buildGoal(goal) {
    this.flag = null;
    this.friend = null;
    this.chest = null;
    this.base = null;
    if (this.theme.goal === "moonbase") {
      this.buildGoalMoonbase(goal);
      return;
    }
    if (this.theme.goal === "chest") {
      this.buildGoalChest(goal);
      return;
    }
    if (this.theme.goal === "friend") {
      this.buildGoalFriend(goal);
      return;
    }
    const g = new THREE.Group();
    const baseY = wy(goal.y + goal.h);
    g.position.set(goal.x + 25, baseY, 0);

    const white = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0x666666,
      roughness: 0.4,
    });
    const poleH = 70;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.3, poleH, 10), white);
    pole.position.y = poleH / 2;
    pole.castShadow = true;
    const knob = new THREE.Mesh(new THREE.SphereGeometry(2.6, 12, 10), white);
    knob.position.y = poleH + 1;
    knob.castShadow = true;
    g.add(pole, knob);

    // Dreiecksfahne aus einem unterteilten Gitter, das im Wind weht
    const segU = 14;
    const segV = 6;
    const flagGeo = new THREE.PlaneGeometry(1, 1, segU, segV);
    const fp = flagGeo.attributes.position;
    this.flagBase = new Float32Array(fp.count * 2); // (u, v) je Vertex
    for (let i = 0; i < fp.count; i++) {
      this.flagBase[i * 2] = fp.getX(i) + 0.5; // 0 … 1 vom Mast weg
      this.flagBase[i * 2 + 1] = fp.getY(i); // −0.5 … 0.5
    }
    this.flag = new THREE.Mesh(
      flagGeo,
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0x444444,
        side: THREE.DoubleSide,
        roughness: 0.7,
      }),
    );
    this.flag.position.y = poleH - 10;
    this.flag.castShadow = true;
    g.add(this.flag);

    const label = makeTextSprite("ZIEL", 10);
    label.position.set(0, poleH + 14, 0);
    g.add(label);

    // Pulsierender Ring am Boden
    this.goalRing = new THREE.Mesh(
      new THREE.RingGeometry(16, 18, 48).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.5,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.goalRing.position.y = 0.6;
    g.add(this.goalRing);

    this.levelGroup.add(g);
    this.goalGroup = g;
  }

  // ── Pro Frame ────────────────────────────────────────────
  render({ player, gameState, keys = {} }) {
    if (!this.levelGroup || !player) return;
    const now = performance.now();

    this.updatePlayer(player, gameState, keys);
    this.updateTrampolines();
    if (this.theme.trail) {
      this.trail.update(
        player.x + player.w / 2,
        wy(player.y + player.h) + 24,
        Math.hypot(player.vx, player.vy),
      );
    } else {
      this.trail.mesh.visible = false;
    }
    this.updateCoins(player, now);
    this.updateTriggers(now);
    this.updateGoal(now, gameState);
    this.updateBackdrop(now);
    this.particles.update();
    this.updateCamera(player, gameState);
    this.updateSky();

    this.renderer.render(this.scene, this.camera);
  }

  // Plattform, auf der der Spieler gerade steht (oder null)
  groundUnder(p) {
    if (!p.onGround) return null;
    const cx = p.x + p.w / 2;
    const feet = p.y + p.h;
    for (const plat of this.level.platforms) {
      if (plat.slope !== undefined) continue;
      if (cx >= plat.x && cx <= plat.x + plat.w && Math.abs(feet - plat.y) < 2) return plat;
    }
    return null;
  }

  updatePlayer(p, gameState, keys) {
    const cx = p.x + p.w / 2;
    const feetY = wy(p.y + p.h);
    const ground = this.groundUnder(p);
    const surface = ground ? ground.surface : null;
    const metalFloor = surface === "ice" && this.theme.iceLook === "metal";
    const dust = this.theme.dust; // z. B. Mond: ballistische Staubbögen
    const tint = metalFloor ? TINT.spark : TINT[surface] || TINT.white;

    // Sand gibt nach: die Füße sinken ein Stück ein (Dämpfung sichtbar)
    this.sink = lerp(this.sink, surface === "sand" ? 3 : 0, 0.2);
    this.avatar.root.position.set(cx, feetY - this.sink, 0);

    // Bremsen: Bewegung entgegen der Blickrichtung auf dem Boden
    const skidding =
      p.onGround && Math.abs(p.vx) > 1.2 && Math.sign(p.vx) !== p.facing;
    // Rutschen: auf Eis ohne Tastendruck weitergleiten (kaum Reibung)
    const sliding =
      surface === "ice" && Math.abs(p.vx) > 0.6 && !keys.left && !keys.right && !skidding;

    // Trampolin: aus dem Fall direkt wieder nach oben geschleudert
    if (!this.wasOnGround && this.prevVy > 2 && p.vy < -2) {
      const t = this.trampolines.find((t) => cx >= t.p.x - 4 && cx <= t.p.x + t.p.w + 4);
      if (t) {
        t.deflV -= Math.min(5, 1.5 + this.prevVy * 0.35);
        this.avatar.kickSquash(0.2);
        this.shake = Math.min(4, this.prevVy * 0.3);
        for (let i = 0; i < 22; i++) {
          const a = (i / 22) * Math.PI * 2;
          this.particles.emit(
            cx, feetY + 1, 0,
            Math.cos(a) * 2.2, 0.6 + Math.random() * 1.2, Math.sin(a) * 2.2,
            30, 0.9, 0.02, 0.93, TINT.ice,
          );
        }
      }
    }

    // Landung: vorher in der Luft, jetzt am Boden → Wucht = alte Fallgeschwindigkeit
    if (!this.wasOnGround && p.onGround) {
      const impact = Math.max(0, this.prevVy);
      if (impact > 1.5) {
        this.avatar.kickSquash(-Math.min(0.2, impact * 0.022));
        const n = Math.min(40, Math.round(impact * (surface === "sand" ? 4 : 2.4)));
        for (let i = 0; i < n; i++) {
          const a = Math.random() * Math.PI * 2;
          const sp = 0.6 + Math.random() * impact * 0.22;
          this.particles.emit(
            cx + Math.cos(a) * 4, feetY + 1, Math.sin(a) * 4,
            Math.cos(a) * sp + p.vx * 0.3, 0.3 + Math.random() * 0.8, Math.sin(a) * sp,
            dust ? dust.life : 26 + Math.random() * 18,
            0.55,
            dust ? dust.grav : surface === "sand" ? 0.05 : 0.02,
            dust ? dust.drag : 0.9,
            tint,
          );
        }
        if (impact > 7) this.shake = Math.min(6, (impact - 6) * 1.2);
      }
    }

    // Absprung: kurzer Stretch + ein paar Staubwölkchen
    if (this.wasOnGround && !p.onGround && p.vy < -3) {
      this.avatar.kickSquash(0.12);
      for (let i = 0; i < 8; i++) {
        this.particles.emit(
          cx + (Math.random() - 0.5) * 10, feetY + 1, (Math.random() - 0.5) * 10,
          (Math.random() - 0.5) * 1.6 - p.vx * 0.2, 0.2 + Math.random() * 0.5, (Math.random() - 0.5) * 1.6,
          dust ? dust.life : 22, 0.45, dust ? dust.grav : 0.01, dust ? dust.drag : 0.9, tint,
        );
      }
    }

    // Laufstaub, Bremsspuren, Eisglitzern beim Rutschen, Sand bei jedem Schritt
    const onSand = surface === "sand" && Math.abs(p.vx) > 0.8;
    if (p.onGround && (Math.abs(p.vx) > 2.6 || skidding || sliding || onSand)) {
      this.runDust += skidding ? 1 : sliding ? 0.6 : onSand ? 0.7 : 0.35;
      while (this.runDust >= 1) {
        this.runDust--;
        const sparkle = surface === "ice";
        if (metalFloor) {
          // Funken: schnell, hell, fallen im Bogen
          this.particles.emit(
            cx - Math.sign(p.vx) * 6, feetY + 1, (Math.random() - 0.5) * 6,
            -p.vx * 0.6 + (Math.random() - 0.5) * 2, 1 + Math.random() * 2.2, (Math.random() - 0.5) * 2,
            14 + Math.random() * 10, 1, 0.16, 0.97, TINT.spark,
          );
          continue;
        }
        this.particles.emit(
          cx - Math.sign(p.vx) * 5, feetY + 1, (Math.random() - 0.5) * 6,
          -p.vx * 0.25 + (Math.random() - 0.5) * 0.6,
          (sparkle ? 0.6 : 0.3) + Math.random() * 0.5,
          (Math.random() - 0.5) * 0.8,
          dust ? dust.life * 0.6 : 20 + Math.random() * 12,
          sparkle ? 0.9 : skidding || onSand ? 0.55 : 0.35,
          dust ? dust.grav : onSand ? 0.05 : 0.01,
          dust ? dust.drag : 0.92,
          tint,
        );
      }
    }

    // Fußabdrücke im Mondstaub
    if (this.footprints && ground && Math.abs(p.vx) > 0.4) {
      const fp = this.footprints;
      fp.dist += Math.abs(p.vx);
      if (fp.dist > 15) {
        fp.dist = 0;
        fp.side *= -1;
        const m = fp.prints[fp.next];
        fp.next = (fp.next + 1) % fp.prints.length;
        m.position.set(cx, wy(ground.y) + 0.35, fp.side * 3.5);
        m.visible = true;
      }
    }
    // Rucksack-Düsen: Gasstöße beim Absprung und beim Lenken in der Luft
    if (this.theme.jetpack) {
      const backX = cx - p.facing * 8;
      const puff = (vx, vy, n) => {
        for (let i = 0; i < n; i++) {
          this.particles.emit(
            backX, feetY + 22, (Math.random() - 0.5) * 6,
            vx + (Math.random() - 0.5) * 0.6, vy + (Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 0.6,
            18, 0.8, 0, 0.9, [0.9, 0.95, 1.1],
          );
        }
      };
      this.puffTimer = (this.puffTimer || 0) + 1;
      if (this.wasOnGround && !p.onGround && p.vy < -3) puff(0, -2.5, 14);
      else if (!p.onGround && (keys.left || keys.right) && this.puffTimer % 4 === 0) {
        puff(keys.left ? 2 : -2, -0.3, 3);
      }
    }

    if (p.onGround) this.lastGroundY = feetY;
    else if (this.lastGroundY === null) this.lastGroundY = feetY;
    this.wasOnGround = p.onGround;
    this.prevVy = p.vy;
    this.prevVx = p.vx;

    this.avatar.update(p, skidding, gameState === "levelComplete", sliding);

    // Konfetti beim Erreichen des Ziels (einmalig)
    if (gameState === "levelComplete") {
      if (this.completeFrames === 0) this.burstConfetti();
      this.completeFrames++;
    }
  }

  burstConfetti() {
    const gp = this.goalGroup.position;
    for (let i = 0; i < 160; i++) {
      const a = Math.random() * Math.PI * 2;
      const up = 2 + Math.random() * 4.5;
      const sp = 0.6 + Math.random() * 2.6;
      this.particles.emit(
        gp.x, gp.y + 62, 0,
        Math.cos(a) * sp, up, Math.sin(a) * sp,
        70 + Math.random() * 60, 0.95, 0.09, 0.975,
      );
    }
  }

  updateCoins(player, now) {
    const DUR = 600; // wie die 2D-Animation
    for (const v of this.coinViews) {
      const { coin, g, spin, label } = v;
      if (!coin.collected) {
        g.visible = true;
        spin.rotation.y += 0.045;
        g.position.y = wy(coin.y) + Math.sin(now / 420 + v.phase) * 2.2;
        g.scale.setScalar(COIN_SCALE);
        continue;
      }
      // Einsammel-Animation: hochfliegen, wirbeln, größer werden, verblassen
      if (!v.burst) {
        v.burst = true;
        for (let i = 0; i < 18; i++) {
          const a = (i / 18) * Math.PI * 2;
          this.particles.emit(
            coin.x, wy(coin.y), 0,
            Math.cos(a) * 1.8, Math.sin(a) * 1.8, (Math.random() - 0.5) * 1.5,
            28, 0.9, 0, 0.9,
          );
        }
      }
      const t = coin.collectTime ? (Date.now() - coin.collectTime) / DUR : 1;
      if (t >= 1) {
        g.visible = false;
        label.visible = false;
        continue;
      }
      g.visible = true;
      spin.rotation.y += 0.45;
      g.position.y = wy(coin.y) + t * 30;
      g.scale.setScalar(COIN_SCALE * (1 + t * 1.5));
      for (const m of v.mats) m.opacity = 1 - t;
      label.visible = true;
      label.position.set(coin.x, wy(coin.y) + 18 + t * 34, 2);
      label.material.opacity = 1 - t;
    }
  }

  updateTrampolines() {
    for (const t of this.trampolines) {
      // gedämpfte Feder: das Tuch schwingt nach dem Abprallen aus
      t.deflV += -t.defl * 0.28;
      t.deflV *= 0.82;
      t.defl += t.deflV;
      if (t.jelly) {
        // Glibber: staucht in der Höhe, quillt zur Seite
        t.g.scale.set(1 - t.defl * 0.025, Math.max(0.3, 1 + t.defl * 0.09), 1 - t.defl * 0.025);
        continue;
      }
      if (Math.abs(t.defl) < 0.01 && Math.abs(t.deflV) < 0.01) continue;
      const pos = t.matGeo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = t.base[i * 3] / (t.W / 2);
        const z = t.base[i * 3 + 2] / (t.D / 2);
        const w = Math.max(0, 1 - x * x) * Math.max(0, 1 - z * z);
        pos.setY(i, t.base[i * 3 + 1] + t.defl * w);
      }
      pos.needsUpdate = true;
      t.matGeo.computeVertexNormals();
    }
  }

  updateTriggers(now) {
    for (const v of this.triggerViews) {
      v.g.visible = !v.t.triggered;
      if (!v.g.visible) continue;
      const pulse = 1 + Math.sin(now / 300) * 0.22;
      v.ring.scale.setScalar(pulse);
      v.ring.rotation.y = now / 700;
      v.ring2.rotation.x = now / 900;
      v.ring2.rotation.y = -now / 1100;
      v.g.position.y = wy(v.t.y + v.t.h / 2) + Math.sin(now / 500) * 3;
    }
  }

  updateGoal(now, gameState) {
    const t = now / 1000;
    const done = gameState === "levelComplete";
    if (this.base) {
      const b = this.base;
      b.dish.rotation.y = t * 0.4;
      const blink = Math.floor(t * 2) % 2 === 0;
      b.beacons.forEach((bc, i) => {
        bc.material.color.setHex(done ? 0x40ff80 : (blink ? i === 0 : i === 1) ? 0xff3020 : 0x401010);
      });
      b.doorLight.material.color.setHex(done ? 0x40ff80 : 0xff3020);
      // Schleuse öffnet sich nach oben
      b.door.position.y = lerp(b.door.position.y, done ? 13 : 4.5, 0.06);
      if (done) {
        // Rakete startet mit Abgasstrahl
        b.rocketVy += 0.04;
        b.rocket.position.y += b.rocketVy;
        const gp = this.goalGroup.position;
        const rp = b.rocket.position;
        if (rp.y < 600) {
          for (let i = 0; i < 3; i++) {
            this.particles.emit(
              gp.x + rp.x + (Math.random() - 0.5) * 3, gp.y + rp.y, rp.z + (Math.random() - 0.5) * 3,
              (Math.random() - 0.5) * 0.8, -2 - Math.random() * 2, (Math.random() - 0.5) * 0.8,
              30, 1, 0, 0.96, [1.3, 0.8, 0.35],
            );
          }
        }
      }
    }
    if (this.chest) {
      const c = this.chest;
      c.open = lerp(c.open, done ? 1 : 0, 0.08);
      c.lid.rotation.x = -1.9 * c.open;
      c.glow.intensity = 2.5 * c.open;
      c.beam.material.opacity = 0.35 * c.open;
      c.beam.scale.set(1 + Math.sin(t * 8) * 0.06, c.open, 1 + Math.sin(t * 8) * 0.06);
      // kleiner Hüpfer alle paar Sekunden, damit man die Truhe bemerkt
      const ph = t % 3;
      c.body.position.y = !done && ph < 0.4 ? Math.sin((ph / 0.4) * Math.PI) * 4 : 0;
      if (done && Math.random() < 0.5) {
        const gp = this.goalGroup.position;
        this.particles.emit(
          gp.x + (Math.random() - 0.5) * 18, gp.y + 18, (Math.random() - 0.5) * 12,
          (Math.random() - 0.5) * 0.6, 1.5 + Math.random() * 2, (Math.random() - 0.5) * 0.6,
          50, 1, -0.01, 0.99, [1.2, 0.95, 0.4],
        );
      }
    }
    if (this.friend) {
      // schwebt, Ring kreist; im Ziel freudige Kreise und Hüpfer
      this.friend.position.y = 40 + Math.sin(t * 2) * 4 + (done ? Math.abs(Math.sin(t * 6)) * 8 : 0);
      this.friend.rotation.y = done ? t * 4 : Math.sin(t * 0.8) * 0.5;
      this.friendRing.rotation.z = t * (done ? 6 : 1.5);
    }
    const r = (now % 1600) / 1600;
    this.goalRing.scale.setScalar(0.6 + r * 1.2);
    this.goalRing.material.opacity = 0.55 * (1 - r);
    if (!this.flag) return;

    const pos = this.flag.geometry.attributes.position;
    const W = 26;
    const H = 20;
    const speed = gameState === "levelComplete" ? 9 : 5;
    for (let i = 0; i < pos.count; i++) {
      const u = this.flagBase[i * 2];
      const v = this.flagBase[i * 2 + 1];
      // Dreieck: Höhe schrumpft zur Spitze hin
      pos.setXYZ(
        i,
        u * W,
        v * H * (1 - u * 0.95) + Math.sin(u * 4 - t * speed) * u * 1.5,
        Math.sin(u * 5 - t * speed) * u * 5,
      );
    }
    pos.needsUpdate = true;
    this.flag.geometry.computeVertexNormals();
  }

  updateBackdrop(now) {
    for (const f of this.floaters) {
      const d = f.userData;
      f.rotation.x += d.rx;
      f.rotation.y += d.ry;
      f.position.y = d.baseY + Math.sin(now / 1800 + d.ph) * 8;
    }
    for (const c of this.clouds) {
      c.position.x += c.userData.speed;
      if (c.position.x > this.level.worldWidth + 700) c.position.x = -700;
    }
    if (this.earth) this.earth.rotation.y = now / 40000;
    if (this.twinkle) this.twinkle.material.opacity = 0.65 + Math.sin(now / 350) * 0.35;
    if (this.sandGrains) {
      const sg = this.sandGrains;
      sg.state.forEach((g, i) => {
        if (g.delay > 0) {
          g.delay--;
        } else if (g.y < -9000) {
          g.x = g.p.x + 10 + Math.random() * (g.p.w - 20);
          g.y = wy(g.p.y + g.p.h);
          g.z = (Math.random() - 0.5) * 30;
          g.vy = 0;
        } else {
          g.vy += 0.12; // Schwerkraft
          g.y -= g.vy;
          if (g.y < 30) {
            g.y = -9999;
            g.delay = Math.floor(Math.random() * 60);
          }
        }
        sg.m4.makeTranslation(g.x, g.y, g.z);
        sg.mesh.setMatrixAt(i, sg.m4);
      });
      sg.mesh.instanceMatrix.needsUpdate = true;
    }
    if (this.torches) {
      for (const [i, tt] of this.torches.entries()) tt.scale.y = 1 + Math.sin(now / 90 + i * 2) * 0.15;
    }
    if (this.windDust) {
      const a = this.windDust.geometry.attributes.position.array;
      const W = this.level.worldWidth;
      for (let i = 0; i < a.length; i += 3) {
        a[i] += 0.5 + Math.sin(now / 900 + i) * 0.2;
        a[i + 1] += Math.sin(now / 700 + i * 0.3) * 0.12;
        if (a[i] > W + 300) a[i] = -300;
      }
      this.windDust.geometry.attributes.position.needsUpdate = true;
    }
    if (this.motes) {
      this.motes.rotation.y = Math.sin(now / 9000) * 0.02;
      this.motes.position.y = Math.sin(now / 3000) * 4;
    }
    if (this.snow) {
      const pos = this.snow.points.geometry.attributes.position;
      const a = pos.array;
      for (let i = 0; i < this.snow.speed.length; i++) {
        a[i * 3 + 1] -= this.snow.speed[i];
        a[i * 3] += Math.sin(now / 1300 + i) * 0.15;
        if (a[i * 3 + 1] < -100) a[i * 3 + 1] = 520;
      }
      pos.needsUpdate = true;
    }
    // Kristalle "atmen" langsam
    for (const c of this.glowCrystals) {
      const k = 0.8 + Math.sin(now / 1400 + c.ph) * 0.35;
      c.mat.emissiveIntensity = 1.2 * k;
      c.light.intensity = 1.4 * k;
    }
  }

  // Himmel nach Höhe einfärben, Sterne einblenden (nur Themes mit dynamicSky)
  updateSky() {
    const ds = this.theme.dynamicSky;
    if (!ds) return;
    const t = clamp((this.camera.position.y - ds.lowY) / (ds.highY - ds.lowY), 0, 1);
    const col = new THREE.Color(ds.low).lerp(new THREE.Color(ds.high), t);
    this.scene.background.copy(col);
    this.scene.fog.color.copy(col);
    if (this.stars) this.stars.material.opacity = clamp((t - 0.35) / 0.5, 0, 1);
  }

  // Kamera mit Vorausschau, Höhen-Glättung, Tempo-Zoom und Landungs-Wackler
  updateCamera(p, gameState) {
    const cx = p.x + p.w / 2;
    const feetY = wy(p.y + p.h);
    const airborne = !p.onGround;

    // In der Luft folgt die Kamera nur zum Teil nach oben (Sprünge wackeln nicht)
    let targetY = feetY;
    if (airborne && this.lastGroundY !== null && feetY > this.lastGroundY) {
      targetY = this.lastGroundY + (feetY - this.lastGroundY) * 0.4;
    }
    // Obergrenze hoch genug für Turm-Level (z. B. Blockwelt-Gipfel bei ~900)
    targetY = clamp(targetY, -30, 4000);

    const done = gameState === "levelComplete";
    const lookTarget = done ? 0 : clamp(p.vx * 26, -95, 95) + p.facing * 35;
    const distTarget = done ? 330 : 560 + Math.abs(p.vx) * 14 + (airborne ? 30 : 0);
    const W = this.level.worldWidth;

    if (!this.cam) {
      this.cam = { look: lookTarget, y: targetY, dist: distTarget, orbit: 0 };
    }
    const c = this.cam;
    c.look = lerp(c.look, lookTarget, 0.045);
    c.y = lerp(c.y, targetY, airborne ? 0.05 : 0.08);
    c.dist = lerp(c.dist, distTarget, done ? 0.04 : 0.03);
    c.orbit = lerp(c.orbit, done ? 0.55 : 0, 0.02);

    const fx = done ? cx : clamp(cx + c.look, 280, W - 280);
    // Blick über die Figur hinweg: Boden liegt im unteren Bilddrittel wie in 2D
    const lift = this.theme.camLift;
    const drop = lift ? clamp((c.y - lift.from) * lift.per, 0, lift.max) : 0;
    const fy = c.y + 100 - drop;

    // Leichter Seitenversatz: die Kamera "schaut" in Laufrichtung in die Tiefe
    const yaw = c.orbit - c.look * 0.0012;
    let px = fx + Math.sin(yaw) * c.dist;
    let pz = Math.cos(yaw) * c.dist;
    let py = fy + 40 + c.dist * 0.03;

    if (this.shake > 0.05) {
      px += (Math.random() - 0.5) * this.shake;
      py += (Math.random() - 0.5) * this.shake;
      this.shake *= 0.84;
    }

    this.camera.position.set(px, py, pz);
    this.camera.lookAt(fx, fy, 0);

    // Sonne & Schatten wandern mit
    this.sun.position.set(fx - 220, c.y + 560, 380);
    this.sun.target.position.set(fx, c.y, 0);
  }

  // Spielkoordinaten (Ebene z = 0) → Bildschirm in 800×400-Koordinaten
  project(x, y) {
    const v = new THREE.Vector3(x, wy(y), 0).project(this.camera);
    return { x: ((v.x + 1) / 2) * GAME_W, y: ((1 - v.y) / 2) * GAME_H };
  }
}
