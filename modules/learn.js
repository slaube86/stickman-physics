// learn.js – Lernfakten und Info-Karten-System

const FACTS = {
  gravity: {
    icon: "🌍",
    title: "Schwerkraft",
    text: "Die Erde zieht alles nach unten – das nennt man Schwerkraft! Je höher du springst, desto länger fällst du.",
  },
  friction: {
    icon: "🧊",
    title: "Reibung",
    text: "Auf Eis gibt es fast keine Reibung – deshalb rutschst du weiter! Reibung bremst uns normalerweise ab.",
  },
  potential_energy: {
    icon: "⬆️",
    title: "Potenzielle Energie",
    text: "Je höher du bist, desto mehr Energie steckt in dir! Wenn du fällst, wird daraus Bewegungsenergie.",
  },
  kinetic_energy: {
    icon: "💨",
    title: "Kinetische Energie",
    text: "Bewegung = Energie! Je schneller du bist, desto mehr kinetische Energie hast du.",
  },
  damping: {
    icon: "🏖️",
    title: "Dämpfung",
    text: "Sand bremst dich stark ab – das ist Dämpfung! Das Gegenteil von Eis.",
  },
  elasticity: {
    icon: "🤸",
    title: "Elastizität",
    text: "Ein Trampolin ist elastisch – es gibt dir die Energie zurück und schleudert dich nach oben!",
  },
  newton3: {
    icon: "🚀",
    title: "Newtons 3. Gesetz",
    text: "Wenn du springst, drückst du den Boden nach unten – und der Boden drückt dich nach oben! Actio = Reactio.",
  },
  impulse: {
    icon: "💥",
    title: "Impuls & Kollision",
    text: "Wenn du gegen eine Wand läufst, überträgst du deinen Impuls. Je schneller, desto stärker der Aufprall!",
  },
  walle_energy: {
    icon: "🔋",
    title: "Energie & Recycling",
    text: "Wall-E presst Müll zu Würfeln – dafür braucht er Energie! Energie kann nicht verloren gehen, nur umgewandelt werden.",
  },
  walle_solar: {
    icon: "☀️",
    title: "Solarenergie",
    text: "Wall-E lädt sich mit Sonnenlicht auf! Die Sonne schickt Lichtenergie zur Erde – das nennt man Solarenergie.",
  },
  walle_friction_metal: {
    icon: "⚙️",
    title: "Reibung auf Metall",
    text: "Glatte Metallflächen haben wenig Reibung – fast wie Eis! Wall-Es Ketten helfen ihm, nicht wegzurutschen.",
  },
  mc_gravity: {
    icon: "⛏️",
    title: "Schwerkraft in Minecraft",
    text: "In Minecraft fallen Steine sofort herunter – genau wie in echt! Schwerkraft wirkt auf alles mit Masse.",
  },
  mc_sand: {
    icon: "🏜️",
    title: "Sand & Schwerkraft",
    text: "Sand fällt in Minecraft nach unten – andere Blöcke nicht! In Wirklichkeit zieht die Schwerkraft alles an.",
  },
  mc_slime: {
    icon: "🟩",
    title: "Slime-Block & Elastizität",
    text: "Slime-Blöcke sind superelastisch! Sie speichern deine Bewegungsenergie und geben sie als Sprungkraft zurück.",
  },
  moon_gravity: {
    icon: "🌙",
    title: "Mond-Schwerkraft",
    text: "Auf dem Mond ist die Schwerkraft viel schwächer als auf der Erde. Deshalb kannst du dort viel höher und weiter springen!",
  },
  space_jump: {
    icon: "🚀",
    title: "Springen im All",
    text: "Im Weltraum gibt es fast keine Schwerkraft. Astronauten schweben und bewegen sich mit kleinen Stößen fort!",
  },
  ninjago_ice: {
    icon: "❄️",
    title: "Gefrorener Tempelteich",
    text: "Auf Eis ist die Reibung sehr gering – genau wie auf dem gefrorenen Tempelteich! Zane, der Eis-Ninja, nutzt das zu seinem Vorteil. Wenig Reibung = weites Rutschen!",
  },
  ninjago_training: {
    icon: "🥋",
    title: "Ninja-Training & Trägheit",
    text: "Ninjas trainieren täglich, um Kraft und Balance zu verbessern. In der Physik nennt man das Trägheit – ein Körper behält seine Bewegung bei, bis eine Kraft ihn bremst!",
  },
  ninjago_spin: {
    icon: "🌀",
    title: "Spinjitzu & Drehimpuls",
    text: "Spinjitzu ist die Kampfkunst der Ninjago-Ninjas! Beim Drehen entsteht ein Drehimpuls – genauso wie bei einem Kreisel, der sich kaum umwerfen lässt. Je schneller die Drehung, desto stabiler!",
  },
  cw_rotation: {
    icon: "⚙️",
    title: "Drehbewegung",
    text: "Zahnräder drehen sich im Kreis – das nennt man Rotation! Jeder Punkt am Rand bewegt sich schneller als die Mitte. Deshalb können große Zahnräder viel Kraft erzeugen!",
  },
  cw_pendulum: {
    icon: "🕰️",
    title: "Das Pendel",
    text: "Ein Pendel schwingt immer gleich lange – egal wie weit! Früher haben Uhrmacher das zum Zeitmessen genutzt. Diese regelmäßige Schwingung heißt harmonische Bewegung.",
  },
  cw_gear_ratio: {
    icon: "🔩",
    title: "Zahnrad-Übersetzung",
    text: "Kleine Zahnräder drehen sich schneller als große – aber mit weniger Kraft! Große Zahnräder sind langsamer, dafür stärker. Das nennt man Übersetzungsverhältnis!",
  },
  desert_sand: {
    icon: "🏜️",
    title: "Sand & Dämpfung",
    text: "Sand dämpft deine Bewegung! Die losen Körner verteilen deine Energie beim Aufprall und bremsen dich stärker als fester Boden. Deshalb ist Laufen in der Wüste so anstrengend.",
  },
  desert_heat: {
    icon: "☀️",
    title: "Wüstenhitze & Strahlung",
    text: "Sand erhitzt sich extrem schnell – und kühlt nachts genauso schnell ab! Er speichert kaum Wärme. Die Sonne schickt Infrarotstrahlung, die den Sand aufheizt. Steine und Wasser speichern Wärme viel besser.",
  },
  desert_oasis: {
    icon: "🌴",
    title: "Oase & Kapillarwirkung",
    text: "Wasser steigt in der Oase durch Kapillarwirkung nach oben – wie in einem Schwamm! Unterirdisches Grundwasser drückt durch feinen Sand an die Oberfläche und lässt Palmen in der heißen Wüste wachsen.",
  },
  skate_rail: {
    icon: "🛹",
    title: "Rails & Reibung",
    text: "Auf polierten Stahlschienen ist die Reibung extrem gering – fast wie auf Eis! Skater nutzen das, um lange zu gleiten. Weniger Reibung = mehr Geschwindigkeit über weitere Strecken.",
  },
  skate_halfpipe: {
    icon: "🌊",
    title: "Halfpipe & Energieumwandlung",
    text: "In der Halfpipe wandelst du ständig Energie um: Unten hast du maximale Bewegungsenergie, oben an der Lippe maximale Höhenenergie. Das ist Energieerhaltung in Reinform!",
  },
  // ── Steinzeit: Fragen zum Antippen ───────────────────────
  stone_fire: {
    icon: "🔥",
    title: "Feuer machen",
    text: "Reibung erzeugt Wärme – reib mal schnell die Hände aneinander, dann spürst du es selbst.",
    question: {
      text: "Wie haben die Menschen in der Steinzeit Feuer gemacht?",
      options: ["Mit Streichhölzern", "Durch Reiben von Holz", "Mit einem Feuerzeug"],
      correct: 1,
      praise: "Genau! Beim Reiben wird das Holz so heiß, dass es zu glimmen anfängt.",
      hint: "Streichhölzer gab es noch lange nicht – sie haben Holz aneinander gerieben, bis es heiß wurde.",
    },
  },
  stone_painting: {
    icon: "🖐️",
    title: "Höhlenmalerei",
    text: "Die ältesten Höhlenbilder sind über 30.000 Jahre alt – und immer noch zu sehen.",
    question: {
      text: "Womit haben Steinzeitmenschen an die Höhlenwände gemalt?",
      options: ["Mit Erdfarben und Kohle", "Mit Filzstiften", "Mit Wasserfarben"],
      correct: 0,
      praise: "Richtig! Rote und gelbe Erde und Kohle aus dem Feuer – die Farben dieses Levels.",
      hint: "Sie nahmen, was da war: farbige Erde und Kohle aus dem Feuer.",
    },
  },
  stone_mammoth: {
    icon: "🦣",
    title: "Die Jagd",
    text: "Mammuts waren zottelige Verwandte der Elefanten und lebten in der Eiszeit.",
    question: {
      text: "Welches Tier haben Steinzeitjäger wirklich gejagt?",
      options: ["Einen Dinosaurier", "Ein Mammut", "Einen Löwenzahn"],
      correct: 1,
      praise: "Stimmt! Dinosaurier waren da schon viele Millionen Jahre ausgestorben.",
      hint: "Es war das Mammut. Dinosaurier hat nie ein Mensch gesehen – die waren längst weg.",
    },
  },
  stone_spear: {
    icon: "🏹",
    title: "Der Bogenschuss",
    text: "Deshalb musst du bei weiter entfernten Zielen ein bisschen höher zielen.",
    question: {
      text: "Warum fliegt dein Pfeil nicht geradeaus, sondern im Bogen?",
      options: ["Weil die Schwerkraft ihn nach unten zieht", "Weil er müde wird", "Weil er krumm ist"],
      correct: 0,
      praise: "Genau! Die Schwerkraft zieht am Pfeil, sobald er die Sehne verlässt.",
      hint: "Es ist die Schwerkraft – sie zieht den Pfeil vom ersten Moment an nach unten.",
    },
  },

  // ── Zahlenland: Rechenaufgaben zum Antippen ──────────────
  math_plus: {
    icon: "➕",
    title: "Plus rechnen",
    text: "Plus heißt dazuzählen. Jede Münze macht deine Zahl um eins größer.",
    question: {
      text: "Du bist eine 2 und sammelst 3 Münzen ein. Welche Zahl bist du dann?",
      options: ["4", "5", "6"],
      correct: 1,
      praise: "Genau! 2 + 3 = 5. Du zählst einfach jede Münze dazu.",
      hint: "Fast! Es sind 5: Zähl von der 2 aus drei weiter – 3, 4, 5.",
    },
  },
  math_minus: {
    icon: "➖",
    title: "Minus rechnen",
    text: "Minus heißt wegnehmen. Jeder Treffer macht deine Zahl um eins kleiner.",
    question: {
      text: "Du bist eine 7. Zwei Minus-Monster erwischen dich. Welche Zahl bist du jetzt?",
      options: ["4", "5", "9"],
      correct: 1,
      praise: "Richtig! 7 − 2 = 5. Zwei Treffer nehmen dir zwei weg.",
      hint: "Knapp daneben: 7 − 2 = 5. Zähl von der 7 zwei zurück – 6, 5.",
    },
  },
  math_ten: {
    icon: "🔟",
    title: "Der Weg zur 10",
    text: "Zwei Zahlen, die zusammen 10 ergeben, nennt man Partnerzahlen: 1 und 9, 2 und 8, 3 und 7 …",
    question: {
      text: "Du bist eine 4. Wie viele Münzen fehlen dir noch bis zur 10?",
      options: ["5", "6", "7"],
      correct: 1,
      praise: "Super! 4 + 6 = 10 – damit wirst du unbesiegbar!",
      hint: "Nicht ganz: 4 + 6 = 10. Es fehlen also 6 Münzen.",
    },
  },
  // ── Schurken-Labor ───────────────────────────────────────
  lab_conveyor: {
    icon: "🏭",
    title: "Förderband & Relativbewegung",
    text: "Auf dem Förderband stehst du still – und fährst trotzdem mit! Für das Band bewegst du dich nicht, für die Halle schon. Läufst du gegen das Band, ziehen sich die Geschwindigkeiten voneinander ab. Bewegung hängt immer davon ab, von wo aus man schaut.",
  },
  lab_lava: {
    icon: "🌋",
    title: "Lava & Konvektion",
    text: "Über der Lava flimmert die Luft und Funken steigen auf. Warme Luft ist leichter als kalte und steigt deshalb nach oben – kalte Luft sinkt nach. So entsteht ein Kreislauf, den man Konvektion nennt. Genauso funktioniert ein Heißluftballon!",
  },
  lab_rocket: {
    icon: "🚀",
    title: "Rakete & Rückstoß",
    text: "Eine Rakete stößt heißes Gas mit großer Wucht nach unten – und wird dadurch nach oben gedrückt. Das ist Newtons drittes Gesetz: Zu jeder Kraft gibt es eine gleich große Gegenkraft. Deshalb fliegen Raketen sogar im luftleeren Weltraum.",
  },
  // ── Dino-Insel ───────────────────────────────────────────
  dino_geyser: {
    icon: "♨️",
    title: "Geysir & Dampfdruck",
    text: "Tief unter dem Geysir erhitzt der Vulkan das Wasser. Es wird zu Dampf, und Dampf braucht viel mehr Platz als Wasser. Der Druck steigt und steigt – bis er alles mit einem Knall nach oben schießt. Hüpf auf den Geysir und lass dich mitnehmen!",
  },
  dino_volcano: {
    icon: "🌋",
    title: "Lavabrocken & Schwerkraft",
    text: "Der Vulkan schleudert glühende Brocken in die Luft. Die Schwerkraft zieht sie wieder herunter – und je länger sie fallen, desto schneller werden sie. Deshalb schlagen sie so heftig ein. Beobachte, wann sie fallen, und lauf dann los!",
  },
  dino_trex: {
    icon: "🦖",
    title: "T-Rex & Trägheit",
    text: "Ein T-Rex wog so viel wie ein Elefant oder mehr. Wer so viel Masse hat, ist träge: Er kommt nur langsam in Schwung und kann auch nicht schnell bremsen oder abbiegen. Du bist leicht und wendig – das ist dein Vorteil!",
  },
  // ── Gewitterwald ─────────────────────────────────────────
  elec_charge: {
    icon: "⚡",
    title: "Elektrische Ladung",
    text: "Alles besteht aus winzigen Teilchen mit Ladung – plus oder minus. Reibt man Dinge aneinander, wandern Ladungen hin und her, wie beim Luftballon an den Haaren. Funki sammelt mit jeder Münze Ladung und kann sie als Blitz wieder abgeben!",
  },
  elec_lightning: {
    icon: "🌩️",
    title: "Wie ein Blitz entsteht",
    text: "In Gewitterwolken reiben Eiskörnchen aneinander – die Wolke lädt sich auf wie eine riesige Batterie. Wird die Spannung zu groß, springt die Ladung als Blitz zum Boden. Den Donner hörst du später, weil Schall viel langsamer ist als Licht. Zähl die Sekunden: Je länger, desto weiter weg!",
  },
  elec_conductor: {
    icon: "🔌",
    title: "Leiter & Blitzableiter",
    text: "Metall leitet Strom sehr gut, Gummi und Holz kaum – das nennt man Leiter und Isolator. Ein Blitzableiter aus Metall fängt den Blitz ein und leitet ihn sicher in die Erde. Bring Funki zum Turm, damit er ihn auflädt!",
  },
  skate_momentum: {
    icon: "💨",
    title: "Schwung & Impuls",
    text: "Impuls = Masse × Geschwindigkeit. Je schneller du in einen Sprung gehst, desto mehr Impuls hast du und desto höher fliegst du! Skater nutzen Schwung, um Tricks weit oben auszuführen.",
  },
};

