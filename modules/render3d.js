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
// Laufende Gegner werden als Stroh-Trainingspuppen gezeichnet (`enemies`
// aus game.js). Leitern, Eiszapfen, Pflanzen/Drachen usw. werden hier
// (noch) nicht gezeichnet – Levels mit solchen Elementen bleiben in 2D.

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

// Geheimwelt: Block-Id → Material-Name (siehe modules/secretworld.js)
const BLOCK_TEX = [null, "grass", "dirt", "stone", "log", "plank", "leaves", "sand", "brick", "ice", "snow", "jelly", "bedrock", "gold"];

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

// Uhrwerk: im Inneren einer riesigen Turmuhr – Messing, Sepia, Glühbirnen
THEMES.clockwork = {
  bg: 0x1a120a,
  sky: ["#0a0704", "#1a1008", "#2e1c0c", "#4a2e14"],
  fog: [650, 2100],
  hemi: [0xffe0b0, 0x1a0e04, 0.7],
  sun: [0xffd8a0, 1.9],
  rim: [0xffa050, 0.9],
  grid: [0x000000, 0x000000],
  noGrid: true,
  rock: { top: 0xffffff, side: 0x9a7a50, edge: 0xffd080, map: "brass", edgeOpacity: 0.45 },
  backdrop: "clockwork",
  iceLook: "metal", // Zifferblatt-Plattformen: poliertes Stahlblech
  cogPlatforms: true,
  avatar: "engineer",
  enemyLook: "windup",
  goal: "cog",
};

// Persische Wüste bei Sonnenuntergang: Dünen, Oase, Kuppeln am Horizont
THEMES.desert = {
  bg: 0xe89a6a,
  sky: ["#2a1a4a", "#7a3a5e", "#e0784a", "#ffc87a"],
  fog: [700, 2600],
  hemi: [0xffe0c0, 0x5a3020, 1.0],
  sun: [0xffc080, 2.6],
  rim: [0xff7a40, 1.0],
  grid: [0x000000, 0x000000],
  noGrid: true,
  rock: { top: 0xffffff, side: 0xffffff, edge: 0xffe0a0, map: "tile", edgeOpacity: 0.4 },
  backdrop: "desert",
  trampolineLook: "carpet",
  avatar: "traveler",
  enemyLook: "scorpion",
  goal: "gate",
};

// Skatepark in der Abenddämmerung: Beton, Graffiti, Laternen, Skyline
THEMES.skatepark = {
  bg: 0x5a3a6a,
  sky: ["#1a1438", "#4a2a6a", "#c0507a", "#ffa070"],
  fog: [800, 2600],
  hemi: [0xe0d0ff, 0x2a2030, 0.9],
  sun: [0xffc0a0, 2.0],
  rim: [0xff60c0, 1.0],
  grid: [0x000000, 0x000000],
  noGrid: true,
  rock: { top: 0xffffff, side: 0xa0a0a8, edge: 0xffffff, map: "concrete", edgeOpacity: 0.3 },
  backdrop: "skatepark",
  iceLook: "metal", // Rails: polierter Stahl
  railLook: true,
  avatar: "skater",
  goal: "trophy",
};

// Zahlenland: unten warmer Sand, oben eisige Nacht (Himmel wechselt mit der Höhe)
THEMES.numbers = {
  bg: 0xf2c89a,
  fog: [800, 2600],
  hemi: [0xe8f0ff, 0x4a3a2a, 1.0],
  sun: [0xfff0e0, 2.2],
  rim: [0x9fd8ff, 1.0],
  grid: [0x000000, 0x000000],
  noGrid: true,
  rock: { top: 0xffffff, side: 0xbcbcbc, edge: 0xffffff },
  backdrop: "numbers",
  avatar: "number",
  enemyLook: "minus",
  goal: "equals",
  dynamicSky: { lowY: 80, highY: 560, low: 0xf2c89a, high: 0x0c2238 },
  camLift: { from: 30, per: 0.3, max: 70 },
};

// Steinzeit: riesige Höhle mit Feuerschein, Höhlenmalereien, Burg
THEMES.stoneage = {
  bg: 0x1a120c, // kein Himmelsbild: die Hintergrundfarbe wird mit der Farbstein-Farbe getönt
  fog: [700, 2200],
  hemi: [0xffd8b0, 0x4a3424, 0.8], // heller Boden-Anteil: beleuchtet auch Unterseiten
  sun: [0xffc890, 1.9],
  rim: [0xff8040, 0.9],
  grid: [0x000000, 0x000000],
  noGrid: true,
  rock: { top: 0xffffff, side: 0xb0a090, edge: 0xffd0a0, map: "cave", edgeOpacity: 0.3 },
  backdrop: "cave",
  avatar: "caveman",
  enemyLook: "stone",
  goal: "podium",
  stone: true,
};

// Schurken-Labor: Vulkanhöhle, Lava-Glut von unten, Stahl mit Warnstreifen
THEMES.lab = {
  bg: 0x1a0c0a,
  fog: [700, 2300],
  hemi: [0xd0d8ff, 0x8a3010, 0.85],
  sun: [0xe0e8ff, 1.8],
  rim: [0xff6020, 1.2],
  grid: [0x000000, 0x000000],
  noGrid: true,
  rock: { top: 0xffffff, side: 0xffffff, edge: 0xffd040, map: "labsteel", edgeOpacity: 0.5 },
  backdrop: "lab",
  avatar: "scientist",
  enemyLook: "knubbel",
  goal: "rocket",
};

// Dino-Insel: feuchter Dschungel am Nachmittag, Vulkan, Fluss in den Schluchten
THEMES.dino = {
  bg: 0xb8d0c0,
  sky: ["#3a78b8", "#7ab4d8", "#d8e8d0", "#f4e0b0"],
  fog: [800, 2800],
  hemi: [0xf0fff0, 0x3a4a20, 1.0],
  sun: [0xfff0d0, 2.6],
  rim: [0xffd890, 0.8],
  grid: [0x000000, 0x000000],
  noGrid: true,
  rock: { top: 0xffffff, side: 0xffffff, edge: 0xd8f0a0, map: "jungle", edgeOpacity: 0.3 },
  backdrop: "jungle",
  trampolineLook: "geyser",
  spikeLook: "lavarock",
  avatar: "explorer",
  enemyLook: "dino",
  goal: "nest",
};

// Gewitterwald: dunkle Wolken, Regen, Blitze, leuchtende Pilze und Kristalle
THEMES.storm = {
  bg: 0x1a2234,
  sky: ["#0a0e1a", "#1a2236", "#2a3450", "#3a4a64"],
  fog: [600, 2200],
  hemi: [0xb0c0e0, 0x1a2030, 0.85],
  sun: [0xd0dcff, 1.6],
  rim: [0x60e0ff, 1.1],
  grid: [0x000000, 0x000000],
  noGrid: true,
  rock: { top: 0xffffff, side: 0xffffff, edge: 0x9ae8ff, map: "jungle", edgeOpacity: 0.35 },
  backdrop: "storm",
  trampolineLook: "mushroom",
  spikeLook: "lightning",
  avatar: "funki",
  enemyLook: "storm",
  goal: "tower",
};

// Geheimwelt: offene Blockwelt zum Bauen (Überraschung in Level 5).
// Himmel wird beim Graben in die Tiefe dunkel.
THEMES.sandbox = {
  bg: 0x9fd6ff,
  fog: [900, 2600],
  hemi: [0xffffff, 0x5a6a4a, 1.1],
  sun: [0xfff4e0, 2.3],
  rim: [0xbfe0ff, 0.7],
  grid: [0x000000, 0x000000],
  noGrid: true,
  rock: { top: 0x2a2a2a, side: 0x141414, edge: 0xffffff },
  backdrop: "sandbox",
  voxel: true,
  sandbox: true,
  avatar: "miner",
  dynamicSky: { lowY: -320, highY: 40, low: 0x0c0c16, high: 0x9fd6ff },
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

// Gras: dichte Halme in mehreren Grüntönen
function makeGrassTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  const rnd = seeded(9191);
  g.fillStyle = "#4a7a2a";
  g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 1600; i++) {
    const l = rnd();
    g.strokeStyle = `rgb(${50 + l * 60},${100 + l * 80},${30 + l * 30})`;
    g.lineWidth = 1;
    const x = rnd() * 128;
    const y = rnd() * 128;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + (rnd() - 0.5) * 3, y - 3 - rnd() * 4);
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

// Warnstreifen (gelb-schwarz, schräg) für Plattformkanten
function makeHazardTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d");
  g.fillStyle = "#f0c020";
  g.fillRect(0, 0, 64, 64);
  g.fillStyle = "#1a1a1a";
  for (let i = -64; i < 128; i += 32) {
    g.beginPath();
    g.moveTo(i, 64);
    g.lineTo(i + 16, 64);
    g.lineTo(i + 80, 0);
    g.lineTo(i + 64, 0);
    g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

// Förderband: dunkles Gummi mit hellen Querrippen (wird verschoben = läuft)
function makeBeltTexture() {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 16;
  const g = c.getContext("2d");
  g.fillStyle = "#222428";
  g.fillRect(0, 0, 64, 16);
  g.fillStyle = "#4a4e56";
  for (let x = 0; x < 64; x += 8) g.fillRect(x, 0, 3, 16);
  g.fillStyle = "#f0c020";
  g.beginPath();
  g.moveTo(26, 4);
  g.lineTo(38, 8);
  g.lineTo(26, 12);
  g.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

// Lava: glühende Adern auf dunkler Kruste
function makeLavaTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d");
  const rnd = seeded(7777);
  g.fillStyle = "#ff5a10";
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 70; i++) {
    const x = rnd() * 256;
    const y = rnd() * 256;
    const r = 10 + rnd() * 30;
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, "rgba(40,10,4,0.95)");
    grad.addColorStop(0.7, "rgba(80,20,6,0.7)");
    grad.addColorStop(1, "rgba(80,20,6,0)");
    g.fillStyle = grad;
    g.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  for (let i = 0; i < 40; i++) {
    g.fillStyle = `rgba(255,${200 + rnd() * 55},80,${0.3 + rnd() * 0.4})`;
    g.beginPath();
    g.arc(rnd() * 256, rnd() * 256, 2 + rnd() * 5, 0, Math.PI * 2);
    g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

// Monitor: Bauplan des Schurken (eigene Zeichnung)
function makeMonitorTexture(kind) {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 160;
  const g = c.getContext("2d");
  g.fillStyle = "#06221a";
  g.fillRect(0, 0, 256, 160);
  g.strokeStyle = "#3aff9a";
  g.fillStyle = "#3aff9a";
  g.lineWidth = 2;
  g.font = "bold 16px monospace";
  if (kind === 0) {
    g.fillText("PLAN: MOND 0.5x", 14, 24);
    g.beginPath();
    g.arc(70, 92, 40, 0, Math.PI * 2);
    g.stroke();
    g.beginPath();
    g.arc(190, 100, 20, 0, Math.PI * 2);
    g.stroke();
    g.beginPath();
    g.moveTo(112, 92);
    g.lineTo(168, 98);
    g.stroke();
    g.fillText("->", 128, 86);
  } else if (kind === 1) {
    g.fillText("RAKETE: 97%", 14, 24);
    g.strokeRect(14, 40, 228, 20);
    g.fillRect(16, 42, 218, 16);
    g.font = "12px monospace";
    for (let i = 0; i < 5; i++) g.fillText(`> System ${i + 1} ... OK`, 14, 84 + i * 15);
  } else {
    g.fillText("F = m · a", 14, 26);
    g.beginPath();
    for (let x = 0; x < 228; x++) g.lineTo(14 + x, 100 - Math.sin(x * 0.08) * 30 * Math.exp(-x * 0.008));
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Höhlengestein: geschichtete Brauntöne mit Rissen und Flecken
function makeCaveRockTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  const rnd = seeded(6363);
  for (let y = 0; y < 128; y += 4) {
    const l = 105 + Math.sin(y * 0.15) * 12 + rnd() * 14;
    g.fillStyle = `rgb(${l + 18},${l + 4},${l - 14})`;
    g.fillRect(0, y, 128, 4);
  }
  for (let i = 0; i < 900; i++) {
    g.fillStyle = `rgba(${rnd() < 0.5 ? "40,28,18" : "200,170,130"},${rnd() * 0.25})`;
    g.fillRect(rnd() * 128, rnd() * 128, 1 + rnd() * 3, 1 + rnd() * 2);
  }
  g.strokeStyle = "rgba(30,20,12,0.5)";
  for (let i = 0; i < 6; i++) {
    g.beginPath();
    let x = rnd() * 128;
    let y = rnd() * 128;
    g.moveTo(x, y);
    for (let k = 0; k < 4; k++) {
      x += (rnd() - 0.5) * 30;
      y += rnd() * 20;
      g.lineTo(x, y);
    }
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

// Höhlenmalerei: Mammut, Hände, Jäger, Sonne – in Ocker, Rot und Kohle
function makeCavePaintingTexture(seed) {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 256;
  const g = c.getContext("2d");
  const rnd = seeded(seed);
  const cols = ["rgba(170,50,30,0.85)", "rgba(200,130,40,0.85)", "rgba(25,18,12,0.85)"];
  const pick = () => cols[Math.floor(rnd() * cols.length)];
  // Handabdrücke
  for (let i = 0; i < 3; i++) {
    const x = 40 + rnd() * 430;
    const y = 40 + rnd() * 60;
    g.fillStyle = pick();
    g.beginPath();
    g.ellipse(x, y + 14, 11, 13, 0, 0, Math.PI * 2);
    g.fill();
    for (let f = 0; f < 5; f++) {
      const a = -Math.PI / 2 + (f - 2) * 0.38 + (f === 0 ? -0.5 : 0);
      g.save();
      g.translate(x + Math.cos(a) * 12, y + 12 + Math.sin(a) * 12);
      g.rotate(a + Math.PI / 2);
      g.fillRect(-2.6, -14, 5.2, 14);
      g.restore();
    }
  }
  // Mammut: Körper, Kopf, Rüssel, Stoßzahn, Beine
  const mammoth = (x, y, s, col) => {
    g.fillStyle = col;
    g.strokeStyle = col;
    g.beginPath();
    g.ellipse(x, y, 46 * s, 30 * s, 0, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.ellipse(x + 42 * s, y - 14 * s, 20 * s, 20 * s, 0, 0, Math.PI * 2);
    g.fill();
    g.lineWidth = 8 * s;
    g.beginPath();
    g.moveTo(x + 58 * s, y - 6 * s);
    g.quadraticCurveTo(x + 70 * s, y + 30 * s, x + 60 * s, y + 40 * s);
    g.stroke();
    g.strokeStyle = "rgba(240,230,210,0.9)";
    g.lineWidth = 3 * s;
    g.beginPath();
    g.moveTo(x + 50 * s, y + 2 * s);
    g.quadraticCurveTo(x + 76 * s, y + 10 * s, x + 74 * s, y - 8 * s);
    g.stroke();
    g.fillStyle = col;
    for (const lx of [-30, -12, 14, 30]) g.fillRect(x + lx * s - 5 * s, y + 18 * s, 10 * s, 30 * s);
  };
  mammoth(150 + rnd() * 60, 170, 0.9 + rnd() * 0.3, pick());
  // Jäger als Strichmännchen mit Speer
  g.strokeStyle = cols[2];
  g.lineWidth = 3;
  for (let i = 0; i < 3; i++) {
    const x = 300 + i * 50 + rnd() * 20;
    const y = 170;
    g.beginPath();
    g.arc(x, y - 30, 5, 0, Math.PI * 2);
    g.moveTo(x, y - 25);
    g.lineTo(x, y);
    g.lineTo(x - 8, y + 18);
    g.moveTo(x, y);
    g.lineTo(x + 8, y + 18);
    g.moveTo(x, y - 18);
    g.lineTo(x - 14, y - 8);
    g.moveTo(x - 20, y - 30);
    g.lineTo(x + 18, y);
    g.stroke();
  }
  // Sonne
  g.strokeStyle = cols[1];
  g.lineWidth = 4;
  const sx = 420 + rnd() * 50;
  g.beginPath();
  g.arc(sx, 60, 16, 0, Math.PI * 2);
  g.stroke();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    g.beginPath();
    g.moveTo(sx + Math.cos(a) * 22, 60 + Math.sin(a) * 22);
    g.lineTo(sx + Math.cos(a) * 32, 60 + Math.sin(a) * 32);
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// 7-Segment-Ziffer aus abgerundeten Balken (wie auf einer Digitaluhr).
// set(n) schaltet die passenden Segmente ein. L = Segmentlänge.
const SEGMENTS = {
  0: "abcdef", 1: "bc", 2: "abdeg", 3: "abcdg", 4: "bcfg",
  5: "acdfg", 6: "acdefg", 7: "abc", 8: "abcdefg", 9: "abcdfg",
};
function makeSegmentDigit(mat, L = 12, T = 3.4) {
  const group = new THREE.Group();
  const hGeo = new THREE.CapsuleGeometry(T / 2, L - T, 4, 8).rotateZ(Math.PI / 2);
  const vGeo = new THREE.CapsuleGeometry(T / 2, L - T, 4, 8);
  const pos = {
    a: [0, 2 * L, hGeo], g: [0, L, hGeo], d: [0, 0, hGeo],
    f: [-L / 2, 1.5 * L, vGeo], b: [L / 2, 1.5 * L, vGeo],
    e: [-L / 2, 0.5 * L, vGeo], c: [L / 2, 0.5 * L, vGeo],
  };
  const seg = {};
  for (const k in pos) {
    const [x, y, geo] = pos[k];
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, 0);
    m.castShadow = true;
    group.add(m);
    seg[k] = m;
  }
  return {
    group,
    set(n) {
      const on = SEGMENTS[n] || "";
      for (const k in seg) seg[k].visible = on.includes(k);
    },
  };
}

// Glatter Beton mit Dehnungsfugen und leichten Flecken
function makeConcreteTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  const rnd = seeded(5151);
  g.fillStyle = "#9a9aa0";
  g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 2500; i++) {
    const l = 120 + rnd() * 60;
    g.fillStyle = `rgba(${l},${l},${l + 6},0.25)`;
    g.fillRect(rnd() * 128, rnd() * 128, 1, 1);
  }
  for (let i = 0; i < 6; i++) {
    g.fillStyle = `rgba(60,60,70,${0.05 + rnd() * 0.08})`;
    g.beginPath();
    g.arc(rnd() * 128, rnd() * 128, 6 + rnd() * 16, 0, Math.PI * 2);
    g.fill();
  }
  g.fillStyle = "#6a6a72";
  g.fillRect(0, 0, 128, 1.5);
  g.fillRect(0, 0, 1.5, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

// Graffiti-Wand: Beton mit bunten Schriftzügen und Formen (eigene Motive)
function makeGraffitiTexture(seed, words) {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 128;
  const g = c.getContext("2d");
  const rnd = seeded(seed);
  g.fillStyle = "#7a7a82";
  g.fillRect(0, 0, 512, 128);
  for (let i = 0; i < 1500; i++) {
    g.fillStyle = `rgba(${rnd() < 0.5 ? "40,40,50" : "180,180,190"},${rnd() * 0.15})`;
    g.fillRect(rnd() * 512, rnd() * 128, 2, 2);
  }
  const cols = ["#ff3a8a", "#3ad0ff", "#ffd23a", "#7aff5a", "#b45aff", "#ff7a2a"];
  for (let i = 0; i < 7; i++) {
    g.fillStyle = cols[Math.floor(rnd() * cols.length)];
    g.globalAlpha = 0.75;
    g.beginPath();
    g.ellipse(rnd() * 512, 20 + rnd() * 90, 10 + rnd() * 40, 8 + rnd() * 18, rnd() * 3, 0, Math.PI * 2);
    g.fill();
  }
  g.globalAlpha = 1;
  words.forEach((w, i) => {
    const x = 40 + i * (440 / words.length) + rnd() * 20;
    const y = 70 + (rnd() - 0.5) * 20;
    g.save();
    g.translate(x, y);
    g.rotate((rnd() - 0.5) * 0.25);
    g.font = "bold italic 52px Impact, Arial Black, sans-serif";
    g.lineWidth = 8;
    g.strokeStyle = "#111";
    g.strokeText(w, 0, 0);
    g.fillStyle = cols[Math.floor(rnd() * cols.length)];
    g.fillText(w, 0, 0);
    g.lineWidth = 2;
    g.strokeStyle = "#fff";
    g.strokeText(w, 0, 0);
    g.restore();
  });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Hochhausfassade: dunkel mit zufällig erleuchteten Fenstern
function makeWindowsTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  const rnd = seeded(2424);
  g.fillStyle = "#000";
  g.fillRect(0, 0, 128, 128);
  for (let y = 4; y < 128; y += 10) {
    for (let x = 4; x < 128; x += 9) {
      if (rnd() < 0.2) {
        g.fillStyle = rnd() < 0.7 ? "#ffd890" : "#a0d8ff";
        g.fillRect(x, y, 5, 6);
      }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

// Maschendraht (transparent)
function makeFenceTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 32;
  const g = c.getContext("2d");
  g.strokeStyle = "rgba(200,200,210,0.9)";
  g.lineWidth = 1.5;
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(32, 32);
  g.moveTo(32, 0);
  g.lineTo(0, 32);
  g.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

// Persische Fliesen: türkiser Grund, achtzackiger Stern, goldene Fugen
function makePersianTileTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d");
  g.fillStyle = "#17808e";
  g.fillRect(0, 0, 64, 64);
  const star = (cx, cy, r, col) => {
    g.fillStyle = col;
    for (const rot of [0, Math.PI / 4]) {
      g.save();
      g.translate(cx, cy);
      g.rotate(rot);
      g.fillRect(-r, -r, 2 * r, 2 * r);
      g.restore();
    }
  };
  star(32, 32, 14, "#f2e4c0");
  star(32, 32, 9, "#1a2a6a");
  star(32, 32, 4, "#e0b040");
  for (const [x, y] of [[0, 0], [64, 0], [0, 64], [64, 64]]) star(x, y, 9, "#1a2a6a");
  g.strokeStyle = "#d8a840";
  g.lineWidth = 1.5;
  g.strokeRect(0.75, 0.75, 62.5, 62.5);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

// Teppichmuster: rotes Feld, Bordüre, Medaillon in der Mitte
function makeCarpetTexture() {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 128;
  const g = c.getContext("2d");
  g.fillStyle = "#1a2a5a";
  g.fillRect(0, 0, 256, 128);
  g.fillStyle = "#e0b040";
  g.fillRect(8, 8, 240, 112);
  g.fillStyle = "#a8202a";
  g.fillRect(14, 14, 228, 100);
  g.strokeStyle = "#f2e4c0";
  g.lineWidth = 2;
  for (let x = 20; x < 240; x += 12) {
    g.beginPath();
    g.moveTo(x, 18);
    g.lineTo(x + 6, 24);
    g.lineTo(x + 12, 18);
    g.stroke();
    g.beginPath();
    g.moveTo(x, 110);
    g.lineTo(x + 6, 104);
    g.lineTo(x + 12, 110);
    g.stroke();
  }
  g.fillStyle = "#1a2a5a";
  g.beginPath();
  g.ellipse(128, 64, 52, 32, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = "#e0b040";
  g.beginPath();
  g.ellipse(128, 64, 30, 18, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = "#a8202a";
  g.beginPath();
  g.ellipse(128, 64, 12, 8, 0, 0, Math.PI * 2);
  g.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Messingplatten mit Nieten und Patina-Flecken
function makeBrassTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  const rnd = seeded(1717);
  for (let y = 0; y < 2; y++) {
    for (let x = 0; x < 2; x++) {
      const grad = g.createLinearGradient(x * 64, y * 64, x * 64 + 64, y * 64 + 64);
      grad.addColorStop(0, "#c8963e");
      grad.addColorStop(0.5, "#a87a30");
      grad.addColorStop(1, "#8a6224");
      g.fillStyle = grad;
      g.fillRect(x * 64 + 1, y * 64 + 1, 62, 62);
      // Nieten in den Ecken
      for (const [rx, ry] of [[6, 6], [58, 6], [6, 58], [58, 58]]) {
        g.fillStyle = "#5a3e18";
        g.beginPath();
        g.arc(x * 64 + rx + 0.6, y * 64 + ry + 0.6, 2.6, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = "#f0c878";
        g.beginPath();
        g.arc(x * 64 + rx, y * 64 + ry, 2, 0, Math.PI * 2);
        g.fill();
      }
    }
  }
  g.fillStyle = "#3a2810";
  g.fillRect(0, 63, 128, 2);
  g.fillRect(63, 0, 2, 128);
  for (let i = 0; i < 40; i++) {
    g.fillStyle = `rgba(${rnd() < 0.5 ? "60,110,90" : "70,40,10"},${rnd() * 0.18})`;
    g.beginPath();
    g.arc(rnd() * 128, rnd() * 128, 2 + rnd() * 8, 0, Math.PI * 2);
    g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

// Zahnrad als extrudierte Form: Zähne außen, Nabe + Speichenfenster als Löcher.
// r = Teilkreis-Radius (zwei Räder greifen ineinander, wenn ihr Abstand r1 + r2 ist)
function makeGearGeometry(r, teeth, depth, windows = 5) {
  const shape = new THREE.Shape();
  const th = Math.max(3, r * 0.12); // Zahnhöhe
  const steps = teeth * 4;
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    const q = i % 4;
    const rr = q === 1 || q === 2 ? r + th / 2 : r - th / 2;
    if (i === 0) shape.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
    else shape.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  const hub = new THREE.Path();
  hub.absarc(0, 0, Math.max(2, r * 0.1), 0, Math.PI * 2, true);
  shape.holes.push(hub);
  if (r > 25) {
    for (let i = 0; i < windows; i++) {
      const a = (i / windows) * Math.PI * 2;
      const h = new THREE.Path();
      h.absarc(Math.cos(a) * r * 0.52, Math.sin(a) * r * 0.52, r * 0.2, 0, Math.PI * 2, true);
      shape.holes.push(h);
    }
  }
  const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelSize: 1, bevelThickness: 1, bevelSegments: 1, curveSegments: 10 });
  geo.translate(0, 0, -depth / 2);
  return geo;
}

// Zifferblatt mit römischen Ziffern
function makeClockFaceTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 512;
  const g = c.getContext("2d");
  const grad = g.createRadialGradient(256, 256, 20, 256, 256, 256);
  grad.addColorStop(0, "#f4e6c4");
  grad.addColorStop(0.85, "#d8c49a");
  grad.addColorStop(1, "#6a4a20");
  g.fillStyle = grad;
  g.fillRect(0, 0, 512, 512);
  g.strokeStyle = "#3a2810";
  g.lineWidth = 6;
  g.beginPath();
  g.arc(256, 256, 236, 0, Math.PI * 2);
  g.stroke();
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * Math.PI * 2;
    const r1 = i % 5 === 0 ? 196 : 212;
    g.lineWidth = i % 5 === 0 ? 6 : 2;
    g.beginPath();
    g.moveTo(256 + Math.sin(a) * r1, 256 - Math.cos(a) * r1);
    g.lineTo(256 + Math.sin(a) * 226, 256 - Math.cos(a) * 226);
    g.stroke();
  }
  const nums = ["XII", "I", "II", "III", "IIII", "V", "VI", "VII", "VIII", "IX", "X", "XI"];
  g.fillStyle = "#2a1c0a";
  g.font = "bold 40px Georgia, serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  nums.forEach((n, i) => {
    const a = (i / 12) * Math.PI * 2;
    g.fillText(n, 256 + Math.sin(a) * 160, 256 - Math.cos(a) * 160);
  });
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

// ─── "Funki": eigenes Elektro-Wesen ───
// Runder, flauschiger Körper in Türkis mit hellem Bauch, kurze Beinchen,
// große runde Ohren mit leuchtenden Spitzen, ein Zickzack-Schwanz aus
// Licht. Ohrspitzen und Schwanz leuchten heller, je mehr Ladung Funki hat.
function makeFunki() {
  const root = new THREE.Group();
  const turn = new THREE.Group();
  const squash = new THREE.Group();
  const body = new THREE.Group();
  root.add(turn);
  turn.add(squash);
  squash.add(body);
  const fur = new THREE.MeshStandardMaterial({ color: 0x2ac8c0, roughness: 0.8, emissive: 0x06302e });
  const belly = new THREE.MeshStandardMaterial({ color: 0xe8fff4, roughness: 0.8 });
  const glow = new THREE.MeshStandardMaterial({ color: 0xfff080, emissive: 0xffd020, emissiveIntensity: 0.3 });
  const black = new THREE.MeshBasicMaterial({ color: 0x111111 });
  const white = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const mk = (geo, mat, x, y, z, parent = body) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    parent.add(m);
    return m;
  };
  const torso = mk(new THREE.SphereGeometry(13, 20, 16), fur, 0, 20, 0);
  torso.scale.set(1, 1.05, 0.95);
  mk(new THREE.SphereGeometry(9, 16, 12), belly, 5.5, 18, 0).scale.set(0.7, 1, 1);
  // Augen: groß, glänzend
  for (const z of [-4.6, 4.6]) {
    mk(new THREE.SphereGeometry(3.4, 14, 10), white, 11, 25, z);
    mk(new THREE.SphereGeometry(2.3, 12, 10), black, 12.6, 25, z);
    mk(new THREE.SphereGeometry(0.8, 8, 6), white, 14.4, 26.2, z * 0.9);
  }
  // kleines Lächeln
  const smile = mk(new THREE.TorusGeometry(2.2, 0.45, 5, 12, Math.PI), black, 12.6, 20, 0);
  smile.rotation.set(0, Math.PI / 2, Math.PI);
  // Ohren: rund und groß, Spitzen leuchten
  const ears = [-1, 1].map((sz) => {
    const ear = new THREE.Group();
    ear.position.set(-1, 31, sz * 7);
    ear.rotation.x = sz * 0.45;
    body.add(ear);
    const e = mk(new THREE.SphereGeometry(5.5, 14, 10), fur, 0, 5, 0, ear);
    e.scale.set(0.55, 1.1, 1);
    mk(new THREE.SphereGeometry(2.6, 10, 8), glow, 0, 10.5, 0, ear);
    return ear;
  });
  // Antennen-Funken auf dem Kopf
  // Zickzack-Schwanz aus leuchtenden Segmenten
  const tail = new THREE.Group();
  tail.position.set(-12, 16, 0);
  body.add(tail);
  const pts = [[0, 0], [-5, 5], [-1, 10], [-7, 15], [-3, 20]];
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[i + 1];
    const len = Math.hypot(x1 - x0, y1 - y0);
    const seg = mk(new THREE.BoxGeometry(2.4, len + 1.4, 2.4), glow, (x0 + x1) / 2, (y0 + y1) / 2, 0, tail);
    seg.rotation.z = Math.atan2(x0 - x1, y1 - y0);
  }
  // Beinchen + Ärmchen
  const feet = [-1, 1].map((sz) => mk(new THREE.SphereGeometry(3.6, 10, 8), fur, 2, 3.2, sz * 6));
  feet.forEach((f) => f.scale.set(1.5, 0.8, 1));
  const arms = [-1, 1].map((sz) => {
    const a = mk(new THREE.CapsuleGeometry(1.8, 5, 4, 8), fur, 6, 17, sz * 11);
    a.rotation.x = sz * 0.6;
    return a;
  });
  const light = new THREE.PointLight(0xffe060, 0, 120, 1.6);
  light.position.set(0, 26, 10);
  root.add(light);

  const f = {
    root, turn, squash, body, ears, tail, feet, arms, glow, light,
    t: 0, phase: 0, turnY: 0, sy: 1, syV: 0, spinFrames: 0, spinTotal: 1, spinTurns: 1,
    state: { value: 0, max: 5 },
  };
  f.reset = () => {
    f.t = 0;
    f.phase = 0;
    f.turnY = 0;
    f.sy = 1;
    f.syV = 0;
    f.spinFrames = 0;
  };
  f.kickSquash = (a) => (f.syV += a);
  f.triggerSpin = (frames, turns = 1) => {
    f.spinFrames = frames;
    f.spinTotal = frames;
    f.spinTurns = turns;
  };
  f.update = (p, skidding, celebrating) => {
    f.t++;
    const speed = Math.abs(p.vx);
    const air = !p.onGround;
    // Hüpfgang: Funki hoppelt statt zu laufen
    if (p.state === "run" && !air) f.phase += speed * 0.12;
    const hop = p.state === "run" && !air ? Math.abs(Math.sin(f.phase)) * 4 : 0;
    body.position.y = hop + (celebrating ? Math.abs(Math.sin(f.t * 0.2)) * 8 : 0);
    feet.forEach((ft, i) => (ft.position.x = 2 + (p.state === "run" ? Math.sin(f.phase + i * Math.PI) * 3 : 0)));
    const armUp = celebrating ? 2.4 : air ? 1.6 : p.shootTimer > 0 ? 1.4 : 0.2 + Math.sin(f.phase) * 0.2;
    arms.forEach((a, i) => (a.rotation.z = armUp * (i ? 1 : 1) + (i ? -0.2 : 0.2)));
    ears.forEach((e, i) => (e.rotation.z = (air ? -0.4 : 0) + Math.sin(f.t * 0.12 + i) * 0.08 - speed * 0.04));
    tail.rotation.z = Math.sin(f.t * 0.15) * 0.15 + speed * 0.05;
    // Leuchten je nach Ladung, beim Schießen hell aufblitzen
    const k = clamp((f.state.value || 0) / (f.state.max || 5), 0, 1);
    const flash = p.shootTimer > 0 ? 1 : 0;
    glow.emissiveIntensity = 0.25 + k * 1.4 + flash * 2;
    light.intensity = k * 1.2 + flash * 4;
    // Blickrichtung, Drehung (Kick), Squash
    const base = p.facing === 1 ? 0 : -Math.PI;
    const idle = celebrating ? -(Math.PI / 2) * p.facing : p.state === "idle" ? -0.5 * p.facing : -0.15 * p.facing;
    f.turnY = lerp(f.turnY, base + idle, 0.2);
    let spin = 0;
    if (p.state === "kick" && p.kickTimer > 0) spin = (1 - p.kickTimer / 22) * Math.PI * 2;
    if (f.spinFrames > 0) {
      const kk = 1 - f.spinFrames / f.spinTotal;
      spin = (1 - Math.pow(1 - kk, 2)) * Math.PI * 2 * f.spinTurns;
      f.spinFrames--;
    }
    turn.rotation.y = f.turnY + spin;
    const stretch = air ? Math.min(0.12, Math.abs(p.vy) * 0.012) : 0;
    f.syV += (1 + stretch - f.sy) * 0.22;
    f.syV *= 0.74;
    f.sy += f.syV;
    const sxz = 1 / Math.sqrt(Math.max(0.3, f.sy));
    squash.scale.set(sxz, f.sy, sxz);
  };
  return f;
}

// ─── Forscherin/Forscher: Tropenhelm, Weste, Rucksack ───
function makeExplorer() {
  return new Stickman3D({
    color: 0xd8c8a0,
    emissive: 0x3a3020,
    eyes: true,
    extras: (self) => {
      const khaki = new THREE.MeshStandardMaterial({ color: 0xc8b078, roughness: 0.8 });
      const dark = new THREE.MeshStandardMaterial({ color: 0x6a4a2a, roughness: 0.9 });
      const helmet = new THREE.Mesh(new THREE.SphereGeometry(7.6, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), khaki);
      helmet.position.y = 1.5;
      helmet.scale.y = 0.9;
      self.head.add(helmet);
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(10.5, 10.5, 0.8, 20), khaki);
      brim.position.y = 1.5;
      self.head.add(brim);
      const band = new THREE.Mesh(new THREE.CylinderGeometry(7.7, 7.7, 1.4, 20, 1, true), dark);
      band.position.y = 2.6;
      self.head.add(band);
      const vest = new THREE.Mesh(new THREE.CylinderGeometry(4, 4.4, 13, 10), khaki);
      vest.position.y = 25;
      self.bob.add(vest);
      const pack = new THREE.Mesh(new THREE.BoxGeometry(6, 10, 8), dark);
      pack.position.set(-5.5, 26, 0);
      self.bob.add(pack);
      const roll = new THREE.Mesh(new THREE.CylinderGeometry(2, 2, 9, 8).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x2a6a3a }));
      roll.position.set(-5.5, 32.5, 0);
      self.bob.add(roll);
    },
  });
}

// ─── Erfinder: Stickman im weißen Laborkittel, Schutzbrille auf der Stirn ───
function makeScientist() {
  const sc = new Stickman3D({
    color: 0xf4f4f4,
    emissive: 0x4a4a4a,
    eyes: true,
    extras: (self) => {
      const coat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7, side: THREE.DoubleSide });
      const strap = new THREE.MeshStandardMaterial({ color: 0x2a2a30 });
      const lens = new THREE.MeshStandardMaterial({ color: 0xffa030, emissive: 0x6a3000, metalness: 0.4, roughness: 0.1 });
      // Kittel: offener Kegel vom Hals bis zu den Knien
      const k = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 7.5, 22, 14, 1, true), coat);
      k.position.y = 22;
      self.bob.add(k);
      const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.5, 3, 3), new THREE.MeshStandardMaterial({ color: 0x3a7aff }));
      pocket.position.set(4.6, 27, 2);
      self.bob.add(pocket);
      // Schutzbrille auf der Stirn
      const band = new THREE.Mesh(new THREE.TorusGeometry(7.2, 0.9, 6, 24).rotateX(Math.PI / 2), strap);
      band.position.y = 3.2;
      self.head.add(band);
      for (const z of [-2.8, 2.8]) {
        const g = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, 2.4, 14).rotateZ(Math.PI / 2), lens);
        g.position.set(6.8, 4, z);
        self.head.add(g);
      }
      // abstehende Haare (verrückter Erfinder)
      const hair = new THREE.MeshStandardMaterial({ color: 0xdedede, roughness: 1 });
      for (const [y, z, r] of [[1, 6.5, 0.9], [1, -6.5, -0.9], [-1, 6, 1.2], [-1, -6, -1.2]]) {
        const h = new THREE.Mesh(new THREE.ConeGeometry(2, 6, 5), hair);
        h.position.set(-3, y, z);
        h.rotation.x = r;
        self.head.add(h);
      }
    },
  });
  return sc;
}

