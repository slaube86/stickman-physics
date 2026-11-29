// audio.js – Prozedurales Audio: Sound-Effekte + Chiptune-Musik

// ─── "Homecoming" (Level 1) ─────────────────────────────────
// Akkordfolge in B-Dur, 76 BPM, 7 Takte:
//   Bb | F/A Gm | C7/E F | Bb Gb | Gb Ebm | Bb/F F7 | Bb
// Vier Stimmen, jede EINE gehaltene Note, die vor jedem Akkordwechsel
// in ihren nächsten Ton gleitet. Werte aus der MIDI-Vorlage ausgelesen:
// [Gleitbeginn, Ankunft (in Schlägen), Zielton (MIDI)]
const HOMECOMING = {
  bpm: 76,
  beats: 28,
  voices: [
    { start: 62, glides: [[3.22, 3.95, 65], [5.24, 5.95, 67], [9.24, 9.95, 65], [13.26, 13.91, 66], [19.26, 19.91, 65], [21.24, 21.95, 63], [23.26, 23.91, 62]] },
    { start: 58, glides: [[3.24, 3.95, 60], [5.24, 5.95, 62], [7.24, 7.95, 60], [11.24, 11.95, 62], [13.26, 13.91, 61], [17.24, 17.95, 63], [19.26, 19.91, 62], [21.24, 21.95, 60], [23.24, 23.95, 58]] },
    { start: 53, glides: [[5.22, 5.97, 58], [9.26, 9.91, 57], [11.26, 11.91, 58], [21.26, 21.91, 57], [23.22, 23.97, 53]] },
    { start: 46, glides: [[3.26, 3.91, 45], [5.24, 5.95, 43], [7.22, 7.95, 40], [9.26, 9.91, 41], [11.22, 11.97, 46], [13.22, 13.97, 42], [17.22, 17.95, 39], [19.24, 19.95, 41], [23.22, 23.97, 46]] },
  ],
  // Schlagzeug pro Takt in 16teln: Schritt → Lautstärke
  kick: { 0: 1, 7: 0.55, 10: 0.85 },
  snare: { 4: 1, 9: 0.16, 12: 1, 15: 0.22 },
};

// ─── "Eiskristall" (Level 2) ────────────────────────────────
// Eigenes Stück im selben Stil: E-Moll mit kühlen lydischen Farben,
// absteigender Bass, 72 BPM, 8 Takte. Eine Zeile pro Stimme, jeweils
// [Schlag, Zielton] – die Glides werden daraus berechnet (glidesFrom).
//   Em9 | Dmaj9 | Cmaj7#11 | B7sus4 B7 | Am7 | Gmaj7 | Cmaj7 B7 | Em9
const ICE_CHANGES = {
  top: [[0, 66], [4, 64], [8, 66], [16, 67], [20, 66], [24, 67], [26, 66]],
  v2: [[0, 62], [4, 61], [8, 59], [12, 57], [16, 60], [20, 59], [26, 57], [28, 62]],
  v3: [[0, 55], [4, 54], [8, 52], [14, 51], [16, 52], [20, 50], [24, 52], [26, 51], [28, 55]],
  bass: [[0, 52], [4, 50], [8, 48], [12, 47], [16, 45], [20, 43], [24, 48], [26, 47], [28, 52]],
};

// Glide-Zeitpunkte wie in der Homecoming-Vorlage: größere Sprünge gleiten
// länger, Ankunft knapp vor dem Akkordwechsel
// `slow` streckt die Gleitbewegungen (z. B. 1.8 für schwereloses Schweben)
function glidesFrom(changes, slow = 1) {
  const start = changes[0][1];
  const glides = [];
  let prev = start;
  for (const [beat, midi] of changes.slice(1)) {
    if (midi === prev) continue;
    const len = Math.min(0.8, 0.3 + Math.abs(midi - prev) * 0.07) * slow;
    glides.push([beat - 0.05 - len, beat - 0.05, midi]);
    prev = midi;
  }
  return { start, glides };
}

const EISKRISTALL = {
  bpm: 72,
  beats: 32,
  voices: [ICE_CHANGES.top, ICE_CHANGES.v2, ICE_CHANGES.v3, ICE_CHANGES.bass].map((c) => glidesFrom(c)),
  detune: 9,
  filter: 1900,
  voiceGain: 0.05,
  bassGain: 0.06,
  subGain: 0.28,
  reverb: 0.5,
  reverbSeconds: 3.6,
  // Halftime-Groove: Kick auf 1, Rimshot auf 3, leiser Shaker
  kick: { 0: 0.8, 10: 0.45 },
  snare: {},
  rim: { 8: 1, 15: 0.3 },
  hats: { open: -1, levels: [0.45, 0.3, 0.16] },
  fill: false,
  // Glockentöne wie Eiskristalle: [16tel, Stimme (0 = oben), Oktavierung]
  bells: {
    level: 0.11,
    patterns: [
      [[0, 0, 12], [3, 1, 12], [6, 0, 24], [10, 2, 24], [13, 1, 12]],
      [[2, 0, 24], [7, 2, 12], [11, 0, 12], [14, 1, 24]],
    ],
  },
};

// ─── "Aufwind" (Level 3, Sprungturm) ────────────────────────
// G-Dur, 84 BPM, 8 Takte. Der Bass steigt Takt für Takt eine Oktave
// hinauf (wie der Turm); am Loop-Ende gleiten alle Stimmen zurück nach
// unten – der Sprung vom Turm.
//   Gmaj7 | Am7 | Bm7 | Cmaj7#11 Cmaj7 | Dadd9 | Em(add9) | F#ø7 D7/F# | G6/9
const TOWER_CHANGES = {
  top: [[0, 62], [4, 64], [8, 66], [14, 67], [16, 69], [20, 71], [24, 72], [26, 74], [32, 62]],
  v2: [[0, 59], [4, 60], [8, 62], [12, 64], [20, 66], [24, 64], [26, 66], [32, 59]],
  v3: [[0, 54], [4, 55], [8, 57], [12, 59], [16, 57], [20, 55], [24, 57], [26, 60], [28, 59], [32, 54]],
  bass: [[0, 43], [4, 45], [8, 47], [12, 48], [16, 50], [20, 52], [24, 54], [28, 55], [32, 43]],
};

const AUFWIND = {
  bpm: 84,
  beats: 32,
  voices: [TOWER_CHANGES.top, TOWER_CHANGES.v2, TOWER_CHANGES.v3, TOWER_CHANGES.bass].map((c) => glidesFrom(c)),
  filter: 1700,
  swing: 0.25,
  kick: { 0: 1, 6: 0.45, 10: 0.8 },
  snare: { 4: 1, 12: 1, 15: 0.2 },
  // Treppen-Arpeggio am Taktende, immer aufsteigend (Zupf-Klang)
  bells: {
    timbre: "pluck",
    level: 0.075,
    patterns: [
      [[12, 2, 12], [13, 1, 12], [14, 0, 12], [15, 1, 24]],
      [[14, 0, 12], [15, 1, 24]],
    ],
  },
};

// ─── "Schrottplatz-Serenade" (Level 4) ──────────────────────
// F-Dur, 70 BPM, nostalgisch: wie eine alte Spieluhr, die zwischen dem
// Schrott weiterspielt. Leichtes Bandleiern + Vinyl-Knistern.
//   Fmaj9 | Dm9 | Bbmaj7 | C9sus4 C7 | Am7 | Dm7 | Gm9 | C7sus4 C7
const JUNK_CHANGES = {
  top: [[0, 67], [4, 65], [14, 67], [16, 72], [24, 69], [28, 67]],
  v2: [[0, 64], [8, 62], [14, 64], [20, 65], [30, 64]],
  v3: [[0, 57], [12, 58], [16, 55], [20, 57], [24, 58], [32, 57]],
  bass: [[0, 53], [4, 50], [8, 46], [12, 48], [16, 45], [20, 50], [24, 43], [28, 48], [32, 53]],
};

const SERENADE = {
  bpm: 70,
  beats: 32,
  voices: [JUNK_CHANGES.top, JUNK_CHANGES.v2, JUNK_CHANGES.v3, JUNK_CHANGES.bass].map((c) => glidesFrom(c)),
  filter: 1300,
  swing: 0.38,
  wobble: 9, // Cent – leiernde Bandmaschine
  crackle: 0.05,
  kick: { 0: 0.85, 7: 0.35, 10: 0.65 },
  snare: { 4: 0.75, 12: 0.75 },
  hats: { open: -1, levels: [0.5, 0.35, 0.15] },
  // Spieluhr-Melodie aus den Akkordtönen
  bells: {
    level: 0.085,
    patterns: [
      [[0, 0, 12], [3, 1, 12], [6, 0, 12], [8, 2, 24], [11, 0, 12]],
      [[0, 1, 12], [4, 0, 12], [7, 1, 24], [10, 0, 24]],
    ],
  },
};

// ─── "Blockwelt" (Level 5) ──────────────────────────────────
// A-Dur, 80 BPM, hüpfend und neugierig. Laufendes Pixel-Arpeggio
// (Rechteckwelle) als kleiner Gruß an Chiptune.
//   A | E/G# | F#m7 | Dadd9 | A/C# | Bm7 | Dmaj7 | Esus4 E
const VOXEL_CHANGES = {
  top: [[0, 64], [20, 66], [28, 64]],
  v2: [[0, 61], [4, 59], [8, 61], [12, 62], [16, 61], [20, 62], [24, 61], [28, 59], [32, 61]],
  v3: [[0, 57], [4, 56], [8, 57], [30, 56], [32, 57]],
  bass: [[0, 45], [4, 44], [8, 42], [12, 50], [16, 49], [20, 47], [24, 50], [28, 52], [32, 45]],
};

const BLOCKWELT = {
  bpm: 80,
  beats: 32,
  voices: [VOXEL_CHANGES.top, VOXEL_CHANGES.v2, VOXEL_CHANGES.v3, VOXEL_CHANGES.bass].map((c) => glidesFrom(c)),
  filter: 1600,
  swing: 0.15,
  kick: { 0: 1, 8: 0.7, 11: 0.4 },
  snare: { 4: 0.9, 12: 0.9 },
  bells: {
    timbre: "pixel",
    level: 0.05,
    patterns: [
      [[0, 2, 12], [2, 1, 12], [4, 0, 12], [6, 1, 12], [8, 2, 12], [10, 1, 12], [12, 0, 12], [14, 0, 24]],
      [[0, 2, 12], [2, 1, 12], [4, 0, 12], [6, 1, 24], [8, 0, 24], [10, 1, 12], [12, 2, 12], [14, 1, 12]],
    ],
  },
};