export class LearnSystem {
  constructor() {
    this.shownFacts = new Set();
    this.enabled = true; // false = keine Karten (Menü-Option "Fragen")
    this.cardElement = document.getElementById("learn-card");
    this.cardIcon = this.cardElement.querySelector(".card-icon");
    this.cardTitle = this.cardElement.querySelector(".card-title");
    this.cardText = this.cardElement.querySelector(".card-text");
    this.cardBtn = this.cardElement.querySelector(".card-btn");
    this.cardPlay = this.cardElement.querySelector(".card-play");
    this.cardAnswers = this.cardElement.querySelector(".card-answers");
    this.isShowing = false;
    this.onDismiss = null;
    this.onAnswer = null; // Rückmeldung an game.js für Bonuspunkte
    this.currentUtterance = null;
    this._answered = false;

    this.cardBtn.addEventListener("click", () => this.hideCard());
    this.cardPlay.addEventListener("click", () => this.toggleSpeech());
  }

  triggerFact(factId, callback) {
    if (!this.enabled || this.shownFacts.has(factId) || this.isShowing) return false;

    const fact = FACTS[factId];
    if (!fact) return false;

    // Rechenaufgaben werden bei jedem Durchgang neu gestellt,
    // reine Info-Karten nur einmal
    if (!fact.question) this.shownFacts.add(factId);
    this.showCard(fact, callback);
    return true;
  }

