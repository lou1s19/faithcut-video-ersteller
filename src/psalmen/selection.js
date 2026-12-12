import catalog from "./themes.json";

export const THEMES = [
  "Ruhe", "Schlaf", "Trost", "Vertrauen", "Schutz", "Hoffnung",
  "Dank", "Lob", "Vergebung", "Angst", "Klage", "Führung",
];

export const PLATFORMS = {
  youtube: { label: "YouTube", format: "landscape", lengths: [10, 20, 30, 40, 60], minutes: 30 },
  tiktok: { label: "TikTok", format: "portrait", lengths: [1, 2, 3, 5], minutes: 2 },
};

export function platformDefaults(platform) {
  return PLATFORMS[platform] ?? PLATFORMS.youtube;
}

export const STYLES = {
  ruhig: { label: "Ruhig", hint: "Naturbild mit Psalmtitel wie auf YouTube, nur hochkant." },
  jesus: { label: "Jesus", hint: "Jesus-Bilder im Hintergrund, ruhige Übergänge, Text machst du in CapCut." },
  natur: { label: "Natur", hint: "Naturvideos im Fenster, Text Wort für Wort." },
};

export const HOOK_SUGGESTIONS = [
  "Wie ich schlafe, während ich das höre …",
  "Hör das, bevor du heute einschläfst",
  "Gott hat dir heute etwas zu sagen",
];

// Must match INTRO_LEAD_SECONDS in scripts/psalmen_render.py.
const INTRO_LEAD_SECONDS = 1;

export function knownStyle(style) {
  return Object.hasOwn(STYLES, style) ? style : "ruhig";
}

export function effectiveStyle(platform, style) {
  return platform === "tiktok" ? knownStyle(style) : "ruhig";
}

const editorial = new Map(catalog.map((entry) => [entry.filename.toUpperCase(), entry]));

// Must match INTRO/OUTRO/PAUSE and STYLE_PAUSE/STYLE_TAIL in scripts/psalmen_render.py.
const RELAXED_PACING = { lead: 5, pause: 3, tail: 8 };
const STYLE_PACING = { lead: 0, pause: 1, tail: 0.8 };

export function pacing(style = "ruhig") {
  return knownStyle(style) === "ruhig" ? RELAXED_PACING : STYLE_PACING;
}

export function relaxationSeconds(count, style = "ruhig") {
  const { lead, pause, tail } = pacing(style);
  // Natur: the voice starts one second in, with or without an intro picture.
  const naturLead = style === "natur" ? INTRO_LEAD_SECONDS : 0;
  return count ? lead + naturLead + tail + (count - 1) * pause : 0;
}

export function videoSeconds(clips, style = "ruhig") {
  const readings = clips.reduce((sum, clip) => sum + Math.max(0, clip.end - clip.start), 0);
  return readings + relaxationSeconds(clips.length, style);
}

export function imageItems(library) {
  return (Array.isArray(library) ? library : []).filter((item) => item?.type === "image" && /\.(jpe?g|png|webp)$/i.test(item.id ?? ""));
}

export function withEditorial(row) {
  const entry = row.translation === "HFA" && row.collection === "Psalmen"
    ? editorial.get(row.filename?.toUpperCase())
    : null;
  return entry && !row.themes?.length
    ? { ...row, themes: entry.themes, approved: entry.approved }
    : row;
}

// How far from the target a mix without recently used Psalms may land before older ones come back.
const FRESH_TOLERANCE = 20;