// ─── "Schwerelos" (Level 6, Mond) ───────────────────────────
// E-Lydisch, 64 BPM, je Akkord zwei Takte, sehr lange Glides, viel Hall,
// fast kein Schlagzeug – Glockentöne funkeln wie Sterne.
//   Emaj9 | Cmaj7#11 | Amaj9 | B7sus4
const MOON_CHANGES = {
  top: [[0, 66], [4, 68], [8, 66], [12, 67], [16, 64], [20, 66], [24, 64], [28, 66]],
  v2: [[0, 59], [24, 57], [32, 59]],
  v3: [[0, 56], [8, 55], [16, 56], [24, 54], [32, 56]],
  bass: [[0, 40], [8, 48], [16, 45], [24, 47], [32, 40]],
};

const SCHWERELOS = {
  bpm: 64,
  beats: 32,
  voices: [MOON_CHANGES.top, MOON_CHANGES.v2, MOON_CHANGES.v3, MOON_CHANGES.bass].map((c) => glidesFrom(c, 1.8)),
  detune: 12,
  filter: 1300,
  voiceGain: 0.055,
  subGain: 0.3,
  reverb: 0.7,
  reverbSeconds: 5,
  swing: 0,
  introSteps: 64, // vier Takte nur Klangflächen
  kick: { 0: 0.55 },
  snare: {},
  hats: { open: -1, levels: [0.22, 0.12, 0.05] },
  fill: false,
  bells: {
    level: 0.075,
    patterns: [[[2, 0, 24], [11, 1, 24]], [[6, 0, 24]], [[0, 2, 24], [9, 0, 36]], []],
  },
};

// ─── "Mondtempel" (Level 7, Ninja-Tempel) ───────────────────
// D-Moll mit Eb-Farbe (wie die japanische Miyako-bushi-Skala),
// 78 BPM, 8 Takte. Koto-artige Zupftöne mit Tonbeugung, Taiko-Trommeln,
// Holzblock statt Snare.
//   Dm9 | Bbmaj7 | Gm9 | Asus4 | Dm7 | Ebmaj7#11 | Bbmaj9 | Asus4 A7
const TEMPLE_CHANGES = {
  top: [[0, 64], [4, 65], [12, 64], [16, 69], [20, 70], [24, 69], [32, 64]],
  v2: [[0, 60], [4, 62], [16, 65], [20, 67], [24, 65], [28, 64], [32, 60]],
  v3: [[0, 57], [8, 58], [12, 57], [16, 60], [20, 62], [30, 61], [32, 57]],
  bass: [[0, 50], [4, 46], [8, 43], [12, 45], [16, 50], [20, 51], [24, 46], [28, 45], [32, 50]],
};

const MONDTEMPEL = {
  bpm: 78,
  beats: 32,
  voices: [TEMPLE_CHANGES.top, TEMPLE_CHANGES.v2, TEMPLE_CHANGES.v3, TEMPLE_CHANGES.bass].map((c) => glidesFrom(c, 1.3)),
  wave: "triangle", // weicher, flötenartiger als Sägezahn
  detune: 6,
  filter: 1800,
  voiceGain: 0.07,
  bassGain: 0.06,
  reverb: 0.55,
  reverbSeconds: 3.4,
  swing: 0.1,
  // Taiko: tiefe Schläge auf 1 und "und von 3", Kante auf der 4
  taiko: { 0: 1, 10: 0.7, 11: 0.45, 14: 0.35 },
  kick: {},
  snare: {},
  rim: { 8: 0.8 },
  hats: { open: -1, levels: [0.25, 0.14, 0.06] },
  fill: false,
  bells: {
    timbre: "koto",
    level: 0.09,
    patterns: [
      [[0, 2, 12], [2, 1, 12], [4, 0, 12], [7, 1, 24], [10, 0, 24]],
      [[0, 0, 24], [3, 1, 12], [6, 2, 12], [12, 0, 12], [14, 1, 12]],
      [[0, 2, 12], [2, 1, 12], [4, 0, 12], [6, 0, 24], [8, 1, 24], [11, 0, 12]],
      [[4, 0, 24], [10, 1, 24]],
    ],
  },
};

// ─── "Uhrwerk" (Level 8, Clockwork Cog) ─────────────────────
// G-Moll, 92 BPM, 8 Takte. Spieluhr-Arpeggios in 16teln, ein
// Tick-Tack auf jedem Schlag, am Ende ein D7(b9), das zurück zieht.
//   Gm | Ebmaj7 | Cm7 | D7 | Gm/Bb | Ebmaj7 | Am7b5 | D7sus4 D7b9
const CLOCK_CHANGES = {
  top: [[0, 70], [4, 74], [8, 72], [16, 70], [20, 74], [24, 72], [32, 70]],
  v2: [[0, 67], [12, 66], [16, 67], [30, 66], [32, 67]],
  v3: [[0, 62], [8, 63], [12, 62], [24, 63], [28, 62], [30, 63], [32, 62]],
  bass: [[0, 43], [4, 51], [8, 48], [12, 50], [16, 46], [20, 51], [24, 45], [28, 50], [32, 43]],
};

const UHRWERK = {
  bpm: 92,
  beats: 32,
  voices: [CLOCK_CHANGES.top, CLOCK_CHANGES.v2, CLOCK_CHANGES.v3, CLOCK_CHANGES.bass].map((c) => glidesFrom(c, 0.8)),
  filter: 1500,
  voiceGain: 0.05,
  swing: 0,
  clock: 0.7, // Tick-Tack auf jedem Schlag
  kick: { 0: 0.75, 8: 0.45 },
  snare: { 12: 0.45 },
  hats: { open: -1, levels: [0.2, 0.12, 0.08] },
  fill: false,
  bells: {
    level: 0.06,
    patterns: [
      [[0, 2, 12], [2, 1, 12], [4, 0, 12], [6, 1, 12], [8, 2, 24], [10, 1, 24], [12, 0, 24], [14, 1, 12]],
      [[0, 0, 12], [3, 1, 12], [6, 2, 12], [8, 0, 24], [11, 1, 12], [14, 2, 12]],
    ],
  },
};

// ─── "Wüstenwind" (Level 9, Persische Wüste) ────────────────
// Hijaz-Tonleiter auf D (D Eb F# G A Bb C) – die übermäßige Sekunde
// Eb–F# klingt typisch orientalisch. 84 BPM, 8 Takte. Gezupfte Töne
// mit Tonbeugung wie auf einer Oud, Darbuka-Rhythmus Maqsum:
// Dum (tief) und Tek (hell) – D T . T D . T .
//   D | Eb | D | Cm | Gm | Eb | Cm | D
const DESERT_CHANGES = {
  top: [[0, 69], [4, 70], [8, 69], [12, 67], [16, 70], [24, 67], [28, 66], [32, 69]],
  v2: [[0, 66], [4, 67], [8, 66], [12, 63], [16, 67], [24, 63], [28, 62], [32, 66]],
  v3: [[0, 62], [4, 63], [8, 62], [12, 60], [16, 62], [20, 63], [24, 60], [28, 57], [32, 62]],
  bass: [[0, 50], [4, 51], [8, 50], [12, 48], [16, 43], [20, 51], [24, 48], [28, 50]],
};

const WUESTENWIND = {
  bpm: 84,
  beats: 32,
  voices: [DESERT_CHANGES.top, DESERT_CHANGES.v2, DESERT_CHANGES.v3, DESERT_CHANGES.bass].map((c) => glidesFrom(c, 1.2)),
  filter: 1400,
  voiceGain: 0.045,
  reverb: 0.45,
  reverbSeconds: 3.2,
  swing: 0.18,
  wobble: 4,
  // Darbuka: Dum über die Taiko-Stimme, Tek über den Rimshot
  taiko: { 0: 0.7, 8: 0.6 },
  rim: { 2: 0.7, 6: 0.5, 12: 0.8, 14: 0.35 },
  kick: {},
  snare: {},
  hats: { open: -1, levels: [0.18, 0.1, 0.05] },
  fill: false,
  bells: {
    timbre: "koto",
    level: 0.085,
    patterns: [
      [[0, 0, 12], [1, 1, 12], [2, 0, 12], [4, 2, 12], [7, 0, 12], [10, 1, 24], [12, 0, 24]],
      [[0, 2, 12], [3, 1, 12], [4, 0, 12], [6, 1, 12], [8, 0, 24], [14, 1, 12]],
      [[2, 0, 12], [4, 1, 12], [6, 2, 12], [8, 1, 12], [10, 0, 12], [11, 1, 12], [12, 0, 24]],
      [[0, 0, 24], [8, 1, 24]],
    ],
  },
};

// ─── "Halfpipe" (Level 10, Skatepark) ───────────────────────
// Lo-fi-Hip-Hop in E-Moll, 88 BPM, viel Swing, leises Vinyl-Knistern,
// gezupfte Gitarren-Töne. Der Bass fällt in Quinten (Am → D → G → C …).
//   Am9 | D9 | Gmaj9 | Cmaj9 | F#m7b5 | B7 | Em9 | A7
const SKATE_CHANGES = {
  top: [[0, 71], [4, 69], [12, 71], [16, 69], [24, 66], [28, 67], [32, 71]],
  v2: [[0, 67], [4, 66], [12, 67], [16, 64], [20, 63], [24, 62], [28, 61], [32, 67]],
  v3: [[0, 60], [8, 59], [12, 64], [16, 60], [20, 59], [28, 57], [32, 60]],
  bass: [[0, 45], [4, 50], [8, 43], [12, 48], [16, 42], [20, 47], [24, 40], [28, 45]],
};

const HALFPIPE = {
  bpm: 88,
  beats: 32,
  voices: [SKATE_CHANGES.top, SKATE_CHANGES.v2, SKATE_CHANGES.v3, SKATE_CHANGES.bass].map((c) => glidesFrom(c)),
  filter: 1300,
  swing: 0.36,
  crackle: 0.03,
  kick: { 0: 1, 7: 0.5, 10: 0.9 },
  snare: { 4: 1, 12: 1, 15: 0.2 },
  bells: {
    timbre: "pluck",
    level: 0.06,
    patterns: [
      [[0, 2, 12], [3, 1, 12], [6, 0, 12], [10, 1, 24]],
      [[2, 0, 12], [6, 1, 12], [8, 2, 12], [11, 0, 24], [14, 1, 12]],
    ],
  },
};