  showCard(fact, callback) {
    this.isShowing = true;
    this.onDismiss = callback || null;
    this._answered = false;
    this.cardIcon.textContent = fact.icon;
    this.cardTitle.textContent = fact.title;
    this.cardText.textContent = fact.question ? fact.question.text : fact.text;
    this.cardPlay.textContent = "\u25B6 Vorlesen";
    this.cardPlay.classList.remove("speaking");
    this._renderAnswers(fact);
    this.cardElement.classList.remove("hidden");
  }

  // Antwortkn\u00F6pfe aufbauen (nur bei Karten mit Rechenaufgabe)
  _renderAnswers(fact) {
    this.cardAnswers.textContent = "";

    if (!fact.question) {
      this.cardAnswers.classList.add("hidden");
      this.cardBtn.classList.remove("hidden");
      return;
    }

    this.cardAnswers.classList.remove("hidden");
    // "Weiter" erscheint erst nach der Antwort
    this.cardBtn.classList.add("hidden");

    fact.question.options.forEach((option, i) => {
      const btn = document.createElement("button");
      btn.className = "card-answer";
      btn.textContent = option;
      btn.addEventListener("click", () => this._checkAnswer(fact, i, btn));
      this.cardAnswers.appendChild(btn);
    });
  }

  _checkAnswer(fact, index, btn) {
    if (this._answered) return;
    this._answered = true;

    const correct = index === fact.question.correct;
    btn.classList.add(correct ? "correct" : "wrong");
    // Bei falscher Antwort die richtige L\u00F6sung mit anzeigen
    if (!correct) {
      this.cardAnswers.children[fact.question.correct].classList.add("correct");
    }

    this.stopSpeech();
    this.cardText.textContent = correct
      ? fact.question.praise
      : fact.question.hint;
    this.cardBtn.classList.remove("hidden");

    if (this.onAnswer) this.onAnswer(correct, fact);
  }

