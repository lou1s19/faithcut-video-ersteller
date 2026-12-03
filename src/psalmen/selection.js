import catalog from "./themes.json";

export const THEMES = [
  "Ruhe", "Schlaf", "Trost", "Vertrauen", "Schutz", "Hoffnung",
  "Dank", "Lob", "Vergebung", "Angst", "Klage", "Führung",
];

const editorial = new Map(catalog.map((entry) => [entry.filename.toUpperCase(), entry]));

// Must match the intro, outro and pause lengths in scripts/psalmen_render.py.
const INTRO_SECONDS = 5;
const OUTRO_SECONDS = 8;
const PAUSE_SECONDS = 3;

export function relaxationSeconds(count) {
  return count ? INTRO_SECONDS + OUTRO_SECONDS + (count - 1) * PAUSE_SECONDS : 0;
}

export function videoSeconds(clips) {
  const readings = clips.reduce((sum, clip) => sum + Math.max(0, clip.end - clip.start), 0);
  return readings + relaxationSeconds(clips.length);
}

export function withEditorial(row) {
  const entry = row.translation === "HFA" && row.collection === "Psalmen"
    ? editorial.get(row.filename?.toUpperCase())
    : null;
  return entry && !row.themes?.length
    ? { ...row, themes: entry.themes, approved: entry.approved }
    : row;
}

export function choosePsalms(rows, theme, minutes, random = Math.random) {
  const target = Number(minutes) * 60;
  if (!THEMES.includes(theme) || !Number.isFinite(target) || target < 60 || target > 14400)
    throw new Error("Bitte Thema und Länge wählen.");
  const eligible = rows.map(withEditorial).filter((row) =>
    row.translation === "HFA" && row.collection === "Psalmen" && row.approved &&
    (row.themes.includes(theme) || (theme === "Schlaf" && row.themes.includes("Ruhe"))) &&
    Number.isFinite(row.duration) && row.duration > 0);
  if (!eligible.length) throw new Error("Für dieses Thema sind keine freigegebenen HFA-Aufnahmen vorhanden.");

  // Several shuffled greedy passes produce a close duration without cutting a reading.
  let best = [];
  let bestDistance = Infinity;
  for (let attempt = 0; attempt < 80; attempt++) {
    const shuffled = [...eligible];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    const picked = [];
    let seconds = 0;
    for (const row of shuffled) {
      const next = seconds + row.duration + (picked.length ? PAUSE_SECONDS : INTRO_SECONDS + OUTRO_SECONDS);
      if (next <= target + 30) {
        picked.push(row);
        seconds = next;
      }
    }
    const distance = Math.abs(target - seconds);
    if (picked.length && distance < bestDistance) {
      best = picked;
      bestDistance = distance;
    }
    if (distance <= 15) break;
  }
  if (!best.length) throw new Error("Keine vollständige Aufnahme passt in diese Länge.");
  return best.map((row) => ({
    key: crypto.randomUUID(), id: row.id, start: 0, end: row.duration, label: row.title,
  }));
}