// ─── Höhlenmensch: Fellkleidung, wilde Haare, Bogen auf dem Rücken ───
// Klebeschuhe leuchten grün; kopfüber dreht World3D die ganze Figur.
function makeCaveman() {
  const cm = new Stickman3D({
    color: 0xd8a878,
    emissive: 0x2a1a0a,
    limbR: 2,
    torsoR: 3,
    headR: 7,
    eyes: true,
    extras: (self) => {
      const fur = new THREE.MeshStandardMaterial({ color: 0x8a5a2a, roughness: 1, flatShading: true });
      const spot = new THREE.MeshStandardMaterial({ color: 0x3a220e, roughness: 1 });
      const hair = new THREE.MeshStandardMaterial({ color: 0x2a1a10, roughness: 1, flatShading: true });
      const wood = new THREE.MeshStandardMaterial({ color: 0x6a4020, roughness: 0.9 });
      // Fell-Tunika (schräg über eine Schulter)
      const tunic = new THREE.Mesh(new THREE.CylinderGeometry(4.6, 6.5, 15, 7), fur);
      tunic.position.y = 22;
      self.bob.add(tunic);
      for (const [x, y, z] of [[2, 25, 4], [-3, 19, 3], [4, 18, -4], [-2, 27, -4]]) {
        const sp = new THREE.Mesh(new THREE.SphereGeometry(1.4, 6, 4), spot);
        sp.position.set(x, y, z);
        self.bob.add(sp);
      }
      // wilde Haare: Zacken rund um den Kopf
      for (let i = 0; i < 11; i++) {
        const a = (i / 11) * Math.PI * 1.6 - 0.2;
        const h = new THREE.Mesh(new THREE.ConeGeometry(2.2, 7, 5), hair);
        h.position.set(-Math.cos(a) * 5.5, 3.5 + Math.sin(a) * 3.5, Math.sin(a * 1.7) * 5);
        h.rotation.z = Math.cos(a) * 1.2 + 0.3;
        h.rotation.x = Math.sin(a * 1.7) * 0.6;
        self.head.add(h);
      }
      // Bogen auf dem Rücken
      const bow = new THREE.Mesh(new THREE.TorusGeometry(10, 0.8, 5, 16, Math.PI * 0.9), wood);
      bow.position.set(-4, 26, 0);
      bow.rotation.z = Math.PI * 0.55;
      self.bob.add(bow);
      self.bowMesh = bow;
      // Klebeschuhe (nur sichtbar, wenn eingesammelt)
      const glue = new THREE.MeshStandardMaterial({ color: 0x6aff5a, emissive: 0x2a8a20, roughness: 0.4 });
      self.shoes = [self.legL, self.legR].map((leg) => {
        const sh = new THREE.Mesh(new THREE.BoxGeometry(6, 2.6, 4), glue);
        sh.position.set(1.5, -7.5, 0);
        leg.lower.add(sh);
        return sh;
      });
    },
  });
  cm.state = { flip: 0, sticky: false, hitTimer: 0, onLadder: false };
  const baseUpdate = cm.update.bind(cm);
  cm.update = (p, ...rest) => {
    baseUpdate(p, ...rest);
    const st = cm.state;
    cm.shoes.forEach((sh) => (sh.visible = st.sticky));
    // Schießen: Bogen nach vorne, Sehne gespannt
    if (p.shootTimer > 0) {
      cm.armR.upper.rotation.z = 1.55;
      cm.armR.lower.rotation.z = 0;
      cm.armL.upper.rotation.z = 1.4;
      cm.armL.lower.rotation.z = 1.2;
      cm.bowMesh.position.set(16, 30, 0);
      cm.bowMesh.rotation.set(0, 0, -Math.PI * 0.45);
    } else {
      cm.bowMesh.position.set(-4, 26, 0);
      cm.bowMesh.rotation.set(0, 0, Math.PI * 0.55);
    }
    // Klettern: Arme abwechselnd nach oben, Blick zur Leiter (zur Kamera weg)
    if (st.onLadder) {
      const c = Math.sin(p.y * 0.25);
      cm.armL.upper.rotation.z = 2.6 + c * 0.4;
      cm.armR.upper.rotation.z = -2.6 + c * 0.4;
      cm.legL.upper.rotation.z = 0.4 + c * 0.4;
      cm.legR.upper.rotation.z = -0.4 + c * 0.4;
      cm.turn.rotation.y = -Math.PI / 2;
    }
    // Blinken nach Treffern
    cm.root.visible = !(st.hitTimer > 0 && Math.floor(st.hitTimer / 6) % 2 === 1);
  };
  return cm;
}

// ─── Zahlen-Figur: der Körper ist die eigene Zahl (7-Segment), dazu Kopf,
// Arme und Beine vom Stickman. Die Ziffer zeigt immer zur Kamera.
function makeNumberAvatar() {
  const numMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x5a5a5a, roughness: 0.4 });
  const av = new Stickman3D({
    extras: (self) => {
      self.bob.children[0].visible = false; // Rumpf → wird durch die Ziffer ersetzt
    },
  });
  av.numMat = numMat;
  // zwei Ziffern-Plätze (für die 10)
  av.digits = [makeSegmentDigit(numMat, 12, 5), makeSegmentDigit(numMat, 12, 5)];
  av.digitHolder = new THREE.Group();
  av.root.add(av.digitHolder);
  for (const d of av.digits) av.digitHolder.add(d.group);
  // Aura ab 10: Ring + kreisende Funken
  const auraMat = new THREE.MeshBasicMaterial({ color: 0xffd860, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false });
  av.aura = new THREE.Mesh(new THREE.TorusGeometry(26, 1.2, 8, 48), auraMat);
  av.aura.position.y = 24;
  av.root.add(av.aura);
  av.sparks = [0, 1, 2, 3, 4].map(() => {
    const sp = new THREE.Mesh(new THREE.SphereGeometry(1.6, 8, 6), new THREE.MeshBasicMaterial({ color: 0xfff0a0 }));
    av.root.add(sp);
    return sp;
  });
  av.state = { value: 1, invincible: false, hitTimer: 0 };
  const baseUpdate = av.update.bind(av);
  av.update = (p, ...rest) => {
    baseUpdate(p, ...rest);
    const { value, invincible, hitTimer } = av.state;
    const str = String(Math.max(0, Math.min(10, value)));
    av.digits.forEach((d, i) => {
      d.group.visible = i < str.length;
      if (!d.group.visible) return;
      d.set(Number(str[i]));
      const two = str.length === 2;
      d.group.scale.setScalar(two ? 0.8 : 1);
      d.group.position.set(two ? (i === 0 ? -6.5 : 6.5) : 0, 14 + (two ? 2 : 0), 0);
    });
    // Ziffer federt mit Squash & Stretch und Wippen mit
    av.digitHolder.position.y = av.bob.position.y;
    av.digitHolder.scale.copy(av.squash.scale);
    av.digitHolder.rotation.z = av.lean.rotation.z * 0.5 * (p.facing || 1);
    av.numMat.color.setHex(invincible ? 0xffd860 : 0xffffff);
    av.numMat.emissive.setHex(invincible ? 0x8a6000 : 0x5a5a5a);
    av.aura.visible = invincible;
    av.sparks.forEach((sp, i) => {
      sp.visible = invincible;
      const a = av.t * 0.06 + (i / 5) * Math.PI * 2;
      sp.position.set(Math.cos(a) * 28, 24 + Math.sin(a) * 28, Math.sin(a * 0.5) * 6);
    });
    if (invincible) av.aura.rotation.y = av.t * 0.05;
    // Blinken nach einem Treffer (wie in 2D: jeder zweite 6er-Block)
    av.root.visible = !(hitTimer > 0 && Math.floor(hitTimer / 6) % 2 === 1);
  };
  return av;
}

// ─── Skater: Stickman mit Cap und Skateboard ───
// Steht breitbeinig auf dem Board, neigt sich mit der Rampe und macht
// beim Absprung einen Kickflip.
function makeSkater() {
  const sk = new Stickman3D({
    color: 0xf2f2f2,
    emissive: 0x4a4a4a,
    eyes: true,
    extras: (self) => {
      const capMat = new THREE.MeshStandardMaterial({ color: 0xe0306a, roughness: 0.6 });
      const cap = new THREE.Mesh(new THREE.SphereGeometry(7.3, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), capMat);
      cap.position.y = 0.8;
      self.head.add(cap);
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(4.5, 4.5, 0.8, 16, 1, false, -Math.PI / 2, Math.PI), capMat);
      brim.position.set(5, 1.5, 0);
      brim.scale.set(1.3, 1, 1);
      self.head.add(brim);
      const shirt = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 3.2, 14, 12), new THREE.MeshStandardMaterial({ color: 0x3ab0ff, roughness: 0.8 }));
      shirt.position.y = 24;
      self.bob.add(shirt);
    },
  });
  // Board hängt an der Blickrichtungs-Gruppe, die Figur steht 6 Einheiten höher
  const deckMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.8 });
  const sideMat = new THREE.MeshStandardMaterial({ color: 0xffb030, roughness: 0.6 });
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0xf4f0d8, roughness: 0.5 });
  const truckMat = new THREE.MeshStandardMaterial({ color: 0xb0b8c0, metalness: 0.8, roughness: 0.3 });
  const board = new THREE.Group();
  board.position.y = 4;
  const deck = new THREE.Mesh(new THREE.BoxGeometry(30, 1.4, 8.5), [sideMat, sideMat, deckMat, sideMat, sideMat, sideMat]);
  deck.castShadow = true;
  board.add(deck);
  for (const sx of [-1, 1]) {
    const tail = new THREE.Mesh(new THREE.BoxGeometry(5, 1.4, 8.5), deckMat);
    tail.position.set(sx * 16.8, 1, 0);
    tail.rotation.z = sx * 0.35;
    board.add(tail);
    const truck = new THREE.Mesh(new THREE.BoxGeometry(3, 1.6, 7), truckMat);
    truck.position.set(sx * 10, -1.4, 0);
    board.add(truck);
    for (const z of [-4, 4]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 1.8, 1.8, 12).rotateX(Math.PI / 2), wheelMat);
      wheel.position.set(sx * 10, -2.4, z);
      board.add(wheel);
    }
  }
  sk.turn.add(board);
  sk.board = board;
  sk.flip = 0;
  sk.tilt = 0;
  sk.wasGround = true;
  const baseUpdate = sk.update.bind(sk);
  sk.update = (p, skidding, celebrating, sliding) => {
    baseUpdate(p, skidding, celebrating, sliding);
    // Seitlich auf dem Board: Beine gespreizt, in der Luft angehockt
    const air = !p.onGround;
    const crouch = air ? 0.9 : 0.25 + Math.min(0.3, Math.abs(p.vx) * 0.04);
    if (!celebrating && p.state !== "kick") {
      sk.legL.upper.rotation.z = 0.35 + crouch * 0.4;
      sk.legL.lower.rotation.z = -crouch;
      sk.legR.upper.rotation.z = -0.35 + crouch * 0.4;
      sk.legR.lower.rotation.z = -crouch;
      sk.armL.upper.rotation.z = 1.3;
      sk.armR.upper.rotation.z = -1.2;
      sk.bob.position.y = -crouch * 2.5;
    }
    sk.squash.position.y = 6;
    // Kickflip beim Absprung
    if (sk.wasGround && air && p.vy < -3) sk.flip = 1;
    sk.wasGround = !air;
    if (sk.flip > 0) {
      sk.flip = Math.max(0, sk.flip - 0.05);
      sk.board.rotation.x = (1 - sk.flip) * Math.PI * 2;
      sk.board.position.y = 4 + Math.sin(sk.flip * Math.PI) * 6;
    } else {
      sk.board.rotation.x = 0;
      sk.board.position.y = 4;
    }
    // Mit der Rampe kippen (Spiel-y zeigt nach unten → Vorzeichen drehen)
    const target = p.onGround ? -(p._slopeAngle || 0) : sk.tilt * 0.96;
    sk.tilt = lerp(sk.tilt, target, 0.3);
    sk.root.rotation.z = sk.tilt;
  };
  return sk;
}

// ─── Wüstenreisende: heller Umhang, Turban, wehender Schal ───
function makeTraveler() {
  const tr = new Stickman3D({
    color: 0xe8dcc0,
    emissive: 0x3a3020,
    limbR: 2,
    torsoR: 3.2,
    headR: 7,
    eyes: false,
    extras: (self) => {
      const indigo = new THREE.MeshStandardMaterial({ color: 0x2a3a8a, emissive: 0x0a1030, roughness: 0.7 });
      const gold = new THREE.MeshStandardMaterial({ color: 0xe0b040, metalness: 0.7, roughness: 0.35 });
      const skin = new THREE.MeshStandardMaterial({ color: 0xc89068, roughness: 0.7 });
      const face = new THREE.Mesh(new THREE.SphereGeometry(7.05, 20, 14, -Math.PI / 2, Math.PI), skin);
      self.head.add(face);
      for (const z of [-2.4, 2.4]) {
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.9, 8, 6), new THREE.MeshBasicMaterial({ color: 0x111111 }));
        eye.position.set(6.7, 1.3, z);
        self.head.add(eye);
      }
      // Turban: gewickelte Ringe + Kuppe, vorne ein Schmuckstein
      [[7.2, 3.4], [6.8, 5.6], [5.6, 7.6]].forEach(([r, y]) => {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 1.6, 8, 24).rotateX(Math.PI / 2), indigo);
        ring.position.y = y;
        self.head.add(ring);
      });
      const top = new THREE.Mesh(new THREE.SphereGeometry(5.4, 14, 10), indigo);
      top.position.y = 7.2;
      self.head.add(top);
      const gem = new THREE.Mesh(new THREE.OctahedronGeometry(1.5), new THREE.MeshBasicMaterial({ color: 0x40e0c0 }));
      gem.position.set(7.6, 4.6, 0);
      self.head.add(gem);
      // Schal-Enden flattern nach hinten
      self.ribbons = [0.8, -0.8].map((z) => {
        const r = new THREE.Mesh(new THREE.PlaneGeometry(14, 2.6).translate(-7, 0, 0), indigo.clone());
        r.material.side = THREE.DoubleSide;
        r.position.set(-5.5, 1.5, z);
        self.head.add(r);
        return r;
      });
      // Schärpe
      const sash = new THREE.Mesh(new THREE.TorusGeometry(3.4, 1.2, 6, 20).rotateX(Math.PI / 2), gold);
      sash.position.y = 18;
      self.bob.add(sash);
    },
  });
  const baseUpdate = tr.update.bind(tr);
  tr.update = (p, ...rest) => {
    baseUpdate(p, ...rest);
    const speed = Math.hypot(p.vx, p.vy);
    tr.ribbons.forEach((r, i) => {
      r.rotation.z = -0.7 + Math.min(0.6, speed * 0.1) + Math.sin(tr.t * (0.2 + speed * 0.05) + i * 1.3) * (0.12 + speed * 0.03);
      r.rotation.y = (i ? -1 : 1) * 0.2;
    });
  };
  return tr;
}