  hideCard() {
    this.stopSpeech();
    this.cardElement.classList.add("hidden");
    this.isShowing = false;
    if (this.onDismiss) {
      this.onDismiss();
      this.onDismiss = null;
    }
  }

  toggleSpeech() {
    if (window.speechSynthesis.speaking) {
      this.stopSpeech();
      return;
    }
    const title = this.cardTitle.textContent;
    const text = this.cardText.textContent;
    const utterance = new SpeechSynthesisUtterance(`${title}. ${text}`);
    utterance.lang = "de-DE";
    utterance.rate = 0.9;
    utterance.onend = () => {
      this.cardPlay.textContent = "\u25B6 Vorlesen";
      this.cardPlay.classList.remove("speaking");
    };
    this.currentUtterance = utterance;
    this.cardPlay.textContent = "\u25A0 Stopp";
    this.cardPlay.classList.add("speaking");
    window.speechSynthesis.speak(utterance);
  }

  stopSpeech() {
    window.speechSynthesis.cancel();
    this.cardPlay.textContent = "\u25B6 Vorlesen";
    this.cardPlay.classList.remove("speaking");
    this.currentUtterance = null;
  }

  // Automatische Trigger durch Spielevents
  checkEventTriggers(eventType) {
    switch (eventType) {
      case "wall_hit":
        return this.triggerFact("impulse");
      case "bounce":
        return this.triggerFact("elasticity");
      default:
        return false;
    }
  }

  getLearnedCount() {
    return this.shownFacts.size;
  }

  reset() {
    this.shownFacts.clear();
    this.hideCard();
  }
}