// ─── "Zahlenreise" (Level 11, Zahlenland) ───────────────────
// C-Dur, 104 BPM, fröhlich. Der Bass steigt Schritt für Schritt hinab
// (C – B – A – G – F – E), die Glocken zählen in Läufen nach oben.
//   C | G/B | Am | Em/G | F | C/E | Dm7 | G7
const NUMBER_CHANGES = {
  top: [[0, 67], [8, 69], [12, 67], [16, 69], [20, 67], [24, 69], [28, 71], [32, 67]],
  v2: [[0, 64], [4, 62], [8, 64], [12, 59], [16, 65], [20, 64], [24, 65], [32, 64]],
  v3: [[0, 60], [4, 59], [8, 57], [12, 55], [16, 57], [20, 55], [24, 57], [28, 55], [32, 60]],
  bass: [[0, 48], [4, 47], [8, 45], [12, 43], [16, 41], [20, 40], [24, 50], [28, 43], [32, 48]],
};

const ZAHLENREISE = {
  bpm: 104,
  beats: 32,
  voices: [NUMBER_CHANGES.top, NUMBER_CHANGES.v2, NUMBER_CHANGES.v3, NUMBER_CHANGES.bass].map((c) => glidesFrom(c, 0.7)),
  filter: 2000,
  voiceGain: 0.045,
  swing: 0.12,
  kick: { 0: 1, 8: 0.8 },
  snare: { 4: 0.9, 12: 0.9 },
  bells: {
    level: 0.075,
    // aufwärts zählen: 1-2-3 über die Akkordtöne
    patterns: [
      [[0, 2, 12], [2, 1, 12], [4, 0, 12], [6, 2, 24], [8, 1, 24], [10, 0, 24]],
      [[0, 2, 12], [4, 1, 12], [8, 0, 12], [12, 0, 24]],
    ],
  },
};

// ─── "Steinzeit" (Level 12) ─────────────────────────────────
// D-Dorisch, 80 BPM, urtümlich: Taiko-Trommeln, klackende Stöcke,
// eine Marimba wie aus klingenden Steinen (Lithophon).
//   Dm | C | Bb | Am | Dm7 | F | Gm | A
const STONE_CHANGES = {
  top: [[0, 69], [4, 67], [8, 65], [12, 64], [16, 72], [24, 70], [28, 69]],
  v2: [[0, 65], [4, 64], [8, 62], [12, 60], [16, 65], [20, 69], [24, 67], [28, 64], [32, 65]],
  v3: [[0, 62], [4, 60], [8, 58], [12, 57], [16, 62], [20, 65], [24, 62], [28, 61], [32, 62]],
  bass: [[0, 50], [4, 48], [8, 46], [12, 45], [16, 50], [20, 53], [24, 43], [28, 45], [32, 50]],
};

const STEINZEIT = {
  bpm: 80,
  beats: 32,
  voices: [STONE_CHANGES.top, STONE_CHANGES.v2, STONE_CHANGES.v3, STONE_CHANGES.bass].map((c) => glidesFrom(c)),
  wave: "triangle",
  filter: 1300,
  voiceGain: 0.06,
  reverb: 0.5,
  reverbSeconds: 3.6, // Höhlenhall
  swing: 0.15,
  taiko: { 0: 1, 6: 0.45, 8: 0.8, 11: 0.4 },
  rim: { 4: 0.6, 12: 0.7, 14: 0.3 },
  kick: {},
  snare: {},
  hats: { open: -1, levels: [0.15, 0.08, 0.04] },
  fill: false,
  bells: {
    timbre: "marimba",
    level: 0.12,
    patterns: [
      [[0, 0, 12], [3, 1, 12], [6, 2, 12], [8, 0, 12], [10, 1, 12], [14, 2, 24]],
      [[0, 2, 12], [2, 1, 12], [4, 0, 12], [7, 0, 24], [12, 1, 12]],
    ],
  },
};

// ─── "Laborchaos" (Level 13, Schurken-Labor) ───────────────
// C-Moll, 112 BPM, verschmitzt: Zupf-Staccato wie auf Zehenspitzen,
// am Ende ein G7(b9), das schurkisch zurückzieht.
//   Cm | Ab | Fm | G7 | Cm | Eb | Ab | G7b9
const LAB_CHANGES = {
  top: [[0, 67], [4, 68], [12, 67], [20, 70], [24, 72], [28, 71], [32, 67]],
  v2: [[0, 63], [8, 65], [16, 63], [20, 67], [24, 68], [32, 63]],
  v3: [[0, 60], [12, 59], [16, 60], [20, 63], [28, 65], [32, 60]],
  bass: [[0, 48], [4, 44], [8, 41], [12, 43], [16, 48], [20, 51], [24, 44], [28, 43], [32, 48]],
};

const LABORCHAOS = {
  bpm: 112,
  beats: 32,
  voices: [LAB_CHANGES.top, LAB_CHANGES.v2, LAB_CHANGES.v3, LAB_CHANGES.bass].map((c) => glidesFrom(c, 0.7)),
  filter: 1500,
  voiceGain: 0.04,
  swing: 0.22,
  kick: { 0: 1, 8: 0.7, 10: 0.5 },
  snare: { 4: 0.8, 12: 0.8 },
  hats: { open: 14, levels: [0.4, 0.25, 0.12] },
  bells: {
    timbre: "pluck",
    level: 0.08,
    patterns: [
      [[0, 2, 12], [2, 2, 12], [3, 1, 12], [6, 0, 12], [8, 2, 12], [10, 1, 12], [12, 0, 24]],
      [[0, 0, 12], [4, 1, 12], [6, 2, 12], [7, 1, 12], [12, 0, 24], [14, 2, 12]],
    ],
  },
};

// ─── "Urzeit" (Level 14, Dino-Insel) ────────────────────────
// B-Dur, 96 BPM, abenteuerlich und weit: breite Akkorde, Taiko-Trommeln
// wie ferne Schritte, Marimba-Läufe wie tropfender Dschungel.
//   Bb | Gm | Eb | F | Bb/D | Eb | Cm9 | F7sus4 F7
const DINO_CHANGES = {
  top: [[0, 74], [8, 75], [12, 72], [16, 74], [20, 75], [24, 74], [28, 72], [32, 74]],
  v2: [[0, 70], [12, 69], [16, 70], [30, 69], [32, 70]],
  v3: [[0, 65], [4, 67], [12, 65], [20, 67], [24, 63], [32, 65]],
  bass: [[0, 46], [4, 43], [8, 51], [12, 53], [16, 50], [20, 51], [24, 48], [28, 53], [32, 46]],
};

const URZEIT = {
  bpm: 96,
  beats: 32,
  voices: [DINO_CHANGES.top, DINO_CHANGES.v2, DINO_CHANGES.v3, DINO_CHANGES.bass].map((c) => glidesFrom(c)),
  filter: 1700,
  voiceGain: 0.05,
  reverb: 0.45,
  reverbSeconds: 3,
  swing: 0.12,
  taiko: { 0: 1, 8: 0.7, 14: 0.45 },
  kick: { 0: 0.5 },
  snare: { 4: 0.65, 12: 0.65 },
  hats: { open: -1, levels: [0.25, 0.15, 0.08] },
  bells: {
    timbre: "marimba",
    level: 0.1,
    patterns: [
      [[0, 2, 12], [2, 1, 12], [4, 0, 12], [6, 1, 12], [8, 0, 24], [11, 1, 12], [14, 2, 12]],
      [[0, 0, 12], [3, 1, 12], [6, 2, 12], [10, 0, 24], [12, 1, 24]],
    ],
  },
};

// ─── "Gewitter" (Level 15, Gewitterwald) ────────────────────
// E-Moll, 126 BPM, treibend und elektrisch: schnelle Pixel-Arpeggios
// wie springende Funken, kräftiges Schlagzeug.
//   Em | C | G | D | Em | C | Am | B7
const STORM_CHANGES = {
  top: [[0, 71], [4, 72], [8, 74], [12, 74], [16, 71], [20, 72], [24, 72], [28, 71], [32, 71]],
  v2: [[0, 67], [4, 67], [8, 67], [12, 66], [16, 67], [24, 69], [28, 66], [32, 67]],
  v3: [[0, 64], [4, 64], [8, 62], [12, 62], [16, 64], [24, 64], [28, 63], [32, 64]],
  bass: [[0, 40], [4, 48], [8, 43], [12, 50], [16, 40], [20, 48], [24, 45], [28, 47], [32, 40]],
};

const GEWITTER = {
  bpm: 126,
  beats: 32,
  voices: [STORM_CHANGES.top, STORM_CHANGES.v2, STORM_CHANGES.v3, STORM_CHANGES.bass].map((c) => glidesFrom(c, 0.6)),
  filter: 1800,
  voiceGain: 0.04,
  swing: 0.05,
  kick: { 0: 1, 6: 0.5, 8: 0.9, 11: 0.4 },
  snare: { 4: 1, 12: 1 },
  hats: { open: 14, levels: [0.6, 0.45, 0.3] },
  bells: {
    timbre: "pixel",
    level: 0.05,
    patterns: [
      [[0, 2, 12], [1, 1, 12], [2, 0, 12], [3, 1, 12], [4, 2, 24], [6, 1, 24], [8, 0, 24], [10, 1, 12], [12, 2, 12], [14, 0, 24]],
      [[0, 0, 24], [2, 1, 12], [4, 2, 12], [6, 0, 12], [8, 1, 24], [9, 0, 24], [12, 2, 12], [14, 1, 12]],
    ],
  },
};

// ─── "Geheimwelt" (Geheimes Bau-Level) ───────────────────────
// F-Lydisch, 66 BPM, ruhig und verträumt – nur Klangflächen und
// vereinzelte Glockentöne, kein Schlagzeug. Zum Bauen und Entdecken.
//   Fmaj7 | G6 | Am7 | Cmaj9/E | Dm9 | Bbmaj7 | Fmaj7/A | Gsus2
const SECRET_CHANGES = {
  top: [[0, 69], [4, 71], [8, 72], [12, 74], [16, 72], [20, 69], [24, 69], [28, 69], [32, 69]],
  v2: [[0, 64], [4, 64], [8, 64], [12, 67], [16, 65], [20, 65], [24, 65], [28, 67], [32, 64]],
  v3: [[0, 60], [4, 62], [8, 60], [12, 59], [16, 60], [20, 62], [24, 60], [28, 62], [32, 60]],
  bass: [[0, 41], [4, 43], [8, 45], [12, 40], [16, 38], [20, 46], [24, 45], [28, 43], [32, 41]],
};