// ─── Tüftler: Stickman im braunen Anzug mit Zylinder, Schutzbrille, Monokel ───
function makeEngineer() {
  const eng = new Stickman3D({
    color: 0x6a4a30,
    emissive: 0x24160a,
    limbR: 2,
    torsoR: 3,
    headR: 7,
    eyes: false,
    extras: (self) => {
      const black = new THREE.MeshStandardMaterial({ color: 0x1a1614, roughness: 0.5 });
      const brass = new THREE.MeshStandardMaterial({ color: 0xd8a040, metalness: 0.85, roughness: 0.3, emissive: 0x2a1804 });
      const lens = new THREE.MeshStandardMaterial({ color: 0x9ad8ff, metalness: 0.3, roughness: 0.05, emissive: 0x103040, transparent: true, opacity: 0.8 });
      const skin = new THREE.MeshStandardMaterial({ color: 0xf0c8a0, roughness: 0.7 });
      // Gesicht hell, damit Monokel und Augen sichtbar sind
      const face = new THREE.Mesh(new THREE.SphereGeometry(7.05, 20, 14, -Math.PI / 2, Math.PI), skin);
      self.head.add(face);
      for (const z of [-2.4, 2.4]) {
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.9, 8, 6), new THREE.MeshBasicMaterial({ color: 0x111111 }));
        eye.position.set(6.7, 1.2, z);
        self.head.add(eye);
      }
      // Monokel vor dem rechten Auge, Kette hängt herab
      const mono = new THREE.Mesh(new THREE.TorusGeometry(2.2, 0.45, 6, 16).rotateY(Math.PI / 2), brass);
      mono.position.set(7, 1.2, -2.4);
      self.head.add(mono);
      const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 7, 4), brass);
      chain.position.set(6.6, -2.6, -3.4);
      chain.rotation.x = 0.3;
      self.head.add(chain);
      // Zylinder mit Messingband und Schutzbrille obendrauf
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(10, 10, 1, 20), black);
      brim.position.y = 5.6;
      self.head.add(brim);
      const hat = new THREE.Mesh(new THREE.CylinderGeometry(6.2, 6.6, 12, 20), black);
      hat.position.y = 12;
      self.head.add(hat);
      const band = new THREE.Mesh(new THREE.CylinderGeometry(6.7, 6.7, 2.4, 20), brass);
      band.position.y = 7.6;
      self.head.add(band);
      for (const z of [-2.6, 2.6]) {
        const g = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 2, 14).rotateZ(Math.PI / 2), brass);
        g.position.set(6.4, 8.6, z);
        self.head.add(g);
        const l = new THREE.Mesh(new THREE.CircleGeometry(1.7, 14).rotateY(Math.PI / 2), lens);
        l.position.set(7.45, 8.6, z);
        self.head.add(l);
      }
      // Weste mit Messingknöpfen
      for (const y of [22, 26, 30]) {
        const b = new THREE.Mesh(new THREE.SphereGeometry(0.8, 6, 5), brass);
        b.position.set(3, y, 0);
        self.bob.add(b);
      }
    },
  });
  return eng;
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
    this.engineer = makeEngineer();
    this.scene.add(this.engineer.root);
    this.traveler = makeTraveler();
    this.scene.add(this.traveler.root);
    this.skater = makeSkater();
    this.scene.add(this.skater.root);
    this.numberAvatar = makeNumberAvatar();
    this.scene.add(this.numberAvatar.root);
    this.caveman = makeCaveman();
    this.scene.add(this.caveman.root);
    this.scientist = makeScientist();
    this.scene.add(this.scientist.root);
    this.explorer = makeExplorer();
    this.scene.add(this.explorer.root);
    this.funki = makeFunki();
    this.scene.add(this.funki.root);
    this.grassTex = makeGrassTexture();
    this.hazardTex = makeHazardTexture();
    this.beltTex = makeBeltTexture();
    this.caveTex = makeCaveRockTexture();
    this.concreteTex = makeConcreteTexture();
    this.tileTex = makePersianTileTexture();
    this.carpetTex = makeCarpetTexture();
    this.brassTex = makeBrassTexture();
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
    this.templeM = null;
    this.clockM = null;
    this.paperLanterns = [];
    this.enemyViews = new Map();
    this.enemyAssets = null;
    this.spikeViews = new Map();
    this.spikeMat = null;
    this.itemViews = new Map();
    this.arrowViews = new Map();
    this.colorStoneViews = [];
    this.castleFlag = null;
    this.campfire = null;
    this.lava = null;
    this.labFx = null;
    this.jungleFx = null;
    this.trex = null;
    this.stormFx = null;
    this.stormFlash = 0;
    this.sb = null;
    this.boltViews = new Map();

    this.buildBackdrop(level);
    this.buildPlatforms(level.platforms);
    this.buildCoins(level.coins);
    this.buildTriggers(level.learnTriggers);
    this.buildGoal(level.goal);

    this.particles.clear();
    // Spielfigur je Theme: Stickman oder Roboter
    const avatars = { robot: this.robot, miner: this.miner, astronaut: this.astronaut, ninja: this.ninja, engineer: this.engineer, traveler: this.traveler, skater: this.skater, number: this.numberAvatar, caveman: this.caveman, scientist: this.scientist, explorer: this.explorer, funki: this.funki };
    this.avatar = avatars[this.theme.avatar] || this.stick;
    for (const a of [this.stick, this.robot, this.miner, this.astronaut, this.ninja, this.engineer, this.traveler, this.skater, this.numberAvatar, this.caveman, this.scientist, this.explorer, this.funki]) a.root.visible = a === this.avatar;
    this.avatar.reset();
    this.wasOnGround = true;
    this.prevVy = 0;
    this.prevVx = 0;
    this.lastGroundY = null;
    this.completeFrames = 0;
    this.runDust = 0;
    this.sink = 0;
    this.shake = 0;
    this.spinFx = 0;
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
    this.tintK = [1, 1, 1];
  }

  // Farbsteine: das ganze Level wird umgefärbt. In 2D ist das ein
  // Multiply-Overlay – hier werden Licht, Nebel und Hintergrund mit der
  // Farbe multipliziert, was optisch dasselbe ergibt.
  applyTint(tint) {
    const k = tint ? [tint.r / 255, tint.g / 255, tint.b / 255] : [1, 1, 1];
    if (this.tintK && k.every((v, i) => Math.abs(v - this.tintK[i]) < 0.002)) return;
    this.tintK = k;
    const th = this.theme;
    const mul = (hex) => new THREE.Color(hex).multiply(new THREE.Color(k[0], k[1], k[2]));
    this.hemi.color.copy(mul(th.hemi[0]));
    this.hemi.groundColor.copy(mul(th.hemi[1]));
    this.sun.color.copy(mul(th.sun[0]));
    this.rim.color.copy(mul(th.rim[0]));
    this.scene.fog.color.copy(mul(th.bg));
    this.renderer.setClearColor(mul(th.bg), 1);
    for (const l of this.lanterns || []) {
      if (l.light) l.light.color.copy(mul(l.baseColor ?? 0xffa050));
    }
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
          this.stoneTex, this.roofTex, this.shojiTex, this.spiralTex, this.brassTex,
          this.tileTex, this.carpetTex, this.concreteTex, this.caveTex, this.hazardTex, this.beltTex, this.grassTex,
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
    if (surface === "moos" && rock.map === "cave") {
      // bemooster Fels: grüne Oberseite, Gestein an den Seiten
      return {
        top: new THREE.MeshStandardMaterial({ color: 0x5a8a3a, map: tiled(this.caveTex, w, depth, 60), roughness: 1, ...faceOpts }),
        side: new THREE.MeshStandardMaterial({ color: rock.side, map: tiled(this.caveTex, w, visH, 110), roughness: 1, ...faceOpts }),
        edge: 0xb0e080,
        edgeOpacity: 0.35,
      };
    }
    if (rock.map === "jungle") {
      // Gras oben, Erde an den Seiten
      return {
        top: new THREE.MeshStandardMaterial({ color: 0xffffff, map: tiled(this.grassTex, w, depth, 60), roughness: 1, ...faceOpts }),
        side: new THREE.MeshStandardMaterial({ color: 0x8a6a48, map: tiled(this.caveTex, w, visH, 100), roughness: 1, ...faceOpts }),
        edge: rock.edge,
        edgeOpacity: rock.edgeOpacity,
      };
    }
    if (rock.map === "labsteel") {
      // gebürsteter Stahl oben, Warnstreifen an den Seiten
      return {
        top: new THREE.MeshStandardMaterial({ color: 0xb8c0cc, map: tiled(this.metalTex, w, depth, 64), metalness: 0.7, roughness: 0.4, envMap: this.envMap, ...faceOpts }),
        side: new THREE.MeshStandardMaterial({ color: 0x3a3e46, map: tiled(this.metalTex, w, visH, 64), metalness: 0.6, roughness: 0.5, ...faceOpts }),
        edge: rock.edge,
        edgeOpacity: rock.edgeOpacity,
      };
    }
    if (rock.map === "cave") {
      return {
        top: new THREE.MeshStandardMaterial({ color: rock.top, map: tiled(this.caveTex, w, depth, 110), roughness: 1, ...faceOpts }),
        side: new THREE.MeshStandardMaterial({ color: rock.side, map: tiled(this.caveTex, w, visH, 110), roughness: 1, ...faceOpts }),
        edge: rock.edge,
        edgeOpacity: rock.edgeOpacity,
      };
    }
    if (rock.map === "concrete") {
      return {
        top: new THREE.MeshStandardMaterial({ color: rock.top, map: tiled(this.concreteTex, w, depth, 80), roughness: 0.85, ...faceOpts }),
        side: new THREE.MeshStandardMaterial({ color: rock.side, map: tiled(this.concreteTex, w, visH, 80), roughness: 0.9, ...faceOpts }),
        edge: rock.edge,
        edgeOpacity: rock.edgeOpacity,
      };
    }
    if (rock.map === "tile") {
      // Sandstein oben, Fliesenband an den Seiten
      return {
        top: new THREE.MeshStandardMaterial({ color: 0xf0c890, map: tiled(this.sandTex, w, depth, 90), roughness: 0.95, ...faceOpts }),
        side: new THREE.MeshStandardMaterial({ color: rock.side, map: tiled(this.tileTex, w, visH, 22), roughness: 0.4, metalness: 0.1, ...faceOpts }),
        edge: rock.edge,
        edgeOpacity: rock.edgeOpacity,
      };
    }
    if (rock.map === "brass") {
      const brass = (color, map, rough) =>
        new THREE.MeshStandardMaterial({ color, map, metalness: 0.6, roughness: rough, envMap: this.envMap, envMapIntensity: 0.6, ...faceOpts });
      return {
        top: brass(rock.top, tiled(this.brassTex, w, depth, 64), 0.4),
        side: brass(rock.side, tiled(this.brassTex, w, visH, 64), 0.5),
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
    this.belts = [];
    if (this.theme.voxel) {
      this.buildVoxelPlatforms(platforms);
      return;
    }
    // Schrägen (Halfpipe) als eigener Körper; flache Stücke darin werden mitgezeichnet
    const inPipe = this.buildHalfpipes(platforms);
    for (const p of platforms) {
      if (p.slope !== undefined || inPipe(p)) continue;
      if (p.log) {
        this.buildLog(p);
        continue;
      }
      if (this.theme.railLook && p.surface === "ice" && p.h <= 6) {
        this.buildRail(p);
        continue;
      }
      if (p.surface === "trampolin") {
        if (this.theme.trampolineLook === "pad") this.buildSpinPad(p);
        else if (this.theme.trampolineLook === "carpet") this.buildCarpet(p);
        else if (this.theme.trampolineLook === "geyser") this.buildGeyser(p);
        else if (this.theme.trampolineLook === "mushroom") this.buildMushroom(p);
        else this.buildTrampoline(p);
        continue;
      }
      // Bodenstücke reichen tief nach unten (Schluchten wirken echt),
      // schwebende Plattformen sind flache Blöcke.
      const isGround = p.y + p.h >= GAME_H;
      // Höhlendecke: dicker Fels, der nach oben ins Dunkel reicht
      const up = p.ceiling ? 260 : 0;
      const visH = isGround ? p.h + 260 : p.h + up;
      const depth = isGround || p.ceiling ? 220 : 70;
      const zc = isGround || p.ceiling ? -70 : 0;
      const style = this.surfaceStyle(p.surface, p.w, visH, depth);

      const geo = new THREE.BoxGeometry(p.w, visH, depth);
      // Reihenfolge der Box-Seiten: +x, −x, +y (oben), −y, +z, −z
      // (an der Decke ist die Unterseite die Lauffläche)
      const { top, side } = style;
      if (p.ceiling) {
        // Das Licht kommt von oben – die begehbare Unterseite leuchtet
        // deshalb selbst ein wenig, sonst wäre sie schwarz
        top.emissive = new THREE.Color(0x6a5040);
        top.emissiveMap = top.map;
      }
      const mesh = new THREE.Mesh(geo, p.ceiling ? [side, side, side, top, side, side] : [side, side, top, side, side, side]);
      const topY = wy(p.y) + up;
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

      if (this.theme.pavilions && !isGround) this.buildPavilion(p, topY);
      if (p.conveyor) this.buildConveyor(p, topY, depth, zc);
      if (this.theme.rock.map === "jungle" && !isGround && p.surface === "moos") this.buildTreeTop(p, topY);
      // Labor: schmaler Warnstreifen oben an der Vorderkante
      if (this.theme.rock.map === "labsteel") {
        const sh = Math.min(8, visH);
        const t = this.hazardTex.clone();
        t.repeat.set(p.w / 16, 0.5);
        t.needsUpdate = true;
        const strip = new THREE.Mesh(new THREE.PlaneGeometry(p.w, sh), new THREE.MeshStandardMaterial({ map: t, roughness: 0.6 }));
        strip.position.set(p.x + p.w / 2, topY - sh / 2, zc + depth / 2 + 0.3);
        this.levelGroup.add(strip);
      }
      if (this.theme.cogPlatforms && !isGround) this.buildPlatformCog(p, topY);
    }
  }

  // Baumstamm quer über den Weg (Hürde); Oberkante = Kollisionskante
  buildLog(p) {
    const r = p.h / 2 + 2;
    const bark = new THREE.MeshStandardMaterial({ color: 0x6a4a2a, map: this.caveTex, roughness: 1 });
    const log = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 90, 12).rotateX(Math.PI / 2), bark);
    log.position.set(p.x + p.w / 2, wy(p.y) - r, -10);
    log.castShadow = true;
    log.receiveShadow = true;
    this.levelGroup.add(log);
    const ring = new THREE.Mesh(new THREE.CircleGeometry(r - 0.5, 12), new THREE.MeshStandardMaterial({ color: 0xc8a070 }));
    ring.position.set(p.x + p.w / 2, wy(p.y) - r, 35.1);
    this.levelGroup.add(ring);
  }

  // Baumwipfel: Plattform sitzt in einer Blätterkrone auf einem hohen Stamm
  buildTreeTop(p, topY) {
    const leaf = new THREE.MeshStandardMaterial({ color: 0x3a7a2a, roughness: 0.9, flatShading: true });
    const bark = new THREE.MeshStandardMaterial({ color: 0x5a3e26, roughness: 1 });
    const cx = p.x + p.w / 2;
    const trunkH = topY - p.h + 120;
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(6, 10, trunkH, 9), bark);
    trunk.position.set(cx, topY - p.h - trunkH / 2, -20);
    trunk.castShadow = true;
    this.levelGroup.add(trunk);
    const rnd = seeded(p.x);
    for (let i = 0; i < 9; i++) {
      const b = new THREE.Mesh(new THREE.IcosahedronGeometry(16 + rnd() * 10, 0), leaf);
      const a = (i / 9) * Math.PI * 2;
      b.position.set(cx + Math.cos(a) * (p.w * 0.45), topY - p.h - 8 - rnd() * 10, Math.sin(a) * 30 - 10);
      b.castShadow = true;
      this.levelGroup.add(b);
    }
  }

  // Förderband: laufendes Gummiband auf der Plattform, Rollen an den Enden.
  // Die Textur wandert mit der Band-Geschwindigkeit (updateTrampolines).
  buildConveyor(p, topY, depth, zc) {
    const D = Math.min(depth, 60);
    const t = this.beltTex.clone();
    t.repeat.set(p.w / 32, 1);
    t.needsUpdate = true;
    const belt = new THREE.Mesh(
      new THREE.PlaneGeometry(p.w, D).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ map: t, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    );
    belt.position.set(p.x + p.w / 2, topY + 0.3, zc + (depth > 70 ? 110 - D / 2 - 6 : 0));
    belt.receiveShadow = true;
    this.levelGroup.add(belt);
    const steel = new THREE.MeshStandardMaterial({ color: 0xc8ccd4, metalness: 0.9, roughness: 0.3, envMap: this.envMap });
    const rollers = [];
    for (const x of [p.x + 4, p.x + p.w - 4]) {
      const r = new THREE.Mesh(new THREE.CylinderGeometry(4, 4, D + 4, 14).rotateX(Math.PI / 2), steel);
      r.position.set(x, topY - 2, belt.position.z);
      this.levelGroup.add(r);
      rollers.push(r);
    }
    this.belts.push({ tex: t, speed: p.conveyor, rollers, w: p.w });
  }

  // Halfpipe: aus aufeinanderfolgenden Schrägen ein Profil bilden und es
  // in die Tiefe ziehen. Die Oberfläche liegt exakt auf den Kollisionslinien.
  // Gibt eine Funktion zurück, die flache Plattformen innerhalb erkennt.
  buildHalfpipes(platforms) {
    const slopes = platforms.filter((p) => p.slope !== undefined).sort((a, b) => a.x - b.x);
    const ranges = [];
    if (!slopes.length) return () => false;
    // zusammenhängende Gruppen (Lücken bis 100 px = flacher Boden dazwischen)
    const groups = [];
    for (const sl of slopes) {
      const g = groups[groups.length - 1];
      if (g && sl.x - g.end <= 100) {
        g.items.push(sl);
        g.end = Math.max(g.end, sl.x + sl.w);
      } else {
        groups.push({ items: [sl], start: sl.x, end: sl.x + sl.w });
      }
    }
    const conc = this.concreteTex.clone();
    conc.repeat.set(1 / 80, 1 / 80);
    conc.needsUpdate = true;
    const mat = new THREE.MeshStandardMaterial({ color: 0xd8d8e0, map: conc, roughness: 0.55, metalness: 0.05 });
    const steel = new THREE.MeshStandardMaterial({ color: 0xd0d8e0, metalness: 0.9, roughness: 0.25, envMap: this.envMap });
    for (const g of groups) {
      const pts = [];
      for (const sl of g.items) {
        pts.push([sl.x, sl.y], [sl.x + sl.w, sl.y + sl.slope * sl.w]);
      }
      const flats = platforms.filter((p) => p.slope === undefined && p.surface !== "trampolin" && p.x >= g.start && p.x + p.w <= g.end);
      for (const f of flats) pts.push([f.x, f.y], [f.x + f.w, f.y]);
      pts.sort((a, b) => a[0] - b[0]);
      const prof = pts.filter((q, i) => i === 0 || Math.abs(q[0] - pts[i - 1][0]) > 0.5);
      // Deck unter angrenzenden Lips mit ausfüllen
      const lipL = platforms.find((p) => p.slope === undefined && Math.abs(p.y + p.h - prof[0][1]) < 2 && Math.abs(p.x + p.w - g.start) < 20);
      const lipR = platforms.find((p) => p.slope === undefined && Math.abs(p.y + p.h - prof[prof.length - 1][1]) < 2 && Math.abs(p.x - g.end) < 20);
      const x0 = lipL ? lipL.x : g.start;
      const x1 = lipR ? lipR.x + lipR.w : g.end;
      const bottom = -260;
      const shape = new THREE.Shape();
      shape.moveTo(x0, bottom);
      shape.lineTo(x0, wy(prof[0][1]));
      for (const [x, y] of prof) shape.lineTo(x, wy(y));
      shape.lineTo(x1, wy(prof[prof.length - 1][1]));
      shape.lineTo(x1, bottom);
      const geo = new THREE.ExtrudeGeometry(shape, { depth: 150, bevelEnabled: false, curveSegments: 1 });
      geo.translate(0, 0, -105);
      const pipe = new THREE.Mesh(geo, mat);
      pipe.receiveShadow = true;
      pipe.castShadow = true;
      this.levelGroup.add(pipe);
      // Stahlkanten (Coping) oben an beiden Wänden
      for (const [x, y] of [prof[0], prof[prof.length - 1]]) {
        const cop = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 150, 12).rotateX(Math.PI / 2), steel);
        cop.position.set(x, wy(y) - 0.5, -30);
        this.levelGroup.add(cop);
      }
      ranges.push([g.start, g.end]);
    }
    return (p) => p.slope === undefined && p.surface !== "trampolin" && ranges.some(([a, b]) => p.x >= a && p.x + p.w <= b);
  }

  // Grind-Rail: Stahlrohr, Oberkante = Kollisionskante, auf Pfosten
  buildRail(p) {
    const steel = new THREE.MeshStandardMaterial({ color: 0xe0e8f0, metalness: 0.95, roughness: 0.18, envMap: this.envMap, envMapIntensity: 1.2 });
    const post = new THREE.MeshStandardMaterial({ color: 0x3a3a44, metalness: 0.6, roughness: 0.5 });
    const top = wy(p.y);
    const R = 2.4;
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(R, R, p.w, 14).rotateZ(Math.PI / 2), steel);
    rail.position.set(p.x + p.w / 2, top - R, 0);
    rail.castShadow = true;
    this.levelGroup.add(rail);
    const n = Math.max(2, Math.round(p.w / 50) + 1);
    for (let i = 0; i < n; i++) {
      const x = p.x + 6 + (i / (n - 1)) * (p.w - 12);
      const ground = this.groundTopAt(x) ?? top - 80;
      const h = top - 2 * R - ground;
      if (h <= 0) continue;
      const m = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, h, 8), post);
      m.position.set(x, ground + h / 2, 0);
      m.castShadow = true;
      this.levelGroup.add(m);
      const foot = new THREE.Mesh(new THREE.BoxGeometry(8, 1.5, 8), post);
      foot.position.set(x, ground + 0.75, 0);
      this.levelGroup.add(foot);
    }
  }

  // Oberkante des Bodens unter x (oder null über einer Schlucht)
  groundTopAt(x) {
    for (const q of this.level.platforms) {
      if (q.y + q.h >= GAME_H && q.surface !== "trampolin" && x >= q.x && x <= q.x + q.w) return wy(q.y);
    }
    return null;
  }

  // Schwebende Tempelstufen als kleine Pavillons: geschwungenes Ziegeldach
  // unter der Lauffläche, rote Säulen bis zum Boden, leuchtende Papierwand
  // hinten und eine Papierlaterne vorne. Alles nur Kulisse – die Kollision
  // bleibt die flache Plattform aus den Level-Daten.
  buildPavilion(p, topY) {
    const A = this.templeMats();
    const cx = p.x + p.w / 2;
    const under = topY - p.h;
    const ground = this.groundTopAt(cx);
    const foot = ground ?? under - 150; // über Schluchten verschwinden die Säulen im Nebel
    const colH = under - 5 - foot;

    // Dach: flache Ziegelplatte mit hochgezogenen Ecken
    const roofW = p.w + 16;
    const roofTex = this.roofTex.clone();
    roofTex.repeat.set(roofW / 24, 3);
    roofTex.needsUpdate = true;
    const roof = new THREE.Mesh(
      new THREE.BoxGeometry(roofW, 5, 84),
      new THREE.MeshStandardMaterial({ map: roofTex, roughness: 0.7 }),
    );
    roof.position.set(cx, under - 2.5, 0);
    roof.castShadow = true;
    roof.receiveShadow = true;
    this.levelGroup.add(roof);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const tip = new THREE.Mesh(A.tipGeo, A.gold);
        tip.position.set(cx + sx * (roofW / 2 - 1), under - 1, sz * 41);
        tip.rotation.z = -sx * 0.7;
        tip.rotation.x = sz * 0.5;
        this.levelGroup.add(tip);
      }
    }
    if (colH < 6) return;

    // Rote Säulen + Querbalken
    const beam = new THREE.Mesh(new THREE.BoxGeometry(p.w - 6, 4, 4), A.red);
    beam.position.set(cx, under - 7, 28);
    this.levelGroup.add(beam);
    for (const x of [p.x + 6, p.x + p.w - 6]) {
      for (const z of [-26, 28]) {
        const col = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.6, colH, 10), A.red);
        col.position.set(x, foot + colH / 2, z);
        col.castShadow = true;
        this.levelGroup.add(col);
      }
    }
    // Papierwand hinten (nur das obere Stück, darunter bleibt es offen)
    const wallH = Math.min(colH, 46);
    const shoji = this.shojiTex.clone();
    shoji.repeat.set((p.w - 12) / 16, wallH / 16);
    shoji.needsUpdate = true;
    const wall = new THREE.Mesh(
      new THREE.PlaneGeometry(p.w - 12, wallH),
      new THREE.MeshStandardMaterial({ map: shoji, emissive: 0xffa040, emissiveMap: shoji, emissiveIntensity: 0.55, roughness: 0.9 }),
    );
    wall.position.set(cx, under - 5 - wallH / 2, -27);
    this.levelGroup.add(wall);

    // Papierlaterne an der Dachkante
    const lantern = new THREE.Mesh(A.lanternGeo, A.paper);
    lantern.position.set(cx, under - 16, 32);
    lantern.scale.y = 1.25;
    this.levelGroup.add(lantern);
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 6, 4), A.dark);
    cord.position.set(cx, under - 8, 32);
    this.levelGroup.add(cord);
    this.paperLanterns.push(lantern);
  }

  // Uhrwerk-Materialien (pro Level einmal)
  clockMats() {
    if (this.clockM) return this.clockM;
    const metal = (color, rough, emissive = 0x000000) =>
      new THREE.MeshStandardMaterial({ color, metalness: 0.85, roughness: rough, envMap: this.envMap, envMapIntensity: 0.7, emissive });
    this.clockM = {
      brass: metal(0xc8923a, 0.35, 0x1a0e02),
      darkBrass: metal(0x6a4a20, 0.5),
      copper: metal(0xb86a3a, 0.4, 0x140602),
      steel: metal(0x8a9098, 0.3),
      iron: metal(0x2a2420, 0.7),
      bulb: new THREE.MeshBasicMaterial({ color: 0xffc070 }),
    };
    return this.clockM;
  }

  // Schwebende Plattform ruht auf einem Zahnrad, das sich langsam dreht
  buildPlatformCog(p, topY) {
    const M = this.clockMats();
    const r = Math.max(26, p.w * 0.42);
    const teeth = Math.round((2 * Math.PI * r) / 11);
    const gear = new THREE.Mesh(makeGearGeometry(r, teeth, 8), M.brass);
    gear.position.set(p.x + p.w / 2, topY - p.h - r * 0.55, -42);
    gear.castShadow = true;
    gear.receiveShadow = true;
    this.levelGroup.add(gear);
    const axle = new THREE.Mesh(new THREE.CylinderGeometry(3, 3, 14, 10).rotateX(Math.PI / 2), M.iron);
    axle.position.copy(gear.position);
    this.levelGroup.add(axle);
    // benachbarte Plattform-Zahnräder drehen abwechselnd links/rechts herum
    const dir = this.gears.filter((g) => g.platform).length % 2 ? 1 : -1;
    this.gears.push({ m: gear, w: (dir * 0.25) / r, platform: true });
  }

  // Gemeinsame Materialien für Tempel-Bauten (pro Level einmal)
  templeMats() {
    if (this.templeM) return this.templeM;
    this.templeM = {
      red: new THREE.MeshStandardMaterial({ color: 0xb8262a, roughness: 0.55, emissive: 0x2a0606 }),
      dark: new THREE.MeshStandardMaterial({ color: 0x2a1a14, roughness: 0.8 }),
      gold: new THREE.MeshStandardMaterial({ color: 0xe0b050, metalness: 0.7, roughness: 0.35, emissive: 0x3a2808 }),
      stone: new THREE.MeshStandardMaterial({ color: 0x8a8478, roughness: 0.95 }),
      paper: new THREE.MeshStandardMaterial({ color: 0xff5a3a, emissive: 0xff4020, emissiveIntensity: 0.9, roughness: 0.8 }),
      glow: new THREE.MeshBasicMaterial({ color: 0xffc070 }),
      roof: new THREE.MeshStandardMaterial({ map: this.roofTex, roughness: 0.7 }),
      tipGeo: new THREE.ConeGeometry(2.2, 9, 6),
      lanternGeo: new THREE.SphereGeometry(4.5, 14, 10),
    };
    return this.templeM;
  }

  // Gummipilz: leuchtender Hut, staucht beim Abprallen zusammen
  buildMushroom(p) {
    const g = new THREE.Group();
    const topY = wy(p.y);
    g.position.set(p.x + p.w / 2, wy(p.y + p.h) - 4, 0);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(6, 8, topY - g.position.y - 4, 12), new THREE.MeshStandardMaterial({ color: 0xe8e0d0, roughness: 0.8 }));
    stem.position.y = (topY - g.position.y - 4) / 2;
    g.add(stem);
    const capG = new THREE.Group();
    capG.position.y = topY - g.position.y - 6;
    g.add(capG);
    const cap = new THREE.Mesh(
      new THREE.SphereGeometry(p.w / 2 + 4, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0x8a3ae0, emissive: 0x5a1aa0, emissiveIntensity: 0.6, roughness: 0.5 }),
    );
    cap.scale.y = 0.35;
    cap.castShadow = true;
    capG.add(cap);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      const dot = new THREE.Mesh(new THREE.SphereGeometry(2.4, 8, 6), new THREE.MeshBasicMaterial({ color: 0xa0ffff }));
      dot.position.set(Math.cos(a) * p.w * 0.3, 4, Math.sin(a) * p.w * 0.3);
      capG.add(dot);
    }
    this.levelGroup.add(g);
    this.trampolines.push({ p, g, jelly: true, capG, defl: 0, deflV: 0 });
  }

  // Geysir: Steinring mit dampfendem Wasser; beim Abprallen schießt eine
  // Wasserfontäne hoch (Dampfdruck)
  buildGeyser(p) {
    const g = new THREE.Group();
    const topY = wy(p.y);
    const r = p.w / 2;
    g.position.set(p.x + r, topY, 0);
    const stone = new THREE.MeshStandardMaterial({ color: 0xb0a090, roughness: 1, flatShading: true });
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const st = new THREE.Mesh(new THREE.DodecahedronGeometry(5 + (i % 3), 0), stone);
      st.position.set(Math.cos(a) * r, -3, Math.sin(a) * r * 0.8);
      st.castShadow = true;
      g.add(st);
    }
    const water = new THREE.Mesh(
      new THREE.CircleGeometry(r - 2, 28).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0x7ad8e8, emissive: 0x1a4a5a, roughness: 0.05, metalness: 0.2, envMap: this.envMap }),
    );
    water.scale.z = 0.8;
    water.position.y = -0.5;
    g.add(water);
    this.levelGroup.add(g);
    this.trampolines.push({ p, g, geyser: true, water, defl: 0, deflV: 0 });
  }

  // Fliegender Teppich: schwebt knapp über der Kollisionskante, wellt sich
  // ständig und biegt sich beim Aufprall durch (wie ein Sprungtuch)
  buildCarpet(p) {
    const g = new THREE.Group();
    const topY = wy(p.y);
    g.position.set(p.x + p.w / 2, topY, 0);
    const W = p.w + 8;
    const D = 36;
    const matGeo = new THREE.PlaneGeometry(W, D, 20, 8).rotateX(-Math.PI / 2);
    const carpet = new THREE.Mesh(
      matGeo,
      new THREE.MeshStandardMaterial({ map: this.carpetTex, roughness: 0.9, side: THREE.DoubleSide, emissive: 0x2a0808 }),
    );
    carpet.castShadow = true;
    carpet.receiveShadow = true;
    g.add(carpet);
    // Quasten an den kurzen Enden
    const tasselMat = new THREE.MeshStandardMaterial({ color: 0xe0b040, roughness: 0.6 });
    const tassels = [];
    for (const sx of [-1, 1]) {
      for (let i = 0; i < 5; i++) {
        const t = new THREE.Mesh(new THREE.ConeGeometry(1, 4, 5), tasselMat);
        t.rotation.z = sx * Math.PI / 2;
        t.position.set(sx * (W / 2 + 2), 0, -D / 2 + 4 + i * ((D - 8) / 4));
        g.add(t);
        tassels.push(t);
      }
    }
    this.levelGroup.add(g);
    const base = Float32Array.from(matGeo.attributes.position.array);
    this.trampolines.push({ p, g, matGeo, base, W, D, defl: 0, deflV: 0, carpet: true, topY, tassels, ph: p.x * 0.01 });
  }

  // Spinjitzu-Sprungpad: runder Steinsockel mit leuchtender, drehender Spirale
  buildSpinPad(p) {
    const g = new THREE.Group();
    const topY = wy(p.y);
    const r = p.w / 2;
    g.position.set(p.x + r, topY, 0);
    const A = this.templeMats();
    const base = new THREE.Mesh(new THREE.CylinderGeometry(r, r + 3, p.h + 4, 28), A.stone);
    base.position.y = -(p.h + 4) / 2;
    base.castShadow = true;
    base.receiveShadow = true;
    g.add(base);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(r - 1, 1.4, 6, 32).rotateX(Math.PI / 2), A.gold);
    rim.position.y = 0.2;
    g.add(rim);
    const spinner = new THREE.Group();
    spinner.position.y = 0.5;
    const disc = new THREE.Mesh(
      new THREE.CircleGeometry(r - 2.5, 40).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        map: this.spiralTex,
        color: 0x9ff0ff,
        transparent: true,
        opacity: 0.6,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    spinner.add(disc);
    g.add(spinner);
    const light = new THREE.PointLight(0x7fe8ff, 0.8, 140, 1.6);
    light.position.y = 12;
    g.add(light);
    this.levelGroup.add(g);
    this.trampolines.push({ p, g, pad: true, spinner, disc, light, glow: 0, defl: 0, deflV: 0 });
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
    this.lanterns = [];
    this.mist = [];
    this.gears = [];
    this.pendulum = null;
    this.clockHands = null;
    this.steamVents = [];
    this.caravan = null;
    this.oasisWater = null;
    if (this.theme.backdrop === "sandbox") this.buildSandboxSky(level);
    else if (this.theme.backdrop === "storm") this.buildStorm(level);
    else if (this.theme.backdrop === "jungle") this.buildJungle(level);
    else if (this.theme.backdrop === "lab") this.buildLab(level);
    else if (this.theme.backdrop === "cave") this.buildCave(level);
    else if (this.theme.backdrop === "numbers") this.buildNumberland(level);
    else if (this.theme.backdrop === "skatepark") this.buildSkatepark(level);
    else if (this.theme.backdrop === "desert") this.buildDesert(level);
    else if (this.theme.backdrop === "temple") this.buildTemple(level);
    else if (this.theme.backdrop === "clockwork") this.buildClockwork(level);
    else if (this.theme.backdrop === "icecave") this.buildIceCave(level);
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

  // ── Geheimwelt ───────────────────────────────────────────
  // Himmel mit Sonne und Würfelwolken; die Blöcke selbst baut buildSandbox
  buildSandboxSky(level) {
    const rnd = seeded(4711);
    const W = level.worldWidth;
    const sun = new THREE.Mesh(new THREE.BoxGeometry(120, 120, 4), new THREE.MeshBasicMaterial({ color: 0xfff6c0, fog: false }));
    sun.position.set(W * 0.5, 1100, -2400);
    this.levelGroup.add(sun);
    const cloudMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, transparent: true, opacity: 0.9 });
    for (let i = 0; i < 30; i++) {
      const g = new THREE.Group();
      const n = 3 + Math.floor(rnd() * 4);
      for (let k = 0; k < n; k++) {
        const b = new THREE.Mesh(new THREE.BoxGeometry(60 + rnd() * 50, 20, 40 + rnd() * 30), cloudMat);
        b.position.set(k * 45, (rnd() - 0.5) * 8, (rnd() - 0.5) * 20);
        g.add(b);
      }
      g.position.set(-600 + rnd() * (W + 1200), 520 + rnd() * 260, -400 - rnd() * 900);
      g.userData.speed = 0.1 + rnd() * 0.15;
      this.levelGroup.add(g);
      this.clouds.push(g);
    }
    // ferne Blockberge
    const hillMat = new THREE.MeshStandardMaterial({ color: 0x6a9a5a, roughness: 1 });
    for (let i = 0; i < 24; i++) {
      const h = 120 + rnd() * 380;
      const w = 160 + rnd() * 260;
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, w * 0.6), hillMat);
      m.position.set(-800 + rnd() * (W + 1600), h / 2 - 60, -1500 - rnd() * 700);
      this.levelGroup.add(m);
    }
    this.sb = null; // Blöcke folgen im ersten Frame (braucht die Welt)
  }

  // Alle Blöcke als InstancedMesh pro Material. Vorne die festen Blöcke
  // (Tiefe 2 Blöcke), dahinter eine dunklere Rückwand überall dort, wo
  // beim Betreten Erde war – so sehen gegrabene Höhlen wie Höhlen aus.
  buildSandbox(world) {
    const T = this.voxTex;
    const std = (map, o = {}) => new THREE.MeshStandardMaterial({ map, roughness: 0.9, ...o });
    if (!this.sb) {
      const M = this.voxMats;
      const mats = {
        grass: M.grass,
        dirt: M.dirt,
        stone: M.stone,
        log: M.log,
        plank: M.plank,
        leaves: M.leaves,
        sand: M.sand,
        brick: M.brick,
        ice: std(T.ice, { roughness: 0.1, transparent: true, opacity: 0.55, envMap: this.envMap }),
        snow: M.snow,
        jelly: M.jelly,
        bedrock: std(T.stone, { color: 0x3a3a42 }),
        gold: std(T.stone, { color: 0xffe070, emissive: 0x4a3000 }),
        wall: std(T.dirt, { color: 0x5a5a5a }),
      };
      // Rückwand: oberste feste Zeile je Spalte beim Betreten
      const bgTop = [];
      // (Baumstämme und Blätter zählen nicht – hinter Bäumen ist Himmel)
      for (let c = 0; c < 240; c++) {
        let r = 0;
        while (r < 63 && [0, 4, 6].includes(world.grid[r * 240 + c])) r++;
        bgTop.push(r + 1);
      }
      const cursor = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.BoxGeometry(20.6, 20.6, 40.6)),
        new THREE.LineBasicMaterial({ color: 0xffffff }),
      );
      this.levelGroup.add(cursor);
      this.sb = { mats, meshes: [], bgTop, version: -1, cursor };
    }
    const sb = this.sb;
    for (const m of sb.meshes) {
      this.levelGroup.remove(m);
      m.geometry.dispose();
    }
    sb.meshes = [];
    const S = 20;
    const lists = {};
    const wall = [];
    for (let r = 0; r < 64; r++) {
      for (let c = 0; c < 240; c++) {
        const id = world.grid[r * 240 + c];
        const x = c * S + S / 2;
        const y = wy(world.cellY(r)) - S / 2;
        if (id) {
          const tex = BLOCK_TEX[id];
          (lists[tex] = lists[tex] || []).push({ x, y, z: 0, sx: S, sy: S, sz: S * 2 });
        } else if (r >= sb.bgTop[c]) {
          wall.push({ x, y, z: -S * 1.5, s: S, shade: 0.45 });
        }
      }
    }
    for (const k in lists) {
      const mesh = this.addVoxels(lists[k], sb.mats[k], { shadow: k !== "ice" });
      if (mesh) sb.meshes.push(mesh);
    }
    const wm = this.addVoxels(wall, sb.mats.wall, { shadow: false, tint: true });
    if (wm) sb.meshes.push(wm);
    sb.version = world.version;
  }

  updateSandbox(sandbox) {
    if (!sandbox || !this.theme.sandbox) return;
    if (!this.sb || this.sb.version !== sandbox.world.version) this.buildSandbox(sandbox.world);
    const cur = sandbox.cursor;
    const cb = this.sb.cursor;
    cb.visible = !!cur;
    if (cur) {
      cb.position.set(cur.c * 20 + 10, wy(sandbox.world.cellY(cur.r)) - 10, 0);
      cb.material.color.setHex(cur.ok ? 0xffffff : 0xff5050);
    }
  }

  // Abbau-Effekt: Krümel in der Farbe des Blocks
  sandboxBurst(c, r, block) {
    const col = new THREE.Color(block ? block.color : "#888");
    const tint = [col.r * 1.3, col.g * 1.3, col.b * 1.3];
    const x = c * 20 + 10;
    const y = wy(-300 + r * 20) - 10;
    for (let i = 0; i < 18; i++) {
      this.particles.emit(
        x + (Math.random() - 0.5) * 16, y + (Math.random() - 0.5) * 16, (Math.random() - 0.5) * 30,
        (Math.random() - 0.5) * 2, 1 + Math.random() * 2, (Math.random() - 0.5) * 2,
        30, 0.9, 0.12, 0.96, tint,
      );
    }
  }

  // Bildschirm (−1…1) → Spielkoordinaten auf der Spielebene z = 0
  unproject(nx, ny) {
    if (!this._ray) {
      this._ray = new THREE.Raycaster();
      this._plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
      this._hit = new THREE.Vector3();
    }
    this._ray.setFromCamera(new THREE.Vector2(nx, ny), this.camera);
    if (!this._ray.ray.intersectPlane(this._plane, this._hit)) return null;
    return { x: this._hit.x, y: GAME_H - this._hit.y };
  }

  // Gewitterwald: dunkle Tannen, leuchtende Pilze und Kristalle,
  // tiefe Wolkendecke, Regen, ferne Blitze mit Donner-Lichtblitz
  buildStorm(level) {
    const rnd = seeded(level.id * 7919 + 17);
    const W = level.worldWidth;
    const fx = { clouds: [], nextFlash: 120, distant: [] };
    this.stormFx = fx;

    // Boden des Waldes hinter der Spielebene + Moor in den Schluchten
    const gt = this.grassTex.clone();
    gt.repeat.set((W + 2000) / 80, 12);
    gt.needsUpdate = true;
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(W + 2000, 1200).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ map: gt, color: 0x5a7a5a, roughness: 1 }),
    );
    floor.position.set(W / 2, 22, -800);
    this.levelGroup.add(floor);
    const bog = new THREE.Mesh(
      new THREE.PlaneGeometry(W + 4000, 2000).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0x1a2a34, roughness: 0.15, metalness: 0.3, envMap: this.envMap, envMapIntensity: 0.5 }),
    );
    bog.position.set(W / 2, -60, -300);
    this.levelGroup.add(bog);

    // Tannen (gestaffelte Kegel), dunkel
    const needle = new THREE.MeshStandardMaterial({ color: 0x1a3a2e, roughness: 1, flatShading: true });
    const bark = new THREE.MeshStandardMaterial({ color: 0x3a2a20, roughness: 1 });
    for (let i = 0; i < 90; i++) {
      const g = new THREE.Group();
      const s = 0.8 + rnd() * 1.6;
      g.position.set(-400 + rnd() * (W + 800), 22, -190 - rnd() * 900);
      g.scale.setScalar(s);
      const tr = new THREE.Mesh(new THREE.CylinderGeometry(3, 4, 30, 6), bark);
      tr.position.y = 15;
      g.add(tr);
      for (let k = 0; k < 4; k++) {
        const c = new THREE.Mesh(new THREE.ConeGeometry(30 - k * 6, 40, 7), needle);
        c.position.y = 40 + k * 22;
        g.add(c);
      }
      this.levelGroup.add(g);
    }

    // Leuchtpilze und Kristalle am Waldboden
    const shroomCols = [0x8a3ae0, 0x3ab0ff, 0x3affb0];
    for (let i = 0; i < 40; i++) {
      const col = shroomCols[i % 3];
      const g = new THREE.Group();
      g.position.set(-200 + rnd() * (W + 400), 22, -170 - rnd() * 300);
      const st = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.6, 8, 6), new THREE.MeshStandardMaterial({ color: 0xd8d0c0 }));
      st.position.y = 4;
      g.add(st);
      const cap = new THREE.Mesh(new THREE.SphereGeometry(5, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.9 }));
      cap.scale.y = 0.6;
      cap.position.y = 8;
      g.add(cap);
      g.scale.setScalar(1 + rnd() * 1.5);
      this.levelGroup.add(g);
    }
    const crystalMat = new THREE.MeshStandardMaterial({ color: 0x9af0ff, emissive: 0x2a90c0, emissiveIntensity: 0.8, roughness: 0.1, transparent: true, opacity: 0.85 });
    for (let i = 0; i < 14; i++) {
      const g = new THREE.Group();
      g.position.set(1700 + rnd() * 900, 22, -180 - rnd() * 200);
      for (let k = 0; k < 4; k++) {
        const c = new THREE.Mesh(new THREE.OctahedronGeometry(6 + rnd() * 6), crystalMat);
        c.scale.y = 2.4;
        c.position.set((rnd() - 0.5) * 16, 10, (rnd() - 0.5) * 16);
        c.rotation.z = (rnd() - 0.5) * 0.6;
        g.add(c);
      }
      this.levelGroup.add(g);
    }
    const cl = new THREE.PointLight(0x6ae0ff, 2.5, 400, 1.2);
    cl.position.set(2050, 60, -150);
    this.levelGroup.add(cl);

    // Tiefe Wolkendecke, die langsam zieht
    for (let i = 0; i < 40; i++) {
      const c = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.cloudTex, color: 0x3a4458, transparent: true, opacity: 0.7, depthWrite: false, fog: false }));
      c.scale.set(600 + rnd() * 500, 220 + rnd() * 140, 1);
      c.position.set(-800 + rnd() * (W + 1600), 520 + rnd() * 260, -600 - rnd() * 1200);
      c.userData.speed = 0.2 + rnd() * 0.3;
      this.levelGroup.add(c);
      this.clouds.push(c);
      fx.clouds.push(c);
    }

    // Ferne Blitze (Kulisse) – Gruppen, die beim Lichtblitz kurz erscheinen
    const farMat = new THREE.MeshBasicMaterial({ color: 0xe8f6ff, transparent: true, opacity: 0, fog: false, depthWrite: false });
    for (let i = 0; i < 4; i++) {
      const g = new THREE.Group();
      let x = 0;
      let y = 0;
      for (let k = 0; k < 9; k++) {
        const nx = x + (rnd() - 0.5) * 90;
        const ny = y - 70;
        const len = Math.hypot(nx - x, ny - y);
        const seg = new THREE.Mesh(new THREE.BoxGeometry(6, len, 6), farMat);
        seg.position.set((x + nx) / 2, (y + ny) / 2, 0);
        seg.rotation.z = Math.atan2(x - nx, ny - y) + Math.PI;
        g.add(seg);
        x = nx;
        y = ny;
      }
      g.position.set(rnd() * W, 900, -1800 - rnd() * 600);
      this.levelGroup.add(g);
      fx.distant.push(g);
    }
    fx.farMat = farMat;

    // Regen: schnelle, schräge Striche (als Punkte mit langgezogenem Fall)
    const n = 900;
    const pos = new Float32Array(n * 3);
    const speed = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = -300 + rnd() * (W + 600);
      pos[i * 3 + 1] = -60 + rnd() * 620;
      pos[i * 3 + 2] = -500 + rnd() * 700;
      speed[i] = 5 + rnd() * 3;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const points = new THREE.Points(
      geo,
      new THREE.PointsMaterial({ size: 2.2, map: this.dotTex, color: 0xa8c8ff, transparent: true, opacity: 0.6, depthWrite: false }),
    );
    this.levelGroup.add(points);
    this.snow = { points, speed, minY: -60, maxY: 560 };
  }

  // Lichtblitze: ab und zu flackert der ganze Himmel auf
  updateStorm() {
    const fx = this.stormFx;
    if (!fx) return;
    fx.nextFlash--;
    if (fx.nextFlash <= 0) {
      fx.nextFlash = 200 + Math.random() * 300;
      this.stormFlash = 0.8;
      const d = fx.distant[Math.floor(Math.random() * fx.distant.length)];
      fx.distant.forEach((g) => (g.visible = g === d));
    }
    const f = this.stormFlash || 0;
    const flick = f > 0.05 ? f * (Math.random() < 0.7 ? 1 : 0.3) : 0;
    this.hemi.intensity = this.theme.hemi[2] + flick * 2.5;
    fx.farMat.opacity = flick;
    for (const c of fx.clouds) c.material.color.setRGB(0.23 + flick * 0.6, 0.27 + flick * 0.6, 0.35 + flick * 0.6);
    this.stormFlash = f * 0.9;
  }

  // Dino-Insel: Meer und Fluss, Dschungel aus Bäumen und Baumfarnen,
  // rauchender Vulkan, grasende Langhals-Saurier, Flugsaurier am Himmel
  buildJungle(level) {
    const rnd = seeded(level.id * 7919 + 17);
    const W = level.worldWidth;
    const fx = { smoke: [], sauropods: [], flock: [] };
    this.jungleFx = fx;

    const sun = makeSunSprite("rgba(255,255,240,1)", "rgba(255,240,200,0.6)", "rgba(255,220,160,0.1)");
    sun.scale.set(700, 700, 1);
    sun.position.set(W * 0.3, 900, -3400);
    this.levelGroup.add(sun);

    // Wasser: Meer am Anfang, Fluss in allen Schluchten
    const water = new THREE.Mesh(
      new THREE.PlaneGeometry(W + 6000, 4000).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0x2a7a8a, roughness: 0.1, metalness: 0.3, envMap: this.envMap, envMapIntensity: 0.9 }),
    );
    water.position.set(W / 2, -40, -1200);
    this.levelGroup.add(water);
    fx.water = water;

    // Dschungelboden hinter der Spielebene
    const gt = this.grassTex.clone();
    gt.repeat.set((W + 1200) / 80, 8);
    gt.needsUpdate = true;
    const jungleFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(W - 300, 700).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ map: gt, color: 0x9ac070, roughness: 1 }),
    );
    jungleFloor.position.set(W / 2 + 250, 26, -540);
    this.levelGroup.add(jungleFloor);

    // ferne Berge + Vulkan
    const hillMat = new THREE.MeshStandardMaterial({ color: 0x4a7a4a, roughness: 1, flatShading: true });
    for (let i = 0; i < 12; i++) {
      const h = 200 + rnd() * 300;
      const m = new THREE.Mesh(new THREE.ConeGeometry(180 + rnd() * 200, h, 7), hillMat);
      m.position.set(-800 + rnd() * (W + 1600), -40 + h / 2, -1700 - rnd() * 600);
      this.levelGroup.add(m);
    }
    const volcano = new THREE.Group();
    volcano.position.set(1250, -40, -1500);
    const cone = new THREE.Mesh(new THREE.CylinderGeometry(70, 520, 700, 14, 1, true), new THREE.MeshStandardMaterial({ color: 0x4a3a32, roughness: 1, flatShading: true, side: THREE.DoubleSide }));
    cone.position.y = 350;
    volcano.add(cone);
    const glow = new THREE.Mesh(new THREE.CircleGeometry(70, 16).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xff6020 }));
    glow.position.y = 690;
    volcano.add(glow);
    for (let i = 0; i < 6; i++) {
      const flow = new THREE.Mesh(new THREE.PlaneGeometry(14, 260), new THREE.MeshBasicMaterial({ color: 0xff5010, transparent: true, opacity: 0.8 }));
      const a = -0.7 + i * 0.28;
      flow.position.set(Math.sin(a) * 200, 540, Math.cos(a) * 200);
      flow.rotation.set(-0.55, a, 0);
      volcano.add(flow);
    }
    this.levelGroup.add(volcano);
    // Rauchsäule
    for (let i = 0; i < 14; i++) {
      const sm = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.cloudTex, color: 0x5a5550, transparent: true, opacity: 0.6, depthWrite: false }));
      sm.userData = { t: i / 14 };
      sm.position.set(1250, 660, -1500);
      this.levelGroup.add(sm);
      fx.smoke.push(sm);
    }

    // Dschungel: hohe Bäume und Baumfarne hinter der Spielebene
    const bark = new THREE.MeshStandardMaterial({ color: 0x5a3e26, roughness: 1 });
    const leaf = new THREE.MeshStandardMaterial({ color: 0x2e6a26, roughness: 0.9, flatShading: true });
    const leaf2 = new THREE.MeshStandardMaterial({ color: 0x4a8a30, roughness: 0.9, side: THREE.DoubleSide });
    const fernGeo = new THREE.PlaneGeometry(40, 9).translate(20, 0, 0);
    for (let i = 0; i < 70; i++) {
      const x = 380 + rnd() * (W - 300);
      const z = -190 - rnd() * 560;
      const g = new THREE.Group();
      g.position.set(x, 26, z);
      if (rnd() < 0.5) {
        const h = 160 + rnd() * 220;
        const tr = new THREE.Mesh(new THREE.CylinderGeometry(6, 11, h, 8), bark);
        tr.position.y = h / 2;
        g.add(tr);
        for (let k = 0; k < 6; k++) {
          const b = new THREE.Mesh(new THREE.IcosahedronGeometry(30 + rnd() * 25, 0), rnd() < 0.5 ? leaf : leaf2);
          b.position.set((rnd() - 0.5) * 70, h - 10 + rnd() * 40, (rnd() - 0.5) * 60);
          g.add(b);
        }
      } else {
        // Baumfarn: kurzer Stamm, Wedel im Kreis
        const h = 40 + rnd() * 60;
        const tr = new THREE.Mesh(new THREE.CylinderGeometry(4, 6, h, 7), bark);
        tr.position.y = h / 2;
        g.add(tr);
        for (let k = 0; k < 9; k++) {
          const f = new THREE.Mesh(fernGeo, leaf2);
          f.position.y = h;
          f.rotation.set(0, (k / 9) * Math.PI * 2, -0.3 - rnd() * 0.4);
          g.add(f);
        }
      }
      this.levelGroup.add(g);
    }
    // Strand-Palmen am Anfang
    for (const [x, z] of [[60, -160], [260, -220], [-120, -260]]) {
      const g = new THREE.Group();
      g.position.set(x, 30, z);
      const tr = new THREE.Mesh(new THREE.CylinderGeometry(3, 5, 110, 7), bark);
      tr.position.y = 55;
      tr.rotation.z = 0.15;
      g.add(tr);
      for (let k = 0; k < 8; k++) {
        const f = new THREE.Mesh(fernGeo, leaf2);
        f.position.set(-8, 108, 0);
        f.rotation.set(0, (k / 8) * Math.PI * 2, -0.5);
        f.scale.setScalar(1.3);
        g.add(f);
      }
      this.levelGroup.add(g);
    }

    // Langhals-Saurier grasen in der Ferne (Kulisse)
    const sauroMat = new THREE.MeshStandardMaterial({ color: 0x7a8a6a, roughness: 0.9 });
    for (const [x, z, s] of [[700, -1000, 1.6], [2100, -1150, 1.9]]) {
      const g = new THREE.Group();
      g.position.set(x, 26, z);
      g.scale.setScalar(s);
      const body = new THREE.Mesh(new THREE.SphereGeometry(40, 16, 12), sauroMat);
      body.scale.set(1.6, 0.8, 0.8);
      body.position.y = 80;
      g.add(body);
      const neck = new THREE.Group();
      neck.position.set(50, 95, 0);
      g.add(neck);
      for (let i = 0; i < 8; i++) {
        const seg = new THREE.Mesh(new THREE.SphereGeometry(11 - i * 0.8, 10, 8), sauroMat);
        seg.position.set(i * 10, i * 15, 0);
        neck.add(seg);
      }
      const head = new THREE.Mesh(new THREE.SphereGeometry(8, 10, 8), sauroMat);
      head.scale.set(1.6, 0.8, 0.8);
      head.position.set(88, 122, 0);
      neck.add(head);
      const tail = new THREE.Mesh(new THREE.ConeGeometry(18, 150, 10).rotateZ(Math.PI / 2), sauroMat);
      tail.position.set(-130, 75, 0);
      tail.rotation.z = -0.15;
      g.add(tail);
      const legs = [];
      for (const lx of [-35, 35]) {
        for (const lz of [-18, 18]) {
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(9, 10, 70, 8).translate(0, -35, 0), sauroMat);
          leg.position.set(lx, 75, lz);
          g.add(leg);
          legs.push(leg);
        }
      }
      this.levelGroup.add(g);
      fx.sauropods.push({ g, neck, legs, ph: rnd() * 6, dir: rnd() < 0.5 ? 1 : -1 });
    }

    // Flugsaurier-Schwarm kreist am Himmel
    const ptMat = new THREE.MeshStandardMaterial({ color: 0x8a5a3a, roughness: 0.8, side: THREE.DoubleSide });
    for (let i = 0; i < 6; i++) {
      const p = this.makePterosaur(ptMat);
      p.root.scale.setScalar(1.6);
      this.levelGroup.add(p.root);
      fx.flock.push({ p, cx: 400 + rnd() * (W - 800), r: 120 + rnd() * 160, y: 480 + rnd() * 200, z: -500 - rnd() * 500, ph: rnd() * 6, sp: 0.004 + rnd() * 0.004 });
    }
  }

  // Flugsaurier: schlanker Körper, Kopf mit langem Schnabel und Kamm, Flügel
  makePterosaur(mat) {
    const root = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(2.6, 12, 4, 8).rotateZ(Math.PI / 2), mat);
    root.add(body);
    const head = new THREE.Group();
    head.position.set(9, 2, 0);
    root.add(head);
    const beak = new THREE.Mesh(new THREE.ConeGeometry(1.6, 14, 6).rotateZ(-Math.PI / 2), mat);
    beak.position.x = 8;
    head.add(beak);
    const crest = new THREE.Mesh(new THREE.ConeGeometry(1.4, 10, 5).rotateZ(Math.PI / 2 + 0.5), mat);
    crest.position.set(-4, 3, 0);
    head.add(crest);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.8, 6, 5), new THREE.MeshBasicMaterial({ color: 0x111111 }));
    eye.position.set(1, 1, 1.5);
    head.add(eye);
    const wings = [-1, 1].map((sz) => {
      const shape = new THREE.Shape();
      shape.moveTo(-5, 0);
      shape.lineTo(6, 0);
      shape.lineTo(0, 26);
      shape.lineTo(-7, 6);
      const w = new THREE.Mesh(new THREE.ShapeGeometry(shape).rotateX(Math.PI / 2), mat);
      if (sz < 0) w.scale.z = -1;
      const pivot = new THREE.Group();
      pivot.add(w);
      root.add(pivot);
      return pivot;
    });
    return { root, wings, head };
  }

  // "Wolki": kleine Gewitterwolke mit grimmigem Gesicht
  makeWolki() {
    const root = new THREE.Group();
    const body = new THREE.Group();
    root.add(body);
    const cloud = new THREE.MeshStandardMaterial({ color: 0x5a6478, roughness: 1 });
    for (const [x, y, r] of [[0, 0, 11], [-10, -2, 8], [10, -2, 8], [-5, 6, 8], [6, 6, 7]]) {
      const b = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 10), cloud);
      b.position.set(x, y, 0);
      b.castShadow = true;
      body.add(b);
    }
    const white = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const black = new THREE.MeshBasicMaterial({ color: 0x111111 });
    for (const sx of [-1, 1]) {
      const e = new THREE.Mesh(new THREE.SphereGeometry(2.4, 10, 8), white);
      e.position.set(sx * 4, 1, 10);
      body.add(e);
      const p = new THREE.Mesh(new THREE.SphereGeometry(1.2, 8, 6), black);
      p.position.set(sx * 4, 0.6, 12);
      body.add(p);
      const brow = new THREE.Mesh(new THREE.BoxGeometry(4.4, 1, 1), black);
      brow.position.set(sx * 4, 4, 11.5);
      brow.rotation.z = -sx * 0.5;
      body.add(brow);
    }
    const zig = new THREE.Mesh(new THREE.ConeGeometry(2, 9, 4).rotateX(Math.PI), new THREE.MeshBasicMaterial({ color: 0xffe040 }));
    zig.position.set(0, -12, 0);
    body.add(zig);
    this.levelGroup.add(root);
    return { root, body, phase: 0, burst: false, spin: 0, wolki: true };
  }

  // Kiesel-Krabbler: flacher Steinpanzer mit leuchtenden Kristallen, sechs Beine
  makeRockCrab() {
    const root = new THREE.Group();
    const body = new THREE.Group();
    root.add(body);
    const rock = new THREE.MeshStandardMaterial({ color: 0x5a5a66, roughness: 0.9, flatShading: true });
    const shell = new THREE.Mesh(new THREE.DodecahedronGeometry(11, 0), rock);
    shell.scale.set(1.3, 0.6, 1);
    shell.position.y = 10;
    shell.castShadow = true;
    body.add(shell);
    const crystal = new THREE.MeshStandardMaterial({ color: 0x7af0ff, emissive: 0x2aa0c0, roughness: 0.2 });
    for (const [x, z, h] of [[-3, 2, 8], [3, -3, 6], [0, 0, 10]]) {
      const c = new THREE.Mesh(new THREE.OctahedronGeometry(2.5), crystal);
      c.scale.y = h / 4;
      c.position.set(x, 17, z);
      body.add(c);
    }
    const eye = new THREE.MeshBasicMaterial({ color: 0xff4040 });
    for (const z of [-3, 3]) {
      const e = new THREE.Mesh(new THREE.SphereGeometry(1.4, 8, 6), eye);
      e.position.set(13, 11, z);
      body.add(e);
    }
    const legs = [];
    for (const x of [-7, 0, 7]) {
      for (const sz of [-1, 1]) {
        const l = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.7, 10, 5).translate(0, -5, 0), rock);
        l.position.set(x, 9, sz * 9);
        body.add(l);
        legs.push(l);
      }
    }
    this.levelGroup.add(root);
    return { root, body, legs, phase: Math.random() * 6, burst: false, spin: 0, crab: true };
  }

  // Flugsaurier als Gegner (größer als die Kulissen-Flieger)
  makeFlyerEnemy() {
    const p = this.makePterosaur(new THREE.MeshStandardMaterial({ color: 0xa05a2a, roughness: 0.8, side: THREE.DoubleSide }));
    p.root.scale.setScalar(1.4);
    const root = new THREE.Group();
    root.add(p.root);
    this.levelGroup.add(root);
    return { root, body: p.root, p, phase: 0, burst: false, spin: 0, flyer: true };
  }

  // Kleiner Raubsaurier ("Flitzer"): Körper waagerecht, langer Schwanz,
  // Kopf mit Zähnen, zwei kräftige Beine, Streifen
  makeRaptor() {
    const root = new THREE.Group();
    const body = new THREE.Group();
    root.add(body);
    const skin = new THREE.MeshStandardMaterial({ color: 0x5a8a3a, roughness: 0.7 });
    const stripe = new THREE.MeshStandardMaterial({ color: 0x2a4a1a, roughness: 0.7 });
    const mk = (geo, mat, x, y, z, parent = body) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.castShadow = true;
      parent.add(m);
      return m;
    };
    mk(new THREE.SphereGeometry(8, 12, 10), skin, 0, 22, 0).scale.set(1.5, 0.8, 0.7);
    for (const x of [-6, 0, 6]) mk(new THREE.BoxGeometry(2, 6, 11), stripe, x, 26, 0);
    const tail = mk(new THREE.ConeGeometry(5, 26, 8).rotateZ(Math.PI / 2), skin, -22, 24, 0);
    tail.rotation.z = 0.15;
    const neck = mk(new THREE.CylinderGeometry(2.6, 3.4, 10, 8), skin, 11, 28, 0);
    neck.rotation.z = -0.7;
    const head = new THREE.Group();
    head.position.set(16, 33, 0);
    body.add(head);
    mk(new THREE.BoxGeometry(12, 5, 5.5), skin, 3, 0.5, 0, head);
    const jaw = mk(new THREE.BoxGeometry(10, 2, 5), skin, 3, -2.5, 0, head);
    for (let i = 0; i < 4; i++) mk(new THREE.ConeGeometry(0.6, 2, 4).rotateX(Math.PI), new THREE.MeshStandardMaterial({ color: 0xf4f0e0 }), 0 + i * 2.6, -1.4, 2.4, head);
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffcc20 });
    for (const z of [-2.8, 2.8]) mk(new THREE.SphereGeometry(1.2, 8, 6), eyeMat, 1, 2, z, head);
    const legs = [-1, 1].map((sz) => {
      const leg = new THREE.Group();
      leg.position.set(2, 18, sz * 4);
      body.add(leg);
      mk(new THREE.CylinderGeometry(2.6, 1.8, 10, 6).translate(0, -5, 0), skin, 0, 0, 0, leg).rotation.z = 0.3;
      mk(new THREE.CylinderGeometry(1.4, 1.2, 10, 6).translate(0, -5, 0), skin, 3, -9, 0, leg).rotation.z = -0.3;
      return leg;
    });
    this.levelGroup.add(root);
    return { root, body, legs, head, jaw, phase: Math.random() * 6, burst: false, spin: 0, raptor: true };
  }

  // Der T-Rex der Verfolgungsjagd: groß, schwer, Beine im Schritttakt,
  // Maul öffnet sich beim Brüllen, jeder Schritt lässt den Boden beben
  buildTRex(chaser) {
    const root = new THREE.Group();
    const body = new THREE.Group();
    root.add(body);
    const skin = new THREE.MeshStandardMaterial({ color: 0x6a5a3a, roughness: 0.8 });
    const belly = new THREE.MeshStandardMaterial({ color: 0xb0a070, roughness: 0.8 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x3a2e1e, roughness: 0.8 });
    const mk = (geo, mat, x, y, z, parent = body) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.castShadow = true;
      parent.add(m);
      return m;
    };
    mk(new THREE.SphereGeometry(30, 18, 14), skin, 0, 82, 0).scale.set(1.5, 0.85, 0.75);
    mk(new THREE.SphereGeometry(24, 14, 10), belly, 6, 72, 0).scale.set(1.3, 0.7, 0.7);
    const tail = mk(new THREE.ConeGeometry(20, 110, 12).rotateZ(Math.PI / 2), skin, -90, 90, 0);
    tail.rotation.z = 0.12;
    for (let i = 0; i < 7; i++) mk(new THREE.ConeGeometry(3, 8, 5), dark, -30 + i * 10, 108 - Math.abs(i - 3) * 1.5, 0);
    const neck = mk(new THREE.CylinderGeometry(13, 17, 30, 12), skin, 36, 104, 0);
    neck.rotation.z = -0.8;
    const head = new THREE.Group();
    head.position.set(52, 118, 0);
    body.add(head);
    mk(new THREE.BoxGeometry(42, 18, 22), skin, 12, 4, 0, head);
    mk(new THREE.BoxGeometry(14, 6, 23), dark, 4, 13, 0, head); // Brauenwulst
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffb020 });
    for (const z of [-11.5, 11.5]) {
      mk(new THREE.SphereGeometry(2.6, 10, 8), eyeMat, 6, 9, z, head);
      mk(new THREE.SphereGeometry(1.2, 8, 6), new THREE.MeshBasicMaterial({ color: 0x111111 }), 7, 9, z * 1.08, head);
    }
    const toothMat = new THREE.MeshStandardMaterial({ color: 0xf4f0e0 });
    for (let i = 0; i < 7; i++) {
      for (const z of [-10, 10]) mk(new THREE.ConeGeometry(1.4, 5, 5).rotateX(Math.PI), toothMat, 0 + i * 5, -6, z, head);
    }
    const jaw = new THREE.Group();
    jaw.position.set(-6, -5, 0);
    head.add(jaw);
    mk(new THREE.BoxGeometry(38, 7, 20), skin, 18, -4, 0, jaw);
    for (let i = 0; i < 6; i++) for (const z of [-9, 9]) mk(new THREE.ConeGeometry(1.2, 4, 5), toothMat, 8 + i * 5, 1, z, jaw);
    for (const z of [-14, 14]) {
      const arm = mk(new THREE.CylinderGeometry(2.2, 1.8, 16, 6), skin, 30, 74, z);
      arm.rotation.z = -0.9;
    }
    const legs = [-1, 1].map((sz) => {
      const hip = new THREE.Group();
      hip.position.set(-6, 74, sz * 18);
      body.add(hip);
      mk(new THREE.SphereGeometry(16, 12, 10), skin, 0, -4, 0, hip).scale.set(1, 1.4, 0.8);
      const knee = new THREE.Group();
      knee.position.set(4, -30, 0);
      hip.add(knee);
      mk(new THREE.CylinderGeometry(7, 5, 34, 8).translate(0, -17, 0), skin, 0, 0, 0, knee);
      const foot = mk(new THREE.BoxGeometry(22, 6, 12), dark, 6, -36, 0, knee);
      foot.castShadow = true;
      return { hip, knee };
    });
    root.position.set(chaser.x - 70, 30, -30);
    this.levelGroup.add(root);
    this.trex = { root, body, head, jaw, legs, phase: 0, lastStep: 0 };
  }

  updateTRex(chaser, now) {
    if (!chaser) return;
    if (!this.trex) this.buildTRex(chaser);
    const tx = this.trex;
    // Schnauze bei chaser.x – der Körper steht etwa 70 dahinter
    tx.root.position.x = chaser.x - 70;
    // lauert zuerst hinten im Dschungel, beim Start der Jagd stapft er nach vorn
    tx.root.position.z = lerp(tx.root.position.z, chaser.active ? -30 : -260, 0.03);
    const speed = Math.abs(chaser.vx || 0);
    tx.phase += speed * 0.055;
    const s = Math.sin(tx.phase);
    tx.legs.forEach((l, i) => {
      const k = i ? -s : s;
      l.hip.rotation.z = k * 0.55;
      l.knee.rotation.z = -Math.max(0, -k) * 0.7;
    });
    tx.body.position.y = Math.abs(Math.cos(tx.phase)) * 4 * Math.min(1, speed);
    tx.body.rotation.z = Math.sin(tx.phase * 2) * 0.03 - (speed > 0.5 ? 0.08 : 0);
    const roar = chaser.roar > 0 ? Math.min(1, chaser.roar / 20) : 0;
    tx.jaw.rotation.z = -0.1 - roar * 0.7 - (speed > 0.5 ? Math.abs(s) * 0.1 : 0);
    tx.head.rotation.z = roar * 0.25 + Math.sin(now / 600) * 0.04;
    // Schritt: Boden bebt, Staub fliegt (stärker, je näher der Spieler ist)
    const step = Math.floor(tx.phase / Math.PI);
    if (step !== tx.lastStep && speed > 0.3) {
      tx.lastStep = step;
      const near = clamp(1 - Math.abs(this.cam ? this.camera.position.x - chaser.x : 400) / 600, 0.2, 1);
      this.shake = Math.max(this.shake, 4 * near);
      const fx = chaser.x - 60 + (step % 2 ? 10 : -10);
      for (let i = 0; i < 14; i++) {
        const a = Math.random() * Math.PI * 2;
        this.particles.emit(fx, 31, -30 + Math.sin(a) * 15, Math.cos(a) * 1.5, 0.5 + Math.random(), Math.sin(a) * 1.5, 30, 0.6, 0.03, 0.9, TINT.sand);
      }
    }
    if (roar > 0.5 && Math.random() < 0.5) this.shake = Math.max(this.shake, 2);
  }

  updateJungle(now) {
    const fx = this.jungleFx;
    if (!fx) return;
    for (const sm of fx.smoke) {
      sm.userData.t = (sm.userData.t + 0.0015) % 1;
      const k = sm.userData.t;
      sm.position.set(1250 + k * 260, 660 + k * 700, -1500);
      sm.scale.set(120 + k * 500, 90 + k * 300, 1);
      sm.material.opacity = 0.6 * (1 - k);
    }
    for (const sp of fx.sauropods) {
      sp.ph += 0.01;
      sp.g.position.x += 0.08 * sp.dir;
      sp.neck.rotation.z = -0.5 + Math.sin(sp.ph) * 0.35; // Kopf hinunter zum Grasen und wieder hoch
      sp.legs.forEach((l, i) => (l.rotation.z = Math.sin(sp.ph * 3 + (i % 2) * Math.PI) * 0.12));
    }
    for (const f of fx.flock) {
      f.ph += f.sp;
      f.p.root.position.set(f.cx + Math.cos(f.ph) * f.r, f.y + Math.sin(f.ph * 3) * 10, f.z + Math.sin(f.ph) * f.r * 0.4);
      f.p.root.rotation.y = -f.ph - Math.PI / 2;
      const flap = Math.sin(now / 160 + f.ph * 10) * 0.6;
      f.p.wings[0].rotation.x = flap;
      f.p.wings[1].rotation.x = -flap;
    }
  }

  // Schurken-Labor im Vulkan: Lava unten, Felswände, Laufstege mit
  // Kisten schleppenden Helfern, Glastanks, Monitore, Warnleuchten und
  // eine riesige Schrumpfstrahl-Kanone
  buildLab(level) {
    const rnd = seeded(level.id * 7919 + 17);
    const W = level.worldWidth;

    // Lavasee unter allem
    const lavaTex = makeLavaTexture();
    lavaTex.repeat.set((W + 3000) / 300, 8);
    const lava = new THREE.Mesh(
      new THREE.PlaneGeometry(W + 3000, 2400).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: lavaTex, color: 0xffffff }),
    );
    lava.position.set(W / 2, -80, -900);
    this.levelGroup.add(lava);
    this.lava = { tex: lavaTex, mat: lava.material };
    for (let i = 0; i < 5; i++) {
      const l = new THREE.PointLight(0xff5010, 2.2, 520, 1.2);
      l.position.set(i * (W / 4), -40, -60);
      this.levelGroup.add(l);
    }

    // Vulkanwände (Fels, von unten rot angestrahlt)
    const rockT = this.caveTex.clone();
    rockT.repeat.set((W + 3000) / 160, 10);
    rockT.needsUpdate = true;
    const wall = new THREE.Mesh(
      new THREE.PlaneGeometry(W + 3000, 1600),
      new THREE.MeshStandardMaterial({ map: rockT, color: 0x5a3a30, roughness: 1 }),
    );
    wall.position.set(W / 2, 400, -620);
    this.levelGroup.add(wall);

    const M = {
      steel: new THREE.MeshStandardMaterial({ color: 0x8a929e, metalness: 0.8, roughness: 0.35, envMap: this.envMap }),
      dark: new THREE.MeshStandardMaterial({ color: 0x2a2e36, metalness: 0.6, roughness: 0.5 }),
      glass: new THREE.MeshStandardMaterial({ color: 0xbfe0ff, transparent: true, opacity: 0.25, roughness: 0.05, metalness: 0.1, envMap: this.envMap }),
      goo: new THREE.MeshStandardMaterial({ color: 0x6aff4a, emissive: 0x2a9a1a, transparent: true, opacity: 0.8 }),
      red: new THREE.MeshBasicMaterial({ color: 0xff2020 }),
    };

    // Laufsteg hinten mit Geländer
    const walkY = 260;
    const walk = new THREE.Mesh(new THREE.BoxGeometry(W + 1200, 6, 40), M.dark);
    walk.position.set(W / 2, walkY, -340);
    this.levelGroup.add(walk);
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, W + 1200, 6).rotateZ(Math.PI / 2), M.steel);
    rail.position.set(W / 2, walkY + 26, -322);
    this.levelGroup.add(rail);
    for (let x = -500; x < W + 600; x += 60) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 26, 5), M.steel);
      post.position.set(x, walkY + 13, -322);
      this.levelGroup.add(post);
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 2.5, walkY + 80, 6), M.dark);
      if (x % 240 === 100 || x % 240 === -140) {
        strut.position.set(x, walkY / 2 - 40, -340);
        this.levelGroup.add(strut);
      }
    }

    // Helfer auf dem Laufsteg, die Kisten schleppen (nur Kulisse)
    const crateMat = new THREE.MeshStandardMaterial({ color: 0xa07a40, roughness: 0.9 });
    this.labFx = { workers: [], beacons: [], bubbles: [], walkY };
    for (let i = 0; i < 6; i++) {
      const v = this.makeKnubbel(true);
      const crate = new THREE.Mesh(new THREE.BoxGeometry(14, 12, 12), crateMat);
      crate.position.set(0, 30, 0);
      v.body.add(crate);
      v.root.position.set(rnd() * W, walkY + 3, -340);
      v.root.scale.setScalar(1.2);
      this.labFx.workers.push({ v, speed: (rnd() < 0.5 ? -1 : 1) * (0.4 + rnd() * 0.5) });
    }

    // Glastanks mit blubbernder grüner Flüssigkeit
    for (const x of [250, 900, 1450, 2000]) {
      const g = new THREE.Group();
      g.position.set(x, -40, -230);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(28, 30, 12, 20), M.dark);
      base.position.y = 6;
      g.add(base);
      const goo = new THREE.Mesh(new THREE.CylinderGeometry(24, 24, 120, 20), M.goo);
      goo.position.y = 72;
      g.add(goo);
      const glass = new THREE.Mesh(new THREE.CylinderGeometry(26, 26, 150, 20, 1, true), M.glass);
      glass.position.y = 87;
      g.add(glass);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(28, 28, 10, 20), M.steel);
      cap.position.y = 166;
      g.add(cap);
      const light = new THREE.PointLight(0x6aff4a, 1.2, 200, 1.5);
      light.position.set(0, 80, 40);
      g.add(light);
      this.levelGroup.add(g);
      this.labFx.bubbles.push({ x, y: -40 + 20, z: -230 });
    }

    // Monitore mit Bauplänen
    for (const [x, y, kind] of [[600, 400, 0], [1300, 420, 1], [1850, 400, 2]]) {
      const frame = new THREE.Mesh(new THREE.BoxGeometry(150, 96, 8), M.dark);
      frame.position.set(x, y, -560);
      this.levelGroup.add(frame);
      const scr = new THREE.Mesh(new THREE.PlaneGeometry(138, 86), new THREE.MeshBasicMaterial({ map: makeMonitorTexture(kind) }));
      scr.position.set(x, y, -555.8);
      this.levelGroup.add(scr);
    }

    // Rotierende Warnleuchten
    for (let x = 100; x < W; x += 400) {
      const g = new THREE.Group();
      g.position.set(x, walkY + 70, -360);
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(6, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), M.red);
      g.add(lamp);
      const spot = new THREE.SpotLight(0xff2020, 3, 500, 0.35, 0.5, 1.2);
      spot.position.set(0, 4, 0);
      const target = new THREE.Object3D();
      target.position.set(100, -40, 0);
      g.add(spot, target);
      spot.target = target;
      this.levelGroup.add(g);
      this.labFx.beacons.push(g);
    }

    // Schrumpfstrahl-Kanone über der Gegenband-Halle
    const ray = new THREE.Group();
    ray.position.set(1380, 520, -300);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(22, 34, 160, 20).rotateZ(Math.PI / 2), M.steel);
    ray.add(barrel);
    for (let i = 0; i < 4; i++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(28 - i * 2.5, 3, 8, 24).rotateY(Math.PI / 2), M.dark);
      ring.position.x = -50 + i * 30;
      ray.add(ring);
    }
    const muzzle = new THREE.Mesh(new THREE.SphereGeometry(14, 16, 12), new THREE.MeshBasicMaterial({ color: 0x5af0ff }));
    muzzle.position.x = 86;
    ray.add(muzzle);
    ray.rotation.z = -0.35;
    this.levelGroup.add(ray);
    this.labFx.ray = { muzzle };

    // Glut und Funken steigen aus der Lava (Konvektion)
    const n = 220;
    const ep = new Float32Array(n * 3);
    const speed = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      ep[i * 3] = -300 + rnd() * (W + 600);
      ep[i * 3 + 1] = -80 + rnd() * 500;
      ep[i * 3 + 2] = -500 + rnd() * 560;
      speed[i] = 0.4 + rnd() * 0.8;
    }
    const eg = new THREE.BufferGeometry();
    eg.setAttribute("position", new THREE.BufferAttribute(ep, 3));
    this.labFx.embers = {
      points: new THREE.Points(
        eg,
        new THREE.PointsMaterial({ size: 3, map: this.dotTex, color: 0xffa040, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
      ),
      speed,
    };
    this.levelGroup.add(this.labFx.embers.points);
  }

  updateLab(now) {
    const fx = this.labFx;
    if (!fx) return;
    if (this.lava) {
      this.lava.tex.offset.x = now / 90000;
      this.lava.tex.offset.y = Math.sin(now / 4000) * 0.05;
      const k = 0.85 + Math.sin(now / 600) * 0.1;
      this.lava.mat.color.setRGB(k, k, k);
    }
    const W = this.level.worldWidth;
    for (const w of fx.workers) {
      const r = w.v.root;
      r.position.x += w.speed;
      if (r.position.x > W + 400) r.position.x = -400;
      if (r.position.x < -400) r.position.x = W + 400;
      w.v.phase += Math.abs(w.speed) * 0.3;
      this.animateKnubbel(w.v, w.speed > 0 ? 1 : -1, Math.abs(w.speed));
    }
    fx.beacons.forEach((b, i) => (b.rotation.y = now / 300 + i));
    if (fx.ray) fx.ray.muzzle.scale.setScalar(1 + Math.sin(now / 150) * 0.15);
    // Blasen im Tank
    for (const b of fx.bubbles) {
      if (Math.random() < 0.3) {
        this.particles.emit(
          b.x + (Math.random() - 0.5) * 30, b.y + Math.random() * 20, b.z + (Math.random() - 0.5) * 20,
          0, 0.8 + Math.random() * 0.6, 0, 120, 0.8, 0, 1, [0.6, 1.3, 0.5],
        );
      }
    }
    const e = fx.embers;
    const a = e.points.geometry.attributes.position.array;
    for (let i = 0; i < e.speed.length; i++) {
      a[i * 3 + 1] += e.speed[i];
      a[i * 3] += Math.sin(now / 900 + i) * 0.2;
      if (a[i * 3 + 1] > 520) a[i * 3 + 1] = -80;
    }
    e.points.geometry.attributes.position.needsUpdate = true;
  }

  // "Knubbel": eigener Laborhelfer – runder Fellball (lila/orange),
  // zwei Stielaugen, Antenne mit Leuchtkugel, kleine Füße
  makeKnubbel(decor = false) {
    const root = new THREE.Group();
    const body = new THREE.Group();
    root.add(body);
    const furCol = Math.random() < 0.5 ? 0x9a4adf : 0xff8a2a;
    const fur = new THREE.MeshStandardMaterial({ color: furCol, roughness: 1, flatShading: true });
    const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(11, 1), fur);
    ball.position.y = 14;
    ball.castShadow = true;
    body.add(ball);
    // Fellbüschel
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const tuft = new THREE.Mesh(new THREE.ConeGeometry(2.2, 5, 4), fur);
      tuft.position.set(Math.cos(a) * 10, 16 + Math.sin(a * 2) * 5, Math.sin(a) * 10);
      tuft.lookAt(tuft.position.x * 2, tuft.position.y, tuft.position.z * 2);
      tuft.rotateX(Math.PI / 2);
      body.add(tuft);
    }
    const white = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const black = new THREE.MeshBasicMaterial({ color: 0x111111 });
    const stalkMat = new THREE.MeshStandardMaterial({ color: furCol });
    const eyes = [-1, 1].map((sz) => {
      const st = new THREE.Group();
      st.position.set(4, 22, sz * 4);
      st.rotation.x = sz * 0.35;
      body.add(st);
      const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 8, 5), stalkMat);
      stalk.position.y = 4;
      st.add(stalk);
      const eye = new THREE.Mesh(new THREE.SphereGeometry(3.4, 12, 10), white);
      eye.position.y = 9;
      st.add(eye);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(1.6, 8, 6), black);
      pupil.position.set(2.4, 9, 0);
      st.add(pupil);
      return st;
    });
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 10, 4), new THREE.MeshStandardMaterial({ color: 0x2a2a2a }));
    ant.position.set(-3, 28, 0);
    ant.rotation.z = 0.4;
    body.add(ant);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(1.8, 8, 6), new THREE.MeshBasicMaterial({ color: 0x6aff4a }));
    bulb.position.set(-5, 33, 0);
    body.add(bulb);
    const mouth = new THREE.Mesh(new THREE.TorusGeometry(3, 0.7, 5, 12, Math.PI), black);
    mouth.position.set(10.5, 11, 0);
    mouth.rotation.set(0, Math.PI / 2, Math.PI);
    body.add(mouth);
    const feet = [-1, 1].map((sz) => {
      const f = new THREE.Mesh(new THREE.SphereGeometry(3, 8, 6), new THREE.MeshStandardMaterial({ color: 0x2a2a30 }));
      f.scale.set(1.5, 0.7, 1);
      f.position.set(1, 2, sz * 5);
      body.add(f);
      return f;
    });
    this.levelGroup.add(root);
    return { root, body, eyes, feet, phase: Math.random() * 6, burst: false, spin: 0, knubbel: true, decor };
  }

  animateKnubbel(v, facing, speed) {
    v.body.position.y = Math.abs(Math.sin(v.phase)) * 3;
    v.body.rotation.z = Math.sin(v.phase) * 0.1;
    v.feet.forEach((f, i) => (f.position.x = 1 + Math.sin(v.phase + i * Math.PI) * 3));
    v.eyes.forEach((e, i) => (e.rotation.z = Math.sin(v.phase * 0.7 + i * 2) * 0.25));
    v.root.rotation.y = lerp(v.root.rotation.y, facing === 1 ? -0.3 : Math.PI + 0.3, 0.15);
  }

  // Steinzeit-Höhle: Rückwand mit Malereien, Höhlenboden mit Stalagmiten,
  // Lagerfeuer am Start, Mammutschädel, Glühwürmchen an der Decke, dazu
  // Burg, Leitern, Steinzacken, Farbsteine (alles aus den Level-Daten)
  buildCave(level) {
    const rnd = seeded(level.id * 7919 + 17);
    const W = level.worldWidth;
    const rockMat = (color, rx, ry) => {
      const t = this.caveTex.clone();
      t.repeat.set(rx, ry);
      t.needsUpdate = true;
      return new THREE.MeshStandardMaterial({ map: t, color, roughness: 1 });
    };

    // Rückwand + Boden dahinter
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(W + 2400, 1500), rockMat(0x6a5444, (W + 2400) / 140, 1500 / 140));
    wall.position.set(W / 2, 250, -420);
    this.levelGroup.add(wall);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(W + 2400, 260).rotateX(-Math.PI / 2), rockMat(0x7a6450, (W + 2400) / 120, 3));
    floor.position.set(W / 2, 18, -300);
    floor.receiveShadow = true;
    this.levelGroup.add(floor);

    // Höhlenmalereien an der Rückwand (eine davon beim Malerei-Fakt)
    for (const [x, y, sd] of [[720, 200, 1], [1300, 230, 2], [2100, 190, 3], [-150, 210, 4], [2850, 300, 5]]) {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(300, 150),
        new THREE.MeshStandardMaterial({ map: makeCavePaintingTexture(sd), transparent: true, roughness: 1 }),
      );
      m.position.set(x, y, -418);
      this.levelGroup.add(m);
    }

    // Stalagmiten am Boden, Stalaktiten oben an der Rückwand
    const dripMat = new THREE.MeshStandardMaterial({ color: 0x8a7462, roughness: 1, flatShading: true });
    for (let i = 0; i < 40; i++) {
      const h = 30 + rnd() * 110;
      const m = new THREE.Mesh(new THREE.ConeGeometry(6 + h * 0.15, h, 7), dripMat);
      m.position.set(-400 + rnd() * (W + 800), 18 + h / 2, -200 - rnd() * 200);
      m.castShadow = true;
      this.levelGroup.add(m);
    }
    for (let i = 0; i < 40; i++) {
      const h = 40 + rnd() * 160;
      const m = new THREE.Mesh(new THREE.ConeGeometry(6 + h * 0.12, h, 7).rotateX(Math.PI), dripMat);
      m.position.set(-400 + rnd() * (W + 800), 860 - h / 2, -250 - rnd() * 160);
      this.levelGroup.add(m);
    }

    // Glühwürmchen an der Höhlendecke
    const n = 260;
    const gp = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      gp[i * 3] = -300 + rnd() * (W + 600);
      gp[i * 3 + 1] = 600 + rnd() * 260;
      gp[i * 3 + 2] = -400 + rnd() * 300;
    }
    const gg = new THREE.BufferGeometry();
    gg.setAttribute("position", new THREE.BufferAttribute(gp, 3));
    this.twinkle = new THREE.Points(
      gg,
      new THREE.PointsMaterial({ size: 3.4, map: this.dotTex, color: 0x9affd0, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
    );
    this.levelGroup.add(this.twinkle);

    // Lagerfeuer am Start (Fakt "Feuer machen")
    const fire = new THREE.Group();
    fire.position.set(120, wy(355), -70);
    const logMat = new THREE.MeshStandardMaterial({ color: 0x4a2a14, roughness: 1 });
    for (let i = 0; i < 4; i++) {
      const log = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 26, 6).rotateZ(Math.PI / 2), logMat);
      log.rotation.y = (i / 4) * Math.PI;
      log.position.y = 2.5;
      fire.add(log);
    }
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const st = new THREE.Mesh(new THREE.DodecahedronGeometry(3.5, 0), dripMat);
      st.position.set(Math.cos(a) * 15, 2, Math.sin(a) * 15);
      fire.add(st);
    }
    const flameMat = new THREE.MeshBasicMaterial({ color: 0xffa030, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
    const flame = new THREE.Mesh(new THREE.ConeGeometry(7, 22, 8), flameMat);
    flame.position.y = 13;
    fire.add(flame);
    const inner = new THREE.Mesh(new THREE.ConeGeometry(4, 14, 8), new THREE.MeshBasicMaterial({ color: 0xfff0a0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    inner.position.y = 9;
    fire.add(inner);
    const fireLight = new THREE.PointLight(0xff8a30, 3, 420, 1.2);
    fireLight.position.y = 24;
    fire.add(fireLight);
    this.levelGroup.add(fire);
    this.lanterns.push({ fire: flame, light: fireLight, ph: 0, baseColor: 0xff8a30, base: 3 });
    this.campfire = { x: 120, y: wy(355) + 20, z: -70 };

    // Mammutschädel (Fakt "Die Jagd")
    const bone = new THREE.MeshStandardMaterial({ color: 0xe8dcc0, roughness: 0.8 });
    const skull = new THREE.Group();
    skull.position.set(1250, wy(355), -120);
    const cranium = new THREE.Mesh(new THREE.SphereGeometry(20, 14, 10), bone);
    cranium.scale.set(1.2, 0.9, 0.9);
    cranium.position.y = 16;
    skull.add(cranium);
    for (const z of [-10, 10]) {
      const tusk = new THREE.Mesh(new THREE.TorusGeometry(26, 3, 8, 16, Math.PI * 0.8), bone);
      tusk.position.set(18, 12, z);
      tusk.rotation.z = -Math.PI * 0.85;
      skull.add(tusk);
      const eye = new THREE.Mesh(new THREE.SphereGeometry(4, 8, 6), new THREE.MeshBasicMaterial({ color: 0x1a120a }));
      eye.position.set(16, 22, z * 0.9);
      skull.add(eye);
    }
    this.levelGroup.add(skull);

    this.buildCastle(level);
    this.buildLadders(level.ladders || []);
    this.buildHazards(level.hazards || []);
    this.buildColorStones(level.colorStones || []);
  }

  // Burg: Rückwand mit Zinnen, Turm mit Fahne, Fackeln
  buildCastle(level) {
    const c = level.castle;
    if (!c) return;
    const t = this.stoneTex.clone();
    t.repeat.set(c.w / 40, 6);
    t.needsUpdate = true;
    const mat = new THREE.MeshStandardMaterial({ map: t, color: 0xb0a090, roughness: 0.95 });
    const roofY = 10;
    const courtY = 160;
    const h = wy(roofY) - wy(courtY);
    const wall = new THREE.Mesh(new THREE.BoxGeometry(c.w, h, 24), mat);
    wall.position.set(c.x + c.w / 2, wy(courtY) + h / 2, -60);
    wall.receiveShadow = true;
    this.levelGroup.add(wall);
    // Zinnen auf der Mauer
    for (let x = c.x + 8; x < c.x + c.w; x += 26) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(14, 14, 24), mat);
      m.position.set(x, wy(roofY) + 7, -60);
      this.levelGroup.add(m);
    }
    // Fenster
    const dark = new THREE.MeshBasicMaterial({ color: 0x0a0604 });
    for (let x = c.x + 60; x < c.x + c.w - 40; x += 90) {
      const win = new THREE.Mesh(new THREE.PlaneGeometry(16, 28), dark);
      win.position.set(x, wy(courtY) + h * 0.55, -47.8);
      this.levelGroup.add(win);
    }
    // Turm (links), oben die Turmplattform aus den Level-Daten
    const tower = level.platforms.find((p) => p.y < roofY && p.x >= c.x && p.x + p.w <= c.x + c.w && !p.ceiling);
    if (tower) {
      const th = wy(tower.y + tower.h) - wy(roofY);
      const tw = new THREE.Mesh(new THREE.BoxGeometry(tower.w, th, 40), mat);
      tw.position.set(tower.x + tower.w / 2, wy(roofY) + th / 2, -62);
      this.levelGroup.add(tw);
      for (let x = tower.x + 6; x < tower.x + tower.w; x += 22) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(12, 12, 12), mat);
        m.position.set(x, wy(tower.y) + 6, -44);
        this.levelGroup.add(m);
      }
      // Fahne: Mast + wehendes Tuch (nutzt die Fahnen-Animation nicht, eigene Welle)
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(1, 1.2, 60, 6), new THREE.MeshStandardMaterial({ color: 0x5a3a1a }));
      const px = tower.x + tower.w - 12;
      pole.position.set(px, wy(tower.y) + 30, -50);
      this.levelGroup.add(pole);
      const clothGeo = new THREE.PlaneGeometry(30, 18, 10, 4).translate(15, 0, 0);
      const cloth = new THREE.Mesh(clothGeo, new THREE.MeshStandardMaterial({ color: 0xc03020, side: THREE.DoubleSide, roughness: 0.8 }));
      cloth.position.set(px, wy(tower.y) + 50, -50);
      this.levelGroup.add(cloth);
      this.castleFlag = { geo: clothGeo, base: Float32Array.from(clothGeo.attributes.position.array) };
    }
    // Fackeln an der Mauer
    for (const x of [c.x + 20, c.x + c.w - 20]) {
      const g = new THREE.Group();
      g.position.set(x, wy(courtY) + 50, -46);
      const stick = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.6, 14, 6), new THREE.MeshStandardMaterial({ color: 0x4a2a14 }));
      g.add(stick);
      const f = new THREE.Mesh(new THREE.ConeGeometry(3.5, 10, 7), new THREE.MeshBasicMaterial({ color: 0xffa030 }));
      f.position.y = 11;
      g.add(f);
      const l = new THREE.PointLight(0xff9040, 1.6, 220, 1.4);
      l.position.y = 14;
      g.add(l);
      this.levelGroup.add(g);
      this.lanterns.push({ fire: f, light: l, ph: x, baseColor: 0xff9040, base: 1.6 });
    }
  }

  // Leitern aus zwei Ästen, Sprossen mit Lianen festgebunden
  buildLadders(ladders) {
    const wood = new THREE.MeshStandardMaterial({ color: 0x7a5028, roughness: 1 });
    const liana = new THREE.MeshStandardMaterial({ color: 0x4a7a2a, roughness: 1 });
    for (const l of ladders) {
      const top = wy(l.y);
      const bot = wy(l.y + l.h);
      for (const x of [l.x, l.x + l.w]) {
        const rail = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.9, top - bot + 8, 6), wood);
        rail.position.set(x, (top + bot) / 2 + 4, -8);
        rail.castShadow = true;
        this.levelGroup.add(rail);
      }
      for (let y = bot + 8; y < top; y += 14) {
        const rung = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, l.w + 4, 5).rotateZ(Math.PI / 2), wood);
        rung.position.set(l.x + l.w / 2, y, -8);
        this.levelGroup.add(rung);
        for (const x of [l.x, l.x + l.w]) {
          const knot = new THREE.Mesh(new THREE.TorusGeometry(2.2, 0.6, 4, 8), liana);
          knot.position.set(x, y, -8);
          knot.rotation.y = Math.PI / 2;
          this.levelGroup.add(knot);
        }
      }
    }
  }

  // Feststehende Steinzacken an der Decke
  buildHazards(hazards) {
    const mat = new THREE.MeshStandardMaterial({ color: 0x9a8070, roughness: 0.9, flatShading: true });
    for (const h of hazards) {
      const n = Math.max(2, Math.round(h.w / 14));
      for (let i = 0; i < n; i++) {
        const x = h.x + (i + 0.5) * (h.w / n);
        const len = h.h * (0.75 + ((i * 37) % 10) / 40);
        const cone = new THREE.Mesh(new THREE.ConeGeometry(h.w / n / 2 + 1, len, 6), mat);
        if (h.dir === "down") {
          cone.rotation.x = Math.PI;
          cone.position.set(x, wy(h.y) - len / 2, 0);
        } else {
          cone.position.set(x, wy(h.y) + len / 2, 0);
        }
        cone.castShadow = true;
        this.levelGroup.add(cone);
      }
    }
  }

  // Farbsteine: bemalte Kiesel mit einem Handabdruck-Leuchten in ihrer Farbe
  buildColorStones(stones) {
    const COL = { blau: 0x78a5ff, gelb: 0xffd66e, rot: 0xff7c6a };
    this.colorStoneViews = [];
    for (const st of stones) {
      const col = COL[st.color] || 0xffffff;
      const g = new THREE.Group();
      g.position.set(st.x, wy(st.y), 0);
      const pebble = new THREE.Mesh(
        new THREE.DodecahedronGeometry(8, 1),
        new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.35, roughness: 0.6, flatShading: true }),
      );
      pebble.scale.set(1.2, 0.8, 1);
      g.add(pebble);
      const halo = makeSunSprite("rgba(255,255,255,0.6)", "rgba(255,255,255,0.2)", "rgba(255,255,255,0.05)");
      halo.material.color.setHex(col);
      halo.scale.set(46, 46, 1);
      g.add(halo);
      this.levelGroup.add(g);
      this.colorStoneViews.push({ g, pebble, halo, ph: st.x * 0.01 });
    }
  }

  updateColorStones(now) {
    for (const v of this.colorStoneViews || []) {
      v.pebble.rotation.y = now / 1400 + v.ph;
      v.g.position.y += Math.sin(now / 500 + v.ph) * 0.05;
      const k = 0.8 + Math.sin(now / 400 + v.ph) * 0.2;
      v.halo.scale.set(46 * k, 46 * k, 1);
    }
  }

  // Kiste mit den Klebeschuhen: Deckel klappt beim Einsammeln auf,
  // die Schuhe steigen leuchtend heraus und verschwinden
  updateItems(items) {
    if (!this.itemViews) this.itemViews = new Map();
    for (const it of items || []) {
      let v = this.itemViews.get(it);
      if (!v) {
        const wood = new THREE.MeshStandardMaterial({ color: 0x7a5028, roughness: 1 });
        const g = new THREE.Group();
        const base = this.level.platforms.find((p) => !p.ceiling && it.x >= p.x && it.x <= p.x + p.w && p.y >= it.y - 4 && p.y - it.y < 60);
        g.position.set(it.x, base ? wy(base.y) : wy(it.y + 14), -6);
        const box = new THREE.Mesh(new THREE.BoxGeometry(30, 18, 20), wood);
        box.position.y = 9;
        box.castShadow = true;
        g.add(box);
        const lid = new THREE.Group();
        lid.position.set(0, 18, -10);
        const lidBox = new THREE.Mesh(new THREE.BoxGeometry(32, 5, 22), wood);
        lidBox.position.set(0, 2.5, 10);
        lid.add(lidBox);
        g.add(lid);
        const glue = new THREE.MeshStandardMaterial({ color: 0x6aff5a, emissive: 0x2a8a20, roughness: 0.4, transparent: true });
        const shoes = new THREE.Group();
        for (const x of [-5, 5]) {
          const sh = new THREE.Mesh(new THREE.BoxGeometry(7, 3.5, 5), glue);
          sh.position.x = x;
          shoes.add(sh);
        }
        shoes.position.y = 14;
        g.add(shoes);
        const label = makeTextSprite("?", 12);
        label.position.y = 34;
        g.add(label);
        this.levelGroup.add(g);
        v = { g, lid, shoes, glue, label, open: 0 };
        this.itemViews.set(it, v);
      }
      v.open = lerp(v.open, it.taken ? 1 : 0, 0.08);
      v.lid.rotation.x = -1.9 * v.open;
      v.label.visible = !it.taken;
      v.shoes.position.y = 14 + v.open * 30;
      v.shoes.rotation.y += 0.05;
      v.glue.opacity = 1 - Math.max(0, v.open - 0.6) / 0.4;
      v.shoes.visible = v.glue.opacity > 0.02;
    }
  }

  // Pfeile: Schaft in Flugrichtung, Steinspitze, Federn
  updateArrows(arrows) {
    if (!this.arrowViews) this.arrowViews = new Map();
    const seen = new Set();
    for (const a of arrows || []) {
      let v = this.arrowViews.get(a);
      if (!v) {
        const g = new THREE.Group();
        const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 24, 5).rotateZ(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xa07040 }));
        g.add(shaft);
        const tip = new THREE.Mesh(new THREE.ConeGeometry(1.8, 5, 5).rotateZ(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x5a5a5a, flatShading: true }));
        tip.position.x = 14;
        g.add(tip);
        for (const r of [0, Math.PI / 2]) {
          const fe = new THREE.Mesh(new THREE.PlaneGeometry(6, 3), new THREE.MeshStandardMaterial({ color: 0xe0e0d0, side: THREE.DoubleSide }));
          fe.position.x = -11;
          fe.rotation.x = r;
          g.add(fe);
        }
        this.levelGroup.add(g);
        v = { g };
        this.arrowViews.set(a, v);
      }
      seen.add(a);
      v.g.position.set(a.x, wy(a.y), 0);
      v.g.rotation.z = Math.atan2(-a.vy, a.vx);
    }
    for (const [a, v] of this.arrowViews) {
      if (seen.has(a)) continue;
      this.levelGroup.remove(v.g);
      this.arrowViews.delete(a);
    }
  }

  // Zahlenland: Sanddünen unten, schwebende Ziffern und Rechenzeichen
  // (unten aus Sandstein, oben aus Eis), ein Zahlenstrahl 0–10, der dem
  // Aufstieg folgt, Schnee und Sterne nur in der Höhe
  buildNumberland(level) {
    const rnd = seeded(level.id * 7919 + 17);
    const W = level.worldWidth;

    // Sandboden weit unten
    const sandMap = this.sandTex.clone();
    sandMap.repeat.set(50, 20);
    sandMap.needsUpdate = true;
    const geo = new THREE.PlaneGeometry(W + 4000, 2400, 160, 60).rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      pos.setY(i, Math.abs(Math.sin(x * 0.004 + z * 0.003)) * 40 + Math.max(0, -z - 200) * 0.05);
    }
    geo.computeVertexNormals();
    const floor = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: sandMap, color: 0xe0b080, roughness: 1 }));
    floor.position.set(W / 2, -140, -900);
    floor.receiveShadow = true;
    this.levelGroup.add(floor);

    // Schwebende Ziffern und Zeichen
    const sandMat = new THREE.MeshStandardMaterial({ color: 0xe0b078, roughness: 0.8 });
    const iceMat = new THREE.MeshStandardMaterial({ color: 0xbfe6ff, emissive: 0x1a4a6a, roughness: 0.15, transparent: true, opacity: 0.85, envMap: this.envMap });
    const bar = (w, h, mat) => new THREE.Mesh(new THREE.CapsuleGeometry(h / 2, w - h, 4, 8).rotateZ(Math.PI / 2), mat);
    const symbol = (kind, mat) => {
      const g = new THREE.Group();
      if (kind === "+" || kind === "×") {
        g.add(bar(24, 5, mat));
        const v = bar(24, 5, mat);
        v.rotation.z = Math.PI / 2;
        g.add(v);
        if (kind === "×") g.rotation.z = Math.PI / 4;
      } else if (kind === "−") {
        g.add(bar(24, 5, mat));
      } else if (kind === "=") {
        const a = bar(24, 5, mat);
        a.position.y = 5;
        const b = bar(24, 5, mat);
        b.position.y = -5;
        g.add(a, b);
      }
      return g;
    };
    for (let i = 0; i < 46; i++) {
      const y = -40 + rnd() * 760;
      const mat = y > 260 ? iceMat : sandMat;
      let obj;
      const r = rnd();
      if (r < 0.65) {
        const d = makeSegmentDigit(mat, 14, 4);
        d.set(Math.floor(rnd() * 10));
        obj = new THREE.Group();
        d.group.position.y = -14;
        obj.add(d.group);
      } else {
        obj = symbol(["+", "−", "×", "="][Math.floor(rnd() * 4)], mat);
      }
      obj.scale.setScalar(1.5 + rnd() * 2.5);
      obj.position.set(-500 + rnd() * (W + 1000), y, -260 - rnd() * 900);
      obj.rotation.y = (rnd() - 0.5) * 0.8;
      obj.userData = { baseY: y, rx: 0, ry: (rnd() - 0.5) * 0.006, ph: rnd() * 6 };
      this.levelGroup.add(obj);
      this.floaters.push(obj);
    }

    // Zahlenstrahl 0–10: läuft von Start (unten links) bis zum Ziel (oben rechts)
    const g = this.level.goal;
    const p0 = new THREE.Vector3(0, wy(370) + 40, -180);
    const p1 = new THREE.Vector3(g.x + g.w / 2, wy(g.y) + 60, -180);
    const dir = p1.clone().sub(p0);
    const len = dir.length();
    const ang = Math.atan2(dir.y, dir.x);
    const beamMat = new THREE.MeshStandardMaterial({ color: 0xfff4e0, emissive: 0x6a5a40, roughness: 0.6 });
    const beam = new THREE.Mesh(new THREE.BoxGeometry(len, 3, 3), beamMat);
    beam.position.copy(p0.clone().add(dir.clone().multiplyScalar(0.5)));
    beam.rotation.z = ang;
    this.levelGroup.add(beam);
    for (let n = 0; n <= 10; n++) {
      const pt = p0.clone().add(dir.clone().multiplyScalar(n / 10));
      const tick = new THREE.Mesh(new THREE.BoxGeometry(2, n % 5 === 0 ? 18 : 11, 2), beamMat);
      tick.position.copy(pt);
      tick.rotation.z = ang;
      this.levelGroup.add(tick);
      const lab = makeTextSprite(String(n), n === 10 ? 22 : 16);
      lab.position.set(pt.x - Math.sin(ang) * 22, pt.y + Math.cos(ang) * 22, pt.z);
      this.levelGroup.add(lab);
    }

    // Sterne (nur oben sichtbar, über updateSky eingeblendet)
    const n = 320;
    const sp = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      sp[i * 3] = -1200 + rnd() * (W + 2400);
      sp[i * 3 + 1] = 300 + rnd() * 1400;
      sp[i * 3 + 2] = -1700 - rnd() * 300;
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute("position", new THREE.BufferAttribute(sp, 3));
    this.stars = new THREE.Points(
      sg,
      new THREE.PointsMaterial({ size: 3, sizeAttenuation: false, map: this.dotTex, color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, fog: false }),
    );
    this.levelGroup.add(this.stars);

    // Schnee nur in der oberen (eisigen) Hälfte
    const sn = 300;
    const spos = new Float32Array(sn * 3);
    const speed = new Float32Array(sn);
    for (let i = 0; i < sn; i++) {
      spos[i * 3] = -300 + rnd() * (W + 600);
      spos[i * 3 + 1] = 260 + rnd() * 600;
      spos[i * 3 + 2] = -600 + rnd() * 760;
      speed[i] = 0.25 + rnd() * 0.5;
    }
    const sgeo = new THREE.BufferGeometry();
    sgeo.setAttribute("position", new THREE.BufferAttribute(spos, 3));
    const points = new THREE.Points(
      sgeo,
      new THREE.PointsMaterial({ size: 3, map: this.dotTex, color: 0xe8f6ff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
    );
    this.levelGroup.add(points);
    this.snow = { points, speed, minY: 260, maxY: 860 };
  }

  // Skatepark: Betonplatz, Graffiti-Wände, Maschendrahtzaun, Laternen,
  // Deko-Rampen und eine Skyline mit erleuchteten Fenstern
  buildSkatepark(level) {
    const rnd = seeded(level.id * 7919 + 17);
    const W = level.worldWidth;

    // Platz hinter der Spielebene (die Böden reichen nur bis z ≈ −180)
    const plazaTex = this.concreteTex.clone();
    plazaTex.repeat.set((W + 3000) / 120, 1200 / 120);
    plazaTex.needsUpdate = true;
    const plaza = new THREE.Mesh(
      new THREE.PlaneGeometry(W + 3000, 1200).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ map: plazaTex, color: 0x8a8a94, roughness: 0.9 }),
    );
    plaza.position.set(W / 2, 29.5, -780);
    plaza.receiveShadow = true;
    this.levelGroup.add(plaza);

    // Graffiti-Wände
    const tags = [["SKATE", "FLOW"], ["½mv²", "OLLIE"], ["GRIND", "v=s/t"], ["KICK", "FLIP"]];
    for (let x = -100, i = 0; x < W + 200; x += 260 + rnd() * 60, i++) {
      const tex = makeGraffitiTexture(100 + i, tags[i % tags.length]);
      const wall = new THREE.Mesh(
        new THREE.BoxGeometry(220, 55, 10),
        [
          new THREE.MeshStandardMaterial({ color: 0x6a6a72 }),
          new THREE.MeshStandardMaterial({ color: 0x6a6a72 }),
          new THREE.MeshStandardMaterial({ color: 0x8a8a92 }),
          new THREE.MeshStandardMaterial({ color: 0x6a6a72 }),
          new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 }),
          new THREE.MeshStandardMaterial({ color: 0x6a6a72 }),
        ],
      );
      wall.position.set(x, 30 + 27.5, -240);
      wall.castShadow = true;
      wall.receiveShadow = true;
      this.levelGroup.add(wall);
    }

    // Maschendrahtzaun mit Pfosten
    const fenceTex = makeFenceTexture();
    fenceTex.repeat.set((W + 1600) / 14, 90 / 14);
    const fence = new THREE.Mesh(
      new THREE.PlaneGeometry(W + 1600, 90),
      new THREE.MeshBasicMaterial({ map: fenceTex, transparent: true, alphaTest: 0.3, side: THREE.DoubleSide, color: 0xb0b0c0 }),
    );
    fence.position.set(W / 2, 75, -330);
    this.levelGroup.add(fence);
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x5a5a64, metalness: 0.6, roughness: 0.4 });
    for (let x = -800; x < W + 800; x += 120) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 92, 6), poleMat);
      pole.position.set(x, 76, -330);
      this.levelGroup.add(pole);
    }

    // Deko-Rampen hinter der Wand (Viertelröhren und Funbox)
    const rampMat = new THREE.MeshStandardMaterial({ color: 0xb8b8c4, map: this.concreteTex, roughness: 0.6 });
    for (let x = 100; x < W; x += 420 + rnd() * 200) {
      const q = new THREE.Shape();
      const R = 50 + rnd() * 30;
      q.moveTo(0, 0);
      q.lineTo(R, 0);
      q.lineTo(R, R + 6);
      q.lineTo(R - 4, R + 6);
      q.absarc(0, R, R - 4, 0, -Math.PI / 2, true);
      q.lineTo(0, 0);
      const geo = new THREE.ExtrudeGeometry(q, { depth: 80, bevelEnabled: false, curveSegments: 12 });
      const m = new THREE.Mesh(geo, rampMat);
      const flip = rnd() < 0.5;
      m.scale.x = flip ? -1 : 1;
      m.position.set(x, 30, -300 - 40);
      this.levelGroup.add(m);
    }

    // Straßenlaternen (einige mit Licht)
    const lampMat = new THREE.MeshStandardMaterial({ color: 0x2a2a30, metalness: 0.5, roughness: 0.5 });
    let lit = 0;
    for (let x = 150; x < W + 100; x += 320) {
      const g = new THREE.Group();
      g.position.set(x, 30, -170);
      const post = new THREE.Mesh(new THREE.CylinderGeometry(2, 2.5, 150, 8), lampMat);
      post.position.y = 75;
      g.add(post);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(3, 3, 30), lampMat);
      arm.position.set(0, 148, 15);
      g.add(arm);
      const fire = new THREE.Mesh(new THREE.BoxGeometry(10, 3, 14), new THREE.MeshBasicMaterial({ color: 0xffe0b0 }));
      fire.position.set(0, 146, 26);
      g.add(fire);
      let light = null;
      if (lit < 6) {
        light = new THREE.PointLight(0xffd0a0, 2.2, 320, 1.2);
        light.position.set(0, 140, 26);
        g.add(light);
        lit++;
      }
      this.levelGroup.add(g);
      this.lanterns.push({ fire, light, ph: rnd() * 10 });
    }

    // Skyline: Hochhäuser mit Fenstern, nach hinten gestaffelt
    const winTex = makeWindowsTexture();
    for (let i = 0; i < 40; i++) {
      const w = 80 + rnd() * 140;
      const h = 200 + rnd() * 700;
      const d = 80 + rnd() * 100;
      const t = winTex.clone();
      t.repeat.set(w / 128, h / 128);
      t.offset.set(rnd(), rnd());
      t.needsUpdate = true;
      const b = new THREE.Mesh(
        new THREE.BoxGeometry(w, h, d),
        new THREE.MeshStandardMaterial({ color: 0x140f22, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.45, roughness: 0.8, fog: false }),
      );
      b.position.set(-1500 + rnd() * (W + 3000), h / 2 - 60, -1300 - rnd() * 1200);
      this.levelGroup.add(b);
    }

    // Ein paar Pylonen am Wandrand
    const coneMat = new THREE.MeshStandardMaterial({ color: 0xff6a20, roughness: 0.6 });
    for (let i = 0; i < 6; i++) {
      const x = rnd() * W;
      const c = new THREE.Mesh(new THREE.ConeGeometry(5, 16, 12), coneMat);
      c.position.set(x, 38, -200 - rnd() * 20);
      c.castShadow = true;
      this.levelGroup.add(c);
    }
  }

  // Wüste: Dünenfeld (Höhenfunktion), tiefe Sonne, persische Stadt am
  // Horizont, Oase mit Palmen, Karawane auf einer fernen Düne, Flugsand
  buildDesert(level) {
    const rnd = seeded(level.id * 7919 + 17);
    const W = level.worldWidth;

    const sun = makeSunSprite("rgba(255,250,220,1)", "rgba(255,200,120,0.75)", "rgba(255,140,80,0.15)");
    sun.scale.set(900, 900, 1);
    sun.position.set(W * 0.55, 330, -3600);
    this.levelGroup.add(sun);

    // Dünen: scharfe Kämme (|sin|), nah tief unten, nach hinten ansteigend
    const height = (x, z) => {
      const d = -z;
      let h = -150 + Math.max(0, d - 250) * 0.12;
      h += Math.pow(Math.abs(Math.sin(x * 0.0035 + z * 0.0021)), 1.6) * (40 + d * 0.06);
      h += Math.sin(x * 0.011 - z * 0.004) * 8;
      return h;
    };
    const geo = new THREE.PlaneGeometry(W + 5000, 3400, 240, 120).rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      pos.setY(i, height(pos.getX(i) + W / 2, pos.getZ(i) - 1500));
    }
    geo.computeVertexNormals();
    const sandMap = this.sandTex.clone();
    sandMap.repeat.set(60, 40);
    sandMap.needsUpdate = true;
    const dunes = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: sandMap, color: 0xf0b070, roughness: 1 }));
    dunes.position.set(W / 2, 0, -1500);
    dunes.receiveShadow = true;
    this.levelGroup.add(dunes);

    // Persische Stadt am Horizont
    const tileMat = new THREE.MeshStandardMaterial({ color: 0x2aa0b0, roughness: 0.35, metalness: 0.2, emissive: 0x062a30 });
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0xd8a878, roughness: 0.9 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xe0b040, metalness: 0.8, roughness: 0.3 });
    const city = (x, z, s) => {
      const g = new THREE.Group();
      g.position.set(x, height(x, z) - 10, z);
      g.scale.setScalar(s);
      const hall = new THREE.Mesh(new THREE.BoxGeometry(120, 60, 80), stoneMat);
      hall.position.y = 30;
      g.add(hall);
      const drum = new THREE.Mesh(new THREE.CylinderGeometry(34, 34, 22, 20), stoneMat);
      drum.position.y = 71;
      g.add(drum);
      const dome = new THREE.Mesh(new THREE.SphereGeometry(36, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2), tileMat);
      dome.scale.y = 1.35;
      dome.position.y = 82;
      g.add(dome);
      const fin = new THREE.Mesh(new THREE.ConeGeometry(3, 18, 8), goldMat);
      fin.position.y = 138;
      g.add(fin);
      // Eingangsportal (Iwan) mit dunklem Bogen
      const iwan = new THREE.Mesh(new THREE.BoxGeometry(50, 80, 10), tileMat);
      iwan.position.set(0, 40, 42);
      g.add(iwan);
      const arch = new THREE.Mesh(new THREE.PlaneGeometry(26, 50), new THREE.MeshBasicMaterial({ color: 0x1a1020 }));
      arch.position.set(0, 30, 47.2);
      g.add(arch);
      for (const sx of [-1, 1]) {
        const tower = new THREE.Mesh(new THREE.CylinderGeometry(5, 6, 150, 12), stoneMat);
        tower.position.set(sx * 72, 75, 20);
        g.add(tower);
        const balcony = new THREE.Mesh(new THREE.CylinderGeometry(9, 7, 6, 12), tileMat);
        balcony.position.set(sx * 72, 125, 20);
        g.add(balcony);
        const cap = new THREE.Mesh(new THREE.SphereGeometry(6, 12, 8), tileMat);
        cap.scale.y = 1.5;
        cap.position.set(sx * 72, 152, 20);
        g.add(cap);
      }
      this.levelGroup.add(g);
    };
    city(W * 0.35, -1900, 2.2);
    city(W * 0.8, -2300, 2.6);
    city(-200, -2100, 2);
    city(W + 500, -1700, 1.6);

    // Palmen (gebogener Stamm aus Segmenten, Wedel als geneigte Blätter)
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x7a5432, roughness: 1 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x3a7a30, roughness: 0.8, side: THREE.DoubleSide, emissive: 0x0a1a06 });
    const leafGeo = new THREE.PlaneGeometry(34, 7).translate(17, 0, 0);
    const palm = (x, y, z, s, lean) => {
      const g = new THREE.Group();
      g.position.set(x, y, z);
      g.scale.setScalar(s);
      let px = 0;
      let py = 0;
      for (let i = 0; i < 8; i++) {
        const seg = new THREE.Mesh(new THREE.CylinderGeometry(2.4 - i * 0.12, 2.8 - i * 0.12, 9, 7), trunkMat);
        px += lean * i * 0.5;
        seg.position.set(px, py + 4.5, 0);
        seg.rotation.z = -lean * 0.12 * i;
        seg.castShadow = true;
        g.add(seg);
        py += 8.6;
      }
      for (let i = 0; i < 8; i++) {
        const leaf = new THREE.Mesh(leafGeo, leafMat);
        leaf.position.set(px, py, 0);
        leaf.rotation.set(0, (i / 8) * Math.PI * 2, -0.45 - rnd() * 0.3);
        leaf.castShadow = true;
        g.add(leaf);
      }
      this.levelGroup.add(g);
    };

    // Oase hinter dem Abschnitt mit dem Oasen-Fakt
    // steht auf einem eigenen Sandplateau in Spielhöhe, sonst läge sie
    // tief unten im Dünental und wäre nicht zu sehen
    const ox = 930;
    const oz = -330;
    const oy = 16;
    const mesaMap = this.sandTex.clone();
    mesaMap.repeat.set(8, 3);
    mesaMap.needsUpdate = true;
    const mesa = new THREE.Mesh(
      new THREE.CylinderGeometry(190, 260, 240, 40),
      new THREE.MeshStandardMaterial({ map: mesaMap, color: 0xe8a868, roughness: 1 }),
    );
    mesa.scale.z = 0.55;
    mesa.position.set(ox, oy + 10 - 120, oz);
    mesa.receiveShadow = true;
    this.levelGroup.add(mesa);
    this.oasisWater = new THREE.Mesh(
      new THREE.CircleGeometry(120, 48).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0x2a8aa0, roughness: 0.08, metalness: 0.3, envMap: this.envMap, envMapIntensity: 1.2, transparent: true, opacity: 0.9 }),
    );
    this.oasisWater.scale.z = 0.5;
    this.oasisWater.position.set(ox, oy + 12, oz);
    this.levelGroup.add(this.oasisWater);
    const grass = new THREE.Mesh(
      new THREE.CircleGeometry(150, 40).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0x6a8a3a, roughness: 1 }),
    );
    grass.scale.z = 0.55;
    grass.position.set(ox, oy + 10, oz);
    this.levelGroup.add(grass);
    for (const [dx, dz, s, l] of [[-120, 10, 1.4, 1], [-80, -50, 1.2, -1], [100, -30, 1.5, -1], [130, 30, 1.1, 1], [40, -70, 1.3, 1]]) {
      palm(ox + dx, oy + 8, oz + dz, s, l * 0.6);
    }
    for (const [x, z, s, l] of [[60, -150, 1, 1], [520, -180, 1.2, -1], [1250, -170, 1, 1], [1700, -160, 1.3, -1]]) {
      palm(x, this.groundTopAt(x) ?? height(x, z), z, s, l * 0.5);
    }

    // Karawane: vier Kamele auf einer fernen Düne
    const camelMat = new THREE.MeshStandardMaterial({ color: 0xa87a4a, roughness: 1 });
    const camels = [];
    for (let i = 0; i < 4; i++) {
      const c = new THREE.Group();
      const body = new THREE.Mesh(new THREE.SphereGeometry(10, 12, 8), camelMat);
      body.scale.set(1.6, 0.9, 0.8);
      body.position.y = 24;
      c.add(body);
      const hump = new THREE.Mesh(new THREE.SphereGeometry(7, 10, 8), camelMat);
      hump.position.set(-2, 32, 0);
      c.add(hump);
      const neck = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 3, 16, 6), camelMat);
      neck.position.set(16, 30, 0);
      neck.rotation.z = -0.6;
      c.add(neck);
      const head = new THREE.Mesh(new THREE.BoxGeometry(9, 4.5, 4.5), camelMat);
      head.position.set(22, 37, 0);
      c.add(head);
      const legs = [];
      for (const lx of [-10, 10]) {
        for (const lz of [-4, 4]) {
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.2, 20, 5).translate(0, -10, 0), camelMat);
          leg.position.set(lx, 20, lz);
          c.add(leg);
          legs.push(leg);
        }
      }
      c.userData = { legs, off: i * 70 };
      c.scale.setScalar(1.6);
      this.levelGroup.add(c);
      camels.push(c);
    }
    this.caravan = { camels, x: -300, z: -900, height };

    // Flugsand, vom Wind nach rechts getragen (Animation wie Schrottplatz-Staub)
    const n = 320;
    const dp = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      dp[i * 3] = -300 + rnd() * (W + 600);
      dp[i * 3 + 1] = -60 + rnd() * 420;
      dp[i * 3 + 2] = -500 + rnd() * 640;
    }
    const dg = new THREE.BufferGeometry();
    dg.setAttribute("position", new THREE.BufferAttribute(dp, 3));
    this.windDust = new THREE.Points(
      dg,
      new THREE.PointsMaterial({ size: 2.4, map: this.dotTex, color: 0xffd8a0, transparent: true, opacity: 0.7, depthWrite: false }),
    );
    this.levelGroup.add(this.windDust);
  }

  // Uhrturm von innen: Rückwand aus Messingplatten, Zahnradketten, die
  // richtig übersetzt laufen (kleines Rad = schneller), Pendel mit echter
  // Schwingungsdauer, Zifferblatt mit laufenden Zeigern, Dampfrohre, Glühbirnen
  buildClockwork(level) {
    const rnd = seeded(level.id * 7919 + 17);
    const W = level.worldWidth;
    const M = this.clockMats();

    // Rückwand
    const wallTex = this.brassTex.clone();
    wallTex.repeat.set((W + 3000) / 160, 1400 / 160);
    wallTex.needsUpdate = true;
    const wall = new THREE.Mesh(
      new THREE.PlaneGeometry(W + 3000, 1400),
      new THREE.MeshStandardMaterial({ map: wallTex, color: 0x5a4028, metalness: 0.4, roughness: 0.7 }),
    );
    wall.position.set(W / 2, 200, -700);
    this.levelGroup.add(wall);

    // Zahnradketten: Achsabstand = r1 + r2, Drehzahl ∝ 1 / r, Richtung wechselt
    const chain = (z, yMin, yMax, rMin, rMax, mat, speed) => {
      let x = -500;
      let y = yMin + rnd() * (yMax - yMin);
      let r = rMin + rnd() * (rMax - rMin);
      let w = speed;
      let rot = 0;
      while (x < W + 500) {
        const teeth = Math.max(8, Math.round((2 * Math.PI * r) / 14));
        const gear = new THREE.Mesh(makeGearGeometry(r, teeth, 10), mat);
        gear.position.set(x, y, z);
        gear.rotation.z = rot;
        this.levelGroup.add(gear);
        const hub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.16, r * 0.16, 16, 12).rotateX(Math.PI / 2), M.iron);
        hub.position.copy(gear.position);
        this.levelGroup.add(hub);
        this.gears.push({ m: gear, w: w / r });
        // nächstes Rad
        const r2 = rMin + rnd() * (rMax - rMin);
        let a = (rnd() - 0.5) * 1.4;
        const ny = y + Math.sin(a) * (r + r2);
        if (ny < yMin || ny > yMax) a = -a;
        x += Math.cos(a) * (r + r2);
        y += Math.sin(a) * (r + r2);
        rot = rnd() * Math.PI;
        r = r2;
        w = -w; // Gegenrad dreht andersherum
      }
    };
    chain(-260, 430, 620, 30, 80, M.brass, 0.5); // über der Spielebene, verdeckt nichts
    chain(-520, -50, 620, 70, 190, M.darkBrass, 0.4);

    // Zifferblatt hinter dem "Eis"-Abschnitt
    const face = new THREE.Group();
    face.position.set(1850, 330, -200); // vor der oberen Zahnradkette
    const dial = new THREE.Mesh(
      new THREE.CircleGeometry(220, 64),
      new THREE.MeshStandardMaterial({ map: makeClockFaceTexture(), roughness: 0.8, emissive: 0xffe0a0, emissiveIntensity: 0.18 }),
    );
    face.add(dial);
    const bezel = new THREE.Mesh(new THREE.TorusGeometry(222, 10, 10, 64), M.brass);
    face.add(bezel);
    const hand = (len, wid, z) => {
      const h = new THREE.Mesh(new THREE.BoxGeometry(wid, len, 3).translate(0, len / 2 - 14, 0), M.iron);
      h.position.z = z;
      face.add(h);
      return h;
    };
    const hourHand = hand(130, 12, 4);
    const minuteHand = hand(190, 7, 8);
    const capM = new THREE.Mesh(new THREE.CylinderGeometry(10, 10, 6, 16).rotateX(Math.PI / 2), M.brass);
    capM.position.z = 11;
    face.add(capM);
    this.levelGroup.add(face);
    this.clockHands = { hourHand, minuteHand };

    // Pendel in der Pendel-Halle: Dauer T = 2π·√(L/g) (in Spiel-Einheiten)
    const pivot = new THREE.Group();
    const L = 420;
    pivot.position.set(1365, 640, -150);
    const rod = new THREE.Mesh(new THREE.BoxGeometry(4, L, 4).translate(0, -L / 2, 0), M.brass);
    pivot.add(rod);
    const bob = new THREE.Mesh(new THREE.CylinderGeometry(34, 34, 8, 40).rotateX(Math.PI / 2), M.brass);
    bob.position.y = -L;
    bob.castShadow = true;
    pivot.add(bob);
    const bobRing = new THREE.Mesh(new THREE.TorusGeometry(34, 2.5, 8, 40), M.darkBrass);
    bobRing.position.y = -L;
    pivot.add(bobRing);
    this.levelGroup.add(pivot);
    const mount = new THREE.Mesh(new THREE.BoxGeometry(60, 14, 20), M.iron);
    mount.position.set(1365, 646, -150);
    this.levelGroup.add(mount);
    // g = 0.5 px/Bild² wie in physics.js → T ≈ 3 s
    this.pendulum = { pivot, amp: 0.38, period: (2 * Math.PI * Math.sqrt(L / 0.5)) / 60 };

    // Dampfrohre an der Rückwand mit Ventilen, die ab und zu zischen
    for (const [y, z] of [[400, -120], [470, -190]]) {
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(7, 7, W + 1200, 14).rotateZ(Math.PI / 2), M.copper);
      pipe.position.set(W / 2, y, z);
      this.levelGroup.add(pipe);
      for (let x = -200; x < W + 400; x += 160) {
        const flange = new THREE.Mesh(new THREE.CylinderGeometry(9.5, 9.5, 4, 14).rotateZ(Math.PI / 2), M.darkBrass);
        flange.position.set(x, y, z);
        this.levelGroup.add(flange);
      }
    }
    for (let x = 150; x < W; x += 260 + rnd() * 180) {
      const ground = this.groundTopAt(x);
      const foot = ground ?? -200;
      const h = 400 - foot;
      const down = new THREE.Mesh(new THREE.CylinderGeometry(5, 5, h, 12), M.copper);
      down.position.set(x, foot + h / 2, -120);
      this.levelGroup.add(down);
      const valve = new THREE.Mesh(new THREE.TorusGeometry(7, 1.5, 6, 16), M.iron);
      valve.position.set(x, foot + 60, -110);
      this.levelGroup.add(valve);
      this.steamVents.push({ x, y: 400, z: -112, t: Math.floor(rnd() * 200), every: 160 + Math.floor(rnd() * 140) });
    }

    // Glühbirnen an Ketten (einige mit Licht)
    let lit = 0;
    for (let x = 80; x < W; x += 230 + rnd() * 80) {
      const g = new THREE.Group();
      const y = 330 + rnd() * 70;
      g.position.set(x, y, -40 - rnd() * 40);
      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 300, 4), M.iron);
      cord.position.y = 150;
      g.add(cord);
      const sock = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, 5, 10), M.brass);
      sock.position.y = -1;
      g.add(sock);
      const fire = new THREE.Mesh(new THREE.SphereGeometry(4.2, 12, 10), M.bulb);
      fire.position.y = -7;
      fire.scale.y = 1.3;
      g.add(fire);
      let light = null;
      if (lit < 6) {
        light = new THREE.PointLight(0xffb060, 1.6, 260, 1.3);
        light.position.y = -8;
        g.add(light);
        lit++;
      }
      this.levelGroup.add(g);
      this.lanterns.push({ fire, light, ph: rnd() * 10 });
    }

    // Schwebende Staubkörnchen im Lampenlicht
    const n = 220;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = -300 + rnd() * (W + 600);
      pos[i * 3 + 1] = -60 + rnd() * 520;
      pos[i * 3 + 2] = -500 + rnd() * 620;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    this.motes = new THREE.Points(
      geo,
      new THREE.PointsMaterial({ size: 2.6, map: this.dotTex, color: 0xffc880, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending }),
    );
    this.levelGroup.add(this.motes);
  }

  // Tempelberg bei Nacht: Vollmond, gestaffelte Bergketten im Dunst,
  // Pagoden, Torii-Tor am Start, Steinlaternen, Kirschbäume, Blütenregen
  buildTemple(level) {
    const rnd = seeded(level.id * 7919 + 17);
    const W = level.worldWidth;
    const A = this.templeMats();

    // Sterne + Mond mit Hof
    const sp = new Float32Array(700 * 3);
    for (let i = 0; i < 700; i++) {
      sp[i * 3] = -2500 + rnd() * (W + 5000);
      sp[i * 3 + 1] = 250 + rnd() * 2200;
      sp[i * 3 + 2] = -3400 - rnd() * 300;
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute("position", new THREE.BufferAttribute(sp, 3));
    this.twinkle = new THREE.Points(
      sg,
      new THREE.PointsMaterial({ size: 2.2, sizeAttenuation: false, map: this.dotTex, color: 0xdfe6ff, transparent: true, depthWrite: false, fog: false }),
    );
    this.levelGroup.add(this.twinkle);
    const moon = new THREE.Mesh(
      new THREE.CircleGeometry(130, 48),
      new THREE.MeshBasicMaterial({ map: this.moonTex, color: 0xfff4dc, fog: false }),
    );
    moon.position.set(W * 0.6, 900, -3200);
    this.levelGroup.add(moon);
    const halo = makeSunSprite("rgba(255,240,210,0.5)", "rgba(200,200,255,0.22)", "rgba(120,120,220,0.08)");
    halo.scale.set(1100, 1100, 1);
    halo.position.set(W * 0.6, 900, -3190);
    this.levelGroup.add(halo);

    // Bergketten: je weiter weg, desto heller und blauer (Luftperspektive)
    const ranges = [
      { z: -3000, h: 900, col: 0x3a3a6a, jag: 0.004 },
      { z: -2300, h: 650, col: 0x2a2c58, jag: 0.006 },
      { z: -1500, h: 420, col: 0x1c1e42, jag: 0.009 },
    ];
    for (const r of ranges) {
      const shape = new THREE.Shape();
      const x0 = -3000;
      const x1 = W + 3000;
      shape.moveTo(x0, -400);
      const ph = rnd() * 10;
      for (let x = x0; x <= x1; x += 40) {
        const n = Math.sin(x * r.jag + ph) * 0.5 + Math.sin(x * r.jag * 2.3 + ph * 2) * 0.3 + Math.sin(x * r.jag * 5.1) * 0.12;
        shape.lineTo(x, r.h * (0.45 + n * 0.55));
      }
      shape.lineTo(x1, -400);
      const m = new THREE.Mesh(new THREE.ShapeGeometry(shape), new THREE.MeshBasicMaterial({ color: r.col, fog: false }));
      m.position.z = r.z;
      this.levelGroup.add(m);
    }
    // Nebelschwaden zwischen den Bergen und über dem Tal
    for (let i = 0; i < 26; i++) {
      const c = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: this.cloudTex, color: 0x8a90d0, transparent: true, opacity: 0.18 + rnd() * 0.18, depthWrite: false, fog: false }),
      );
      const far = rnd() < 0.5;
      c.scale.set(700 + rnd() * 600, 160 + rnd() * 120, 1);
      c.position.set(-800 + rnd() * (W + 1600), far ? 80 + rnd() * 200 : -160 + rnd() * 90, far ? -1400 - rnd() * 1200 : -300 - rnd() * 500);
      c.userData.speed = 0.08 + rnd() * 0.15;
      this.levelGroup.add(c);
      this.clouds.push(c);
    }
    // dunkles Tal unter den Schluchten
    const valley = new THREE.Mesh(
      new THREE.PlaneGeometry(W + 4000, 3000).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0x0c0e22, roughness: 1 }),
    );
    valley.position.set(W / 2, -260, -1000);
    this.levelGroup.add(valley);

    // Pagode aus gestapelten Stockwerken mit geschwungenen Dächern
    const pagoda = (x, y, z, s, tiers) => {
      const g = new THREE.Group();
      g.position.set(x, y, z);
      g.scale.setScalar(s);
      let h = 0;
      for (let t = 0; t < tiers; t++) {
        const w = 60 - t * 9;
        const body = new THREE.Mesh(new THREE.BoxGeometry(w * 0.7, 22, w * 0.7), A.red);
        body.position.y = h + 11;
        g.add(body);
        const win = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.35, 9), A.glow);
        win.position.set(0, h + 11, w * 0.35 + 0.2);
        g.add(win);
        const roof = new THREE.Mesh(new THREE.ConeGeometry(w * 0.85, 12, 4, 1, true).rotateY(Math.PI / 4), A.roof);
        roof.position.y = h + 27;
        g.add(roof);
        for (let k = 0; k < 4; k++) {
          const tip = new THREE.Mesh(A.tipGeo, A.gold);
          const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
          tip.position.set(Math.cos(a) * w * 0.6, h + 22, Math.sin(a) * w * 0.6);
          tip.rotation.set(Math.sin(a) * 0.8, 0, -Math.cos(a) * 0.8);
          tip.scale.setScalar(1.5);
          g.add(tip);
        }
        h += 30;
      }
      const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 1.5, 34, 6), A.gold);
      spire.position.y = h + 12;
      g.add(spire);
      this.levelGroup.add(g);
    };
    pagoda(1500, 20, -420, 1.6, 5);
    pagoda(420, 0, -700, 1.4, 4);
    pagoda(2300, -40, -900, 2, 6);
    pagoda(-300, -40, -800, 1.6, 5);
    pagoda(1000, -60, -1100, 1.8, 3);

    // Torii-Tor über dem Dojo-Eingang
    const torii = new THREE.Group();
    torii.position.set(130, 30, -90);
    for (const x of [-48, 48]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(4, 5, 104, 12), A.red);
      post.position.set(x, 52, 0);
      post.castShadow = true;
      torii.add(post);
      const foot = new THREE.Mesh(new THREE.CylinderGeometry(6, 6, 6, 12), A.dark);
      foot.position.set(x, 3, 0);
      torii.add(foot);
    }
    const nuki = new THREE.Mesh(new THREE.BoxGeometry(118, 6, 6), A.red);
    nuki.position.y = 84;
    torii.add(nuki);
    const kasagi = new THREE.Mesh(new THREE.BoxGeometry(140, 8, 10), A.dark);
    kasagi.position.y = 104;
    torii.add(kasagi);
    for (const sx of [-1, 1]) {
      const end = new THREE.Mesh(new THREE.BoxGeometry(16, 8, 10), A.dark);
      end.position.set(sx * 74, 107, 0);
      end.rotation.z = sx * 0.25;
      torii.add(end);
    }
    const plaque = new THREE.Mesh(new THREE.BoxGeometry(14, 16, 2), A.dark);
    plaque.position.set(0, 94, 4);
    torii.add(plaque);
    this.levelGroup.add(torii);

    // Steinlaternen auf den Böden (einige mit echtem Licht)
    const groundPlats = level.platforms.filter((p) => p.y + p.h >= GAME_H && p.surface !== "trampolin");
    let lit = 0;
    for (const p of groundPlats) {
      for (let x = p.x + 40; x < p.x + p.w - 20; x += 150 + rnd() * 80) {
        const g = new THREE.Group();
        g.position.set(x, wy(p.y), -55 - rnd() * 40);
        const parts = [
          [new THREE.CylinderGeometry(6, 8, 4, 6), 2],
          [new THREE.CylinderGeometry(2.5, 3, 14, 6), 11],
          [new THREE.CylinderGeometry(7, 5, 3, 6), 19.5],
          [new THREE.BoxGeometry(8, 8, 8), 25],
          [new THREE.ConeGeometry(9, 6, 6), 32],
        ];
        for (const [geo, y] of parts) {
          const m = new THREE.Mesh(geo, A.stone);
          m.position.y = y;
          m.castShadow = true;
          g.add(m);
        }
        const fire = new THREE.Mesh(new THREE.BoxGeometry(8.4, 4.5, 8.4), A.glow);
        fire.position.y = 25;
        g.add(fire);
        let light = null;
        if (lit < 6) {
          light = new THREE.PointLight(0xffa050, 1.4, 170, 1.4);
          light.position.y = 26;
          g.add(light);
          lit++;
        }
        this.levelGroup.add(g);
        this.lanterns.push({ fire, light, ph: rnd() * 10 });
      }
    }

    // Kirschbäume hinter der Spielebene
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x3a2418, roughness: 0.9 });
    const blossomMat = new THREE.MeshStandardMaterial({ color: 0xf6a8c8, emissive: 0x4a1a2a, roughness: 0.8, flatShading: true });
    for (const [x, z, s] of [[40, -140, 1], [700, -150, 1.2], [960, -130, 0.9], [1150, -160, 1.3], [1650, -150, 1], [1900, -140, 1.1]]) {
      const ground = this.groundTopAt(x) ?? 30;
      const g = new THREE.Group();
      g.position.set(x, ground, z);
      g.scale.setScalar(s);
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 4.5, 48, 7), trunkMat);
      trunk.position.y = 24;
      trunk.rotation.z = 0.15;
      g.add(trunk);
      for (const [bx, by, br, rot] of [[-14, 46, 0.7, 0.9], [14, 50, 0.6, -0.8]]) {
        const br2 = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 2, 24, 5), trunkMat);
        br2.position.set(bx * 0.5, by - 6, 0);
        br2.rotation.z = rot;
        g.add(br2);
      }
      for (let i = 0; i < 7; i++) {
        const b = new THREE.Mesh(new THREE.IcosahedronGeometry(12 + rnd() * 8, 0), blossomMat);
        b.position.set((rnd() - 0.5) * 50, 50 + rnd() * 22, (rnd() - 0.5) * 26);
        b.castShadow = true;
        g.add(b);
      }
      this.levelGroup.add(g);
    }

    // Fallende Kirschblüten (nutzt die Schnee-Animation)
    const n = 260;
    const pos = new Float32Array(n * 3);
    const speed = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = -300 + rnd() * (W + 600);
      pos[i * 3 + 1] = -100 + rnd() * 620;
      pos[i * 3 + 2] = -400 + rnd() * 560;
      speed[i] = 0.2 + rnd() * 0.4;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const points = new THREE.Points(
      geo,
      new THREE.PointsMaterial({ size: 4, map: this.dotTex, color: 0xffb0d0, transparent: true, depthWrite: false }),
    );
    this.levelGroup.add(points);
    this.snow = { points, speed };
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

  // Glockenschrein auf dem Tempelgipfel: zwei rote Pfosten, Ziegeldach,
  // Bronzeglocke mit Schlagbalken. Steht hinter der Spielebene.
  buildGoalBell(goal) {
    const A = this.templeMats();
    const g = new THREE.Group();
    g.position.set(goal.x + 30, wy(goal.y + goal.h), 0);
    this.levelGroup.add(g);
    this.goalGroup = g;
    const Z = -26;

    for (const x of [-20, 20]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.8, 52, 10), A.red);
      post.position.set(x, 26, Z);
      post.castShadow = true;
      g.add(post);
    }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(48, 4, 5), A.dark);
    beam.position.set(0, 50, Z);
    g.add(beam);
    // zweistufiges Dach
    for (const [w, y, d] of [[66, 56, 34], [40, 64, 22]]) {
      const roof = new THREE.Mesh(new THREE.ConeGeometry(w * 0.62, 9, 4, 1).rotateY(Math.PI / 4), A.roof);
      roof.scale.z = d / w;
      roof.position.set(0, y, Z);
      roof.castShadow = true;
      g.add(roof);
      for (const sx of [-1, 1]) {
        const tip = new THREE.Mesh(A.tipGeo, A.gold);
        tip.position.set(sx * w * 0.44, y - 3, Z);
        tip.rotation.z = -sx * 0.9;
        g.add(tip);
      }
    }
    const top = new THREE.Mesh(new THREE.SphereGeometry(2.4, 10, 8), A.gold);
    top.position.set(0, 70, Z);
    g.add(top);

    // Glocke (Drehteil-Profil) hängt an einem Gelenk unter dem Balken
    const pivot = new THREE.Group();
    pivot.position.set(0, 48, Z);
    g.add(pivot);
    const prof = [
      [0, 0], [3, 0.5], [4, 2], [4.5, 6], [5.5, 12], [7.5, 17], [8.2, 19], [7.6, 19.4],
    ].map(([x, y]) => new THREE.Vector2(x, -y));
    const bronze = new THREE.MeshStandardMaterial({ color: 0xb07a3a, metalness: 0.85, roughness: 0.35, emissive: 0x2a1404 });
    const bellMesh = new THREE.Mesh(new THREE.LatheGeometry(prof, 24), bronze);
    bellMesh.material.side = THREE.DoubleSide;
    bellMesh.position.y = -2;
    bellMesh.castShadow = true;
    pivot.add(bellMesh);
    const lip = new THREE.Mesh(new THREE.TorusGeometry(7.9, 0.7, 6, 24).rotateX(Math.PI / 2), A.gold);
    lip.position.y = -20.8;
    pivot.add(lip);

    // Schlagbalken an zwei Seilen vor der Glocke (schwingt in die Tiefe)
    const striker = new THREE.Group();
    striker.position.set(0, 44, Z + 20);
    g.add(striker);
    for (const x of [-3, 3]) {
      const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 14, 4), A.dark);
      rope.position.set(x, -7, -4);
      striker.add(rope);
    }
    const log = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 14, 10).rotateX(Math.PI / 2), A.dark);
    log.position.set(0, -14, -4);
    striker.add(log);

    // Klangwellen, die beim Läuten von der Glocke wegrollen
    const waves = [0, 1, 2].map(() => {
      const w = new THREE.Mesh(
        new THREE.RingGeometry(9, 10.5, 40),
        new THREE.MeshBasicMaterial({ color: 0xffd890, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }),
      );
      w.position.set(0, 36, Z + 1);
      g.add(w);
      return w;
    });
    const glow = new THREE.PointLight(0xffc070, 0.9, 160, 1.5);
    glow.position.set(0, 30, Z + 14);
    g.add(glow);

    this.bell = { pivot, striker, waves, glow, ring: 0 };

    const label = makeTextSprite("ZIEL", 10);
    label.position.set(0, 84, 0);
    g.add(label);
    this.goalRing = new THREE.Mesh(
      new THREE.RingGeometry(16, 18, 48).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xffd080, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false }),
    );
    this.goalRing.position.y = 0.6;
    g.add(this.goalRing);
  }

  // Blitzableiter-Turm: Steinturm mit Metallspitze und Kristallkugel.
  // Im Ziel schlägt ein gewaltiger Blitz ein, Ringe laufen den Turm hinab.
  buildGoalTower(goal) {
    const g = new THREE.Group();
    g.position.set(goal.x + goal.w / 2, wy(goal.y + goal.h), 0);
    this.levelGroup.add(g);
    this.goalGroup = g;
    const Z = -26;
    const stone = new THREE.MeshStandardMaterial({ map: this.stoneTex, color: 0x8a92a0, roughness: 0.9 });
    const metal = new THREE.MeshStandardMaterial({ color: 0xd0d8e0, metalness: 0.9, roughness: 0.25, envMap: this.envMap });
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(12, 16, 90, 10), stone);
    tower.position.set(0, 45, Z);
    tower.castShadow = true;
    g.add(tower);
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(16, 14, 8, 10), stone);
    crown.position.set(0, 94, Z);
    g.add(crown);
    const orb = new THREE.Mesh(new THREE.SphereGeometry(9, 18, 14), new THREE.MeshStandardMaterial({ color: 0x9af0ff, emissive: 0x2a8ab0, emissiveIntensity: 0.5, roughness: 0.1, transparent: true, opacity: 0.9 }));
    orb.position.set(0, 108, Z);
    g.add(orb);
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 1.6, 40, 8), metal);
    rod.position.set(0, 135, Z);
    g.add(rod);
    // Kupferleitung am Turm hinunter in die Erde
    const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 100, 6), new THREE.MeshStandardMaterial({ color: 0xc07a40, metalness: 0.8, roughness: 0.3 }));
    wire.position.set(13, 50, Z + 6);
    g.add(wire);
    const rings = [0, 1, 2].map(() => {
      const r = new THREE.Mesh(new THREE.TorusGeometry(17, 1.4, 6, 24).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xbff0ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
      r.position.set(0, 90, Z);
      g.add(r);
      return r;
    });
    const boltMat = new THREE.MeshBasicMaterial({ color: 0xf0fbff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
    const bolt = new THREE.Group();
    let x = (Math.random() - 0.5) * 30;
    let y = 600;
    for (let i = 0; i < 12; i++) {
      const ny = 600 - ((i + 1) / 12) * (600 - 155);
      const nx = i === 11 ? 0 : (Math.random() - 0.5) * 50;
      const len = Math.hypot(nx - x, ny - y);
      const seg = new THREE.Mesh(new THREE.BoxGeometry(4, len + 2, 4), boltMat);
      seg.position.set((x + nx) / 2, (y + ny) / 2, Z);
      seg.rotation.z = Math.atan2(x - nx, ny - y) + Math.PI;
      bolt.add(seg);
      x = nx;
      y = ny;
    }
    g.add(bolt);
    const light = new THREE.PointLight(0x9ae8ff, 1, 260, 1.3);
    light.position.set(0, 110, Z + 20);
    g.add(light);
    this.tower = { orb, rings, boltMat, light, t: 0 };

    const label = makeTextSprite("ZIEL", 10);
    label.position.set(0, 165, 0);
    g.add(label);
    this.goalRing = new THREE.Mesh(
      new THREE.RingGeometry(16, 18, 48).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x9ae8ff, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false }),
    );
    this.goalRing.position.y = 0.6;
    g.add(this.goalRing);
  }

  // Nest mit drei Eiern – im Ziel schlüpft ein Dino-Baby
  buildGoalNest(goal) {
    const g = new THREE.Group();
    g.position.set(goal.x + goal.w / 2, wy(goal.y + goal.h), 0);
    this.levelGroup.add(g);
    this.goalGroup = g;
    const Z = -18;
    const twig = new THREE.MeshStandardMaterial({ color: 0x7a5a32, roughness: 1 });
    const rnd = seeded(31337);
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2;
      const st = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 18 + rnd() * 8, 4), twig);
      st.position.set(Math.cos(a) * 18, 4 + rnd() * 3, Z + Math.sin(a) * 13);
      st.rotation.set(Math.PI / 2 + (rnd() - 0.5) * 0.6, 0, a + (rnd() - 0.5));
      g.add(st);
    }
    const shellMat = new THREE.MeshStandardMaterial({ color: 0xf0e6d0, roughness: 0.6 });
    const eggs = [];
    for (const [x, z, r] of [[-7, -3, 0.2], [7, -1, -0.2], [0, 5, 0]]) {
      const egg = new THREE.Group();
      egg.position.set(x, 4, Z + z);
      egg.rotation.z = r;
      const bottom = new THREE.Mesh(new THREE.SphereGeometry(6, 14, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), shellMat);
      bottom.scale.y = 1.4;
      egg.add(bottom);
      const top = new THREE.Mesh(new THREE.SphereGeometry(6, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), shellMat);
      top.scale.y = 1.4;
      egg.add(top);
      for (let k = 0; k < 4; k++) {
        const spot = new THREE.Mesh(new THREE.SphereGeometry(1.2, 6, 5), new THREE.MeshStandardMaterial({ color: 0x8a7a5a }));
        const a = rnd() * Math.PI * 2;
        spot.position.set(Math.cos(a) * 5.5, (rnd() - 0.3) * 8, Math.sin(a) * 5.5);
        egg.add(spot);
      }
      g.add(egg);
      eggs.push({ egg, top });
    }
    // Baby im mittleren Ei
    const baby = new THREE.Group();
    baby.position.set(0, 2, 0);
    eggs[2].egg.add(baby);
    const bskin = new THREE.MeshStandardMaterial({ color: 0x7ac04a, roughness: 0.6 });
    const bh = new THREE.Mesh(new THREE.SphereGeometry(4.5, 12, 10), bskin);
    bh.scale.set(1.3, 1, 1);
    baby.add(bh);
    for (const z of [-2, 2]) {
      const e = new THREE.Mesh(new THREE.SphereGeometry(1.3, 8, 6), new THREE.MeshBasicMaterial({ color: 0x111111 }));
      e.position.set(3, 1.6, z * 1.2);
      baby.add(e);
    }
    baby.visible = false;
    this.nest = { eggs, baby, hatch: 0 };

    const label = makeTextSprite("ZIEL", 10);
    label.position.set(0, 44, 0);
    g.add(label);
    this.goalRing = new THREE.Mesh(
      new THREE.RingGeometry(16, 18, 48).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xd8ff90, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false }),
    );
    this.goalRing.position.y = 0.6;
    g.add(this.goalRing);
  }

  // Schurken-Rakete auf der Startrampe: im Ziel zündet sie und hebt ab
  // (Rückstoß: Gas nach unten, Rakete nach oben)
  buildGoalRocket(goal) {
    const g = new THREE.Group();
    g.position.set(goal.x + goal.w / 2, wy(goal.y + goal.h), 0);
    this.levelGroup.add(g);
    this.goalGroup = g;
    const Z = -34;
    const body = new THREE.MeshStandardMaterial({ color: 0xe8e8f0, metalness: 0.4, roughness: 0.35, envMap: this.envMap });
    const accent = new THREE.MeshStandardMaterial({ color: 0x8a2ad0, metalness: 0.3, roughness: 0.4 });
    const rocket = new THREE.Group();
    rocket.position.set(0, 0, Z);
    g.add(rocket);
    const hull = new THREE.Mesh(new THREE.CylinderGeometry(10, 12, 60, 20), body);
    hull.position.y = 36;
    hull.castShadow = true;
    rocket.add(hull);
    const nose = new THREE.Mesh(new THREE.ConeGeometry(10, 22, 20), accent);
    nose.position.y = 77;
    rocket.add(nose);
    for (let i = 0; i < 4; i++) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(1.5, 18, 12), accent);
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      fin.position.set(Math.cos(a) * 13, 12, Math.sin(a) * 13);
      fin.rotation.y = -a;
      rocket.add(fin);
    }
    const win = new THREE.Mesh(new THREE.CircleGeometry(4, 16), new THREE.MeshBasicMaterial({ color: 0x5af0ff }));
    win.position.set(0, 52, 10.6);
    rocket.add(win);
    const stripe = new THREE.Mesh(new THREE.CylinderGeometry(10.6, 10.6, 4, 20, 1, true), new THREE.MeshStandardMaterial({ map: this.hazardTex }));
    stripe.position.y = 28;
    rocket.add(stripe);
    // Startturm
    const tower = new THREE.Mesh(new THREE.BoxGeometry(6, 100, 6), new THREE.MeshStandardMaterial({ color: 0xc03020, metalness: 0.5, roughness: 0.5 }));
    tower.position.set(-24, 50, Z);
    g.add(tower);
    for (let y = 15; y < 100; y += 20) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(14, 2, 2), tower.material);
      arm.position.set(-17, y, Z);
      g.add(arm);
    }
    const glow = new THREE.PointLight(0xffa040, 0, 260, 1.3);
    glow.position.set(0, 0, Z + 10);
    g.add(glow);
    this.rocket = { rocket, glow, vy: 0, Z };

    const label = makeTextSprite("ZIEL", 10);
    label.position.set(0, 110, 0);
    g.add(label);
    this.goalRing = new THREE.Mesh(
      new THREE.RingGeometry(16, 18, 48).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xffc040, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false }),
    );
    this.goalRing.position.y = 0.6;
    g.add(this.goalRing);
  }

  // Siegertreppchen aus Stein: 2 – 1 – 3. Im Ziel leuchtet der erreichte Platz.
  buildGoalPodium(goal) {
    const g = new THREE.Group();
    g.position.set(goal.x + goal.w / 2, wy(goal.y + goal.h), 0);
    this.levelGroup.add(g);
    this.goalGroup = g;
    const Z = -20;
    const blocks = {};
    for (const [place, x, h] of [[2, -22, 18], [1, 0, 28], [3, 22, 12]]) {
      const mat = new THREE.MeshStandardMaterial({ map: this.caveTex, color: 0xc8b8a0, roughness: 1, emissive: 0x000000 });
      const b = new THREE.Mesh(new THREE.BoxGeometry(22, h, 20), mat);
      b.position.set(x, h / 2, Z);
      b.castShadow = true;
      b.receiveShadow = true;
      g.add(b);
      const num = makeTextSprite(String(place), 11);
      num.position.set(x, h / 2, Z + 11);
      g.add(num);
      blocks[place] = { mat, x, h };
    }
    const glow = new THREE.PointLight(0xffd080, 0, 160, 1.4);
    glow.position.set(0, 40, Z + 20);
    g.add(glow);
    this.podium = { blocks, glow };

    const label = makeTextSprite("ZIEL", 10);
    label.position.set(0, 52, 0);
    g.add(label);
    this.goalRing = new THREE.Mesh(
      new THREE.RingGeometry(16, 18, 48).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xffd080, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false }),
    );
    this.goalRing.position.y = 0.6;
    g.add(this.goalRing);
  }

  // Großes "=" mit Strahlenkranz. Im Ziel erscheint daneben die eigene Zahl.
  buildGoalEquals(goal) {
    const g = new THREE.Group();
    g.position.set(goal.x + goal.w / 2, wy(goal.y + goal.h), 0);
    this.levelGroup.add(g);
    this.goalGroup = g;
    const cy = goal.h / 2 + 8;
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x9ad8ff, emissiveIntensity: 0.6, roughness: 0.3 });
    const bars = [-1, 1].map((sy) => {
      const b = new THREE.Mesh(new THREE.CapsuleGeometry(3.6, 40, 6, 12).rotateZ(Math.PI / 2), mat);
      b.position.set(0, cy + sy * 8, -10);
      b.castShadow = true;
      g.add(b);
      return b;
    });
    const rays = new THREE.Group();
    rays.position.set(0, cy, -14);
    const rayMat = new THREE.MeshBasicMaterial({ color: 0xbfe6ff, transparent: true, opacity: 0.35, depthWrite: false });
    for (let i = 0; i < 12; i++) {
      const r = new THREE.Mesh(new THREE.BoxGeometry(12, 1.6, 1), rayMat);
      const a = (i / 12) * Math.PI * 2;
      r.position.set(Math.cos(a) * 40, Math.sin(a) * 40, 0);
      r.rotation.z = a;
      rays.add(r);
    }
    g.add(rays);
    const hint = makeTextSprite("wie viel bist du?", 7, "normal");
    hint.material.opacity = 0.7;
    hint.position.set(0, -6, 4);
    g.add(hint);
    const glow = new THREE.PointLight(0xbfe6ff, 1, 160, 1.4);
    glow.position.set(0, cy, 10);
    g.add(glow);
    this.equals = { bars, rays, glow, mat, cy, result: null };

    const label = makeTextSprite("ZIEL", 10);
    label.position.set(0, cy + 52, 0);
    g.add(label);
    this.goalRing = new THREE.Mesh(
      new THREE.RingGeometry(16, 18, 48).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xbfe6ff, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false }),
    );
    this.goalRing.position.y = 0.6;
    g.add(this.goalRing);
  }

  // Pokal auf einem Sockel – dreht sich im Ziel und steigt ein Stück auf
  buildGoalTrophy(goal) {
    const g = new THREE.Group();
    g.position.set(goal.x + 30, wy(goal.y + goal.h), 0);
    this.levelGroup.add(g);
    this.goalGroup = g;
    const Z = -16;
    const gold = new THREE.MeshStandardMaterial({ color: 0xffc840, metalness: 0.95, roughness: 0.2, envMap: this.envMap, envMapIntensity: 1.4, emissive: 0x3a2400 });
    const marble = new THREE.MeshStandardMaterial({ color: 0x2a2a36, roughness: 0.4 });
    const stand = new THREE.Mesh(new THREE.BoxGeometry(22, 14, 22), marble);
    stand.position.set(0, 7, Z);
    stand.castShadow = true;
    g.add(stand);
    const plate = new THREE.Mesh(new THREE.BoxGeometry(14, 5, 0.6), gold);
    plate.position.set(0, 7, Z + 11.2);
    g.add(plate);
    const cup = new THREE.Group();
    cup.position.set(0, 14, Z);
    g.add(cup);
    const prof = [[0, 0], [7, 0], [7, 1.5], [2, 3], [1.5, 10], [3, 12], [9, 16], [10, 26], [9.4, 26.4], [8.6, 18]].map(
      ([x, y]) => new THREE.Vector2(x, y),
    );
    const body = new THREE.Mesh(new THREE.LatheGeometry(prof, 28), gold);
    body.material.side = THREE.DoubleSide;
    body.castShadow = true;
    cup.add(body);
    for (const sx of [-1, 1]) {
      const h = new THREE.Mesh(new THREE.TorusGeometry(4.5, 1, 8, 16, Math.PI * 1.3), gold);
      h.position.set(sx * 10.5, 20, 0);
      h.rotation.z = sx === 1 ? -Math.PI * 0.65 : Math.PI * 0.35;
      cup.add(h);
    }
    const star = new THREE.Mesh(new THREE.OctahedronGeometry(3), new THREE.MeshBasicMaterial({ color: 0xfff0a0 }));
    star.position.y = 31;
    cup.add(star);
    const glow = new THREE.PointLight(0xffd070, 1.2, 160, 1.4);
    glow.position.set(0, 34, Z + 16);
    g.add(glow);
    this.trophy = { cup, star, glow, lift: 0 };

    const label = makeTextSprite("ZIEL", 10);
    label.position.set(0, 64, 0);
    g.add(label);
    this.goalRing = new THREE.Mesh(
      new THREE.RingGeometry(16, 18, 48).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xff80d0, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false }),
    );
    this.goalRing.position.y = 0.6;
    g.add(this.goalRing);
  }

  // Persisches Tor: Portal mit Spitzbogen aus Fliesen, Kuppel dahinter,
  // Durchgang leuchtet im Ziel golden auf
  buildGoalGate(goal) {
    const g = new THREE.Group();
    g.position.set(goal.x + 30, wy(goal.y + goal.h), 0);
    this.levelGroup.add(g);
    this.goalGroup = g;
    const Z = -26;
    const tile = this.tileTex.clone();
    tile.repeat.set(1 / 12, 1 / 12); // Extrude-UVs sind in Welt-Einheiten
    tile.needsUpdate = true;
    const tileMat = new THREE.MeshStandardMaterial({ map: tile, roughness: 0.4, metalness: 0.1 });
    const gold = new THREE.MeshStandardMaterial({ color: 0xe0b040, metalness: 0.8, roughness: 0.3, emissive: 0x2a1a04 });

    // Rahmen mit Spitzbogen-Loch
    const FW = 60;
    const FH = 74;
    const frame = new THREE.Shape();
    frame.moveTo(-FW / 2, 0);
    frame.lineTo(FW / 2, 0);
    frame.lineTo(FW / 2, FH);
    frame.lineTo(-FW / 2, FH);
    frame.lineTo(-FW / 2, 0);
    const aw = 15;
    const ah = 34;
    const hole = new THREE.Path();
    hole.moveTo(-aw, 0);
    hole.lineTo(-aw, ah);
    hole.quadraticCurveTo(-aw, ah + 16, 0, ah + 26);
    hole.quadraticCurveTo(aw, ah + 16, aw, ah);
    hole.lineTo(aw, 0);
    hole.lineTo(-aw, 0);
    frame.holes.push(hole);
    const fg = new THREE.Mesh(new THREE.ExtrudeGeometry(frame, { depth: 8, bevelEnabled: false }), tileMat);
    fg.position.set(0, 0, Z);
    fg.castShadow = true;
    g.add(fg);
    const trim = new THREE.Mesh(new THREE.BoxGeometry(FW + 4, 3, 10), gold);
    trim.position.set(0, FH + 1.5, Z + 4);
    g.add(trim);
    // Durchgang: dunkel, wird im Ziel zu goldenem Licht
    const doorMat = new THREE.MeshBasicMaterial({ color: 0x140c20 });
    const doorShape = new THREE.Shape(hole.getPoints(24));
    const door = new THREE.Mesh(new THREE.ShapeGeometry(doorShape), doorMat);
    door.position.set(0, 0, Z + 1);
    g.add(door);
    // Kuppel + Minarette dahinter
    const dome = new THREE.Mesh(new THREE.SphereGeometry(26, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), tileMat);
    dome.scale.y = 1.3;
    dome.position.set(0, FH - 14, Z - 26);
    g.add(dome);
    const fin = new THREE.Mesh(new THREE.ConeGeometry(2, 12, 8), gold);
    fin.position.set(0, FH + 26, Z - 26);
    g.add(fin);
    for (const sx of [-1, 1]) {
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(3.5, 4, 92, 12), tileMat);
      tower.position.set(sx * 38, 46, Z - 6);
      g.add(tower);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(5, 12, 12), gold);
      cap.position.set(sx * 38, 98, Z - 6);
      g.add(cap);
    }
    const glow = new THREE.PointLight(0xffc060, 0.6, 200, 1.4);
    glow.position.set(0, 26, Z + 14);
    g.add(glow);
    this.gate = { doorMat, glow, open: 0 };

    const label = makeTextSprite("ZIEL", 10);
    label.position.set(0, FH + 40, 0);
    g.add(label);
    this.goalRing = new THREE.Mesh(
      new THREE.RingGeometry(16, 18, 48).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xffd080, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false }),
    );
    this.goalRing.position.y = 0.6;
    g.add(this.goalRing);
  }

  // Skorpion: flacher Körper, Scheren vorne, Schwanz mit Stachel über dem Rücken
  makeScorpion() {
    const root = new THREE.Group();
    const body = new THREE.Group();
    root.add(body);
    const shell = new THREE.MeshStandardMaterial({ color: 0x4a2a14, roughness: 0.45, metalness: 0.2, emissive: 0x120804 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x2a160a, roughness: 0.6 });
    const add = (geo, mat, x, y, z, parent = body) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.castShadow = true;
      parent.add(m);
      return m;
    };
    const torso = add(new THREE.SphereGeometry(7, 14, 10), shell, 0, 5, 0);
    torso.scale.set(1.4, 0.55, 0.9);
    add(new THREE.SphereGeometry(4, 10, 8), shell, 9, 5, 0).scale.set(1, 0.7, 1);
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x111111 });
    for (const z of [-1.5, 1.5]) add(new THREE.SphereGeometry(0.8, 6, 5), eyeMat, 12.2, 6.4, z);
    // Scheren
    const claws = [];
    for (const z of [-1, 1]) {
      const arm = new THREE.Group();
      arm.position.set(10, 5, z * 5);
      body.add(arm);
      add(new THREE.CylinderGeometry(1.2, 1.2, 8, 6).rotateZ(Math.PI / 2), dark, 4, 0, z * 2, arm);
      const pincer = add(new THREE.SphereGeometry(3, 10, 8), shell, 9, 0, z * 3, arm);
      pincer.scale.set(1.3, 0.7, 0.8);
      add(new THREE.ConeGeometry(1, 5, 6).rotateZ(-Math.PI / 2), dark, 13, 0.8, z * 3, arm);
      claws.push(arm);
    }
    // Beine
    const legs = [];
    for (const x of [-5, -1.5, 2, 5.5]) {
      for (const z of [-1, 1]) {
        const leg = add(new THREE.CylinderGeometry(0.5, 0.5, 9, 4), dark, x, 3, z * 7);
        leg.rotation.x = z * 1.0;
        legs.push(leg);
      }
    }
    // Schwanz: Glieder im Bogen nach oben und vorne
    const tail = new THREE.Group();
    tail.position.set(-9, 6, 0);
    body.add(tail);
    for (let i = 0; i < 6; i++) {
      const a = (i / 5) * Math.PI * 0.95;
      add(new THREE.SphereGeometry(2.6 - i * 0.2, 8, 6), shell, -Math.sin(a) * 9, (1 - Math.cos(a)) * 11, 0, tail);
    }
    const sting = add(new THREE.ConeGeometry(1.3, 5, 6), new THREE.MeshStandardMaterial({ color: 0xc03020, emissive: 0x401008 }), 2, 21, 0, tail);
    sting.rotation.z = -2.3;
    this.levelGroup.add(root);
    return { root, body, legs, claws, tail, phase: Math.random() * 6, burst: false, spin: 0, scorpion: true };
  }

  // Meister-Zahnrad: großes stehendes Rad mit leuchtendem Uhrwerk-Herz,
  // dazu ein kleines Ritzel, das mit der richtigen Übersetzung mitläuft
  buildGoalCog(goal) {
    const M = this.clockMats();
    const g = new THREE.Group();
    g.position.set(goal.x + 30, wy(goal.y + goal.h), 0);
    this.levelGroup.add(g);
    this.goalGroup = g;
    const Z = -24;
    const R = 34;
    const big = new THREE.Mesh(makeGearGeometry(R, 22, 7, 6), M.brass);
    big.position.set(0, R + 8, Z);
    big.castShadow = true;
    g.add(big);
    const r = 14;
    const small = new THREE.Mesh(makeGearGeometry(r, 9, 7), M.copper);
    small.position.set(R + r, R + 8 + 12, Z);
    g.add(small);
    // Ständer
    const stand = new THREE.Mesh(new THREE.BoxGeometry(10, R + 8, 8), M.iron);
    stand.position.set(0, (R + 8) / 2, Z - 8);
    g.add(stand);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(46, 4, 22), M.iron);
    foot.position.set(0, 2, Z - 4);
    g.add(foot);
    // Herz: glühender Kern in der Nabe
    const coreMat = new THREE.MeshBasicMaterial({ color: 0xffa040 });
    const core = new THREE.Mesh(new THREE.IcosahedronGeometry(6, 1), coreMat);
    core.position.set(0, R + 8, Z + 6);
    g.add(core);
    const halo = makeSunSprite("rgba(255,200,120,0.9)", "rgba(255,150,60,0.35)", "rgba(255,120,40,0.08)");
    halo.scale.set(70, 70, 1);
    halo.position.copy(core.position);
    g.add(halo);
    const glow = new THREE.PointLight(0xffa050, 1.2, 180, 1.4);
    glow.position.set(0, R + 8, Z + 20);
    g.add(glow);
    this.cog = { big, small, core, halo, glow, R, r, spin: 0 };

    const label = makeTextSprite("ZIEL", 10);
    label.position.set(0, 2 * R + 26, 0);
    g.add(label);
    this.goalRing = new THREE.Mesh(
      new THREE.RingGeometry(16, 18, 48).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xffc070, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false }),
    );
    this.goalRing.position.y = 0.6;
    g.add(this.goalRing);
  }

  // Aufzieh-Käfer: Messing-Kuppel, sechs Beinchen, Aufziehschlüssel auf dem Rücken
  makeWindup() {
    const M = this.clockMats();
    const root = new THREE.Group();
    const body = new THREE.Group();
    root.add(body);
    const shell = new THREE.Mesh(new THREE.SphereGeometry(10, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), M.brass);
    shell.scale.set(1.15, 1.25, 0.9);
    shell.position.y = 6;
    shell.castShadow = true;
    body.add(shell);
    const belly = new THREE.Mesh(new THREE.CylinderGeometry(11, 11, 3, 18), M.iron);
    belly.scale.z = 0.8;
    belly.position.y = 6;
    body.add(belly);
    const head = new THREE.Mesh(new THREE.SphereGeometry(4.5, 12, 10), M.copper);
    head.position.set(11, 9, 0);
    body.add(head);
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xff4020 });
    for (const z of [-2, 2]) {
      const e = new THREE.Mesh(new THREE.SphereGeometry(1.1, 8, 6), eyeMat);
      e.position.set(14.6, 10, z);
      body.add(e);
    }
    const legs = [];
    for (const x of [-6, 0, 6]) {
      for (const z of [-1, 1]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 8, 4), M.iron);
        leg.position.set(x, 3, z * 8);
        leg.rotation.x = z * 0.7;
        body.add(leg);
        legs.push(leg);
      }
    }
    // Aufziehschlüssel dreht sich, solange der Käfer läuft
    const key = new THREE.Group();
    key.position.set(-4, 18, 0);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 7, 6), M.steel);
    stem.position.y = 2;
    key.add(stem);
    for (const z of [-4, 4]) {
      const loop = new THREE.Mesh(new THREE.TorusGeometry(3, 1, 6, 12), M.steel);
      loop.position.set(0, 7, z);
      key.add(loop);
    }
    body.add(key);
    this.levelGroup.add(root);
    return { root, body, key, legs, phase: Math.random() * 6, burst: false, spin: 0, windup: true };
  }

  // Fallende Eiszapfen: hängen an einem Eisbrocken, zittern kurz vor dem
  // Fall, zerspringen am Boden in Splitter
  updateSpikes(spikes) {
    if (!this.spikeViews || !spikes.length) return;
    if (!this.spikeMat) {
      // Zahlenland: Eiszapfen, Steinzeit: Stalaktiten aus Fels
      this.spikeMat = this.theme.spikeLook === "lavarock"
        ? new THREE.MeshStandardMaterial({ color: 0x3a1a0a, emissive: 0xff5010, emissiveIntensity: 0.9, roughness: 0.8, flatShading: true })
        : this.theme.stone
        ? new THREE.MeshStandardMaterial({ color: 0x9a8070, roughness: 0.9, flatShading: true })
        : new THREE.MeshStandardMaterial({ color: 0xcfefff, emissive: 0x1a4a6a, roughness: 0.1, metalness: 0.1, transparent: true, opacity: 0.9, envMap: this.envMap });
    }
    for (const sp of spikes) {
      let v = this.spikeViews.get(sp);
      const lavaRock = this.theme.spikeLook === "lavarock";
      if (this.theme.spikeLook === "lightning") {
        this.updateLightningSpike(sp, v);
        continue;
      }
      if (!v) {
        let cone;
        if (lavaRock) {
          // glühender Lavabrocken, kommt vom Himmel (keine Halterung)
          cone = new THREE.Mesh(new THREE.DodecahedronGeometry(9, 0), this.spikeMat);
        } else {
          cone = new THREE.Mesh(new THREE.ConeGeometry(sp.w / 2 + 1, sp.h + 4, 8).rotateX(Math.PI), this.spikeMat);
          // Halterung: kleiner Brocken an der unsichtbaren "Decke"
          const anchor = new THREE.Mesh(new THREE.DodecahedronGeometry(9, 0), this.spikeMat);
          anchor.scale.set(1.4, 0.6, 1);
          anchor.position.set(sp.x, wy(sp.y0) + 4, 0);
          this.levelGroup.add(anchor);
        }
        cone.castShadow = true;
        this.levelGroup.add(cone);
        v = { cone, broken: false };
        this.spikeViews.set(sp, v);
      }
      if (lavaRock) {
        v.cone.rotation.x += 0.08;
        v.cone.rotation.z += 0.05;
        // Rauchspur im Fall
        if (sp.state === "fall" && Math.random() < 0.8) {
          this.particles.emit(sp.x, wy(sp.y + sp.h / 2) + 8, 0, (Math.random() - 0.5) * 0.5, 0.6, (Math.random() - 0.5) * 0.5, 30, 1, 0, 0.95, [1.3, 0.6, 0.25]);
        }
        // Vorwarnung: glühender Fleck am Boden, wo er einschlagen wird
        if (!v.mark) {
          v.mark = new THREE.Mesh(
            new THREE.CircleGeometry(12, 20).rotateX(-Math.PI / 2),
            new THREE.MeshBasicMaterial({ color: 0xff6020, transparent: true, opacity: 0, depthWrite: false }),
          );
          v.mark.position.set(sp.x, wy(sp.floorY) + 0.6, 0);
          this.levelGroup.add(v.mark);
        }
        v.mark.material.opacity = sp.state === "fall" ? 0.6 : sp.state === "hang" && sp.timer < 50 ? 0.25 + Math.sin(sp.timer) * 0.15 : 0;
        // Brocken erst sichtbar, wenn er fällt (kommt aus dem Himmel)
        if (sp.state === "hang") {
          v.cone.visible = false;
          v.broken = false;
          continue;
        }
      }
      if (sp.state === "broken") {
        v.cone.visible = false;
        if (!v.broken) {
          v.broken = true;
          for (let i = 0; i < 20; i++) {
            const a = Math.random() * Math.PI * 2;
            this.particles.emit(
              sp.x, wy(sp.floorY) + 2, 0,
              Math.cos(a) * 2, 1 + Math.random() * 2, Math.sin(a) * 2,
              30, 1, 0.12, 0.95, this.theme.spikeLook === "lavarock" ? [1.4, 0.6, 0.2] : this.theme.stone ? TINT.sand : TINT.ice,
            );
          }
        }
        continue;
      }
      v.broken = false;
      v.cone.visible = true;
      // Vorwarnung: die letzten 30 Bilder vor dem Fall zittert der Zapfen
      const shake = sp.state === "hang" && sp.timer < 30 ? (Math.random() - 0.5) * 2.4 : 0;
      v.cone.position.set(sp.x + shake, wy(sp.y + sp.h / 2) - 2, 0);
    }
  }

  // Steinzeit-Gegner je nach Art: Höhlenviech, Borstenvieh, Pflanze, Drache
  makeStoneEnemy(kind) {
    const root = new THREE.Group();
    const body = new THREE.Group();
    root.add(body);
    const mk = (geo, mat, x, y, z, parent = body) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.castShadow = true;
      parent.add(m);
      return m;
    };
    const white = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const black = new THREE.MeshBasicMaterial({ color: 0x111111 });
    const eyes = (x, y, r, parent = body, spread = 3.5) => {
      for (const z of [-spread, spread]) {
        mk(new THREE.SphereGeometry(r, 10, 8), white, x, y, z, parent);
        mk(new THREE.SphereGeometry(r * 0.5, 8, 6), black, x + r * 0.7, y, z, parent);
      }
    };
    const v = { root, body, phase: Math.random() * 6, burst: false, spin: 0, stoneKind: kind };

    if (kind === "plant") {
      // Stängel mit Blättern, oben ein Maul aus zwei Hälften mit Zähnen
      const green = new THREE.MeshStandardMaterial({ color: 0x3a8a2a, roughness: 0.8 });
      const red = new THREE.MeshStandardMaterial({ color: 0xc02a3a, roughness: 0.6, side: THREE.DoubleSide });
      const tooth = new THREE.MeshStandardMaterial({ color: 0xf4f0e0 });
      mk(new THREE.CylinderGeometry(2, 3, 26, 8), green, 0, 13, 0);
      for (const sx of [-1, 1]) {
        const leaf = mk(new THREE.SphereGeometry(7, 10, 6), green, sx * 8, 6, 0);
        leaf.scale.set(1.3, 0.35, 0.7);
        leaf.rotation.z = sx * 0.4;
      }
      const head = new THREE.Group();
      head.position.set(0, 30, 0);
      body.add(head);
      const jaw = (up) => {
        const j = new THREE.Group();
        head.add(j);
        const half = mk(new THREE.SphereGeometry(10, 16, 10, 0, Math.PI * 2, up ? 0 : Math.PI / 2, Math.PI / 2), red, 0, 0, 0, j);
        half.scale.set(1, 0.8, 1);
        for (let i = 0; i < 7; i++) {
          const a = (i / 7) * Math.PI * 2;
          const t = mk(new THREE.ConeGeometry(1.2, 4, 5), tooth, Math.cos(a) * 8, up ? -1 : 1, Math.sin(a) * 8, j);
          if (up) t.rotation.x = Math.PI;
        }
        return j;
      };
      v.upper = jaw(true);
      v.lower = jaw(false);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const spike = mk(new THREE.ConeGeometry(1.6, 6, 5), green, Math.cos(a) * 9, 4, Math.sin(a) * 9, v.upper);
        spike.rotation.set(Math.sin(a) * 0.8, 0, -Math.cos(a) * 0.8);
      }
      eyes(6, 6, 2.2, v.upper, 3.5);
      v.head = head;
    } else if (kind === "dragon") {
      // hängt kopfüber an der Decke: Hals nach unten, Kopf mit großem Auge
      const scale = new THREE.MeshStandardMaterial({ color: 0x2a6a4a, roughness: 0.5, metalness: 0.2, emissive: 0x000000 });
      v.scaleMat = scale;
      const dark = new THREE.MeshStandardMaterial({ color: 0x1a3a2a, roughness: 0.6 });
      const tooth = new THREE.MeshStandardMaterial({ color: 0xf4f0e0 });
      for (let i = 0; i < 4; i++) mk(new THREE.SphereGeometry(7 - i * 0.6, 10, 8), scale, 0, -4 - i * 7, 0);
      const head = new THREE.Group();
      head.position.set(0, -38, 0);
      body.add(head);
      const skull = mk(new THREE.SphereGeometry(11, 14, 10), scale, 0, 0, 0, head);
      skull.scale.set(1.3, 0.8, 1);
      mk(new THREE.SphereGeometry(5, 12, 10), white, 2, 5, 8, head);
      mk(new THREE.SphereGeometry(2.6, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffb020 }), 3, 5, 12.4, head);
      mk(new THREE.SphereGeometry(1.2, 8, 6), black, 3.4, 5, 14.6, head);
      for (const sx of [-1, 1]) {
        const horn = mk(new THREE.ConeGeometry(1.8, 9, 6), dark, -6, 6, sx * 6, head);
        horn.rotation.z = 1.2;
      }
      // Unterkiefer (klappt nach unten auf)
      const jawG = new THREE.Group();
      jawG.position.set(-8, -5, 0);
      head.add(jawG);
      const jaw = mk(new THREE.BoxGeometry(22, 4, 14), dark, 11, -2, 0, jawG);
      jaw.castShadow = true;
      for (let i = 0; i < 5; i++) {
        mk(new THREE.ConeGeometry(1.1, 4, 5), tooth, 4 + i * 4, 1.5, 5, jawG);
        mk(new THREE.ConeGeometry(1.1, 4, 5), tooth, 4 + i * 4, 1.5, -5, jawG);
      }
      v.jaw = jawG;
      v.head = head;
    } else if (kind === "bristle") {
      // Borstenvieh: wuchtiger Körper, Borstenkamm, Hauer, Rüsselnase
      const hide = new THREE.MeshStandardMaterial({ color: 0x5a3a24, roughness: 1, flatShading: true });
      const bristleMat = new THREE.MeshStandardMaterial({ color: 0x2a1a10, roughness: 1 });
      const torso = mk(new THREE.SphereGeometry(12, 14, 10), hide, 0, 18, 0);
      torso.scale.set(1.3, 0.9, 0.9);
      mk(new THREE.SphereGeometry(7, 12, 10), hide, 14, 20, 0);
      mk(new THREE.CylinderGeometry(3, 3.5, 4, 10).rotateZ(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xc08070 }), 21, 18, 0);
      for (const z of [-3, 3]) {
        const tusk = mk(new THREE.ConeGeometry(1, 6, 5), new THREE.MeshStandardMaterial({ color: 0xf0e8d0 }), 19, 14, z);
        tusk.rotation.z = -0.6;
      }
      eyes(18, 23, 1.6, body, 3.5);
      for (let i = 0; i < 14; i++) {
        const b = mk(new THREE.ConeGeometry(1, 8, 4), bristleMat, -12 + i * 1.9, 28 - Math.abs(i - 7) * 0.5, (i % 2 ? 1 : -1) * 1.5);
        b.rotation.z = (i - 7) * 0.06;
      }
      v.legs = [];
      for (const x of [-9, 9]) for (const z of [-5, 5]) v.legs.push(mk(new THREE.CylinderGeometry(1.8, 1.6, 9, 6).translate(0, -4.5, 0), hide, x, 10, z));
    } else {
      // Höhlenviech: kleiner Stachelball mit großen Augen
      const hide = new THREE.MeshStandardMaterial({ color: 0x6a5a4a, roughness: 1, flatShading: true });
      const spikeMat = new THREE.MeshStandardMaterial({ color: 0xd8c8a0, roughness: 0.8 });
      mk(new THREE.SphereGeometry(9, 12, 10), hide, 0, 10, 0);
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 1.4 + 0.2;
        const sp = mk(new THREE.ConeGeometry(1.4, 6, 5), spikeMat, -Math.cos(a) * 8, 10 + Math.sin(a) * 8, ((i % 3) - 1) * 4);
        sp.rotation.z = Math.cos(a) * 1.1;
      }
      eyes(7, 12, 2.4, body, 3.2);
      v.legs = [];
      for (const x of [-4, 4]) for (const z of [-4, 4]) v.legs.push(mk(new THREE.CylinderGeometry(1, 1, 5, 5).translate(0, -2.5, 0), hide, x, 3, z));
    }
    this.levelGroup.add(root);
    return v;
  }

  updateStoneEnemy(e, v) {
    const cx = e.x + e.w / 2;
    if (v.stoneKind === "dragon") {
      // hängt an der Decke (e.y = Deckenkante), Maul öffnet sich im Schnapp-Takt
      v.root.position.set(cx, wy(e.y), 0);
      const open = e.snapping ? e.snapProgress : 0;
      v.jaw.rotation.z = -open * 0.9;
      v.head.rotation.z = Math.sin(performance.now() / 700 + e.x) * 0.08 - open * 0.15;
      v.head.position.y = -38 - open * 6;
      // Pfeil abgeprallt: Schuppen blitzen auf
      v.scaleMat.emissive.setHex(e.shieldFlash > 0 ? 0x80ffd0 : 0x000000);
      return;
    }
    if (v.stoneKind === "plant") {
      const open = e.snapping ? e.snapProgress : 0.12 + Math.sin(performance.now() / 500 + e.x) * 0.08;
      v.upper.rotation.z = open * 0.9;
      v.lower.rotation.z = -open * 0.5;
      v.head.position.y = 30 + (e.snapping ? e.snapProgress * 10 : 0);
      v.body.rotation.z = Math.sin(performance.now() / 900 + e.x) * 0.06;
      return;
    }
    // laufende Arten: trippeln, in Laufrichtung schauen
    v.phase += Math.abs(e.vx) * (v.stoneKind === "bristle" ? 0.25 : 0.4);
    v.legs.forEach((l, i) => (l.rotation.z = Math.sin(v.phase + (i % 2) * Math.PI) * 0.5));
    v.body.position.y = Math.abs(Math.sin(v.phase)) * (v.stoneKind === "bristle" ? 1.2 : 2);
    v.root.rotation.y = lerp(v.root.rotation.y, e.facing === 1 ? -0.3 : Math.PI + 0.3, 0.2);
  }

  // Blitzeinschlag: Vorwarnung (pulsierender Kreis am Boden), dann ein
  // gezackter Blitz von den Wolken bis zum Boden, Funken und Lichtblitz
  updateLightningSpike(sp, v) {
    if (!v) {
      const mark = new THREE.Mesh(
        new THREE.RingGeometry(6, 14, 24).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ color: 0x9ae8ff, transparent: true, opacity: 0, depthWrite: false }),
      );
      mark.position.set(sp.x, wy(sp.floorY) + 0.7, 0);
      this.levelGroup.add(mark);
      const boltMat = new THREE.MeshBasicMaterial({ color: 0xf0fbff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
      const bolt = new THREE.Group();
      this.levelGroup.add(bolt);
      // kein eigenes Licht (zu viele Lichter sprengen den Shader) –
      // der Einschlag lässt stattdessen die ganze Szene aufblitzen
      v = { mark, bolt, boltMat, struck: false };
      this.spikeViews.set(sp, v);
    }
    // Zickzack neu würfeln, damit jeder Blitz anders aussieht
    const rebuild = () => {
      while (v.bolt.children.length) {
        const c = v.bolt.children.pop();
        c.geometry.dispose();
      }
      const top = wy(sp.floorY) + 520;
      const bottom = wy(sp.floorY);
      let x = sp.x + (Math.random() - 0.5) * 40;
      let y = top;
      const n = 10;
      for (let i = 0; i < n; i++) {
        const ny = top - ((i + 1) / n) * (top - bottom);
        const nx = i === n - 1 ? sp.x : sp.x + (Math.random() - 0.5) * 36;
        const len = Math.hypot(nx - x, ny - y);
        const seg = new THREE.Mesh(new THREE.BoxGeometry(3, len + 2, 3), v.boltMat);
        seg.position.set((x + nx) / 2, (y + ny) / 2, 0);
        seg.rotation.z = Math.atan2(x - nx, ny - y) + Math.PI;
        v.bolt.add(seg);
        x = nx;
        y = ny;
      }
    };
    if (sp.state === "hang") {
      v.struck = false;
      v.boltMat.opacity = 0;
      const warn = sp.timer < 60;
      v.mark.material.opacity = warn ? 0.35 + Math.sin(sp.timer * 0.6) * 0.3 : 0;
      v.mark.scale.setScalar(warn ? 1 + (60 - sp.timer) / 60 : 1);
      return;
    }
    // Fallphase + Einschlag: Blitz steht kurz, flackert, verblasst
    if (!v.struck) {
      v.struck = true;
      rebuild();
      this.stormFlash = 1;
      for (let i = 0; i < 30; i++) {
        const a = Math.random() * Math.PI * 2;
        this.particles.emit(sp.x, wy(sp.floorY) + 2, 0, Math.cos(a) * 3, 1 + Math.random() * 3, Math.sin(a) * 3, 24, 1, 0.12, 0.95, [0.8, 1.1, 1.4]);
      }
    }
    const k = sp.state === "broken" ? sp.timer / 30 : 1;
    v.boltMat.opacity = k * (0.6 + Math.random() * 0.4);
    v.mark.material.opacity = 0;
  }

  // Blitzschüsse von Funki: leuchtende Kugel mit knisterndem Schweif
  updateBolts(bolts, now) {
    if (!this.boltViews) this.boltViews = new Map();
    const seen = new Set();
    for (const b of bolts) {
      let v = this.boltViews.get(b);
      if (!v) {
        const g = new THREE.Group();
        const core = new THREE.Mesh(new THREE.SphereGeometry(4, 12, 10), new THREE.MeshBasicMaterial({ color: 0xffffff }));
        g.add(core);
        const halo = makeSunSprite("rgba(255,255,220,1)", "rgba(255,230,90,0.6)", "rgba(120,220,255,0.15)");
        halo.scale.set(40, 40, 1);
        g.add(halo);
        this.levelGroup.add(g);
        v = { g, halo };
        this.boltViews.set(b, v);
      }
      seen.add(b);
      v.g.position.set(b.x, wy(b.y), 0);
      v.halo.scale.setScalar(36 + Math.random() * 12);
      for (let i = 0; i < 2; i++) {
        this.particles.emit(b.x - Math.sign(b.vx) * 6, wy(b.y) + (Math.random() - 0.5) * 8, (Math.random() - 0.5) * 6, -b.vx * 0.05, (Math.random() - 0.5) * 1.5, (Math.random() - 0.5), 14, 1, 0, 0.9, [1.3, 1.2, 0.5]);
      }
    }
    for (const [b, v] of this.boltViews) {
      if (seen.has(b)) continue;
      // Einschlag: Funkenkranz
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * Math.PI * 2;
        this.particles.emit(v.g.position.x, v.g.position.y, 0, Math.cos(a) * 2.5, Math.sin(a) * 2.5, (Math.random() - 0.5) * 2, 20, 1, 0.05, 0.92, [1.3, 1.2, 0.5]);
      }
      this.levelGroup.remove(v.g);
      this.boltViews.delete(b);
    }
  }

  // Minus-Monster: runder Klumpen mit Zackenkamm, böse Augen, "−" als Mund
  makeMinusMonster() {
    const root = new THREE.Group();
    const body = new THREE.Group();
    root.add(body);
    const skin = new THREE.MeshStandardMaterial({ color: 0x7a3aa8, roughness: 0.5, emissive: 0x1a0a2a });
    const blob = new THREE.Mesh(new THREE.SphereGeometry(12, 20, 14), skin);
    blob.scale.set(1, 1.15, 0.9);
    blob.position.y = 15;
    blob.castShadow = true;
    body.add(blob);
    for (let i = 0; i < 5; i++) {
      const sp = new THREE.Mesh(new THREE.ConeGeometry(2.4, 7, 6), new THREE.MeshStandardMaterial({ color: 0xd04070 }));
      sp.position.set(-8 + i * 4, 28.5 + (i % 2) * 1.5, 0);
      sp.rotation.z = (2 - i) * 0.25;
      body.add(sp);
    }
    const white = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const black = new THREE.MeshBasicMaterial({ color: 0x111111 });
    for (const sx of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(2.6, 10, 8), white);
      eye.position.set(sx * 4.5, 19, 9.6);
      body.add(eye);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(1.3, 8, 6), black);
      pupil.position.set(sx * 4.2, 18.6, 11.8);
      body.add(pupil);
      const brow = new THREE.Mesh(new THREE.BoxGeometry(5, 1.2, 1.2), black);
      brow.position.set(sx * 4.5, 22.5, 11);
      brow.rotation.z = -sx * 0.45;
      body.add(brow);
    }
    // der Mund ist ein Minuszeichen – das ist die Bedrohung
    const mouth = new THREE.Mesh(new THREE.BoxGeometry(11, 2.4, 1.5), new THREE.MeshBasicMaterial({ color: 0xff3040 }));
    mouth.position.set(0, 12, 11);
    body.add(mouth);
    const arms = [-1, 1].map((sx) => {
      const a = new THREE.Mesh(new THREE.CapsuleGeometry(1.3, 7, 3, 6), skin);
      a.position.set(sx * 13, 14, 0);
      a.rotation.z = sx * 0.9;
      body.add(a);
      return a;
    });
    const legs = [-1, 1].map((sx) => {
      const l = new THREE.Mesh(new THREE.CapsuleGeometry(1.5, 4, 3, 6), skin);
      l.position.set(sx * 4, 3, 0);
      body.add(l);
      return l;
    });
    this.levelGroup.add(root);
    return { root, body, arms, legs, phase: Math.random() * 6, burst: false, spin: 0, minus: true };
  }

  // ── Gegner: Stroh-Trainingspuppen auf Federsockel ─────────
  // Die Spiellogik (Patrouille, Kick, Wegfliegen) bleibt in game.js;
  // hier wird pro Gegner-Objekt eine Figur erzeugt und nachgeführt.
  makeEnemyAssets() {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const x = c.getContext("2d");
    const rnd = seeded(4242);
    x.fillStyle = "#c89a48";
    x.fillRect(0, 0, 64, 64);
    for (let i = 0; i < 260; i++) {
      const l = 150 + rnd() * 80;
      x.strokeStyle = `rgba(${l},${l * 0.78},${l * 0.38},0.8)`;
      x.lineWidth = 1;
      const px = rnd() * 64;
      const py = rnd() * 64;
      x.beginPath();
      x.moveTo(px, py);
      x.lineTo(px + (rnd() - 0.5) * 3, py + 6 + rnd() * 8);
      x.stroke();
    }
    const strawTex = new THREE.CanvasTexture(c);
    strawTex.colorSpace = THREE.SRGBColorSpace;
    strawTex.wrapS = strawTex.wrapT = THREE.RepeatWrapping;
    const A = this.templeMats();
    return {
      straw: new THREE.MeshStandardMaterial({ map: strawTex, roughness: 1 }),
      wood: new THREE.MeshStandardMaterial({ color: 0x6a4428, roughness: 0.85 }),
      rope: A.dark,
      red: A.red,
      eye: new THREE.MeshBasicMaterial({ color: 0x1a1008 }),
      base: new THREE.CylinderGeometry(8, 9, 3, 16),
      spring: new THREE.CylinderGeometry(1.6, 1.6, 8, 8),
      body: new THREE.CylinderGeometry(6.5, 5.5, 18, 14),
      band: new THREE.TorusGeometry(6.2, 0.7, 5, 18).rotateX(Math.PI / 2),
      head: new THREE.SphereGeometry(6, 14, 10),
      arm: new THREE.CylinderGeometry(1.3, 1.3, 26, 6).rotateZ(Math.PI / 2),
      tuft: new THREE.ConeGeometry(2, 5, 5),
      dot: new THREE.SphereGeometry(0.9, 6, 5),
      target: new THREE.TorusGeometry(2.6, 0.6, 5, 16),
    };
  }

  makeDummy() {
    const E = this.enemyAssets || (this.enemyAssets = this.makeEnemyAssets());
    const root = new THREE.Group();
    const body = new THREE.Group(); // hüpft und kippt auf dem Federsockel
    root.add(body);
    const mesh = (geo, mat, x, y, z) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.castShadow = true;
      return m;
    };
    root.add(mesh(E.base, E.wood, 0, 1.5, 0));
    body.add(mesh(E.spring, E.wood, 0, 7, 0));
    body.add(mesh(E.body, E.straw, 0, 20, 0));
    body.add(mesh(E.band, E.rope, 0, 14, 0));
    body.add(mesh(E.band, E.rope, 0, 25, 0));
    body.add(mesh(E.arm, E.wood, 0, 25, 0));
    for (const sx of [-1, 1]) {
      const t = mesh(E.tuft, E.straw, sx * 14, 25, 0);
      t.rotation.z = -sx * Math.PI / 2;
      body.add(t);
    }
    body.add(mesh(E.head, E.straw, 0, 34, 0));
    const band = mesh(E.band, E.red, 0, 36, 0);
    band.scale.setScalar(0.98);
    body.add(band);
    body.add(mesh(E.dot, E.eye, -2.2, 35, 5.6));
    body.add(mesh(E.dot, E.eye, 2.2, 35, 5.6));
    // Zielscheibe auf der Brust
    body.add(mesh(E.target, E.red, 0, 20, 6.3));
    const tuft = mesh(E.tuft, E.straw, 0, 41, 0);
    body.add(tuft);
    this.levelGroup.add(root);
    return { root, body, phase: Math.random() * 6, burst: false, spin: 0 };
  }

  updateEnemies(enemies) {
    if (!this.enemyViews) return;
    const seen = new Set();
    const stoneLook = this.theme.enemyLook === "stone";
    for (const e of enemies) {
      if (!stoneLook && e.kind && e.kind !== "critter") continue; // Pflanzen/Drachen nur im Steinzeit-Look
      let v = this.enemyViews.get(e);
      if (!v) {
        const look = this.theme.enemyLook;
        v =
          look === "storm" ? (e.fly ? this.makeWolki() : this.makeRockCrab())
          : look === "dino" ? (e.fly ? this.makeFlyerEnemy() : this.makeRaptor())
          : look === "knubbel" ? this.makeKnubbel()
          : look === "stone" ? this.makeStoneEnemy(e.kind || "critter")
          : look === "windup" ? this.makeWindup()
          : look === "scorpion" ? this.makeScorpion()
          : look === "minus" ? this.makeMinusMonster()
          : this.makeDummy();
        this.enemyViews.set(e, v);
      }
      seen.add(e);
      const cx = e.x + e.w / 2;
      v.root.position.set(cx, wy(e.y + e.h), 0);
      if (e.state === "knocked") {
        // Weggekickt: Strohfetzen fliegen, Puppe wirbelt davon
        if (!v.burst) {
          v.burst = true;
          // Stroh fliegt, beim Aufzieh-Käfer sprühen Funken
          for (let i = 0; i < 26; i++) {
            const a = Math.random() * Math.PI * 2;
            this.particles.emit(
              cx, wy(e.y) + (v.windup ? 10 : 20), 0,
              Math.cos(a) * 2 + e.vx * 0.2, 1 + Math.random() * 2.5, Math.sin(a) * 2,
              v.windup ? 24 : 40, v.windup ? 1 : 0.8, v.windup ? 0.14 : 0.08, 0.96, v.windup ? TINT.spark : TINT.sand,
            );
          }
          // Knubbel: Comic-Sternchen kreisen
          if (v.knubbel) {
            for (let i = 0; i < 12; i++) {
              const a = (i / 12) * Math.PI * 2;
              this.particles.emit(
                cx + Math.cos(a) * 14, wy(e.y) + 28, Math.sin(a) * 14,
                Math.cos(a) * 0.8, 1.2, Math.sin(a) * 0.8, 50, 1, 0.02, 0.97, [1.4, 1.3, 0.4],
              );
            }
          }
        }
        v.spin += 0.35 * Math.sign(e.vx || 1);
        v.root.rotation.z = -v.spin;
        v.root.rotation.y += 0.15;
        continue;
      }
      if (v.stoneKind) {
        this.updateStoneEnemy(e, v);
        continue;
      }
      if (v.wolki) {
        // schwebt (Höhe kommt aus game.js), Regen tropft, ab und zu Funken
        v.root.position.y = wy(e.y + e.h / 2) - 10;
        v.body.rotation.z = Math.sin(performance.now() / 500 + e.x) * 0.1;
        v.root.rotation.y = lerp(v.root.rotation.y, e.facing === 1 ? -0.3 : Math.PI + 0.3, 0.1);
        if (Math.random() < 0.3) {
          this.particles.emit(cx + (Math.random() - 0.5) * 20, v.root.position.y + 2, (Math.random() - 0.5) * 10, 0, -2, 0, 20, 0.7, 0.05, 1, [0.7, 0.9, 1.2]);
        }
        if (Math.random() < 0.03) {
          for (let i = 0; i < 6; i++) this.particles.emit(cx, v.root.position.y, 0, (Math.random() - 0.5) * 3, -Math.random() * 3, 0, 12, 1, 0, 0.9, [1.3, 1.2, 0.5]);
        }
        continue;
      }
      if (v.crab) {
        v.phase += Math.abs(e.vx) * 0.45;
        v.legs.forEach((l, i) => (l.rotation.x = (i % 2 ? 1 : -1) * (0.6 + Math.sin(v.phase + i) * 0.35)));
        v.body.position.y = Math.abs(Math.sin(v.phase)) * 1;
        v.root.rotation.y = lerp(v.root.rotation.y, e.facing === 1 ? -0.3 : Math.PI + 0.3, 0.2);
        continue;
      }
      if (v.raptor) {
        // Flitzer: schnelle Schritte, Kopf nickt, Maul schnappt
        v.phase += Math.abs(e.vx) * 0.35;
        v.legs.forEach((l, i) => (l.rotation.z = Math.sin(v.phase + i * Math.PI) * 0.7));
        v.body.position.y = Math.abs(Math.sin(v.phase)) * 1.5;
        v.head.rotation.z = Math.sin(v.phase * 2) * 0.08;
        v.jaw.rotation.z = -Math.abs(Math.sin(v.phase * 0.5)) * 0.4;
        v.root.rotation.y = lerp(v.root.rotation.y, e.facing === 1 ? -0.3 : Math.PI + 0.3, 0.2);
        continue;
      }
      if (v.flyer) {
        const flap = Math.sin(performance.now() / 120 + e.x * 0.1) * 0.7;
        v.p.wings[0].rotation.x = flap;
        v.p.wings[1].rotation.x = -flap;
        v.root.position.y = wy(e.y + e.h / 2);
        v.root.rotation.y = lerp(v.root.rotation.y, e.facing === 1 ? -0.3 : Math.PI + 0.3, 0.1);
        continue;
      }
      if (v.knubbel) {
        v.phase += Math.abs(e.vx) * 0.25;
        this.animateKnubbel(v, e.facing, Math.abs(e.vx));
        continue;
      }
      if (v.minus) {
        // Watscheln: hüpft leicht, Ärmchen wedeln, schaut immer zur Kamera
        v.phase += Math.abs(e.vx) * 0.3;
        v.body.position.y = Math.abs(Math.sin(v.phase)) * 2.5;
        v.body.rotation.z = Math.sin(v.phase) * 0.12;
        v.arms.forEach((a, i) => (a.rotation.z = (i ? 1 : -1) * (0.9 + Math.sin(v.phase * 1.5 + i) * 0.4)));
        v.legs.forEach((l, i) => (l.position.y = 3 + Math.max(0, Math.sin(v.phase + i * Math.PI)) * 2));
        v.root.rotation.y = e.facing * 0.35;
        continue;
      }
      if (v.scorpion) {
        // Krabbeln: Beine im Wechsel, Scheren schnappen, Schwanz pendelt
        v.phase += Math.abs(e.vx) * 0.4;
        v.legs.forEach((l, i) => (l.rotation.z = Math.sin(v.phase + i * 1.3) * 0.45));
        v.claws.forEach((c, i) => (c.rotation.y = (i ? -1 : 1) * (0.2 + Math.abs(Math.sin(v.phase * 0.5 + i)) * 0.3)));
        v.tail.rotation.z = Math.sin(v.phase * 0.3) * 0.12;
        v.root.rotation.y = lerp(v.root.rotation.y, e.facing === 1 ? -0.3 : Math.PI + 0.3, 0.2);
        continue;
      }
      if (v.windup) {
        // Trippeln: Beinchen wackeln, Schlüssel dreht, Blick in Laufrichtung
        v.phase += Math.abs(e.vx) * 0.5;
        v.legs.forEach((l, i) => (l.rotation.z = Math.sin(v.phase + (i % 2) * Math.PI) * 0.5));
        v.key.rotation.y += 0.12;
        v.body.position.y = Math.abs(Math.sin(v.phase)) * 0.8;
        v.root.rotation.y = lerp(v.root.rotation.y, e.facing === 1 ? -0.3 : Math.PI + 0.3, 0.2);
        continue;
      }
      // Patrouille: kleine Hüpfer auf der Feder, Kippen in Laufrichtung
      v.phase += Math.abs(e.vx) * 0.16;
      v.body.position.y = Math.abs(Math.sin(v.phase)) * 4;
      v.body.rotation.z = -e.vx * 0.07 + Math.sin(v.phase * 2) * 0.05;
      v.root.rotation.y = e.facing === 1 ? 0.25 : -0.25;
    }
    for (const [e, v] of this.enemyViews) {
      if (seen.has(e)) continue;
      this.levelGroup.remove(v.root);
      this.enemyViews.delete(e);
    }
  }

  buildGoal(goal) {
    this.flag = null;
    this.friend = null;
    this.chest = null;
    this.base = null;
    this.bell = null;
    this.cog = null;
    this.gate = null;
    this.trophy = null;
    this.equals = null;
    this.podium = null;
    this.rocket = null;
    this.nest = null;
    this.tower = null;
    if (this.theme.goal === "tower") {
      this.buildGoalTower(goal);
      return;
    }
    if (this.theme.goal === "nest") {
      this.buildGoalNest(goal);
      return;
    }
    if (this.theme.goal === "rocket") {
      this.buildGoalRocket(goal);
      return;
    }
    if (this.theme.goal === "podium") {
      this.buildGoalPodium(goal);
      return;
    }
    if (this.theme.goal === "equals") {
      this.buildGoalEquals(goal);
      return;
    }
    if (this.theme.goal === "trophy") {
      this.buildGoalTrophy(goal);
      return;
    }
    if (this.theme.goal === "gate") {
      this.buildGoalGate(goal);
      return;
    }
    if (this.theme.goal === "cog") {
      this.buildGoalCog(goal);
      return;
    }
    if (this.theme.goal === "bell") {
      this.buildGoalBell(goal);
      return;
    }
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
  render({ player, gameState, keys = {}, enemies = [], spikes = [], numberState = null, stone = null, chaser = null, charge = null, bolts = null, sandbox = null }) {
    if (!this.levelGroup || !player) return;
    const now = performance.now();

    // Steinzeit-Zustand: kopfüber, Klebeschuhe, Leiter, Pfeile, Kiste, Farbe, Platz
    this.stone = stone;
    this.flip = stone ? stone.flipAngle : 0;
    this.gravSign = stone ? stone.gravitySign : 1;
    if (stone && this.avatar === this.caveman) {
      Object.assign(this.caveman.state, {
        sticky: stone.sticky,
        hitTimer: stone.hitTimer,
        onLadder: stone.onLadder,
      });
    }
    if (stone) {
      this.updateArrows(stone.arrows);
      this.updateItems(stone.items);
      this.updateColorStones(now);
      this.applyTint(stone.tint);
    }

    if (numberState && this.avatar === this.numberAvatar) this.numberAvatar.state = numberState;
    this.numberState = numberState;
    this.updatePlayer(player, gameState, keys);
    this.updateEnemies(enemies);
    this.updateSpikes(spikes);
    this.updateTRex(chaser, now);
    if (charge && this.avatar === this.funki) this.funki.state = charge;
    if (bolts) this.updateBolts(bolts, now);
    this.updateSandbox(sandbox);
    this.updateStorm(now);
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
    // kopfüber (Klebeschuhe) ist die Unterseite einer Plattform der Boden
    const upside = this.gravSign === -1;
    const feet = upside ? p.y : p.y + p.h;
    for (const plat of this.level.platforms) {
      if (plat.slope !== undefined) continue;
      const contact = upside ? plat.y + plat.h : plat.y;
      if (cx >= plat.x && cx <= plat.x + plat.w && Math.abs(feet - contact) < 2) return plat;
    }
    return null;
  }

  updatePlayer(p, gameState, keys) {
    const cx = p.x + p.w / 2;
    const feetY = this.gravSign === -1 ? wy(p.y) : wy(p.y + p.h);
    const ground = this.groundUnder(p);
    const surface = ground ? ground.surface : null;
    const metalFloor =
      surface === "ice" && this.theme.iceLook === "metal" && !(this.theme.railLook && ground.h > 6);
    const dust = this.theme.dust; // z. B. Mond: ballistische Staubbögen
    const tint = metalFloor ? TINT.spark : TINT[surface] || TINT.white;

    // Sand gibt nach: die Füße sinken ein Stück ein (Dämpfung sichtbar)
    this.sink = lerp(this.sink, surface === "sand" ? 3 : 0, 0.2);
    this.avatar.root.position.set(cx, feetY - this.sink, 0);
    // Kopfüber: Figur um die Querachse drehen; der Drehpunkt wandert dabei
    // von der Unterkante zur Oberkante der Spielfigur
    const flip = this.flip || 0;
    if (flip || this.avatar.root.rotation.x) {
      this.avatar.root.rotation.x = flip;
      this.avatar.root.position.y = wy(p.y + p.h) + (p.h * (1 - Math.cos(flip))) / 2;
    }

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
        if (t.pad) t.glow = 1;
        if (t.geyser) {
          // Fontäne: Wasser schießt mit dem Spieler nach oben
          for (let i = 0; i < 60; i++) {
            const a = Math.random() * Math.PI * 2;
            const rr = Math.random() * 10;
            this.particles.emit(
              cx + Math.cos(a) * rr, feetY, Math.sin(a) * rr,
              Math.cos(a) * 0.5, 4 + Math.random() * 5, Math.sin(a) * 0.5,
              40 + Math.random() * 20, 0.95, 0.18, 0.99, [0.8, 1.05, 1.25],
            );
          }
        }
        if (this.theme.spinFx) {
          // Spinjitzu: Figur wirbelt zweimal um sich selbst, Wirbelsturm steigt auf
          this.avatar.triggerSpin(42, 2);
          this.spinFx = 42;
          for (let i = 0; i < 48; i++) {
            const a = (i / 48) * Math.PI * 4;
            const r = 6 + i * 0.25;
            const sp = 1.6 + Math.random() * 0.8;
            this.particles.emit(
              cx + Math.cos(a) * r, feetY + 2 + i * 0.6, Math.sin(a) * r,
              -Math.sin(a) * sp, 1.2 + Math.random() * 1.8, Math.cos(a) * sp,
              34 + Math.random() * 14, 1, -0.01, 0.95, i % 3 ? TINT.ice : [1.3, 1.05, 0.5],
            );
          }
        }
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

    // Wirbel-Funken, solange die Spinjitzu-Drehung läuft
    if (this.spinFx > 0) {
      this.spinFx--;
      const a = this.spinFx * 0.9;
      for (let i = 0; i < 2; i++) {
        const ang = a + i * Math.PI;
        this.particles.emit(
          cx + Math.cos(ang) * 12, feetY + 8 + Math.random() * 30, Math.sin(ang) * 12,
          -Math.sin(ang) * 0.8, 0.4, Math.cos(ang) * 0.8,
          22, 0.9, 0, 0.92, i ? TINT.ice : [1.3, 1.05, 0.5],
        );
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
    // Förderbänder laufen: Textur verschieben, Rollen drehen
    for (const b of this.belts || []) {
      b.tex.offset.x -= (b.speed / 32) * (b.tex.repeat.x / (b.w / 32));
      for (const r of b.rollers) r.rotation.z -= b.speed * 0.25;
    }
    for (const t of this.trampolines) {
      // gedämpfte Feder: das Tuch schwingt nach dem Abprallen aus
      t.deflV += -t.defl * 0.28;
      t.deflV *= 0.82;
      t.defl += t.deflV;
      if (t.geyser) {
        // ständig aufsteigender Dampf
        if (Math.random() < 0.35) {
          this.particles.emit(
            t.g.position.x + (Math.random() - 0.5) * t.p.w * 0.6, t.g.position.y + 2, (Math.random() - 0.5) * 20,
            (Math.random() - 0.5) * 0.2, 0.6 + Math.random() * 0.5, 0, 60, 0.6, -0.004, 0.98,
          );
        }
        continue;
      }
      if (t.carpet) {
        // Schweben + Wellen (immer), Durchbiegen beim Aufprall
        const now = performance.now() / 1000 + t.ph;
        t.g.position.y = t.topY + 3 + Math.sin(now * 1.6) * 1.5;
        t.g.rotation.z = Math.sin(now * 1.1) * 0.03;
        const pos = t.matGeo.attributes.position;
        for (let i = 0; i < pos.count; i++) {
          const bx = t.base[i * 3];
          const x = bx / (t.W / 2);
          const z = t.base[i * 3 + 2] / (t.D / 2);
          const w = Math.max(0, 1 - x * x) * Math.max(0, 1 - z * z);
          pos.setY(i, Math.sin(bx * 0.12 - now * 4) * 1.1 * Math.abs(x) + t.defl * w);
        }
        pos.needsUpdate = true;
        t.matGeo.computeVertexNormals();
        t.tassels.forEach((q, i) => (q.position.y = Math.sin(now * 4 + i) * 0.8));
        if (Math.random() < 0.15) {
          this.particles.emit(
            t.g.position.x + (Math.random() - 0.5) * t.W, t.g.position.y - 2, (Math.random() - 0.5) * t.D,
            0, -0.2, 0, 30, 0.9, -0.005, 0.98, [1.3, 1.1, 0.5],
          );
        }
        continue;
      }
      if (t.pad) {
        // Stein federt nicht – dafür leuchtet und dreht die Spirale auf
        t.glow *= 0.95;
        t.spinner.rotation.y -= 0.02 + t.glow * 0.35;
        t.disc.material.opacity = 0.55 + t.glow * 0.45;
        t.light.intensity = 0.8 + t.glow * 4;
        t.spinner.scale.setScalar(1 + t.glow * 0.15);
        continue;
      }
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
    if (this.tower) {
      const tw = this.tower;
      tw.orb.material.emissiveIntensity = 0.5 + Math.sin(t * 3) * 0.2 + (done ? 2 : 0);
      if (done) {
        tw.t++;
        // Blitz flackert ein paar Mal, dann wandern Energie-Ringe nach unten
        tw.boltMat.opacity = tw.t < 50 ? (Math.random() < 0.6 ? 1 : 0.2) : Math.max(0, 1 - (tw.t - 50) / 30);
        if (tw.t === 1) this.stormFlash = 1;
        tw.light.intensity = 2 + tw.boltMat.opacity * 6;
        tw.rings.forEach((r, i) => {
          const k = ((tw.t / 40 + i / 3) % 1);
          r.position.y = 95 - k * 90;
          r.material.opacity = 0.8 * (1 - k);
        });
      } else {
        tw.t = 0;
        tw.boltMat.opacity = 0;
        tw.light.intensity = 1 + Math.sin(t * 3) * 0.3;
        tw.rings.forEach((r) => (r.material.opacity = 0));
      }
    }
    if (this.nest) {
      const n = this.nest;
      n.hatch = done ? Math.min(1, n.hatch + 0.012) : 0;
      // Eier wackeln, im Ziel springt die Schale auf und das Baby schaut heraus
      n.eggs.forEach((e, i) => (e.egg.rotation.x = Math.sin(t * (done ? 14 : 3) + i * 2) * (done ? 0.15 : 0.04)));
      const top = n.eggs[2].top;
      const k = clamp((n.hatch - 0.3) / 0.3, 0, 1);
      top.position.set(k * 5, k * 10, 0);
      top.rotation.z = -k * 1.2;
      n.baby.visible = n.hatch > 0.35;
      n.baby.position.y = 2 + clamp((n.hatch - 0.35) / 0.3, 0, 1) * 6;
      n.baby.rotation.z = Math.sin(t * 6) * 0.2;
    }
    if (this.rocket) {
      const r = this.rocket;
      const gp = this.goalGroup.position;
      if (done) {
        r.vy += 0.05;
        r.rocket.position.y += r.vy;
        r.glow.intensity = 4;
        r.glow.position.y = r.rocket.position.y;
        if (r.rocket.position.y < 700) {
          for (let i = 0; i < 4; i++) {
            this.particles.emit(
              gp.x + (Math.random() - 0.5) * 8, gp.y + r.rocket.position.y, r.Z + (Math.random() - 0.5) * 8,
              (Math.random() - 0.5) * 1.2, -2.5 - Math.random() * 2, (Math.random() - 0.5) * 1.2,
              34, 1, 0, 0.95, [1.3, 0.75, 0.3],
            );
          }
        }
      } else {
        // leises Vorglühen der Triebwerke
        r.glow.intensity = 0.6 + Math.sin(t * 6) * 0.3;
        if (Math.random() < 0.2) {
          this.particles.emit(gp.x + (Math.random() - 0.5) * 10, gp.y + 2, r.Z, (Math.random() - 0.5) * 0.4, 0.3, 0, 30, 0.6, -0.005, 0.97);
        }
      }
    }
    if (this.podium) {
      const place = done && this.stone ? this.stone.placement : 0;
      const pulse = 0.5 + Math.sin(t * 5) * 0.3;
      for (const k in this.podium.blocks) {
        const b = this.podium.blocks[k];
        b.mat.emissive.setHex(Number(k) === place ? 0xffb030 : 0x000000);
        b.mat.emissiveIntensity = pulse;
      }
      this.podium.glow.intensity = place ? 2.5 : 0;
      if (place) this.podium.glow.position.x = this.podium.blocks[place].x;
    }
    if (this.equals) {
      const eq = this.equals;
      eq.rays.rotation.z = t * (done ? 1.2 : 0.25);
      const pulse = 1 + Math.sin(t * 3) * 0.04;
      eq.bars.forEach((b) => b.scale.set(pulse, 1, 1));
      eq.glow.intensity = 1 + Math.sin(t * 3) * 0.3 + (done ? 2 : 0);
      if (done && !eq.result && this.numberState) {
        // Ergebnis: "= 7" – die eigene Zahl springt neben das Gleichheitszeichen
        eq.result = makeTextSprite(String(this.numberState.value), 34);
        eq.result.position.set(46, eq.cy, -8);
        this.goalGroup.add(eq.result);
        eq.resultT = 0;
      }
      if (eq.result) {
        eq.resultT = Math.min(1, eq.resultT + 0.06);
        const k = eq.resultT;
        eq.result.material.opacity = k;
        eq.result.position.y = eq.cy + Math.sin(k * Math.PI) * 10;
      }
    }
    if (this.trophy) {
      const tr = this.trophy;
      tr.lift = lerp(tr.lift, done ? 1 : 0, 0.05);
      tr.cup.rotation.y += done ? 0.12 : 0.012;
      tr.cup.position.y = 14 + tr.lift * 12 + Math.sin(t * 2) * 0.8;
      tr.star.rotation.y = t * 2;
      tr.glow.intensity = 1.2 + tr.lift * 3 + Math.sin(t * 3) * 0.2;
    }
    if (this.gate) {
      // Durchgang füllt sich mit goldenem Licht, Funkeln steigt auf
      const gt = this.gate;
      gt.open = lerp(gt.open, done ? 1 : 0, 0.05);
      const shimmer = 0.15 + Math.sin(t * 2) * 0.05;
      gt.doorMat.color.setRGB(0.08 + gt.open * 1.0 + shimmer * 0.3, 0.05 + gt.open * 0.8 + shimmer * 0.2, 0.12 + gt.open * 0.35);
      gt.glow.intensity = 0.6 + gt.open * 4;
      if (done && Math.random() < 0.5) {
        const gp = this.goalGroup.position;
        this.particles.emit(
          gp.x + (Math.random() - 0.5) * 26, gp.y + 4, -22,
          (Math.random() - 0.5) * 0.4, 1 + Math.random() * 1.5, Math.random() * 0.5,
          50, 1, -0.01, 0.99, [1.3, 1.05, 0.5],
        );
      }
    }
    if (this.cog) {
      // Großes Rad läuft langsam, im Ziel schnell; Ritzel mit Übersetzung R/r
      const c = this.cog;
      c.spin = lerp(c.spin, done ? 0.08 : 0.008, 0.03);
      c.big.rotation.z -= c.spin;
      c.small.rotation.z += (c.spin * c.R) / c.r;
      const beat = Math.pow(Math.max(0, Math.sin(t * (done ? 9 : 4))), 6); // Herzschlag
      c.core.scale.setScalar(1 + beat * 0.35);
      c.halo.scale.setScalar(70 + beat * 30 + (done ? 40 : 0));
      c.glow.intensity = 1.2 + beat * 1.5 + (done ? 2 : 0);
      if (done && Math.random() < 0.4) {
        const gp = this.goalGroup.position;
        this.particles.emit(
          gp.x + (Math.random() - 0.5) * 40, gp.y + 42 + (Math.random() - 0.5) * 40, -18,
          (Math.random() - 0.5) * 2, 1 + Math.random() * 2, (Math.random() - 0.5),
          30, 1, 0.1, 0.97, TINT.spark,
        );
      }
    }
    if (this.bell) {
      // Im Ziel holt der Schlagbalken aus und läutet die Glocke immer wieder
      const b = this.bell;
      if (done) {
        const cyc = (t * 0.9) % 1;
        // ausholen (weg von der Glocke) und zurückschwingen → Treffer
        b.striker.rotation.x = cyc < 0.25 ? -Math.sin((cyc / 0.25) * Math.PI) * 0.6 : 0;
        if (cyc >= 0.2 && !b.hit) {
          b.hit = true;
          b.ring = 1;
          b.waveT = 0;
        }
        if (cyc < 0.2) b.hit = false;
      } else {
        b.striker.rotation.x = Math.sin(t * 1.3) * 0.04;
      }
      b.ring *= 0.97;
      b.pivot.rotation.z = Math.sin(t * 9) * 0.12 * b.ring + Math.sin(t * 0.9) * 0.02;
      b.glow.intensity = 0.9 + b.ring * 3;
      b.waveT = (b.waveT ?? 9) + 0.016;
      b.waves.forEach((w, i) => {
        const k = b.waveT - i * 0.18;
        const on = k > 0 && k < 1.2;
        w.visible = on;
        if (!on) return;
        w.scale.setScalar(1 + k * 5);
        w.material.opacity = 0.6 * (1 - k / 1.2);
      });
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
    for (const g of this.gears) g.m.rotation.z += g.w;
    this.updateLab(now);
    this.updateJungle(now);
    if (this.campfire && Math.random() < 0.5) {
      const c = this.campfire;
      this.particles.emit(
        c.x + (Math.random() - 0.5) * 8, c.y, c.z + (Math.random() - 0.5) * 8,
        (Math.random() - 0.5) * 0.4, 0.8 + Math.random() * 1.2, (Math.random() - 0.5) * 0.4,
        40, 1, -0.01, 0.98, [1.3, 0.7, 0.3],
      );
    }
    if (this.castleFlag) {
      const fl = this.castleFlag;
      const pos = fl.geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = fl.base[i * 3];
        pos.setZ(i, Math.sin(x * 0.25 - now / 180) * x * 0.12);
      }
      pos.needsUpdate = true;
    }
    if (this.caravan) {
      // Karawane zieht langsam nach rechts, folgt dem Dünenprofil
      const cv = this.caravan;
      cv.x += 0.25;
      if (cv.x > this.level.worldWidth + 900) cv.x = -900;
      for (const c of cv.camels) {
        const x = cv.x - c.userData.off;
        c.position.set(x, cv.height(x, cv.z) - 2, cv.z);
        c.userData.legs.forEach((l, i) => (l.rotation.z = Math.sin(now / 260 + (i % 2) * Math.PI + (i > 1 ? 1.6 : 0)) * 0.35));
      }
    }
    if (this.oasisWater) this.oasisWater.material.envMapIntensity = 1.1 + Math.sin(now / 700) * 0.25;
    if (this.pendulum) {
      const pd = this.pendulum;
      pd.pivot.rotation.z = pd.amp * Math.cos(((2 * Math.PI) / pd.period) * (now / 1000));
    }
    if (this.clockHands) {
      // eine Minute Spielzeit = eine Stunde auf der Turmuhr
      const min = now / 1000;
      this.clockHands.minuteHand.rotation.z = -(min / 60) * Math.PI * 2;
      this.clockHands.hourHand.rotation.z = -(min / 720) * Math.PI * 2 - 1.2;
    }
    for (const v of this.steamVents) {
      v.t++;
      const k = v.t % v.every;
      if (k < 26 && k % 2 === 0) {
        this.particles.emit(
          v.x + (Math.random() - 0.5) * 4, v.y + 8, v.z,
          (Math.random() - 0.5) * 0.6, 1.6 + Math.random(), (Math.random() - 0.5) * 0.6,
          50, 0.55, -0.01, 0.97,
        );
      }
    }
    for (const l of this.lanterns) {
      const f = 0.85 + Math.sin(now / 110 + l.ph) * 0.08 + Math.sin(now / 37 + l.ph * 3) * 0.05;
      if (l.light) l.light.intensity = (l.base ?? 1.4) * f;
      l.fire.scale.y = f;
    }
    for (const [i, pl] of this.paperLanterns.entries()) pl.rotation.z = Math.sin(now / 900 + i * 1.7) * 0.08;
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
        if (a[i * 3 + 1] < (this.snow.minY ?? -100)) a[i * 3 + 1] = this.snow.maxY ?? 520;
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
    targetY = clamp(targetY, this.theme.sandbox ? -620 : -30, 4000);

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
    // kopfüber an der Decke: Blick nach unten auf die hängende Figur
    const flipK = (1 - Math.cos(this.flip || 0)) / 2;
    const fy = c.y + lerp(100, -20, flipK) - drop;

    // Leichter Seitenversatz: die Kamera "schaut" in Laufrichtung in die Tiefe
    const yaw = c.orbit - c.look * 0.0012;
    let px = fx + Math.sin(yaw) * c.dist;
    let pz = Math.cos(yaw) * c.dist;
    let py = fy + lerp(40, -30, flipK) + c.dist * 0.03;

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
