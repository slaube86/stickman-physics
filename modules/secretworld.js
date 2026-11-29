// secretworld.js – Die Geheimwelt: eine offene Blockwelt zum Bauen
//
// Wer im Blockwelt-Level (5) abstürzt, landet hier. Die Welt ist ein
// Raster aus Blöcken (Seitenansicht). Physik bleibt die normale 2D-Physik:
// Für die Kollision werden nur die Blöcke rund um die Figur zu Plattformen
// zusammengefasst (waagerechte Läufe pro Zeile → keine Kanten-Hänger).

export const S = 20; // Blockgröße in Spiel-Pixeln
export const COLS = 240;
export const ROWS = 64;
export const TOP = -300; // Spiel-y der obersten Zeile
export const WORLD_W = COLS * S;
export const BOTTOM = TOP + ROWS * S; // Unterkante der Welt (Spiel-y)

// Blocktypen (0 = Luft). `tex` = Name der Voxel-Textur in render3d.js
export const BLOCKS = [
  null,
  { id: 1, name: "Gras", tex: "grass", color: "#60a83e" },
  { id: 2, name: "Erde", tex: "dirt", color: "#805c3c" },
  { id: 3, name: "Stein", tex: "stone", color: "#848488" },
  { id: 4, name: "Holz", tex: "log", color: "#70503a" },
  { id: 5, name: "Bretter", tex: "plank", color: "#a87a4a" },
  { id: 6, name: "Blätter", tex: "leaves", color: "#468c32" },
  { id: 7, name: "Sand", tex: "sand", color: "#decc92" },
  { id: 8, name: "Ziegel", tex: "brick", color: "#96969c" },
  { id: 9, name: "Glas", tex: "ice", color: "#96ccf2" },
  { id: 10, name: "Schnee", tex: "snow", color: "#f4f8ff" },
  { id: 11, name: "Glibber", tex: "jelly", color: "#6ecd5a" },
  { id: 12, name: "Grundgestein", tex: "bedrock", color: "#2a2a2e" },
  { id: 13, name: "Gold", tex: "gold", color: "#ffd34a" },
];
export const BEDROCK = 12;
export const GLIBBER = 11;

// Hotbar: 0 = Spitzhacke, danach Blöcke zum Setzen
export const HOTBAR = [0, 1, 2, 3, 5, 4, 8, 9, 11];

const SAVE_KEY = "stickmanSecretWorld";

