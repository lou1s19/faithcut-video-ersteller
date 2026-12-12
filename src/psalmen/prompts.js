const THEME_LOOKS = {
  Ruhe: {
    headline: "Psalmen für Ruhe",
    mood: "a perfectly still lake at dawn, soft mist over the water, a gentle golden glow on the horizon",
    pins: ["jesus on calm water painting", "misty lake golden light", "psalm 23 calm"],
  },
  Schlaf: {
    headline: "Psalmen zum Einschlafen",
    mood: "a calm moonlit night over quiet water, deep navy and silver tones, a few soft stars, a faint warm glow of lamplight on the shore",
    pins: ["jesus moonlit sea painting", "moonlit ocean night", "psalm 4 sleep"],
  },
  Trost: {
    headline: "Psalmen voller Trost",
    mood: "light rain clearing over a quiet shore, warm light breaking softly through the fog",
    pins: ["jesus comfort painting sea", "warm light through fog", "psalm 34 comfort"],
  },
  Vertrauen: {
    headline: "Psalmen für Vertrauen",
    mood: "a vast calm sea under a wide sky, a path of golden light on the water leading toward the figure",
    pins: ["jesus walking on water painting", "distant figure ocean light", "psalm 62 trust"],
  },
  Schutz: {
    headline: "Psalmen für Geborgenheit",
    mood: "a sheltered cove between misty mountains after a storm, warm protective light falling around the figure",
    pins: ["jesus storm sea painting", "lighthouse waves dusk", "psalm 91 protection"],
  },
  Hoffnung: {
    headline: "Psalmen voller Hoffnung",
    mood: "the first golden light of sunrise after a storm, heavy clouds parting over the sea",
    pins: ["jesus sunrise sea painting", "sunrise after storm", "psalm 42 hope"],
  },
  Dank: {
    headline: "Psalmen zum Danken",
    mood: "a warm golden sunrise over calm water and quiet meadows, everything bathed in gentle morning light",
    pins: ["jesus golden sunrise painting", "golden meadow morning", "psalm 100 thanksgiving"],
  },
  Lob: {
    headline: "Psalmen zum Loben",
    mood: "a radiant golden sunrise, wide sunbeams through vast clouds over the sea",
    pins: ["jesus sun rays painting", "vast sky golden clouds", "psalm 150 praise"],
  },
  Vergebung: {
    headline: "Psalmen für Vergebung",
    mood: "clearing clouds over the sea after rain, fresh soft morning light, the air washed clean",
    pins: ["jesus forgiveness light painting", "clearing clouds over sea", "psalm 103 mercy"],
  },
  Angst: {
    headline: "Psalmen gegen Angst",
    mood: "a stormy sea with dark clouds that begin to calm, a warm beam of light breaking through right where the figure stands",
    pins: ["jesus calming storm painting", "stormy sea distant light", "psalm 46 fear not"],
  },
  Klage: {
    headline: "Psalmen in schweren Zeiten",
    mood: "an overcast blue hour, light rain on still water, a faint warm glimmer of light in the distance",
    pins: ["jesus rain sea painting", "rain on quiet lake", "psalm 13 lament"],
  },
  Führung: {
    headline: "Psalmen für deinen Weg",
    mood: "a misty path along the shore leading toward warm golden light",
    pins: ["jesus path light painting", "winding path golden light", "psalm 23 guidance"],
  },
};

function lookFor(theme) {
  return THEME_LOOKS[theme] ?? THEME_LOOKS.Ruhe;
}

function isPortrait(platform) {
  return platform === "tiktok";
}

export function thumbnailHeadline(theme) {
  return lookFor(theme).headline;
}

