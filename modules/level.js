// level.js – Level-Daten und Welt-Scrolling

export const LEVELS = [
  // Level 1 – Tutorial: Laufen & Springen
  {
    id: 1,
    name: "Tutorial",
    theme: "normal",
    view: "3d", // wird mit Three.js räumlich dargestellt (Physik bleibt 2D)
    music: "homecoming", // gleitendes Neo-Soul-Pad statt Chiptune
    spawnX: 50,
    spawnY: 300,
    platforms: [
      // Boden
      { x: 0, y: 370, w: 300, h: 30, surface: "normal" },
      { x: 350, y: 370, w: 200, h: 30, surface: "normal" },
      { x: 600, y: 370, w: 400, h: 30, surface: "normal" },
      // Plattformen
      { x: 250, y: 300, w: 80, h: 15, surface: "normal" },
      { x: 450, y: 260, w: 80, h: 15, surface: "normal" },
      { x: 650, y: 300, w: 80, h: 15, surface: "normal" },
      // Höhere Plattformen
      { x: 800, y: 240, w: 100, h: 15, surface: "normal" },
      { x: 950, y: 310, w: 120, h: 15, surface: "normal" },
      // Boden weiter
      { x: 1050, y: 370, w: 400, h: 30, surface: "normal" },
      // Ziel-Plattform
      { x: 1350, y: 300, w: 80, h: 15, surface: "normal" },
    ],
    coins: [
      { x: 280, y: 275 },
      { x: 480, y: 235 },
      { x: 680, y: 275 },
      { x: 840, y: 215 },
      { x: 1000, y: 285 },
      { x: 1200, y: 345 },
    ],
    learnTriggers: [
      { x: 200, y: 340, w: 40, h: 40, factId: "gravity", triggered: false },
      {
        x: 450,
        y: 230,
        w: 40,
        h: 40,
        factId: "potential_energy",
        triggered: false,
      },
    ],
    goal: { x: 1360, y: 270, w: 60, h: 30 },
    worldWidth: 1500,
  },

  // Level 6 – Weltraum/Mond
  {
    id: 6,
    name: "Weltraum/Mond",
    theme: "space",
    view: "3d", // Mondkrater in 3D (Physik bleibt 2D)
    look3d: "moon", // Astronaut, Mondbasis, Erde am Himmel
    music: "moon", // "Schwerelos"
    spawnX: 100,
    spawnY: 300,
    gravity: 0.15, // sehr geringe Schwerkraft
    starField: { count: 80, minR: 0.5, maxR: 1.8 }, // für zufällige Sterne
    platforms: [
      // Startplattform (Mondboden)
      { x: 0, y: 370, w: 300, h: 30, surface: "normal" },
      // Schwebende Plattformen
      { x: 200, y: 270, w: 80, h: 15, surface: "normal" },
      { x: 350, y: 200, w: 80, h: 15, surface: "normal" },
      { x: 500, y: 130, w: 80, h: 15, surface: "normal" },
      { x: 650, y: 70, w: 80, h: 15, surface: "normal" },
      { x: 800, y: 120, w: 80, h: 15, surface: "normal" },
      { x: 950, y: 200, w: 80, h: 15, surface: "normal" },
      // Zielplattform (Mondbasis)
      { x: 1100, y: 270, w: 120, h: 20, surface: "normal" },
    ],
    coins: [
      { x: 230, y: 245 },
      { x: 380, y: 175 },
      { x: 530, y: 105 },
      { x: 680, y: 45 },
      { x: 830, y: 95 },
      { x: 980, y: 175 },
    ],
    learnTriggers: [
      {
        x: 120,
        y: 340,
        w: 40,
        h: 40,
        factId: "moon_gravity",
        triggered: false,
      },
      { x: 700, y: 40, w: 40, h: 40, factId: "space_jump", triggered: false },
    ],
    goal: { x: 1150, y: 240, w: 60, h: 30 },
    worldWidth: 1300,
    worldTop: -200, // vertikales Scrolling aktivieren
  },

  // Level 2 – Eishöhle
  {
    id: 2,
    name: "Eishöhle",
    theme: "ice",
    view: "3d", // Eishöhle in 3D (Physik bleibt 2D)
    music: "icecave", // "Eiskristall" – gleitendes Pad mit Glocken
    spawnX: 50,
    spawnY: 300,
    platforms: [
      // Startboden (normal)
      { x: 0, y: 370, w: 200, h: 30, surface: "normal" },
      // Eis-Boden
      { x: 250, y: 370, w: 300, h: 30, surface: "ice" },
      { x: 600, y: 370, w: 250, h: 30, surface: "ice" },
      // Eis-Plattformen
      { x: 350, y: 290, w: 90, h: 15, surface: "ice" },
      { x: 550, y: 250, w: 90, h: 15, surface: "ice" },
      // Sand-Bereich
      { x: 900, y: 370, w: 200, h: 30, surface: "sand" },
      { x: 950, y: 300, w: 80, h: 15, surface: "sand" },
      // Weiterer Boden
      { x: 1150, y: 370, w: 350, h: 30, surface: "normal" },
      // Trampolin!
      { x: 1250, y: 365, w: 60, h: 10, surface: "trampolin" },
      // Hohe Zielplattform
      { x: 1350, y: 240, w: 100, h: 15, surface: "normal" },
    ],
    coins: [
      { x: 300, y: 345 },
      { x: 400, y: 345 },
      { x: 380, y: 265 },
      { x: 580, y: 225 },
      { x: 700, y: 345 },
      { x: 980, y: 275 },
      { x: 1280, y: 340 },
      { x: 1390, y: 215 },
    ],
    learnTriggers: [
      { x: 300, y: 340, w: 40, h: 40, factId: "friction", triggered: false },
      { x: 930, y: 340, w: 40, h: 40, factId: "damping", triggered: false },
      { x: 1260, y: 330, w: 40, h: 40, factId: "elasticity", triggered: false },
    ],
    goal: { x: 1370, y: 210, w: 60, h: 30 },
    worldWidth: 1550,
  },

  // Level 3 – Sprungturm
  {
    id: 3,
    name: "Sprungturm",
    theme: "normal",
    view: "3d", // 3D über den Wolken (Physik bleibt 2D)
    look3d: "tower", // eigenes 3D-Theme, 2D-Theme bleibt "normal"
    music: "tower", // "Aufwind" – Bass steigt wie der Turm
    spawnX: 50,
    spawnY: 300,
    platforms: [
      { x: 0, y: 370, w: 200, h: 30, surface: "normal" },
      { x: 150, y: 320, w: 80, h: 15, surface: "normal" },
      { x: 280, y: 270, w: 80, h: 15, surface: "normal" },
      { x: 400, y: 220, w: 80, h: 15, surface: "normal" },
      { x: 520, y: 170, w: 80, h: 15, surface: "normal" },
      { x: 650, y: 130, w: 100, h: 15, surface: "normal" },
      // Abstieg
      { x: 800, y: 180, w: 80, h: 15, surface: "normal" },
      { x: 920, y: 240, w: 80, h: 15, surface: "normal" },
      { x: 1040, y: 300, w: 80, h: 15, surface: "normal" },
      { x: 1150, y: 370, w: 300, h: 30, surface: "normal" },
      // Trampolin-Kette
      { x: 1200, y: 365, w: 50, h: 10, surface: "trampolin" },
      { x: 1350, y: 250, w: 80, h: 15, surface: "normal" },
    ],
    coins: [
      { x: 180, y: 295 },
      { x: 310, y: 245 },
      { x: 430, y: 195 },
      { x: 550, y: 145 },
      { x: 690, y: 105 },
      { x: 840, y: 155 },
      { x: 950, y: 215 },
      { x: 1070, y: 275 },
      { x: 1230, y: 340 },
      { x: 1380, y: 225 },
    ],
    learnTriggers: [
      {
        x: 530,
        y: 140,
        w: 40,
        h: 40,
        factId: "potential_energy",
        triggered: false,
      },
      {
        x: 690,
        y: 100,
        w: 40,
        h: 40,
        factId: "kinetic_energy",
        triggered: false,
      },
    ],
    goal: { x: 1360, y: 220, w: 60, h: 30 },
    worldWidth: 1500,
  },

  // Level 4 – Wall-E findet Eve
  {
    id: 4,
    name: "Wall-E findet Eve",
    theme: "walle",
    view: "3d", // Schrottplatz in 3D (Physik bleibt 2D)
    look3d: "junkyard", // eigener Roboter "Schrotti" + Ziel "Lumi"
    music: "junkyard", // "Schrottplatz-Serenade"
    spawnX: 50,
    spawnY: 300,
    platforms: [
      // Schrottplatz-Start
      { x: 0, y: 370, w: 250, h: 30, surface: "normal" },
      { x: 200, y: 320, w: 70, h: 15, surface: "normal" },
      { x: 320, y: 370, w: 150, h: 30, surface: "sand" },
      // Müllberge
      { x: 500, y: 340, w: 100, h: 30, surface: "normal" },
      { x: 550, y: 290, w: 70, h: 15, surface: "normal" },
      { x: 650, y: 370, w: 120, h: 30, surface: "normal" },
      // Trampolin-Sprungfeld (Wall-E Pressblock)
      { x: 800, y: 365, w: 60, h: 10, surface: "trampolin" },
      // Plattformen hoch zu Eve
      { x: 900, y: 300, w: 90, h: 15, surface: "normal" },
      { x: 1020, y: 370, w: 200, h: 30, surface: "normal" },
      { x: 1060, y: 310, w: 80, h: 15, surface: "normal" },
      // Eis-Rutsche (glatter Metall-Boden)
      { x: 1250, y: 370, w: 250, h: 30, surface: "ice" },
      { x: 1300, y: 310, w: 70, h: 15, surface: "ice" },
      // Letzter Sprung zu Eve
      { x: 1530, y: 370, w: 200, h: 30, surface: "normal" },
      { x: 1580, y: 310, w: 80, h: 15, surface: "normal" },
      { x: 1700, y: 280, w: 100, h: 15, surface: "normal" },
    ],
    coins: [
      { x: 230, y: 295 },
      { x: 380, y: 345 },
      { x: 540, y: 315 },
      { x: 580, y: 265 },
      { x: 700, y: 345 },
      { x: 830, y: 340 },
      { x: 940, y: 275 },
      { x: 1100, y: 285 },
      { x: 1330, y: 285 },
      { x: 1620, y: 285 },
      { x: 1740, y: 255 },
    ],
    learnTriggers: [
      {
        x: 340,
        y: 340,
        w: 40,
        h: 40,
        factId: "walle_energy",
        triggered: false,
      },
      { x: 810, y: 330, w: 40, h: 40, factId: "walle_solar", triggered: false },
      {
        x: 1270,
        y: 340,
        w: 40,
        h: 40,
        factId: "walle_friction_metal",
        triggered: false,
      },
    ],
    goal: { x: 1710, y: 250, w: 60, h: 30 },
    worldWidth: 1850,
  },

  // Level 5 – Minecraft: Turm nach oben
  {
    id: 5,
    name: "Minecraft Turm",
    theme: "minecraft",
    view: "3d", // Blockwelt in 3D (Physik bleibt 2D)
    look3d: "voxel", // eigene Figur "Kumpel" + Schatztruhe als Ziel
    music: "voxel", // "Blockwelt"
    spawnX: 250,
    spawnY: 300,
    worldTop: -700,
    platforms: [
      // Gras-Boden
      { x: 100, y: 370, w: 600, h: 30, surface: "normal" },

      // Aufstieg Phase 1 – Blockstufen (zigzag, 80px Abstände)
      { x: 430, y: 290, w: 150, h: 15, surface: "normal" },
      { x: 180, y: 210, w: 160, h: 15, surface: "normal" },
      { x: 400, y: 130, w: 180, h: 15, surface: "sand" },
      { x: 230, y: 50, w: 160, h: 15, surface: "normal" },
      { x: 400, y: -30, w: 150, h: 15, surface: "ice" },
      { x: 180, y: -110, w: 160, h: 15, surface: "normal" },

      // Slime-Block Boost
      { x: 400, y: -170, w: 80, h: 10, surface: "trampolin" },

      // Aufstieg Phase 2 – nach dem Boost
      { x: 180, y: -270, w: 160, h: 15, surface: "normal" },
      { x: 400, y: -350, w: 150, h: 15, surface: "normal" },
      { x: 180, y: -400, w: 160, h: 15, surface: "ice" },

      // Gipfel – Creeper wartet!
      { x: 330, y: -480, w: 200, h: 15, surface: "normal" },
    ],
    coins: [
      { x: 490, y: 265 },
      { x: 250, y: 185 },
      { x: 480, y: 105 },
      { x: 230, y: 25 },
      { x: 460, y: -55 },
      { x: 250, y: -135 },
      { x: 430, y: -195 },
      { x: 250, y: -295 },
      { x: 460, y: -375 },
      { x: 250, y: -455 },
      { x: 420, y: -505 },
    ],
    learnTriggers: [
      { x: 220, y: 20, w: 40, h: 40, factId: "mc_gravity", triggered: false },
      { x: 410, y: -200, w: 40, h: 40, factId: "mc_slime", triggered: false },
      { x: 190, y: -460, w: 40, h: 40, factId: "mc_sand", triggered: false },
    ],
    goal: { x: 390, y: -510, w: 60, h: 30 },
    worldWidth: 800,
  },

  // Level 8 – Clockwork Cog
  {
    id: 8,
    name: "Clockwork Cog",
    theme: "clockwork",
    view: "3d", // Uhrturm von innen in 3D (Physik bleibt 2D)
    music: "uhrwerk", // "Uhrwerk" – Spieluhr mit Tick-Tack
    spawnX: 50,
    spawnY: 300,
    platforms: [
      // ─── Sektion 1: Eingang ─────────────────────────────────
      { x: 0,    y: 370, w: 250, h: 30, surface: "normal" },
      { x: 195,  y: 315, w: 80,  h: 15, surface: "normal" },
      { x: 320,  y: 370, w: 200, h: 30, surface: "normal" },
      // ─── Sektion 2: Getriebe-Kammer ─────────────────────────
      { x: 565,  y: 320, w: 80,  h: 15, surface: "normal" },
      { x: 690,  y: 265, w: 80,  h: 15, surface: "normal" },
      { x: 815,  y: 320, w: 80,  h: 15, surface: "normal" },
      { x: 940,  y: 370, w: 200, h: 30, surface: "normal" },
      { x: 970,  y: 365, w: 55,  h: 10, surface: "trampolin" },
      // ─── Sektion 3: Pendel-Halle ────────────────────────────
      { x: 1150, y: 305, w: 90,  h: 15, surface: "normal" },
      { x: 1330, y: 250, w: 80,  h: 15, surface: "normal" },
      { x: 1500, y: 305, w: 80,  h: 15, surface: "normal" },
      { x: 1625, y: 370, w: 180, h: 30, surface: "normal" },
      // ─── Sektion 4: Uhrzifferblatt (Eisplattformen) ─────────
      { x: 1660, y: 310, w: 90,  h: 15, surface: "ice" },
      { x: 1800, y: 255, w: 90,  h: 15, surface: "ice" },
      { x: 1940, y: 310, w: 90,  h: 15, surface: "ice" },
      // ─── Sektion 5: Meister-Zahnrad / Ziel ──────────────────
      { x: 2080, y: 370, w: 220, h: 30, surface: "sand" },
      { x: 2105, y: 305, w: 120, h: 15, surface: "normal" },
    ],
    coins: [
      { x: 237,  y: 290 },
      { x: 385,  y: 345 },
      { x: 605,  y: 295 },
      { x: 730,  y: 240 },
      { x: 855,  y: 295 },
      { x: 997,  y: 340 },
      { x: 1195, y: 280 },
      { x: 1370, y: 225 },
      { x: 1540, y: 280 },
      { x: 1705, y: 285 },
      { x: 1845, y: 230 },
      { x: 1985, y: 285 },
      { x: 2165, y: 280 },
    ],
    learnTriggers: [
      { x: 600,  y: 290, w: 40, h: 40, factId: "cw_rotation",   triggered: false },
      { x: 1350, y: 220, w: 40, h: 40, factId: "cw_pendulum",   triggered: false },
      { x: 1680, y: 280, w: 40, h: 40, factId: "cw_gear_ratio", triggered: false },
    ],
    goal: { x: 2135, y: 275, w: 60, h: 30 },
    worldWidth: 2350,
    enemies: [
      { x: 820,  platformY: 320, patrolLeft: 820,  patrolRight: 890,  speed: 1.5 },
      { x: 960,  platformY: 370, patrolLeft: 945,  patrolRight: 1130, speed: 1.8 },
      { x: 1160, platformY: 305, patrolLeft: 1155, patrolRight: 1235, speed: 1.4 },
      { x: 1340, platformY: 250, patrolLeft: 1335, patrolRight: 1405, speed: 1.7 },
      { x: 2090, platformY: 370, patrolLeft: 2085, patrolRight: 2290, speed: 2.0 },
      { x: 2115, platformY: 305, patrolLeft: 2110, patrolRight: 2220, speed: 1.5 },
    ],
  },

  // Level 9 – Persische Wüste
  {
    id: 9,
    name: "Persische Wüste",
    theme: "desert",
    view: "3d", // Wüste bei Sonnenuntergang in 3D (Physik bleibt 2D)
    music: "wuestenwind", // "Wüstenwind" – Hijaz-Tonleiter, Oud, Darbuka
    spawnX: 50,
    spawnY: 300,
    platforms: [
      // ─── Sektion 1: Sanddünen-Start ─────────────────────────
      { x: 0,    y: 370, w: 220, h: 30, surface: "sand" },
      { x: 255,  y: 340, w: 100, h: 15, surface: "sand" },
      { x: 400,  y: 370, w: 160, h: 30, surface: "sand" },
      // ─── Sektion 2: Felsoase ─────────────────────────────────
      { x: 600,  y: 295, w: 90,  h: 15, surface: "normal" },
      { x: 730,  y: 230, w: 80,  h: 15, surface: "normal" },
      { x: 860,  y: 370, w: 145, h: 30, surface: "sand" },
      // ─── Sektion 3: Tiefe Wüste ──────────────────────────────
      { x: 870,  y: 365, w: 55,  h: 10, surface: "trampolin" },
      { x: 1060, y: 295, w: 90,  h: 15, surface: "sand" },
      { x: 1200, y: 370, w: 355, h: 30, surface: "sand" },
      // ─── Sektion 4: Persisches Tor ───────────────────────────
      { x: 1255, y: 365, w: 55,  h: 10, surface: "trampolin" },
      { x: 1380, y: 245, w: 100, h: 15, surface: "normal" },
      { x: 1530, y: 305, w: 120, h: 15, surface: "sand" },
    ],
    coins: [
      { x: 295, y: 315 },
      { x: 470, y: 345 },
      { x: 635, y: 270 },
      { x: 760, y: 205 },
      { x: 905, y: 340 },
      { x: 1100, y: 270 },
      { x: 1245, y: 345 },
      { x: 1300, y: 335 },
      { x: 1420, y: 220 },
      { x: 1565, y: 280 },
    ],
    learnTriggers: [
      { x: 450,  y: 340, w: 40, h: 40, factId: "desert_sand",  triggered: false },
      { x: 740,  y: 200, w: 40, h: 40, factId: "desert_heat",  triggered: false },
      { x: 880,  y: 330, w: 40, h: 40, factId: "desert_oasis", triggered: false },
    ],
    goal: { x: 1550, y: 275, w: 60, h: 30 },
    worldWidth: 1700,
    enemies: [
      { x: 280,  platformY: 340, patrolLeft: 258,  patrolRight: 350,  speed: 1.3 },
      { x: 870,  platformY: 370, patrolLeft: 865,  patrolRight: 1000, speed: 1.5 },
      { x: 1070, platformY: 295, patrolLeft: 1063, patrolRight: 1145, speed: 1.2 },
      { x: 1215, platformY: 370, patrolLeft: 1203, patrolRight: 1550, speed: 1.7 },
    ],
  },

  // Level 10 – Skatepark
  {
    id: 10,
    name: "Skatepark",
    theme: "skatepark",
    view: "3d", // Skatepark in der Abenddämmerung in 3D (Physik bleibt 2D)
    music: "halfpipe", // "Halfpipe" – Lo-fi-Hip-Hop
    spawnX: 50,
    spawnY: 310,
    platforms: [
      // ─── Sektion 1: Anfahrt ──────────────────────────────────
      { x: 0,   y: 370, w: 380, h: 30, surface: "normal" },
      // Trampolin-Absprung zum Halfpipe-Lip
      { x: 375, y: 362, w: 55,  h: 10, surface: "trampolin" },

      // ─── Sektion 2: Halfpipe ─────────────────────────────────
      // Linker Lip (Einstieg)
      { x: 385, y: 260, w: 75,  h: 10, surface: "normal" },
      // Linke Wand – steil (y=270 → y=348 über 60px)
      { x: 450, y: 270, w: 60,  slope: 1.3,  surface: "ice" },
      // Linke Wand – sanft (y=348 → y=365 über 50px)
      { x: 510, y: 348, w: 50,  slope: 0.34, surface: "ice" },
      // Flacher Boden
      { x: 560, y: 365, w: 80,  h: 8,        surface: "ice" },
      // Rechte Wand – sanft (y=365 → y=348 über 50px)
      { x: 640, y: 365, w: 50,  slope: -0.34, surface: "ice" },
      // Rechte Wand – steil (y=348 → y=270 über 60px)
      { x: 690, y: 348, w: 60,  slope: -1.3,  surface: "ice" },
      // Rechter Lip (Ausfahrt)
      { x: 750, y: 260, w: 75,  h: 10, surface: "normal" },

      // ─── Sektion 3: Rails ────────────────────────────────────
      { x: 825,  y: 370, w: 600, h: 30, surface: "normal" },
      // Stufe 1 vor Rail
      { x: 870,  y: 345, w: 80,  h: 10, surface: "normal" },
      // Rail 1 (Schiene – Eis, sehr dünn)
      { x: 960,  y: 328, w: 150, h: 5,  surface: "ice" },
      // Stufe 2
      { x: 1175, y: 335, w: 80,  h: 10, surface: "normal" },
      // Rail 2 (höher)
      { x: 1260, y: 308, w: 160, h: 5,  surface: "ice" },

      // ─── Sektion 4: Street / Ziel ────────────────────────────
      { x: 1425, y: 370, w: 600, h: 30, surface: "normal" },
      { x: 1460, y: 360, w: 55,  h: 10, surface: "trampolin" },
      { x: 1560, y: 295, w: 100, h: 15, surface: "normal" },
      { x: 1700, y: 360, w: 55,  h: 10, surface: "trampolin" },
      { x: 1810, y: 268, w: 120, h: 15, surface: "normal" },
    ],
    coins: [
      { x: 430,  y: 235 },  // über linkem Lip
      { x: 480,  y: 320 },  // linke steile Wand
      { x: 530,  y: 348 },  // linke sanfte Wand
      { x: 600,  y: 350 },  // Boden
      { x: 660,  y: 348 },  // rechte sanfte Wand
      { x: 710,  y: 310 },  // rechte steile Wand
      { x: 760,  y: 235 },  // über rechtem Lip
      { x: 1000, y: 304 },  // Rail 1
      { x: 1090, y: 304 },  // Rail 1 Ende
      { x: 1295, y: 284 },  // Rail 2
      { x: 1400, y: 284 },  // Rail 2 Ende
      { x: 1600, y: 270 },  // nach Kicker
      { x: 1850, y: 243 },  // Zielbereich
    ],
    learnTriggers: [
      { x: 490,  y: 288, w: 40, h: 40, factId: "skate_halfpipe", triggered: false },
      { x: 990,  y: 298, w: 40, h: 40, factId: "skate_rail",     triggered: false },
      { x: 600,  y: 318, w: 40, h: 40, factId: "skate_momentum", triggered: false },
    ],
    goal: { x: 1830, y: 238, w: 60, h: 30 },
    worldWidth: 2050,
  },

  // Level 11 – Zahlenland (Eis & Sand)
  {
    id: 11,
    name: "Zahlenland",
    theme: "numbers",
    view: "3d", // Zahlenland in 3D (Physik bleibt 2D)
    music: "zahlenreise", // "Zahlenreise" – Glockenspiel zählt nach oben
    spawnX: 50,
    spawnY: 300,
    numberMode: true,       // Spieler ist eine Ziffer, Münzen lassen sie wachsen
    enemyMode: "damage",    // Gegner ziehen ab statt automatisch gekickt zu werden
    platforms: [
      // ─── Sektion 1: Sandboden (Start) ───────────────────────
      { x: 0,    y: 370, w: 300, h: 30, surface: "sand" },
      // ─── Sektion 2: Eistreppe nach oben ─────────────────────
      { x: 345,  y: 325, w: 95,  h: 15, surface: "ice"  },
      { x: 485,  y: 280, w: 95,  h: 15, surface: "ice"  },
      { x: 625,  y: 235, w: 95,  h: 15, surface: "sand" },
      { x: 765,  y: 190, w: 95,  h: 15, surface: "ice"  },
      // ─── Sektion 3: Sand-Plateau (Gegner & Eiszapfen) ───────
      { x: 860,  y: 190, w: 250, h: 20, surface: "sand" },
      // ─── Sektion 4: Zweite Treppe ───────────────────────────
      { x: 1155, y: 150, w: 100, h: 15, surface: "ice"  },
      { x: 1300, y: 105, w: 100, h: 15, surface: "sand" },
      { x: 1445, y: 60,  w: 100, h: 15, surface: "ice"  },
      // ─── Sektion 5: Hoch-Plateau mit Trampolin ──────────────
      { x: 1545, y: 60,  w: 220, h: 20, surface: "sand" },
      { x: 1590, y: 55,  w: 55,  h: 10, surface: "trampolin" },
      // ─── Sektion 6: Aufstieg zum Gleichheitszeichen ─────────
      { x: 1810, y: 0,   w: 120, h: 15, surface: "ice"  },
      { x: 1970, y: -60, w: 200, h: 20, surface: "sand" },
    ],
    coins: [
      { x: 150,  y: 340 },
      { x: 390,  y: 295 },
      { x: 530,  y: 250 },
      { x: 670,  y: 205 },
      { x: 810,  y: 160 },
      { x: 900,  y: 160 },
      { x: 1060, y: 160 },
      { x: 1200, y: 120 },
      { x: 1345, y: 75  },
      { x: 1490, y: 30  },
      { x: 1660, y: 20  },
      { x: 1860, y: -30 },
    ],
    // Fallende Eiszapfen: hängen bei y, stürzen bis floorY, danach Reset
    spikes: [
      { x: 930,  y: 60,   floorY: 190, cycle: 170, phase: 0   },
      { x: 1040, y: 60,   floorY: 190, cycle: 170, phase: 85  },
      { x: 1210, y: 20,   floorY: 150, cycle: 200, phase: 40  },
      { x: 1350, y: -30,  floorY: 105, cycle: 200, phase: 120 },
      { x: 1610, y: -60,  floorY: 60,  cycle: 180, phase: 60  },
      { x: 1700, y: -60,  floorY: 60,  cycle: 180, phase: 150 },
      { x: 1870, y: -120, floorY: 0,   cycle: 190, phase: 30  },
    ],
    learnTriggers: [
      { x: 360,  y: 285, w: 40, h: 40, factId: "math_plus",  triggered: false },
      { x: 940,  y: 150, w: 40, h: 40, factId: "math_minus", triggered: false },
      { x: 1690, y: 20,  w: 40, h: 40, factId: "math_ten",   triggered: false },
    ],
    goal: { x: 2020, y: -100, w: 70, h: 36 },
    worldWidth: 2250,
    worldTop: -420,
    enemies: [
      { x: 900,  platformY: 190, patrolLeft: 865,  patrolRight: 1105, speed: 1.4 },
      // Rechte Hälfte der Stufe – links bleibt eine sichere Landezone
      { x: 1350, platformY: 105, patrolLeft: 1340, patrolRight: 1397, speed: 1.1 },
      { x: 1560, platformY: 60,  patrolLeft: 1550, patrolRight: 1650, speed: 1.5 },
      { x: 1670, platformY: 60,  patrolLeft: 1660, patrolRight: 1762, speed: 1.2 },
      // Letzte Plattform: Landezone links frei lassen
      { x: 1870, platformY: 0,   patrolLeft: 1860, patrolRight: 1927, speed: 1.3 },
    ],
  },

  // Level 12 – Steinzeit
  // Stufe 1+2: der Hinweg über den Boden. Bogen, Decke und Burg folgen später,
  // das Ziel am Ende ist vorläufig.
  {
    id: 12,
    name: "Steinzeit",
    theme: "stoneage",
    view: "3d", // Steinzeit-Höhle in 3D (Physik bleibt 2D)
    music: "steinzeit", // "Steinzeit" – Trommeln, Stein-Marimba
    spawnX: 60,
    spawnY: 280,
    enemyMode: "hit", // Gegner stoßen zurück und kosten einen Treffer, töten aber nicht
    bow: true, // Steinzeit-Jäger kann mit E bzw. dem 🏹-Knopf schießen
    platforms: [
      { x: 0,    y: 355, w: 300, h: 45,  surface: "fels" },
      // Der Hügel mit der Höhle
      { x: 360,  y: 330, w: 220, h: 70,  surface: "fels" },
      { x: 640,  y: 355, w: 200, h: 45,  surface: "moos" },
      { x: 900,  y: 330, w: 140, h: 70,  surface: "fels" },
      { x: 1100, y: 355, w: 260, h: 45,  surface: "fels" },
      // Erhöhte Plattform für das Borstenvieh
      { x: 1420, y: 300, w: 180, h: 100, surface: "moos" },
      // Stalaktiten-Passage
      { x: 1660, y: 355, w: 280, h: 45,  surface: "fels" },
      { x: 2000, y: 310, w: 120, h: 90,  surface: "fels" },
      // Felsblock mit der Kiste
      { x: 2180, y: 270, w: 280, h: 130, surface: "fels" },
      // ─── Der große Bogen: Stufen nach oben ────────────────
      { x: 2505, y: 223, w: 70, h: 15, surface: "fels" },
      { x: 2620, y: 176, w: 70, h: 15, surface: "fels" },
      { x: 2735, y: 129, w: 70, h: 15, surface: "fels" },
      { x: 2850, y: 82,  w: 70, h: 15, surface: "fels" },
      { x: 2965, y: 35,  w: 70, h: 15, surface: "fels" },
      { x: 3080, y: -12, w: 70, h: 15, surface: "fels" },
      { x: 3195, y: -59, w: 90, h: 15, surface: "fels" }, // Scheitel
      // Felswand am Scheitel: ohne Klebeschuhe ist hier Schluss,
      // mit ihnen springt man von hier an die Decke
      { x: 3285, y: -140, w: 20, h: 81, surface: "fels" },
      // ─── Die Höhlendecke: hier läuft man kopfüber ─────────
      { x: 2500, y: -180, w: 800,  h: 20, surface: "fels", ceiling: true },
      { x: 1900, y: -180, w: 555,  h: 20, surface: "fels", ceiling: true },
      { x: 780,  y: -180, w: 1075, h: 20, surface: "fels", ceiling: true },
      // ─── Die Burg: hier fällt man aus der Decke herunter ──
      // Turm mit der Fahne, ganz oben
      { x: 660, y: -70, w: 90,  h: 15, surface: "fels" },
      // Burgdach mit einem Schacht bei x 900–918 für die Leiter
      { x: 660, y: 10,  w: 240, h: 15, surface: "fels" },
      { x: 918, y: 10,  w: 82,  h: 15, surface: "fels" },
      // Burghof mit dem Siegertreppchen
      { x: 680, y: 120, w: 320, h: 40, surface: "fels" },
    ],
    // Leitern in der Burg
    ladders: [
      { x: 900, y: -5,  w: 18, h: 125 }, // vom Dach hinunter in den Hof
      { x: 700, y: -70, w: 18, h: 95 },  // vom Dach hinauf zum Turm
    ],
    castle: { x: 640, y: -90, w: 380, h: 250 },
    podium: true, // Ziel ist ein Siegertreppchen mit Platzierung
    // Die Kiste mit den Klebeschuhen
    items: [{ x: 2300, y: 232, type: "stickyshoes" }],
    // Nur mit Klebeschuhen kippt hier die Schwerkraft
    // Endet rechts von der Burg, damit man im Burghof nicht
    // versehentlich wieder an die Decke klebt
    gravityZones: [{ x: 1020, y: -300, w: 2290, h: 240 }],
    // Feststehende Steinzacken an der Decke
    hazards: [
      { x: 2280, y: -160, w: 60, h: 26, dir: "down" },
      { x: 1580, y: -160, w: 60, h: 26, dir: "down" },
    ],
    coins: [
      { x: 150,  y: 315 },
      { x: 420,  y: 290 },
      { x: 520,  y: 290 },
      { x: 700,  y: 315 },
      { x: 960,  y: 290 },
      { x: 1200, y: 315 },
      { x: 1310, y: 315 },
      { x: 1480, y: 260 },
      { x: 1750, y: 315 },
      { x: 2050, y: 270 },
      { x: 2260, y: 230 },
      // Auf den Bogenstufen
      { x: 2540, y: 190 },
      { x: 2655, y: 143 },
      { x: 2770, y: 96  },
      { x: 2885, y: 49  },
      { x: 3000, y: 2   },
      { x: 3115, y: -45 },
      // Kopfüber an der Decke
      { x: 3050, y: -132 },
      { x: 2700, y: -132 },
      { x: 2150, y: -132 },
      { x: 1750, y: -132 },
      { x: 1250, y: -132 },
      { x: 950,  y: -132 },
      // In der Burg
      { x: 960,  y: -25 }, // auf dem Dach
      { x: 705,  y: -95 }, // oben auf dem Turm, nur über die Leiter
      { x: 950,  y: 85  }, // im Burghof
    ],
    // Herabfallende Stalaktiten
    spikes: [
      { x: 1250, y: 130, floorY: 355, cycle: 180, phase: 30  },
      { x: 1700, y: 120, floorY: 355, cycle: 170, phase: 0   },
      { x: 1790, y: 120, floorY: 355, cycle: 190, phase: 70  },
      { x: 1880, y: 120, floorY: 355, cycle: 160, phase: 140 },
    ],
    // Farbsteine färben das ganze Level um. Sie bleiben liegen,
    // man kann die Farbe also jederzeit wieder wechseln.
    colorStones: [
      { x: 480,  y: 302,  color: "blau" },
      { x: 1000, y: 302,  color: "gelb" },
      { x: 1750, y: 327,  color: "rot"  },
      { x: 2885, y: 54,   color: "blau" },
      { x: 2400, y: -132, color: "gelb" },
      { x: 1500, y: -132, color: "rot"  },
      { x: 960,  y: 92,   color: "blau" },
    ],
    learnTriggers: [
      { x: 200,  y: 315, w: 40, h: 40, factId: "stone_fire",     triggered: false },
      { x: 700,  y: 315, w: 40, h: 40, factId: "stone_painting", triggered: false },
      { x: 1250, y: 315, w: 40, h: 40, factId: "stone_mammoth",  triggered: false },
      { x: 2400, y: 230, w: 40, h: 40, factId: "stone_spear",    triggered: false },
    ],
    // Das Siegertreppchen im Burghof
    goal: { x: 780, y: 70, w: 60, h: 50 },
    worldWidth: 3400,
    worldTop: -300,
    enemies: [
      // Zwei Höhlenviecher am Hügel
      { x: 380,  platformY: 330, patrolLeft: 365,  patrolRight: 575,  speed: 1.0, kind: "critter" },
      { x: 500,  platformY: 330, patrolLeft: 365,  patrolRight: 575,  speed: 1.3, kind: "critter" },
      // Fleischfressende Pflanze – steht fest und schnappt im Takt
      { x: 760,  platformY: 355, kind: "plant", snapCycle: 110, snapPhase: 0 },
      // Stachelvieh am Boden
      { x: 1150, platformY: 355, patrolLeft: 1105, patrolRight: 1355, speed: 1.4, kind: "critter" },
      // Borstenvieh auf der erhöhten Plattform
      { x: 1450, platformY: 300, patrolLeft: 1425, patrolRight: 1595, speed: 1.2, kind: "bristle" },
      // Zwei Höhlendrachen hängen an der Decke und schnappen im Takt.
      // Ihre Schuppen halten Pfeile ab – man muss an ihnen vorbeitimen.
      { x: 2650, platformY: -160, kind: "dragon", ceiling: true, arrowProof: true, snapCycle: 130, snapPhase: 0  },
      { x: 1350, platformY: -160, kind: "dragon", ceiling: true, arrowProof: true, snapCycle: 150, snapPhase: 60 },
    ],
  },

  // Level 7 – Ninjago Tempel
  {
    id: 7,
    name: "Ninjago Tempel",
    theme: "ninjago",
    view: "3d", // Tempelberg bei Nacht in 3D (Physik bleibt 2D)
    look3d: "temple", // eigener Ninja, Strohpuppen, Glockenschrein
    music: "temple", // "Mondtempel"
    spawnX: 50,
    spawnY: 300,
    platforms: [
      // Dojo-Eingang (Startplattform)
      { x: 0, y: 370, w: 240, h: 30, surface: "normal" },
      // Pagodenstufen (erste Etappe)
      { x: 285, y: 320, w: 80, h: 15, surface: "normal" },
      { x: 390, y: 270, w: 90, h: 15, surface: "normal" },
      // Gefrorener Tempelteich (Eis – rutschig!)
      { x: 500, y: 370, w: 230, h: 30, surface: "ice" },
      { x: 550, y: 285, w: 90, h: 15, surface: "ice" },
      // Ninja-Trainingsgelände (Sand – hohe Reibung)
      { x: 760, y: 370, w: 270, h: 30, surface: "sand" },
      { x: 800, y: 300, w: 80, h: 15, surface: "sand" },
      // Boden zum Tempelaufstieg (normal)
      { x: 1080, y: 370, w: 630, h: 30, surface: "normal" },
      // Spinjitzu-Pad 1 (Trampolin)
      { x: 1110, y: 365, w: 55, h: 10, surface: "trampolin" },
      // Pagodendächer (Dachsprünge hoch zum Gipfel)
      { x: 1220, y: 305, w: 100, h: 15, surface: "normal" },
      { x: 1380, y: 245, w: 100, h: 15, surface: "normal" },
      { x: 1540, y: 305, w: 100, h: 15, surface: "normal" },
      // Spinjitzu-Pad 2 (Trampolin – letzter Boost)
      { x: 1660, y: 365, w: 55, h: 10, surface: "trampolin" },
      // Tempelgipfel – Sensei Wu wartet!
      { x: 1730, y: 265, w: 160, h: 15, surface: "normal" },
    ],
    coins: [
      { x: 325, y: 295 },
      { x: 430, y: 245 },
      { x: 592, y: 260 },
      { x: 840, y: 275 },
      { x: 1010, y: 345 },
      { x: 1135, y: 340 },
      { x: 1265, y: 280 },
      { x: 1425, y: 220 },
      { x: 1585, y: 280 },
      { x: 1760, y: 240 },
      { x: 1830, y: 240 },
    ],
    learnTriggers: [
      { x: 570, y: 250, w: 40, h: 40, factId: "ninjago_ice", triggered: false },
      {
        x: 820,
        y: 265,
        w: 40,
        h: 40,
        factId: "ninjago_training",
        triggered: false,
      },
      {
        x: 1120,
        y: 330,
        w: 40,
        h: 40,
        factId: "ninjago_spin",
        triggered: false,
      },
    ],
    goal: { x: 1760, y: 233, w: 60, h: 32 },
    worldWidth: 1950,
    enemies: [
      // Dojo-Wächter (Startbereich)
      { x: 110, platformY: 370, patrolLeft: 20, patrolRight: 215, speed: 1.2 },
      // Eisteich-Wächter (rutschige Verfolgung)
      { x: 600, platformY: 370, patrolLeft: 510, patrolRight: 710, speed: 1.4 },
      // Trainingsgelände-Wächter (Sand-Plattform)
      { x: 830, platformY: 300, patrolLeft: 805, patrolRight: 875, speed: 0.9 },
      // Pagodendach 1
      {
        x: 1265,
        platformY: 305,
        patrolLeft: 1225,
        patrolRight: 1315,
        speed: 1.3,
      },
      // Pagodendach 2 (höchstes Dach)
      {
        x: 1430,
        platformY: 245,
        patrolLeft: 1385,
        patrolRight: 1475,
        speed: 1.1,
      },
      // Tempelgipfel-Wächter (letzter Kampf vor Sensei Wu)
      {
        x: 1800,
        platformY: 265,
        patrolLeft: 1735,
        patrolRight: 1885,
        speed: 1.5,
      },
    ],
  },

  // Level 13 – Schurken-Labor
  // Geheimes Labor in einem Vulkan: Förderbänder (Relativbewegung), Lava
  // (Konvektion) und als Ziel eine Rakete (Rückstoß). Die Gegner sind
  // tollpatschige Laborhelfer ("Knubbel"), die man wegkickt.
  {
    id: 13,
    name: "Schurken-Labor",
    theme: "lab",
    view: "3d", // Vulkan-Labor in 3D (Physik bleibt 2D)
    music: "laborchaos", // "Laborchaos"
    spawnX: 50,
    spawnY: 300,
    platforms: [
      // ─── Sektion 1: Eingangsschleuse ────────────────────────
      { x: 0,    y: 370, w: 320, h: 30, surface: "normal" },
      // ─── Sektion 2: Förderband-Halle ────────────────────────
      // `conveyor`: so viele Pixel pro Bild schiebt das Band alles darauf mit
      { x: 380,  y: 370, w: 380, h: 30, surface: "normal", conveyor: 1.4 },
      { x: 470,  y: 305, w: 90,  h: 15, surface: "normal", conveyor: -1.0 },
      { x: 620,  y: 255, w: 90,  h: 15, surface: "normal" },
      // ─── Sektion 3: Lava-Graben ─────────────────────────────
      { x: 800,  y: 320, w: 80,  h: 15, surface: "normal" },
      { x: 930,  y: 280, w: 90,  h: 15, surface: "normal", conveyor: 1.2 },
      { x: 1065, y: 320, w: 80,  h: 15, surface: "normal" },
      // ─── Sektion 4: Gegenband-Halle ─────────────────────────
      { x: 1160, y: 370, w: 420, h: 30, surface: "normal", conveyor: -1.8 },
      { x: 1500, y: 365, w: 55,  h: 10, surface: "trampolin" },
      { x: 1580, y: 255, w: 90,  h: 15, surface: "normal" },
      { x: 1720, y: 300, w: 100, h: 15, surface: "normal", conveyor: 1.5 },
      // ─── Sektion 5: Startrampe ──────────────────────────────
      { x: 1870, y: 370, w: 480, h: 30, surface: "normal" },
      { x: 2080, y: 330, w: 160, h: 40, surface: "normal" },
    ],
    coins: [
      { x: 160,  y: 340 },
      { x: 515,  y: 280 },
      { x: 665,  y: 230 },
      { x: 700,  y: 340 },
      { x: 840,  y: 295 },
      { x: 975,  y: 255 },
      { x: 1105, y: 295 },
      { x: 1300, y: 340 },
      { x: 1450, y: 340 },
      { x: 1625, y: 230 },
      { x: 1770, y: 275 },
      { x: 1990, y: 340 },
    ],
    learnTriggers: [
      { x: 420,  y: 330, w: 40, h: 40, factId: "lab_conveyor", triggered: false },
      { x: 950,  y: 240, w: 40, h: 40, factId: "lab_lava",     triggered: false },
      { x: 2000, y: 330, w: 40, h: 40, factId: "lab_rocket",   triggered: false },
    ],
    goal: { x: 2130, y: 290, w: 60, h: 40 },
    worldWidth: 2400,
    enemies: [
      { x: 520,  platformY: 370, patrolLeft: 390,  patrolRight: 750,  speed: 1.0 },
      { x: 1250, platformY: 370, patrolLeft: 1170, patrolRight: 1490, speed: 1.3 },
      { x: 1350, platformY: 370, patrolLeft: 1170, patrolRight: 1490, speed: 0.9 },
      { x: 1950, platformY: 370, patrolLeft: 1880, patrolRight: 2070, speed: 1.2 },
    ],
  },

  // Level 14 – Dino-Insel
  // Strand, Dschungel, Geysire, Vulkanfeld mit Lavabrocken, Baumwipfel und
  // als Finale eine Verfolgungsjagd mit dem T-Rex bis zum Nest.
  {
    id: 14,
    name: "Dino-Insel",
    theme: "dino",
    view: "3d", // Urzeit-Insel in 3D (Physik bleibt 2D)
    music: "urzeit", // "Urzeit"
    spawnX: 50,
    spawnY: 300,
    platforms: [
      // ─── Sektion 1: Strand & Dschungel ──────────────────────
      { x: 0,    y: 370, w: 420, h: 30, surface: "sand" },
      { x: 470,  y: 370, w: 300, h: 30, surface: "normal" },
      { x: 540,  y: 300, w: 80,  h: 15, surface: "normal" },
      // ─── Sektion 2: Heiße Quellen mit Geysiren ──────────────
      { x: 800,  y: 380, w: 180, h: 20, surface: "normal" },
      { x: 850,  y: 370, w: 55,  h: 10, surface: "trampolin" },
      { x: 905,  y: 245, w: 90,  h: 15, surface: "normal" },
      // ─── Sektion 3: Vulkanfeld ──────────────────────────────
      { x: 1010, y: 370, w: 510, h: 30, surface: "normal" },
      // ─── Sektion 4: Baumwipfel ──────────────────────────────
      { x: 1560, y: 310, w: 90,  h: 15, surface: "moos" },
      { x: 1700, y: 260, w: 90,  h: 15, surface: "moos" },
      { x: 1840, y: 300, w: 90,  h: 15, surface: "moos" },
      // ─── Sektion 5: Die Jagd ────────────────────────────────
      { x: 1960, y: 370, w: 800, h: 30, surface: "normal" },
      // Baumstämme als Hürden (`log`: wird als Stamm gezeichnet)
      { x: 2150, y: 350, w: 30,  h: 20, surface: "normal", log: true },
      { x: 2380, y: 345, w: 30,  h: 25, surface: "normal", log: true },
      { x: 2560, y: 350, w: 30,  h: 20, surface: "normal", log: true },
      // ─── Ziel: Felsen mit dem Nest jenseits des Flusses ─────
      { x: 2800, y: 330, w: 220, h: 70, surface: "normal" },
    ],
    coins: [
      { x: 200,  y: 340 },
      { x: 580,  y: 275 },
      { x: 700,  y: 340 },
      { x: 950,  y: 220 },
      { x: 1080, y: 340 },
      { x: 1200, y: 340 },
      { x: 1450, y: 340 },
      { x: 1605, y: 285 },
      { x: 1745, y: 235 },
      { x: 1885, y: 275 },
      { x: 2165, y: 320 },
      { x: 2395, y: 315 },
      { x: 2575, y: 320 },
    ],
    // Glühende Lavabrocken (gleiche Technik wie die Eiszapfen)
    spikes: [
      { x: 1130, y: -60, floorY: 370, cycle: 170, phase: 0   },
      { x: 1260, y: -60, floorY: 370, cycle: 150, phase: 70  },
      { x: 1390, y: -60, floorY: 370, cycle: 190, phase: 120 },
    ],
    learnTriggers: [
      { x: 790,  y: 330, w: 40, h: 40, factId: "dino_geyser",  triggered: false },
      { x: 1030, y: 330, w: 40, h: 40, factId: "dino_volcano", triggered: false },
      { x: 1965, y: 330, w: 40, h: 40, factId: "dino_trex",    triggered: false },
    ],
    // Der T-Rex: Maul-Position x, startet hinter den Bäumen
    chaser: { startX: 1760, triggerX: 2000, speed: 2.5, reach: 26, stopX: 2700 },
    goal: { x: 2880, y: 290, w: 60, h: 40 },
    worldWidth: 3100,
    enemies: [
      // kleine Raubsaurier ("Flitzer")
      { x: 560,  platformY: 370, patrolLeft: 480,  patrolRight: 760,  speed: 1.7 },
      { x: 1300, platformY: 370, patrolLeft: 1020, patrolRight: 1510, speed: 1.4 },
      // Flugsaurier über dem Vulkanfeld
      { x: 1150, platformY: 300, patrolLeft: 1050, patrolRight: 1480, speed: 1.5, fly: 28 },
    ],
  },

  // Level 15 – Gewitterwald
  // Hauptfigur "Funki", ein Elektro-Wesen: Münzen laden es auf (max. 5),
  // mit E schleudert es einen Blitz (kostet eine Ladung). Blitze schlagen
  // aus den Wolken ein (vorher leuchtet die Stelle), Wolkis fliegen herum.
  {
    id: 15,
    name: "Gewitterwald",
    theme: "storm",
    view: "3d", // Gewitterwald in 3D (Physik bleibt 2D)
    music: "gewitter", // "Gewitter"
    zapper: true, // E = Blitzschuss, Münzen = Ladung
    spawnX: 50,
    spawnY: 300,
    platforms: [
      // ─── Sektion 1: Waldrand ────────────────────────────────
      { x: 0,    y: 370, w: 400, h: 30, surface: "normal" },
      // ─── Sektion 2: Pilzhain (Gummipilze federn) ────────────
      { x: 450,  y: 370, w: 280, h: 30, surface: "normal" },
      { x: 600,  y: 360, w: 55,  h: 10, surface: "trampolin" },
      { x: 700,  y: 235, w: 100, h: 15, surface: "normal" },
      // ─── Sektion 3: Blitzlichtung ───────────────────────────
      { x: 840,  y: 370, w: 520, h: 30, surface: "normal" },
      // ─── Sektion 4: Klippen im Sturm ────────────────────────
      { x: 1410, y: 310, w: 80,  h: 15, surface: "normal" },
      { x: 1540, y: 260, w: 80,  h: 15, surface: "normal" },
      { x: 1670, y: 305, w: 80,  h: 15, surface: "normal" },
      // ─── Sektion 5: Kristallgrund ───────────────────────────
      { x: 1790, y: 370, w: 430, h: 30, surface: "normal" },
      { x: 1830, y: 360, w: 55,  h: 10, surface: "trampolin" },
      { x: 1930, y: 240, w: 100, h: 15, surface: "normal" },
      { x: 2090, y: 290, w: 90,  h: 15, surface: "normal" },
      // ─── Ziel: Hügel mit dem Blitzableiter-Turm ─────────────
      { x: 2270, y: 370, w: 330, h: 30, surface: "normal" },
      { x: 2400, y: 330, w: 160, h: 40, surface: "normal" },
    ],
    coins: [
      { x: 150,  y: 340 },
      { x: 300,  y: 340 },
      { x: 520,  y: 340 },
      { x: 750,  y: 210 },
      { x: 900,  y: 340 },
      { x: 1170, y: 340 },
      { x: 1450, y: 285 },
      { x: 1580, y: 235 },
      { x: 1710, y: 280 },
      { x: 1980, y: 215 },
      { x: 2135, y: 265 },
      { x: 2320, y: 340 },
    ],
    // Blitzeinschläge: leuchten vorher am Boden auf, dann schlägt es ein
    spikes: [
      { x: 960,  y: -220, floorY: 370, cycle: 160, phase: 0   },
      { x: 1100, y: -220, floorY: 370, cycle: 140, phase: 60  },
      { x: 1240, y: -220, floorY: 370, cycle: 180, phase: 110 },
      { x: 2000, y: -220, floorY: 370, cycle: 170, phase: 40  },
    ],
    learnTriggers: [
      { x: 230,  y: 330, w: 40, h: 40, factId: "elec_charge",    triggered: false },
      { x: 860,  y: 330, w: 40, h: 40, factId: "elec_lightning", triggered: false },
      { x: 2290, y: 330, w: 40, h: 40, factId: "elec_conductor", triggered: false },
    ],
    goal: { x: 2450, y: 290, w: 60, h: 40 },
    worldWidth: 2700,
    enemies: [
      // Kiesel-Krabbler am Boden
      { x: 500,  platformY: 370, patrolLeft: 460,  patrolRight: 590,  speed: 1.2 },
      { x: 1000, platformY: 370, patrolLeft: 850,  patrolRight: 1350, speed: 1.5 },
      { x: 1900, platformY: 370, patrolLeft: 1890, patrolRight: 2210, speed: 1.3 },
      // Wolkis: kleine Gewitterwolken, schweben auf und ab
      { x: 1480, platformY: 240, patrolLeft: 1420, patrolRight: 1740, speed: 1.2, fly: 30 },
      { x: 2100, platformY: 220, patrolLeft: 1950, patrolRight: 2250, speed: 1.0, fly: 22 },
    ],
  },
];

export function loadLevel(id) {
  const levelData = LEVELS.find((l) => l.id === id);
  if (!levelData) return null;

  // Tiefe Kopie, damit Trigger etc. zurückgesetzt werden
  return JSON.parse(JSON.stringify(levelData));
}

export function getTotalLevels() {
  return LEVELS.length;
}