function mixPsalms(eligible, target, random, style) {
  const { lead, pause, tail } = pacing(style);
  // Several shuffled greedy passes produce a close duration without cutting a reading.
  let best = [];
  let bestDistance = Infinity;
  const overshoot = Math.min(30, target * 0.15);
  for (let attempt = 0; attempt < 80; attempt++) {
    const shuffled = [...eligible];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    const picked = [];
    let seconds = 0;
    for (const row of shuffled) {
      const next = seconds + row.duration + (picked.length ? pause : lead + tail);
      if (next <= target + overshoot) {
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
  return { picked: best, distance: bestDistance };
}

// `avoid` lists Psalm ids used lately, newest first. They stay out as long as the rest still fills
// the length; otherwise the oldest come back first, so the same Psalms do not return every time.
export function choosePsalms(rows, theme, minutes, random = Math.random, style = "ruhig", avoid = []) {
  const target = Number(minutes) * 60;
  if (!THEMES.includes(theme) || !Number.isFinite(target) || target < 60 || target > 14400)
    throw new Error("Bitte Thema und Länge wählen.");
  const eligible = rows.map(withEditorial).filter((row) =>
    row.translation === "HFA" && row.collection === "Psalmen" && row.approved &&
    (row.themes.includes(theme) || (theme === "Schlaf" && row.themes.includes("Ruhe"))) &&
    Number.isFinite(row.duration) && row.duration > 0);
  if (!eligible.length) throw new Error("Für dieses Thema sind keine freigegebenen HFA-Aufnahmen vorhanden.");

  let best = [];
  for (let keep = avoid.length; keep >= 0; keep = keep ? Math.floor(keep / 2) : -1) {
    const blocked = new Set(avoid.slice(0, keep));
    const { picked, distance } = mixPsalms(eligible.filter((row) => !blocked.has(row.id)), target, random, style);
    if (picked.length && (distance <= FRESH_TOLERANCE || !keep)) {
      best = picked;
      break;
    }
  }
  if (!best.length) throw new Error("Für diese Länge ist kein Psalm zu diesem Thema kurz genug. Wähle bitte eine längere Dauer.");
  return best.map((row) => ({
    key: crypto.randomUUID(), id: row.id, start: 0, end: row.duration, label: row.title,
  }));
}

const FALLBACK_THEMES = ["Ruhe", "Hoffnung"];

function shuffle(items, random) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function alternateTypes(items, random) {
  const photos = shuffle(items.filter((item) => item.type !== "video"), random);
  const videos = shuffle(items.filter((item) => item.type === "video"), random);
  const [first, second] = random() < 0.5 ? [photos, videos] : [videos, photos];
  const mixed = [];
  for (let i = 0; i < Math.max(first.length, second.length); i++) {
    if (first[i]) mixed.push(first[i]);
    if (second[i]) mixed.push(second[i]);
  }
  return mixed;
}

export function planBackgrounds(clips, stock, theme, random = Math.random) {
  const usable = (Array.isArray(stock) ? stock : []).filter((item) => item?.id);
  if (!clips?.length || !usable.length) return [];
  const themesOf = (item) => (Array.isArray(item.themes) ? item.themes : []);
  const matching = usable.filter((item) => themesOf(item).includes(theme));
  const fallback = usable.filter((item) => !matching.includes(item) &&
    themesOf(item).some((name) => FALLBACK_THEMES.includes(name)));
  const rest = usable.filter((item) => !matching.includes(item) && !fallback.includes(item));
  const plan = [];
  while (plan.length < clips.length) {
    const round = [matching, fallback, rest].flatMap((tier) => alternateTypes(tier, random));
    if (round.length > 1 && round[0].id === plan.at(-1))
      round.push(round.shift());
    plan.push(...round.slice(0, clips.length - plan.length).map((item) => item.id));
  }
  return plan;
}

export function stockCredits(plan, stock) {
  const byId = new Map((stock || []).map((item) => [item.id, item]));
  return [...new Set(plan || [])]
    .map((id) => byId.get(id))
    .filter(Boolean)
    .map((item) => ({
      id: item.id,
      kind: item.type === "video" ? "Video" : "Foto",
      author: item.author || "Unbekannt",
      sourceUrl: item.sourceUrl || "",
      authorUrl: item.authorUrl || "",
    }));
}

export function creditText(plan, stock) {
  return stockCredits(plan, stock)
    .map((credit) => `${credit.kind}: ${credit.author} (Pixabay) ${credit.sourceUrl}`.trim())
    .join("\n");
}

export function sameTrack(tracks, filename) {
  const name = String(filename ?? "").trim().toLowerCase();
  return tracks.find((track) => track.name?.trim().toLowerCase() === name) ?? null;
}