function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class SecretWorld {
  constructor() {
    this.grid = new Uint8Array(COLS * ROWS);
    this.version = 0; // zählt jede Änderung (für das Neuzeichnen)
    this.changed = []; // geänderte Zellen seit dem letzten Abholen
    if (!this.load()) this.generate(Date.now() % 100000);
  }

  idx(c, r) {
    return r * COLS + c;
  }
  get(c, r) {
    if (c < 0 || c >= COLS || r < 0) return 0;
    if (r >= ROWS) return BEDROCK;
    return this.grid[this.idx(c, r)];
  }
  set(c, r, id) {
    if (c < 0 || c >= COLS || r < 0 || r >= ROWS) return;
    this.grid[this.idx(c, r)] = id;
    this.version++;
    this.changed.push([c, r]);
  }

  // Spiel-Koordinaten ↔ Zelle
  cellAt(x, y) {
    return { c: Math.floor(x / S), r: Math.floor((y - TOP) / S) };
  }
  cellX(c) {
    return c * S;
  }
  cellY(r) {
    return TOP + r * S;
  }

  // ── Welt erzeugen ─────────────────────────────────────────
  generate(seed) {
    const rnd = seeded(seed);
    this.seed = seed;
    this.grid.fill(0);
    const ph = [rnd() * 10, rnd() * 10, rnd() * 10];
    const surfaceRow = (c) => {
      const h =
        Math.sin(c * 0.045 + ph[0]) * 6 +
        Math.sin(c * 0.11 + ph[1]) * 3 +
        Math.sin(c * 0.017 + ph[2]) * 9;
      return Math.round(34 - h); // Zeile 34 ≈ Spiel-y 380
    };
    const surf = [];
    for (let c = 0; c < COLS; c++) surf.push(surfaceRow(c));

    for (let c = 0; c < COLS; c++) {
      const top = surf[c];
      for (let r = top; r < ROWS; r++) {
        let id = 3;
        if (r === top) id = top < 22 ? 10 : 1; // hoch oben Schnee
        else if (r < top + 4) id = 2;
        if (r === ROWS - 1) id = BEDROCK;
        this.grid[this.idx(c, r)] = id;
      }
    }
    // Strand-Senke mit Sand
    const beach = 40 + Math.floor(rnd() * (COLS - 80));
    for (let c = beach - 8; c < beach + 8; c++) {
      for (let r = surf[c]; r < surf[c] + 3; r++) if (this.grid[this.idx(c, r)]) this.grid[this.idx(c, r)] = 7;
    }
    // Höhlen: Würmer, die sich durch den Stein graben
    for (let w = 0; w < 14; w++) {
      let x = rnd() * COLS;
      let y = 40 + rnd() * 18;
      let a = rnd() * Math.PI * 2;
      for (let step = 0; step < 70; step++) {
        a += (rnd() - 0.5) * 0.7;
        x += Math.cos(a);
        y += Math.sin(a) * 0.6;
        y = Math.max(surf[Math.floor(Math.max(0, Math.min(COLS - 1, x)))] + 5, Math.min(ROWS - 3, y));
        const rad = 1 + rnd() * 1.6;
        for (let dc = -2; dc <= 2; dc++) {
          for (let dr = -2; dr <= 2; dr++) {
            if (dc * dc + dr * dr > rad * rad) continue;
            const cc = Math.floor(x) + dc;
            const rr = Math.floor(y) + dr;
            if (cc < 0 || cc >= COLS || rr >= ROWS - 1) continue;
            this.grid[this.idx(cc, rr)] = 0;
          }
        }
      }
    }
    // Goldadern tief im Stein
    for (let i = 0; i < 40; i++) {
      const c = Math.floor(rnd() * COLS);
      const r = 44 + Math.floor(rnd() * 18);
      if (this.grid[this.idx(c, r)] === 3) this.grid[this.idx(c, r)] = 13;
    }
    // Bäume auf Gras
    for (let c = 4; c < COLS - 4; c += 5 + Math.floor(rnd() * 7)) {
      const top = surf[c];
      if (this.grid[this.idx(c, top)] !== 1) continue;
      const h = 4 + Math.floor(rnd() * 3);
      for (let k = 1; k <= h; k++) this.grid[this.idx(c, top - k)] = 4;
      const crown = top - h;
      for (let dc = -2; dc <= 2; dc++) {
        for (let dr = -2; dr <= 1; dr++) {
          if (Math.abs(dc) === 2 && (dr === -2 || dr === 1)) continue;
          const cc = c + dc;
          const rr = crown + dr;
          if (this.grid[this.idx(cc, rr)] === 0) this.grid[this.idx(cc, rr)] = 6;
        }
      }
    }
    this.spawnC = this.findSpawn();
    this.version++;
    this.changed = [];
  }

  // ── Speichern / Laden ─────────────────────────────────────
  save() {
    try {
      // einfache Lauflängen-Kodierung: "id*anzahl,"
      let out = "";
      let prev = this.grid[0];
      let n = 0;
      for (let i = 0; i < this.grid.length; i++) {
        if (this.grid[i] === prev) n++;
        else {
          out += `${prev}*${n},`;
          prev = this.grid[i];
          n = 1;
        }
      }
      out += `${prev}*${n}`;
      localStorage.setItem(SAVE_KEY, JSON.stringify({ v: 1, cols: COLS, rows: ROWS, data: out }));
    } catch {
      // Speicher voll oder nicht verfügbar – ignorieren
    }
  }

  load() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return false;
      const d = JSON.parse(raw);
      if (d.cols !== COLS || d.rows !== ROWS) return false;
      let i = 0;
      for (const part of d.data.split(",")) {
        const [id, n] = part.split("*").map(Number);
        this.grid.fill(id, i, i + n);
        i += n;
      }
      this.spawnC = this.findSpawn();
      return i === this.grid.length;
    } catch {
      return false;
    }
  }

  reset() {
    this.generate(Date.now() % 100000);
    this.save();
  }

  // Startspalte nahe der Mitte, auf der kein Baum steht
  findSpawn() {
    const mid = Math.floor(COLS / 2);
    for (let d = 0; d < COLS / 2; d++) {
      for (const c of [mid + d, mid - d]) {
        const top = this.get(c, this.surfaceRowAt(c));
        if (top !== 4 && top !== 6) return c;
      }
    }
    return mid;
  }

  // Oberste feste Zeile einer Spalte (für den Startpunkt)
  surfaceRowAt(c) {
    for (let r = 0; r < ROWS; r++) if (this.get(c, r)) return r;
    return ROWS - 1;
  }

  // ── Kollision: Blöcke um (x, y) als zusammengefasste Plattformen ─────
  nearbyPlatforms(px, py, rangeC = 5, rangeR = 6) {
    const { c: pc, r: pr } = this.cellAt(px, py);
    const out = [];
    for (let r = pr - rangeR; r <= pr + rangeR; r++) {
      if (r < 0) continue;
      let start = -1;
      let jelly = false;
      for (let c = pc - rangeC; c <= pc + rangeC + 1; c++) {
        const id = c <= pc + rangeC ? this.get(c, r) : 0;
        const solid = id !== 0;
        // Glibber federt: eigener Abschnitt mit Trampolin-Oberfläche
        const isJelly = id === GLIBBER;
        if (solid && start < 0) {
          start = c;
          jelly = isJelly;
        } else if (start >= 0 && (!solid || isJelly !== jelly)) {
          out.push({ x: start * S, y: this.cellY(r), w: (c - start) * S, h: S, surface: jelly ? "trampolin" : "normal" });
          start = solid ? c : -1;
          jelly = isJelly;
        }
      }
    }
    // Weltränder als Wände
    out.push({ x: -40, y: TOP - 400, w: 40, h: ROWS * S + 800, surface: "normal" });
    out.push({ x: WORLD_W, y: TOP - 400, w: 40, h: ROWS * S + 800, surface: "normal" });
    return out;
  }
}