export function thumbnailPrompt({ platform, theme, minutes, psalms = [] }) {
  const look = lookFor(theme);
  const duration = `${Number(minutes) || 0} Min`;
  const names = psalms.filter(Boolean).slice(0, 8);
  const frame = isPortrait(platform)
    ? "Format: vertical 9:16 TikTok cover, 1080x1920 pixels. Place the figure in the lower half and keep the upper third calm and uncluttered for the headline. Keep the bottom fifth free of important details because the app places buttons there."
    : "Format: horizontal 16:9 YouTube thumbnail, 1280x720 pixels. Place the figure in the right third and keep the left half calm and uncluttered for a large headline that stays readable at small sizes.";
  const text = isPortrait(platform)
    ? `In the upper third, write this German headline exactly: "${look.headline}" in large, clean serif letters in warm off-white, with a smaller line "${duration}" below it.`
    : `On the left side, write this German headline exactly: "${look.headline}" in large, clean serif letters in warm off-white, with a smaller line "${duration}" below it.`;
  return [
    "Create a painterly, cinematic image for a calm Christian video series called \"Entspannen mit den Psalmen\".",
    `Scene: a small, solitary figure of Jesus in simple robes, seen from behind or small in the distance, standing on or near the water. ${look.mood[0].toUpperCase()}${look.mood.slice(1)}.`,
    "Style: misty, vast landscape, deep blue, grey and olive brown tones, warm golden light breaking through, soft brush texture like an oil painting, peaceful and hopeful.",
    names.length ? `The video contains ${names.join(", ")}. Let the mood fit these Psalms, but do not write their names in the image.` : "",
    frame,
    text,
    "No other text, no watermark, no logos, no signature. The figure must not look like any specific real person, so keep the face hidden or very small.",
  ].filter(Boolean).join("\n\n");
}

export function pinterestSearches({ theme, platform }) {
  const portrait = isPortrait(platform);
  const suffix = (index) => (portrait ? (index === 0 ? "vertical" : "wallpaper") : "4k landscape");
  const phrases = [...lookFor(theme).pins, "misty sea golden light christian art"];
  return [...new Set(phrases.map((phrase, index) => `${phrase} ${suffix(index)}`))];
}

// TikTok description: a few warm words with an emoji, then three theme hashtags and #fyp.
const THEME_CAPTIONS = {
  Ruhe: "Komm bei Gott zur Ruhe 🕊️", Schlaf: "Schlaf gut mit Gottes Wort 🌙", Trost: "Gott tröstet dich 🤍",
  Vertrauen: "Vertrau auf Gott 🙏", Schutz: "Gott beschützt dich 🕊️", Hoffnung: "Es gibt Hoffnung ✨",
  Dank: "Danke, Gott 🙏", Lob: "Gott ist gut ✨", Vergebung: "Gott vergibt dir 🤍", Angst: "Hab keine Angst 🕊️",
  Klage: "Gott hört dich 🤍", Führung: "Gott führt dich 🙏",
};
const THEME_HASHTAGS = {
  Ruhe: "#ruhe", Schlaf: "#einschlafen", Trost: "#trost", Vertrauen: "#vertrauen", Schutz: "#schutz",
  Hoffnung: "#hoffnung", Dank: "#dankbar", Lob: "#lobpreis", Vergebung: "#vergebung", Angst: "#keineangst",
  Klage: "#gebet", Führung: "#gottesweg",
};
const COMMON_HASHTAGS = ["#gott", "#jesus", "#bibel", "#psalm", "#glaube", "#christlich"];

export function tiktokDescription({ theme, clips = [] }) {
  const caption = clips.find((clip) => clip.caption)?.caption || THEME_CAPTIONS[theme] || "Gottes Wort für dich 🤍";
  // The pair of common hashtags changes with the selection, not with every repaint.
  const seed = [...clips.map((clip) => clip.passage || clip.id).join("|")].reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) >>> 0, 7);
  const first = seed % COMMON_HASHTAGS.length;
  const second = (first + 1 + (seed >>> 8) % (COMMON_HASHTAGS.length - 1)) % COMMON_HASHTAGS.length;
  const tags = [THEME_HASHTAGS[theme], COMMON_HASHTAGS[first], COMMON_HASHTAGS[second]].filter(Boolean);
  return `${caption}\n${[...tags, "#fyp"].join(" ")}`;
}

export function pinterestUrl(query) {
  return "https://www.pinterest.com/search/pins/?q=" + encodeURIComponent(query);
}