const GEHEIMWELT = {
  bpm: 66,
  beats: 32,
  voices: [SECRET_CHANGES.top, SECRET_CHANGES.v2, SECRET_CHANGES.v3, SECRET_CHANGES.bass].map((c) => glidesFrom(c, 1.6)),
  wave: "triangle",
  detune: 8,
  filter: 1400,
  voiceGain: 0.06,
  reverb: 0.6,
  reverbSeconds: 4,
  swing: 0,
  introSteps: 0,
  kick: {},
  snare: {},
  hats: { open: -1, levels: [0, 0, 0] },
  fill: false,
  bells: {
    timbre: "marimba",
    level: 0.08,
    patterns: [[[0, 0, 12], [6, 1, 12]], [[4, 2, 24]], [[0, 1, 12], [10, 0, 24]], []],
  },
};

const midiToFreq = (m) => 440 * Math.pow(2, (m - 69) / 12);

export class AudioManager {
  constructor() {
    this.ctx = null; // AudioContext, wird bei erster Interaktion erstellt
    this.musicGain = null;
    this.sfxGain = null;
    this.masterGain = null;
    this.muted = false;
    this.currentMusic = null; // { stop() }
    this.currentTheme = null;
    this._initialized = false;
  }

  // AudioContext erst bei User-Interaktion starten (Browser-Policy)
  init() {
    if (this._initialized) return;
    try {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      this.masterGain = this.ctx.createGain();
      this.masterGain.connect(this.ctx.destination);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = 0.4;
      this.sfxGain.connect(this.masterGain);

      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = 0.15;
      this.musicGain.connect(this.masterGain);

      this._initialized = true;
    } catch {
      // Web Audio nicht verfügbar
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.masterGain) {
      this.masterGain.gain.value = this.muted ? 0 : 1;
    }
    return this.muted;
  }

  // ─── Sound-Effekte ──────────────────────────────────────

  playCoin() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;

    // Aufsteigendes "Pling" – zwei kurze Töne
    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const env = this.ctx.createGain();

    osc1.type = "square";
    osc1.frequency.setValueAtTime(987, t); // B5
    osc1.frequency.setValueAtTime(1319, t + 0.07); // E6

    osc2.type = "square";
    osc2.frequency.setValueAtTime(1319, t + 0.07); // E6
    osc2.frequency.setValueAtTime(1568, t + 0.12); // G6

    env.gain.setValueAtTime(0.3, t);
    env.gain.exponentialRampToValueAtTime(0.01, t + 0.2);

    osc1.connect(env);
    osc2.connect(env);
    env.connect(this.sfxGain);

    osc1.start(t);
    osc1.stop(t + 0.12);
    osc2.start(t + 0.07);
    osc2.stop(t + 0.2);
  }

  playJump() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();

    osc.type = "triangle";
    osc.frequency.setValueAtTime(250, t);
    osc.frequency.exponentialRampToValueAtTime(600, t + 0.12);

    env.gain.setValueAtTime(0.2, t);
    env.gain.exponentialRampToValueAtTime(0.01, t + 0.15);

    osc.connect(env);
    env.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.15);
  }

  // Geheimwelt: Block abbauen (kurzes Knirschen) und setzen (dumpfes Klopfen)
  playBreak() {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const buf = ctx.createBuffer(1, ctx.sampleRate * 0.12, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
    const n = ctx.createBufferSource();
    n.buffer = buf;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 900 + Math.random() * 500;
    bp.Q.value = 1.2;
    const g = ctx.createGain();
    g.gain.value = 0.5;
    n.connect(bp);
    bp.connect(g);
    g.connect(this.sfxGain);
    n.start(t);
  }

  playPlace() {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = "triangle";
    o.frequency.setValueAtTime(220, t);
    o.frequency.exponentialRampToValueAtTime(110, t + 0.08);
    g.gain.setValueAtTime(0.35, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    o.connect(g);
    g.connect(this.sfxGain);
    o.start(t);
    o.stop(t + 0.13);
  }

  // Blitzschuss: knisterndes Zischen, das schnell nach unten fällt
  playZap() {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = "square";
    o.frequency.setValueAtTime(1800, t);
    o.frequency.exponentialRampToValueAtTime(120, t + 0.25);
    g.gain.setValueAtTime(0.18, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
    o.connect(g);
    g.connect(this.sfxGain);
    o.start(t);
    o.stop(t + 0.3);
    const buf = ctx.createBuffer(1, ctx.sampleRate * 0.25, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() < 0.08 ? Math.random() * 2 - 1 : 0; // Knistern
    const n = ctx.createBufferSource();
    n.buffer = buf;
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 2500;
    const ng = ctx.createGain();
    ng.gain.value = 0.35;
    n.connect(hp);
    hp.connect(ng);
    ng.connect(this.sfxGain);
    n.start(t);
  }

  // Donner: tiefes, rollendes Grollen
  playThunder() {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const len = 2.2;
    const buf = ctx.createBuffer(1, ctx.sampleRate * len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < d.length; i++) {
      last = last * 0.97 + (Math.random() * 2 - 1) * 0.03; // gebremstes Rauschen = Grollen
      d[i] = last * 6;
    }
    const n = ctx.createBufferSource();
    n.buffer = buf;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 220;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.7, t + 0.05);
    g.gain.exponentialRampToValueAtTime(0.001, t + len);
    n.connect(lp);
    lp.connect(g);
    g.connect(this.sfxGain);
    n.start(t);
  }

  // T-Rex-Brüllen: tiefes, rauhes Grollen (Sägezahn + gefiltertes Rauschen)
  playRoar() {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const out = ctx.createGain();
    out.gain.setValueAtTime(0, t);
    out.gain.linearRampToValueAtTime(0.5, t + 0.12);
    out.gain.setValueAtTime(0.5, t + 0.7);
    out.gain.exponentialRampToValueAtTime(0.001, t + 1.4);
    out.connect(this.sfxGain);
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(500, t);
    lp.frequency.linearRampToValueAtTime(1400, t + 0.3);
    lp.frequency.exponentialRampToValueAtTime(300, t + 1.3);
    lp.connect(out);
    for (const [f, d] of [[70, 0], [104, 12]]) {
      const o = ctx.createOscillator();
      o.type = "sawtooth";
      o.frequency.setValueAtTime(f, t);
      o.frequency.linearRampToValueAtTime(f * 1.3, t + 0.3);
      o.frequency.exponentialRampToValueAtTime(f * 0.7, t + 1.3);
      o.detune.value = d;
      // Rauheit: schnelles Zittern der Tonhöhe
      const lfo = ctx.createOscillator();
      const lg = ctx.createGain();
      lfo.frequency.value = 28;
      lg.gain.value = f * 0.25;
      lfo.connect(lg);
      lg.connect(o.frequency);
      o.connect(lp);
      o.start(t);
      lfo.start(t);
      o.stop(t + 1.45);
      lfo.stop(t + 1.45);
    }
    const buf = ctx.createBuffer(1, ctx.sampleRate * 1.4, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const n = ctx.createBufferSource();
    n.buffer = buf;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 600;
    bp.Q.value = 0.8;
    const ng = ctx.createGain();
    ng.gain.value = 0.35;
    n.connect(bp);
    bp.connect(ng);
    ng.connect(out);
    n.start(t);
  }

  playBounce() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();

    osc.type = "sine";
    osc.frequency.setValueAtTime(200, t);
    osc.frequency.exponentialRampToValueAtTime(800, t + 0.15);
    osc.frequency.exponentialRampToValueAtTime(400, t + 0.25);

    env.gain.setValueAtTime(0.25, t);
    env.gain.exponentialRampToValueAtTime(0.01, t + 0.3);

    osc.connect(env);
    env.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.3);
  }

  playLevelComplete() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;

    // Fanfare: C E G C(hoch)
    const notes = [523, 659, 784, 1047];
    notes.forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      const env = this.ctx.createGain();
      osc.type = "square";
      osc.frequency.value = freq;
      env.gain.setValueAtTime(0, t + i * 0.15);
      env.gain.linearRampToValueAtTime(0.25, t + i * 0.15 + 0.02);
      env.gain.exponentialRampToValueAtTime(0.01, t + i * 0.15 + 0.4);
      osc.connect(env);
      env.connect(this.sfxGain);
      osc.start(t + i * 0.15);
      osc.stop(t + i * 0.15 + 0.4);
    });
  }

  playGameOver() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;

    // Absteigender Ton
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(400, t);
    osc.frequency.exponentialRampToValueAtTime(80, t + 0.6);
    env.gain.setValueAtTime(0.2, t);
    env.gain.exponentialRampToValueAtTime(0.01, t + 0.7);
    osc.connect(env);
    env.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.7);
  }

  // ─── Musik ──────────────────────────────────────────────

  startMusic(theme) {
    if (!this.ctx) return;
    if (this.currentTheme === theme && this.currentMusic) return;
    this.stopMusic();
    this.currentTheme = theme;

    const melodies = {
      normal: this._melodyNormal.bind(this),
      ice: this._melodyIce.bind(this),
      walle: this._melodyWallE.bind(this),
      minecraft: this._melodyMinecraft.bind(this),
      clockwork: this._melodyClockwork.bind(this),
      desert: this._melodyDesert.bind(this),
      skatepark: this._melodySkatepark.bind(this),
      numbers: this._melodyNumbers.bind(this),
      stoneage: this._melodyStoneage.bind(this),
      homecoming: () => this._playGlideSong(HOMECOMING),
      icecave: () => this._playGlideSong(EISKRISTALL),
      tower: () => this._playGlideSong(AUFWIND),
      junkyard: () => this._playGlideSong(SERENADE),
      voxel: () => this._playGlideSong(BLOCKWELT),
      moon: () => this._playGlideSong(SCHWERELOS),
      temple: () => this._playGlideSong(MONDTEMPEL),
      uhrwerk: () => this._playGlideSong(UHRWERK),
      wuestenwind: () => this._playGlideSong(WUESTENWIND),
      halfpipe: () => this._playGlideSong(HALFPIPE),
      zahlenreise: () => this._playGlideSong(ZAHLENREISE),
      steinzeit: () => this._playGlideSong(STEINZEIT),
      laborchaos: () => this._playGlideSong(LABORCHAOS),
      urzeit: () => this._playGlideSong(URZEIT),
      gewitter: () => this._playGlideSong(GEWITTER),
      geheimwelt: () => this._playGlideSong(GEHEIMWELT),
    };

    const melodyFn = melodies[theme] || melodies.normal;
    this.currentMusic = melodyFn();
  }

  stopMusic() {
    if (this.currentMusic) {
      this.currentMusic.stop();
      this.currentMusic = null;
      this.currentTheme = null;
    }
  }

  pauseMusic() {
    if (this.musicGain) {
      this.musicGain.gain.value = 0;
    }
  }

  resumeMusic() {
    if (this.musicGain && !this.muted) {
      this.musicGain.gain.value = 0.15;
    }
  }

  // --- Normal Theme: fröhliche Chiptune-Melodie ---
  _melodyNormal() {
    // C-Dur Melodie, loopend
    const notes = [
      // Takt 1
      523, 523, 659, 659, 784, 784, 659, 0,
      // Takt 2
      587, 587, 523, 523, 494, 494, 523, 0,
      // Takt 3
      659, 659, 784, 784, 880, 880, 784, 0,
      // Takt 4
      659, 587, 523, 587, 659, 523, 494, 0,
    ];
    return this._playLoop(notes, 0.14, "square");
  }

  // --- Ice Theme: mysteriöse, kühle Melodie ---
  _melodyIce() {
    const notes = [
      // Moll-Töne, langsamer
      330, 0, 370, 0, 330, 0, 294, 0, 262, 0, 294, 0, 330, 0, 370, 0, 440, 0,
      415, 0, 370, 0, 330, 0, 294, 0, 262, 0, 294, 0, 0, 0,
    ];
    return this._playLoop(notes, 0.2, "triangle");
  }

  // --- Wall-E Theme: verträumte, warme Melodie ---
  _melodyWallE() {
    // Angelehnt an warme, nostalgische Töne
    const notes = [
      392, 0, 440, 0, 494, 0, 523, 0, 587, 0, 523, 0, 494, 0, 440, 0, 392, 0,
      349, 0, 330, 0, 349, 0, 392, 0, 440, 0, 392, 0, 0, 0,
    ];
    return this._playLoop(notes, 0.22, "sine");
  }

  // --- Minecraft Theme: ruhige, pentatonische Melodie ---
  _melodyMinecraft() {
    // C-Pentatonik, ruhig und erkundend (inspiriert vom Minecraft-Feeling)
    const notes = [
      262, 0, 294, 0, 330, 0, 0, 0, 392, 0, 440, 0, 392, 0, 330, 0, 294, 0, 262,
      0, 294, 0, 330, 0, 392, 0, 330, 0, 294, 0, 0, 0, 262, 0, 330, 0, 392, 0,
      440, 0, 523, 0, 440, 0, 392, 0, 0, 0, 330, 0, 294, 0, 262, 0, 294, 0, 330,
      0, 392, 0, 330, 0, 0, 0,
    ];
    return this._playLoop(notes, 0.25, "triangle");
  }

  // --- Clockwork Theme: Tick-Tock Rhythmus + mechanische Melodie ---
  _melodyClockwork() {
    let running = true;

    // ── Tick-Tock mit Web Audio Look-Ahead Scheduling ────────
    // 120 BPM → 0.5s pro Schlag, Tick auf ungeraden, Tock auf geraden Schlägen
    const BEAT = 0.5;
    let nextBeat = this.ctx.currentTime + 0.05;
    let beatNum = 0;
    const activeNodes = [];

    const scheduleBeats = () => {
      if (!running || !this.ctx) return;

      while (nextBeat < this.ctx.currentTime + 1.2) {
        const isTick = beatNum % 2 === 0;
        const t = nextBeat;

        // Tick (hoch, scharf) / Tock (tiefer, weicher)
        const osc = this.ctx.createOscillator();
        const env = this.ctx.createGain();
        osc.type = "square";
        osc.frequency.setValueAtTime(isTick ? 1400 : 900, t);
        env.gain.setValueAtTime(isTick ? 0.45 : 0.28, t);
        env.gain.exponentialRampToValueAtTime(0.001, t + 0.03);
        osc.connect(env);
        env.connect(this.musicGain);
        osc.start(t);
        osc.stop(t + 0.035);
        activeNodes.push(osc);

        // Tiefes Getriebe-Klonken auf jedem Taktschlag (beat 1 of 4)
        if (beatNum % 4 === 0) {
          const clank = this.ctx.createOscillator();
          const clankEnv = this.ctx.createGain();
          clank.type = "sawtooth";
          clank.frequency.setValueAtTime(140, t);
          clank.frequency.exponentialRampToValueAtTime(55, t + 0.09);
          clankEnv.gain.setValueAtTime(0.38, t);
          clankEnv.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
          clank.connect(clankEnv);
          clankEnv.connect(this.musicGain);
          clank.start(t);
          clank.stop(t + 0.11);
          activeNodes.push(clank);
        }

        nextBeat += BEAT;
        beatNum++;
      }
    };

    scheduleBeats();
    const schedulerId = setInterval(scheduleBeats, 100);

    // ── Melodie: E-Moll, mechanisch-gleichmäßig ──────────────
    // Viertel = 0.25s (passt zu 120 BPM: 2 Noten pro Tick-Tock-Schlag)
    const notes = [
      330,
      0,
      294,
      0, // E4, D4
      262,
      0,
      294,
      0, // C4, D4
      330,
      0,
      392,
      0, // E4, G4
      440,
      0,
      392,
      370, // A4, G4, F#4
      330,
      0,
      294,
      0, // E4, D4
      262,
      0,
      294,
      262, // C4, D4, C4
      294,
      0,
      330,
      0, // D4, E4
      262,
      0,
      0,
      0, // C4, Pause
    ];

    const melodyLoop = this._playLoop(notes, 0.25, "triangle");

    return {
      stop() {
        running = false;
        clearInterval(schedulerId);
        melodyLoop.stop();
        for (const n of activeNodes) {
          try {
            n.stop();
          } catch {
            /* bereits gestoppt */
          }
        }
      },
    };
  }

  // --- Desert Theme: Hijaz-Maqam + Dumbek-Rhythmus ---
  _melodyDesert() {
    let running = true;

    // ── Dumbek-Rhythmus: Dum auf 1, Tek auf 3 ──────────────
    // 133 BPM (0.45 s/Beat) – gemächlich, wüstenartig
    const BEAT = 0.45;
    let nextBeat = this.ctx.currentTime + 0.05;
    let beatNum = 0;
    const activeNodes = [];

    const scheduleBeats = () => {
      if (!running || !this.ctx) return;
      while (nextBeat < this.ctx.currentTime + 1.2) {
        const t = nextBeat;

        // Dum – tiefer Basston (Daumen, volle Membran)
        if (beatNum % 4 === 0) {
          const dum = this.ctx.createOscillator();
          const dumEnv = this.ctx.createGain();
          dum.type = "sine";
          dum.frequency.setValueAtTime(95, t);
          dum.frequency.exponentialRampToValueAtTime(52, t + 0.14);
          dumEnv.gain.setValueAtTime(0.55, t);
          dumEnv.gain.exponentialRampToValueAtTime(0.001, t + 0.17);
          dum.connect(dumEnv);
          dumEnv.connect(this.musicGain);
          dum.start(t);
          dum.stop(t + 0.17);
          activeNodes.push(dum);
        }

        // Tek – hoher Fingerschlag auf Beat 3
        if (beatNum % 4 === 2) {
          const tek = this.ctx.createOscillator();
          const tekEnv = this.ctx.createGain();
          tek.type = "triangle";
          tek.frequency.setValueAtTime(680, t);
          tek.frequency.exponentialRampToValueAtTime(400, t + 0.045);
          tekEnv.gain.setValueAtTime(0.2, t);
          tekEnv.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
          tek.connect(tekEnv);
          tekEnv.connect(this.musicGain);
          tek.start(t);
          tek.stop(t + 0.055);
          activeNodes.push(tek);
        }

        nextBeat += BEAT;
        beatNum++;
      }
    };

    scheduleBeats();
    const schedulerId = setInterval(scheduleBeats, 100);

    // ── Melodie: Hijaz-Maqam auf D ──────────────────────────
    // Töne: D4(294) Eb4(311) F#4(370) G4(392) A4(440) Bb4(466) C5(523) D5(587)
    // Übermäßige Sekunde Eb→F# ist der charakteristische persisch-arabische Klang
    const notes = [
      // Phrase 1 – aufsteigend durch die Skala
      294, 311, 370,  0, 392,  0, 440,  0,
      // Phrase 2 – Gipfel
      466,  0, 523,  0, 587,  0,   0,  0,
      // Phrase 3 – Abstieg
      587, 523, 466, 440, 392,  0, 370,  0,
      // Phrase 4 – Rückkehr zum Grundton
      311, 294,   0,  0, 294,  0,   0,  0,
      // Phrase 5 – zweite Variation mit Verzierung
      440,  0, 523, 466, 440,  0, 392, 370,
      // Phrase 6 – Chromatische Umspielung
      370, 311, 294, 311, 370,  0,   0,  0,
      // Phrase 7 – Bogen über die Quinte
      392, 440, 392, 370, 311, 294,   0,  0,
      // Phrase 8 – Abschluss auf D
      294,  0, 311,  0, 370,  0, 294,  0,
    ];

    const melodyLoop = this._playLoop(notes, 0.225, "sine");

    return {
      stop() {
        running = false;
        clearInterval(schedulerId);
        melodyLoop.stop();
        for (const n of activeNodes) {
          try {
            n.stop();
          } catch {
            /* bereits gestoppt */
          }
        }
      },
    };
  }

  // --- Skatepark Theme: druckvoller Punk-Chiptune ---
  _melodySkatepark() {
    // Schnelle 8th-notes, A-Moll, aggressive square-wave
    // 160 BPM → 0.375s pro Viertel → 0.1875s pro Achtel ≈ 0.19s
    const notes = [
      // Riff 1 – treibend aufwärts
      440, 440, 523, 0,   587, 0,   659, 523,
      // Riff 2 – kurze Pause, dann Druck
      440, 523, 587, 659, 523, 440, 0,   0,
      // Riff 3 – höher hinaus
      659, 659, 784, 0,   880, 0,   784, 659,
      // Riff 4 – Auflösung zurück
      587, 523, 440, 494, 523, 440, 392, 0,
    ];
    return this._playLoop(notes, 0.12, "square");
  }

  // --- Numbers Theme: treibender Chiptune mit Bass, Kick und Hi-Hat ---
  _melodyNumbers() {
    let running = true;

    // Ein Schritt = eine Melodie-Note (0.15 s ≈ 100 BPM in 16teln)
    const STEP = 0.15;
    let nextStep = this.ctx.currentTime + 0.05;
    let stepNum = 0;
    const activeNodes = [];

    // Akkordfolge Am – G – F – E, je 8 Schritte
    const bassNotes = [110, 98, 87, 82];

    const scheduleSteps = () => {
      if (!running || !this.ctx) return;

      while (nextStep < this.ctx.currentTime + 1.2) {
        const t = nextStep;
        const step = stepNum % 32;
        const bar = Math.floor(step / 8);

        // ── Bass: pumpende Achtel ────────────────────────────
        if (step % 2 === 0) {
          const bass = this.ctx.createOscillator();
          const bassEnv = this.ctx.createGain();
          bass.type = "triangle";
          bass.frequency.setValueAtTime(bassNotes[bar], t);
          bassEnv.gain.setValueAtTime(0.38, t);
          bassEnv.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
          bass.connect(bassEnv);
          bassEnv.connect(this.musicGain);
          bass.start(t);
          bass.stop(t + 0.28);
          activeNodes.push(bass);
        }

        // ── Kick auf 1 und 5 ─────────────────────────────────
        if (step % 8 === 0 || step % 8 === 4) {
          const kick = this.ctx.createOscillator();
          const kickEnv = this.ctx.createGain();
          kick.type = "sine";
          kick.frequency.setValueAtTime(150, t);
          kick.frequency.exponentialRampToValueAtTime(48, t + 0.11);
          kickEnv.gain.setValueAtTime(0.6, t);
          kickEnv.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
          kick.connect(kickEnv);
          kickEnv.connect(this.musicGain);
          kick.start(t);
          kick.stop(t + 0.14);
          activeNodes.push(kick);
        }

        // ── Hi-Hat auf den Zwischenschlägen ──────────────────
        if (step % 2 === 1) {
          const hat = this.ctx.createOscillator();
          const hatEnv = this.ctx.createGain();
          hat.type = "square";
          hat.frequency.setValueAtTime(7200, t);
          hatEnv.gain.setValueAtTime(0.07, t);
          hatEnv.gain.exponentialRampToValueAtTime(0.001, t + 0.025);
          hat.connect(hatEnv);
          hatEnv.connect(this.musicGain);
          hat.start(t);
          hat.stop(t + 0.03);
          activeNodes.push(hat);
        }

        // ── Klatscher auf Schritt 4 und 12 jedes Takts ───────
        if (step % 8 === 6) {
          const clap = this.ctx.createOscillator();
          const clapEnv = this.ctx.createGain();
          clap.type = "square";
          clap.frequency.setValueAtTime(2400, t);
          clap.frequency.exponentialRampToValueAtTime(1100, t + 0.06);
          clapEnv.gain.setValueAtTime(0.16, t);
          clapEnv.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
          clap.connect(clapEnv);
          clapEnv.connect(this.musicGain);
          clap.start(t);
          clap.stop(t + 0.08);
          activeNodes.push(clap);
        }

        nextStep += STEP;
        stepNum++;
      }
    };

    scheduleSteps();
    const schedulerId = setInterval(scheduleSteps, 100);

    // ── Hook: A-Moll-Pentatonik, synkopiert und eingängig ────
    const notes = [
      // Takt 1 (Am) – der Hook
      880,  0,   784, 880,  0,   659,  0,   587,
      // Takt 2 (G) – Antwort tiefer
      659,  0,   587, 659,  0,   523,  0,   440,
      // Takt 3 (F) – Steigerung nach oben
      880, 988, 1047,  0,  988,  880, 784,   0,
      // Takt 4 (E) – Abstieg zurück zum Start
      659, 784,  880,  0,  784,  659, 587,   0,
    ];

    const melodyLoop = this._playLoop(notes, STEP, "square");

    return {
      stop() {
        running = false;
        clearInterval(schedulerId);
        melodyLoop.stop();
        for (const n of activeNodes) {
          try {
            n.stop();
          } catch {
            /* bereits gestoppt */
          }
        }
      },
    };
  }

  // --- Steinzeit: Trommeln, Holzklopfen und Knochenflöte ---
  _melodyStoneage() {
    let running = true;

    const STEP = 0.2; // langsamer und schwerer als das Zahlenland
    let nextStep = this.ctx.currentTime + 0.05;
    let stepNum = 0;
    const activeNodes = [];

    const scheduleSteps = () => {
      if (!running || !this.ctx) return;

      while (nextStep < this.ctx.currentTime + 1.2) {
        const t = nextStep;
        const step = stepNum % 16;

        // Große Trommel auf 1 und 4 – der Herzschlag des Stücks
        if (step % 8 === 0 || step % 8 === 3) {
          const drum = this.ctx.createOscillator();
          const drumEnv = this.ctx.createGain();
          drum.type = "sine";
          drum.frequency.setValueAtTime(110, t);
          drum.frequency.exponentialRampToValueAtTime(38, t + 0.18);
          drumEnv.gain.setValueAtTime(0.65, t);
          drumEnv.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
          drum.connect(drumEnv);
          drumEnv.connect(this.musicGain);
          drum.start(t);
          drum.stop(t + 0.24);
          activeNodes.push(drum);
        }

        // Kleine Trommel als Gegenschlag
        if (step % 8 === 6) {
          const tom = this.ctx.createOscillator();
          const tomEnv = this.ctx.createGain();
          tom.type = "triangle";
          tom.frequency.setValueAtTime(220, t);
          tom.frequency.exponentialRampToValueAtTime(90, t + 0.12);
          tomEnv.gain.setValueAtTime(0.32, t);
          tomEnv.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
          tom.connect(tomEnv);
          tomEnv.connect(this.musicGain);
          tom.start(t);
          tom.stop(t + 0.16);
          activeNodes.push(tom);
        }

        // Holzstöcke auf jedem zweiten Schritt
        if (step % 2 === 1) {
          const click = this.ctx.createOscillator();
          const clickEnv = this.ctx.createGain();
          click.type = "square";
          click.frequency.setValueAtTime(1500, t);
          click.frequency.exponentialRampToValueAtTime(700, t + 0.03);
          clickEnv.gain.setValueAtTime(0.09, t);
          clickEnv.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
          click.connect(clickEnv);
          clickEnv.connect(this.musicGain);
          click.start(t);
          click.stop(t + 0.05);
          activeNodes.push(click);
        }

        nextStep += STEP;
        stepNum++;
      }
    };

    scheduleSteps();
    const schedulerId = setInterval(scheduleSteps, 100);

    // Knochenflöte: karge Moll-Pentatonik, viele Pausen
    const notes = [
      440, 0,   523, 587,  0,   440,  0,   0,
      392, 0,   440, 0,    523, 0,    0,   0,
      587, 0,   659, 587,  0,   523,  0,   0,
      440, 392, 0,   440,  0,   0,    0,   0,
    ];

    const melodyLoop = this._playLoop(notes, STEP, "triangle");

    return {
      stop() {
        running = false;
        clearInterval(schedulerId);
        melodyLoop.stop();
        for (const n of activeNodes) {
          try {
            n.stop();
          } catch {
            /* bereits gestoppt */
          }
        }
      },
    };
  }

  // --- Glide-Songs (Homecoming, Eiskristall) ---
  // Gleitendes Vier-Stimmen-Pad mit Vibrato-Swell, Sub-Bass, Hall und Groove.
  // Alles Klangliche ist über die Song-Daten einstellbar; die Standardwerte
  // entsprechen Homecoming.
  _playGlideSong(song) {
    const ctx = this.ctx;
    const H = {
      wave: "sawtooth",
      detune: 7,
      filter: 1500,
      voiceGain: 0.06,
      bassGain: 0.075,
      subGain: 0.32,
      reverb: 0.35,
      reverbSeconds: 2.8,
      out: 0.8,
      swing: 0.32,
      introSteps: 32,
      kick: {},
      snare: {},
      rim: {},
      hats: { open: 14, levels: [0.75, 0.5, 0.22] },
      fill: true,
      bells: null,
      taiko: {},
      clock: 0,
      wobble: 0,
      crackle: 0,
      ...song,
    };
    const BEAT = 60 / H.bpm;
    const LOOP = H.beats * BEAT;
    const t0 = ctx.currentTime + 0.1;
    const bassIdx = H.voices.length - 1;
    let running = true;

    // Eigener Ausgang, damit Stoppen alles auf einmal abschneidet
    const out = ctx.createGain();
    out.gain.value = H.out;
    out.connect(this.musicGain);

    // Hall aus generierter Impulsantwort (abklingendes Rauschen)
    const reverb = ctx.createConvolver();
    const irLen = Math.floor(ctx.sampleRate * H.reverbSeconds);
    const ir = ctx.createBuffer(2, irLen, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      for (let i = 0; i < irLen; i++) {
        d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / irLen, 3.2);
      }
    }
    reverb.buffer = ir;
    const reverbGain = ctx.createGain();
    reverbGain.gain.value = H.reverb;
    reverb.connect(reverbGain);
    reverbGain.connect(out);

    // "Pumpen": Pad und Bass ducken kurz bei jeder Kick
    const duck = ctx.createGain();
    duck.connect(out);
    duck.connect(reverb);

    // Warmer Tiefpass mit langsamer Bewegung
    const padFilter = ctx.createBiquadFilter();
    padFilter.type = "lowpass";
    padFilter.frequency.value = H.filter;
    padFilter.Q.value = 0.8;
    padFilter.connect(duck);
    const filterLfo = ctx.createOscillator();
    const filterLfoGain = ctx.createGain();
    filterLfo.frequency.value = 0.06;
    filterLfoGain.gain.value = H.filter * 0.3;
    filterLfo.connect(filterLfoGain);
    filterLfoGain.connect(padFilter.frequency);

    const persistent = [filterLfo];

    // Bandleiern: langsames, gemeinsames Schwanken der Tonhöhe
    const wobbleGain = ctx.createGain();
    wobbleGain.gain.value = H.wobble;
    if (H.wobble) {
      const wobbleLfo = ctx.createOscillator();
      wobbleLfo.frequency.value = 0.45;
      wobbleLfo.connect(wobbleGain);
      persistent.push(wobbleLfo);
    }

    // Eine Stimme = zwei leicht verstimmte Oszillatoren + Vibrato-LFO
    const voices = H.voices.map((v, i) => {
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0, t0);
      gain.gain.linearRampToValueAtTime(i === bassIdx ? H.bassGain : H.voiceGain, t0 + 2.5);
      gain.connect(padFilter);

      const vibLfo = ctx.createOscillator();
      vibLfo.frequency.value = 5.3 + i * 0.12;
      const vibDepth = ctx.createGain(); // Tiefe in Cent
      vibDepth.gain.value = 0;
      vibLfo.connect(vibDepth);

      const oscs = [-H.detune, H.detune].map((cents) => {
        const o = ctx.createOscillator();
        o.type = H.wave;
        o.detune.value = cents;
        o.frequency.setValueAtTime(midiToFreq(v.start), t0);
        vibDepth.connect(o.detune);
        if (H.wobble) wobbleGain.connect(o.detune);
        o.connect(gain);
        return o;
      });
      persistent.push(vibLfo, ...oscs);
      return { ...v, oscs, vibDepth };
    });

    // Sub-Bass: Sinus eine Oktave unter der tiefsten Stimme, gleitet mit
    const sub = ctx.createOscillator();
    sub.type = "sine";
    sub.frequency.setValueAtTime(midiToFreq(H.voices[bassIdx].start - 12), t0);
    const subGain = ctx.createGain();
    subGain.gain.setValueAtTime(0, t0);
    subGain.gain.linearRampToValueAtTime(H.subGain, t0 + 2.5);
    sub.connect(subGain);
    subGain.connect(duck);
    persistent.push(sub);

    for (const o of persistent) o.start(t0);

    // Weiche S-Kurve in der Tonhöhe (wie die Glides der Vorlage)
    const glideCurve = (fromMidi, toMidi) => {
      const n = 32;
      const c = new Float32Array(n);
      for (let k = 0; k < n; k++) {
        const x = k / (n - 1);
        const ease = x * x * (3 - 2 * x);
        c[k] = midiToFreq(fromMidi + (toMidi - fromMidi) * ease);
      }
      return c;
    };

    // Einen kompletten Durchlauf der Akkordfolge vorausplanen
    const scheduleLoop = (loopStart) => {
      for (const v of voices) {
        let prev = v.glides[v.glides.length - 1][2]; // = Starton (Loop ist nahtlos)
        let holdStart = v.glides[v.glides.length - 1][1] - H.beats;
        for (const [s, e, to] of v.glides) {
          const ts = loopStart + s * BEAT;
          const dur = (e - s) * BEAT;
          for (const o of v.oscs) o.frequency.setValueCurveAtTime(glideCurve(prev, to), ts, dur);
          if (v === voices[bassIdx]) {
            sub.frequency.setValueCurveAtTime(glideCurve(prev - 12, to - 12), ts, dur);
          }

          // Vibrato schwillt am Ende langer Töne an und endet im Glide
          if (s - holdStart >= 2.5) {
            const d = v.vibDepth.gain;
            d.setValueAtTime(0, ts - 2 * BEAT);
            d.linearRampToValueAtTime(25, ts - 0.1 * BEAT);
            d.linearRampToValueAtTime(0, ts + 0.3 * BEAT);
          }
          prev = to;
          holdStart = e;
        }
      }
    };

    // Tonhöhe einer Stimme zu einem Schlag im Loop (nach Ankunft der Glides)
    const pitchAt = (v, beat) => {
      let m = v.start;
      for (const [, e, to] of v.glides) if (beat >= e) m = to;
      return m;
    };

    // ── Schlagzeug & Glocken ────────────────────────────────
    const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const nd = noise.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;

    const noiseHit = (t, filterType, freq, q, level, decay, dest) => {
      const src = ctx.createBufferSource();
      src.buffer = noise;
      const f = ctx.createBiquadFilter();
      f.type = filterType;
      f.frequency.value = freq;
      f.Q.value = q;
      const g = ctx.createGain();
      g.gain.setValueAtTime(level, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + decay);
      src.connect(f);
      f.connect(g);
      g.connect(dest);
      src.start(t, Math.random() * 0.5);
      src.stop(t + decay + 0.02);
      return g;
    };

    const kick = (t, vel) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = "sine";
      o.frequency.setValueAtTime(140, t);
      o.frequency.exponentialRampToValueAtTime(42, t + 0.13);
      g.gain.setValueAtTime(0.95 * vel, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
      o.connect(g);
      g.connect(out);
      o.start(t);
      o.stop(t + 0.45);
      // Pad und Bass weichen kurz aus
      duck.gain.setTargetAtTime(1 - 0.45 * vel, t, 0.008);
      duck.gain.setTargetAtTime(1, t + 0.06, 0.13);
    };

    const snare = (t, vel) => {
      const g = noiseHit(t, "bandpass", 1900, 0.7, 0.5 * vel, 0.2, out);
      if (vel > 0.5) g.connect(reverb); // nur die Hauptschläge hallen
      const o = ctx.createOscillator();
      const og = ctx.createGain();
      o.type = "triangle";
      o.frequency.setValueAtTime(200, t);
      o.frequency.exponentialRampToValueAtTime(140, t + 0.08);
      og.gain.setValueAtTime(0.35 * vel, t);
      og.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
      o.connect(og);
      og.connect(out);
      o.start(t);
      o.stop(t + 0.13);
    };

    // Rimshot: kurzes, hölzernes Klicken mit Hall
    const rim = (t, vel) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = "triangle";
      o.frequency.setValueAtTime(1750, t);
      o.frequency.exponentialRampToValueAtTime(900, t + 0.03);
      g.gain.setValueAtTime(0.3 * vel, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
      o.connect(g);
      g.connect(out);
      g.connect(reverb);
      o.start(t);
      o.stop(t + 0.07);
      noiseHit(t, "bandpass", 3200, 1.2, 0.18 * vel, 0.03, out);
    };

    const hat = (t, vel, open) =>
      noiseHit(t, "highpass", 7500, 0.5, 0.16 * vel, open ? 0.28 : 0.045, out);

    // Glocke per FM-Synthese: klarer Anschlag, langes Ausklingen im Hall
    const bell = (t, midi, level) => {
      const f = midiToFreq(midi);
      const car = ctx.createOscillator();
      const mod = ctx.createOscillator();
      const modGain = ctx.createGain();
      const g = ctx.createGain();
      car.frequency.value = f;
      mod.frequency.value = f * 3.5;
      modGain.gain.setValueAtTime(f * 1.6, t);
      modGain.gain.exponentialRampToValueAtTime(f * 0.05, t + 0.8);
      mod.connect(modGain);
      modGain.connect(car.frequency);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(level, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0005, t + 1.8);
      car.connect(g);
      g.connect(out);
      g.connect(reverb);
      car.start(t);
      mod.start(t);
      car.stop(t + 1.85);
      mod.stop(t + 1.85);
    };

    // Zupf-Klang: hell angerissen, Filter schließt schnell (wie eine Saite)
    const pluck = (t, midi, level) => {
      const f = midiToFreq(midi);
      const o = ctx.createOscillator();
      const lp = ctx.createBiquadFilter();
      const g = ctx.createGain();
      o.type = "sawtooth";
      o.frequency.value = f;
      lp.type = "lowpass";
      lp.Q.value = 2;
      lp.frequency.setValueAtTime(f * 6, t);
      lp.frequency.exponentialRampToValueAtTime(f * 1.2, t + 0.25);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(level, t + 0.003);
      g.gain.exponentialRampToValueAtTime(0.0005, t + 0.5);
      o.connect(lp);
      lp.connect(g);
      g.connect(out);
      g.connect(reverb);
      o.start(t);
      o.stop(t + 0.55);
    };

    // Pixel-Blip: kurze Rechteckwelle, leicht gefiltert
    const pixel = (t, midi, level) => {
      const o = ctx.createOscillator();
      const lp = ctx.createBiquadFilter();
      const g = ctx.createGain();
      o.type = "square";
      o.frequency.value = midiToFreq(midi);
      lp.type = "lowpass";
      lp.frequency.value = 3200;
      g.gain.setValueAtTime(level, t);
      g.gain.setValueAtTime(level * 0.6, t + 0.05);
      g.gain.exponentialRampToValueAtTime(0.0005, t + 0.18);
      o.connect(lp);
      lp.connect(g);
      g.connect(out);
      g.connect(reverb);
      o.start(t);
      o.stop(t + 0.2);
    };

    // Marimba / Lithophon: weicher Anschlag, Grundton + 4. Partialton,
    // klingt kurz und hölzern-steinig aus
    const marimba = (t, midi, level) => {
      const f = midiToFreq(midi);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(level, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0005, t + 0.7);
      g.connect(out);
      g.connect(reverb);
      for (const [mult, amp, dec] of [[1, 1, 0.7], [4, 0.35, 0.12]]) {
        const o = ctx.createOscillator();
        const og = ctx.createGain();
        o.type = "sine";
        o.frequency.value = f * mult;
        og.gain.setValueAtTime(amp, t);
        og.gain.exponentialRampToValueAtTime(0.001, t + dec);
        o.connect(og);
        og.connect(g);
        o.start(t);
        o.stop(t + 0.75);
      }
    };

    // Uhr-Tick: kurzes, hölzern-metallisches Klicken (Tick hoch, Tack tief)
    const tick = (t, vel, high) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = "triangle";
      o.frequency.setValueAtTime(high ? 2600 : 1700, t);
      g.gain.setValueAtTime(0.22 * vel, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.035);
      o.connect(g);
      g.connect(out);
      o.start(t);
      o.stop(t + 0.04);
      noiseHit(t, "bandpass", high ? 5000 : 3500, 2, 0.12 * vel, 0.02, out);
    };

    // Koto: gezupfte Saite, Ton wird nach dem Anschlag leicht hochgebeugt
    // und sinkt zurück (typische Verzierung), dazu ein heller Anschlag
    const koto = (t, midi, level) => {
      const f = midiToFreq(midi);
      const o = ctx.createOscillator();
      const o2 = ctx.createOscillator();
      const lp = ctx.createBiquadFilter();
      const g = ctx.createGain();
      o.type = "triangle";
      o2.type = "sawtooth";
      for (const osc of [o, o2]) {
        osc.frequency.setValueAtTime(f, t);
        osc.frequency.setValueAtTime(f, t + 0.12);
        osc.frequency.linearRampToValueAtTime(f * 1.03, t + 0.22);
        osc.frequency.linearRampToValueAtTime(f, t + 0.45);
      }
      const g2 = ctx.createGain();
      g2.gain.value = 0.35;
      lp.type = "lowpass";
      lp.Q.value = 3;
      lp.frequency.setValueAtTime(f * 8, t);
      lp.frequency.exponentialRampToValueAtTime(f * 1.5, t + 0.35);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(level, t + 0.002);
      g.gain.exponentialRampToValueAtTime(level * 0.3, t + 0.12);
      g.gain.exponentialRampToValueAtTime(0.0005, t + 1.1);
      o.connect(lp);
      o2.connect(g2);
      g2.connect(lp);
      lp.connect(g);
      g.connect(out);
      g.connect(reverb);
      for (const osc of [o, o2]) {
        osc.start(t);
        osc.stop(t + 1.15);
      }
    };

    // Taiko: tiefer, fellartiger Schlag (Sinus mit Tonabfall + dumpfes Rauschen)
    const taiko = (t, vel) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = "sine";
      o.frequency.setValueAtTime(110, t);
      o.frequency.exponentialRampToValueAtTime(52, t + 0.25);
      g.gain.setValueAtTime(0.9 * vel, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.7);
      o.connect(g);
      g.connect(out);
      g.connect(reverb);
      o.start(t);
      o.stop(t + 0.75);
      noiseHit(t, "lowpass", 600, 0.8, 0.35 * vel, 0.12, out);
      duck.gain.setTargetAtTime(1 - 0.3 * vel, t, 0.01);
      duck.gain.setTargetAtTime(1, t + 0.08, 0.18);
    };

    // 16tel-Raster mit Swing; zu Beginn ein Intro nur mit Pad
    const STEP = BEAT / 4;
    const SWING = STEP * H.swing;
    const stepsPerLoop = H.beats * 4;
    const barsPerLoop = H.beats / 4;
    let step = 0;
    let loopsScheduled = 0;

    const scheduler = (until) => {
      if (!running) return;
      while (t0 + loopsScheduled * LOOP < until + 1) {
        scheduleLoop(t0 + loopsScheduled * LOOP);
        loopsScheduled++;
      }
      while (true) {
        const t = t0 + step * STEP + (step % 2 === 1 ? SWING : 0);
        if (t >= until) break;
        const inLoop = step % stepsPerLoop;
        const bar = Math.floor(inLoop / 16);
        const s = inLoop % 16;
        const intro = step < H.introSteps;
        const lastBar = bar === barsPerLoop - 1;

        if (!intro) {
          if (H.kick[s]) kick(t, H.kick[s]);
          if (H.taiko[s]) taiko(t, H.taiko[s]);
          if (H.clock && s % 4 === 0) tick(t, H.clock, (s / 4) % 2 === 0);
          if (H.snare[s]) snare(t, H.snare[s]);
          if (H.rim[s]) rim(t, H.rim[s]);
          // kleiner Snare-Wirbel vor dem Neustart der Akkordfolge
          if (H.fill && lastBar && s >= 13) snare(t, 0.25 + (s - 13) * 0.15);
        }
        if (step >= 16 && H.hats.levels[0] > 0) {
          const lv = H.hats.levels;
          if (s === H.hats.open) hat(t, 0.8, true);
          else hat(t, s % 4 === 0 ? lv[0] : s % 2 === 0 ? lv[1] : lv[2], false);
        }
        // Vinyl-Knistern: vereinzelte, winzige Klicks
        if (H.crackle && Math.random() < 0.45) {
          const ct = t + Math.random() * STEP;
          noiseHit(ct, "highpass", 2500, 0.7, H.crackle * (0.3 + Math.random()), 0.006, out);
        }
        if (H.bells) {
          const pattern = H.bells.patterns[bar % H.bells.patterns.length];
          for (const [bs, vi, oct] of pattern) {
            if (bs !== s) continue;
            const midi = pitchAt(voices[vi], inLoop / 4) + oct;
            const play = { pluck, pixel, koto, marimba }[H.bells.timbre] || bell;
            play(t, midi, H.bells.level * (0.7 + Math.random() * 0.3));
          }
        }
        step++;
      }
    };

    scheduler(ctx.currentTime + 1.2);
    const schedulerId = setInterval(() => scheduler(ctx.currentTime + 1.2), 100);

    return {
      // für Offline-Rendering (Tests): alles bis Zeitpunkt `until` planen
      scheduleUntil: scheduler,
      stop() {
        running = false;
        clearInterval(schedulerId);
        const now = ctx.currentTime;
        out.gain.cancelScheduledValues(now);
        out.gain.setValueAtTime(out.gain.value, now);
        out.gain.linearRampToValueAtTime(0, now + 0.15);
        for (const o of persistent) {
          try {
            o.stop(now + 0.2);
          } catch {
            /* bereits gestoppt */
          }
        }
        setTimeout(() => out.disconnect(), 400);
      },
    };
  }

  // Pfeil abschießen: kurzes Schnalzen der Sehne plus Zischen
  playArrow() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;

    // Sehne
    const twang = this.ctx.createOscillator();
    const twangEnv = this.ctx.createGain();
    twang.type = "triangle";
    twang.frequency.setValueAtTime(420, t);
    twang.frequency.exponentialRampToValueAtTime(120, t + 0.1);
    twangEnv.gain.setValueAtTime(0.25, t);
    twangEnv.gain.exponentialRampToValueAtTime(0.01, t + 0.12);
    twang.connect(twangEnv);
    twangEnv.connect(this.sfxGain);
    twang.start(t);
    twang.stop(t + 0.12);

    // Zischen des Pfeils
    const whoosh = this.ctx.createOscillator();
    const whooshEnv = this.ctx.createGain();
    whoosh.type = "sawtooth";
    whoosh.frequency.setValueAtTime(1400, t + 0.02);
    whoosh.frequency.exponentialRampToValueAtTime(2600, t + 0.16);
    whooshEnv.gain.setValueAtTime(0.06, t + 0.02);
    whooshEnv.gain.exponentialRampToValueAtTime(0.01, t + 0.18);
    whoosh.connect(whooshEnv);
    whooshEnv.connect(this.sfxGain);
    whoosh.start(t + 0.02);
    whoosh.stop(t + 0.18);
  }

  // Richtige Antwort: aufsteigender Dreiklang
  playCorrect() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    [659, 880, 1319].forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      const env = this.ctx.createGain();
      osc.type = "triangle";
      osc.frequency.value = freq;
      env.gain.setValueAtTime(0, t + i * 0.09);
      env.gain.linearRampToValueAtTime(0.3, t + i * 0.09 + 0.02);
      env.gain.exponentialRampToValueAtTime(0.01, t + i * 0.09 + 0.28);
      osc.connect(env);
      env.connect(this.sfxGain);
      osc.start(t + i * 0.09);
      osc.stop(t + i * 0.09 + 0.28);
    });
  }

  // Falsche Antwort: kurzes, freundliches "Uh-oh" (kein harter Fehlerton)
  playWrong() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    [392, 330].forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      const env = this.ctx.createGain();
      osc.type = "triangle";
      osc.frequency.value = freq;
      env.gain.setValueAtTime(0, t + i * 0.14);
      env.gain.linearRampToValueAtTime(0.22, t + i * 0.14 + 0.02);
      env.gain.exponentialRampToValueAtTime(0.01, t + i * 0.14 + 0.22);
      osc.connect(env);
      env.connect(this.sfxGain);
      osc.start(t + i * 0.14);
      osc.stop(t + i * 0.14 + 0.22);
    });
  }

  // Münze im Zahlenland: aufsteigendes Zwitschern (Zahl wird größer)
  playNumberUp(value = 1) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    // Mit steigender Zahl klingt es eine Stufe höher
    const base = 523 + Math.min(value, 10) * 45;

    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(base, t);
    osc.frequency.exponentialRampToValueAtTime(base * 1.5, t + 0.12);
    env.gain.setValueAtTime(0.3, t);
    env.gain.exponentialRampToValueAtTime(0.01, t + 0.18);
    osc.connect(env);
    env.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.18);
  }

  // Treffer: absteigender Ton (Zahl schrumpft)
  playNumberDown() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = "square";
    osc.frequency.setValueAtTime(440, t);
    osc.frequency.exponentialRampToValueAtTime(140, t + 0.28);
    env.gain.setValueAtTime(0.3, t);
    env.gain.exponentialRampToValueAtTime(0.01, t + 0.32);
    osc.connect(env);
    env.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.32);
  }

  // Volle Punktzahl erreicht – Power-up-Fanfare
  playPowerUp() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;

    const notes = [523, 659, 784, 1047, 1319];
    notes.forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      const env = this.ctx.createGain();
      osc.type = "square";
      osc.frequency.value = freq;
      env.gain.setValueAtTime(0, t + i * 0.08);
      env.gain.linearRampToValueAtTime(0.28, t + i * 0.08 + 0.02);
      env.gain.exponentialRampToValueAtTime(0.01, t + i * 0.08 + 0.3);
      osc.connect(env);
      env.connect(this.sfxGain);
      osc.start(t + i * 0.08);
      osc.stop(t + i * 0.08 + 0.3);
    });

    // Funkeln obendrauf
    const spark = this.ctx.createOscillator();
    const sparkEnv = this.ctx.createGain();
    spark.type = "sine";
    spark.frequency.setValueAtTime(1800, t + 0.4);
    spark.frequency.exponentialRampToValueAtTime(3200, t + 0.7);
    sparkEnv.gain.setValueAtTime(0.12, t + 0.4);
    sparkEnv.gain.exponentialRampToValueAtTime(0.01, t + 0.75);
    spark.connect(sparkEnv);
    sparkEnv.connect(this.sfxGain);
    spark.start(t + 0.4);
    spark.stop(t + 0.75);
  }

  _playLoop(notes, noteLen, waveType) {
    let running = true;
    let timeoutId = null;
    let activeOsc = null;
    let activeEnv = null;
    let idx = 0;

    const playNext = () => {
      if (!running || !this.ctx) return;

      const freq = notes[idx % notes.length];
      idx++;

      if (freq > 0) {
        const t = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const env = this.ctx.createGain();

        osc.type = waveType;
        osc.frequency.value = freq;
        env.gain.setValueAtTime(0.3, t);
        env.gain.exponentialRampToValueAtTime(0.01, t + noteLen * 0.9);

        osc.connect(env);
        env.connect(this.musicGain);
        osc.start(t);
        osc.stop(t + noteLen);

        activeOsc = osc;
        activeEnv = env;
      }

      timeoutId = setTimeout(playNext, noteLen * 1000);
    };

    playNext();

    return {
      stop() {
        running = false;
        if (timeoutId) clearTimeout(timeoutId);
        try {
          if (activeOsc) activeOsc.stop();
        } catch {
          // bereits gestoppt
        }
      },
    };
  }
}
