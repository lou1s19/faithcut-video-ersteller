import { execFileSync } from "node:child_process";
import { createWriteStream } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";

export const STOCK_TAG = "psalmen-stock";
export const MANIFEST = "stock.json";
export const LICENSE = "Pixabay Content License";
export const PHOTOS_PER_THEME = 8;
export const VIDEOS_PER_THEME = 4;
const API = "https://pixabay.com/api/";
// Pixabay allows 100 requests per 60 s; 700 ms keeps us well below.
const REQUEST_GAP_MS = 700;

export const THEME_QUERIES = {
  Ruhe: ["misty lake sunrise", "calm sea horizon", "quiet meadow fog", "still forest lake", "soft dawn mountains"],
  Schlaf: ["moonlit ocean", "dark blue night sky", "quiet stars landscape", "misty lake night", "soft twilight clouds"],
  Trost: ["warm light through fog", "silhouette by sea sunrise", "gentle sun rays forest", "lonely shore golden light", "peaceful rain window"],
  Vertrauen: ["path into sunrise", "lighthouse in storm", "distant figure ocean", "mountain trail dawn", "boat calm sea"],
  Schutz: ["sheltered cove mist", "lighthouse waves dusk", "forest canopy light", "safe harbor sunrise", "mountains after storm"],
  Hoffnung: ["sunrise after storm", "golden horizon sea", "first light misty valley", "sunlight through clouds", "dawn over water"],
  Dank: ["golden meadow morning", "sunlit wheat field", "peaceful harvest landscape", "warm forest morning", "flowers in sunrise"],
  Lob: ["dramatic sun rays mountains", "vast sky golden clouds", "ocean sunset panorama", "mountain sunrise clouds", "sunlight over valley"],
  Vergebung: ["clearing clouds over sea", "fresh rain sunrise", "white flowers soft light", "open road dawn", "gentle river morning"],
  Angst: ["stormy sea distant light", "foggy path sunrise", "dark clouds breaking light", "night lake horizon", "lighthouse in fog"],
  Klage: ["rain on quiet lake", "solitary tree fog", "overcast sea horizon", "misty empty beach", "blue hour mountains"],
  Führung: ["winding path golden light", "forest trail sunrise", "mountain path mist", "footsteps beach dawn", "road through fog light"],
};

const PEOPLE =
  /\b(woman|women|man|men|people|person|persons|girl|girls|boy|boys|child|children|kid|kids|baby|family|couple|lady|guy|human|humans|face|portrait|model|crowd|bride|groom|selfie|teen|teenager)\b/i;

export const showsPeople = (tags) => PEOPLE.test(String(tags || ""));

const authorUrl = (hit) => `https://pixabay.com/users/${hit.user}-${hit.user_id}/`;

function fitWithin(width, height, max) {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

export function photoEntry(hit) {
  if (!hit?.id || showsPeople(hit.tags) || !(hit.imageWidth > hit.imageHeight)) return null;
  const download = hit.fullHDURL || hit.largeImageURL;
  if (!download || !hit.webformatURL) return null;
  const id = `pb-photo-${hit.id}`;
  return {
    id,
    type: "photo",
    themes: [],
    file: `${id}.jpg`,
    thumb: `${id}-thumb.jpg`,
    ...fitWithin(hit.imageWidth, hit.imageHeight, hit.fullHDURL ? 1920 : 1280),
    author: hit.user,
    authorUrl: authorUrl(hit),
    sourceUrl: hit.pageURL,
    license: LICENSE,
    download,
    thumbDownload: hit.webformatURL,
  };
}

export function pickVideoFile(videos) {
  const files = ["large", "medium", "small"]
    .map((key) => videos?.[key])
    .filter((file) => file?.url && file.width > file.height);
  return (
    files.find((file) => file.width === 1920 && file.height === 1080) ||
    files
      .filter((file) => file.width >= 1280 && file.width <= 1920)
      .sort((a, b) => b.width - a.width)[0] ||
    null
  );
}

export function videoThumbnail(hit) {
  const v = hit?.videos || {};
  const direct = v.medium?.thumbnail || v.large?.thumbnail || v.small?.thumbnail;
  if (direct) return direct;
  return hit?.picture_id ? `https://i.vimeocdn.com/video/${hit.picture_id}_640x360.jpg` : null;
}

export function videoEntry(hit) {
  if (!hit?.id || showsPeople(hit.tags) || !(hit.duration >= 10 && hit.duration <= 60)) return null;
  const file = pickVideoFile(hit.videos);
  const thumbDownload = videoThumbnail(hit);
  if (!file || !thumbDownload) return null;
  const id = `pb-video-${hit.id}`;
  return {
    id,
    type: "video",
    themes: [],
    file: `${id}.mp4`,
    thumb: `${id}-thumb.jpg`,
    width: file.width,
    height: file.height,
    duration: hit.duration,
    author: hit.user,
    authorUrl: authorUrl(hit),
    sourceUrl: hit.pageURL,
    license: LICENSE,
    download: file.url,
    thumbDownload,
  };
}

export const themeCount = (entries, theme, type) =>
  entries.filter((e) => e.type === type && e.themes.includes(theme)).length;

// Mutates `selected` (Map id -> entry); returns true when the theme is full.
export function selectForTheme(candidates, selected, theme, type, limit) {
  let count = themeCount([...selected.values()], theme, type);
  for (const candidate of candidates) {
    if (count >= limit) break;
    if (!candidate || candidate.type !== type) continue;
    const known = selected.get(candidate.id);
    if (known?.themes.includes(theme)) continue;
    if (known) known.themes.push(theme);
    else selected.set(candidate.id, { ...candidate, themes: [theme] });
    count++;
  }
  return count >= limit;
}

export const publicEntry = ({ download, thumbDownload, ...entry }) => entry;

export function mergeManifest(existing, additions) {
  const byId = new Map();
  for (const entry of [...(Array.isArray(existing) ? existing : []), ...additions]) {
    const clean = publicEntry(entry);
    const known = byId.get(clean.id);
    byId.set(
      clean.id,
      known
        ? { ...known, ...clean, themes: [...new Set([...known.themes, ...clean.themes])] }
        : { ...clean, themes: [...clean.themes] },
    );
  }
  return [...byId.values()];
}

export function parseArgs(argv) {
  return { dryRun: argv.includes("--dry-run") };
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function createPixabay(key, fetchImpl = fetch) {
  const cache = new Map();
  let last = 0;
  return async function search(kind, query) {
    const cacheKey = `${kind}:${query}`;
    if (cache.has(cacheKey)) return cache.get(cacheKey);
    const wait = last + REQUEST_GAP_MS - Date.now();
    if (wait > 0) await sleep(wait);
    last = Date.now();
    const params = new URLSearchParams({ key, q: query, safesearch: "true", per_page: "30" });
    if (kind === "photo") {
      params.set("image_type", "photo");
      params.set("orientation", "horizontal");
    } else params.set("video_type", "film");
    const url = `${API}${kind === "video" ? "videos/" : ""}?${params}`;
    const response = await fetchImpl(url);
    if (!response.ok) throw new Error(`Pixabay meldet HTTP ${response.status} für "${query}".`);
    const hits = (await response.json()).hits || [];
    cache.set(cacheKey, hits);
    return hits;
  };
}

const gh = (args, options = {}) =>
  execFileSync("gh", args, { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"], ...options });

function ensureRelease() {
  try {
    gh(["release", "view", STOCK_TAG, "--json", "tagName"]);
  } catch {
    gh(["release", "create", STOCK_TAG, "--prerelease", "--latest=false", "--title", STOCK_TAG,
      "--notes", "Stockbilder und -videos von Pixabay für das Psalmen-Studio. Nicht löschen."]);
  }
}

function releaseAssetNames() {
  try {
    const out = gh(["release", "view", STOCK_TAG, "--json", "assets", "--jq", ".assets[].name"]);
    return new Set(out.split("\n").filter(Boolean));
  } catch {
    return new Set();
  }
}

async function readExistingManifest(dir, names) {
  if (!names.has(MANIFEST)) return [];
  gh(["release", "download", STOCK_TAG, "-p", MANIFEST, "-D", dir, "--clobber"]);
  return JSON.parse(await readFile(path.join(dir, MANIFEST), "utf8"));
}

async function download(url, target) {
  const response = await fetch(url);
  if (!response.ok || !response.body) throw new Error(`Download fehlgeschlagen (HTTP ${response.status}): ${url}`);
  await pipeline(Readable.fromWeb(response.body), createWriteStream(target));
}

async function main() {
  const { dryRun } = parseArgs(process.argv.slice(2));
  const key = process.env.PIXABAY_API_KEY;
  if (!key) {
    console.error("PIXABAY_API_KEY fehlt. Den Schlüssel als GitHub-Actions-Secret hinterlegen und den Workflow psalmen-stock.yml starten.");
    process.exit(1);
  }
  const dir = await mkdtemp(path.join(tmpdir(), "psalmen-stock-"));
  try {
    const names = releaseAssetNames();
    const existing = await readExistingManifest(dir, names);
    const selected = new Map(existing.map((entry) => [entry.id, { ...entry, themes: [...entry.themes] }]));
    const search = createPixabay(key);
    for (const [theme, queries] of Object.entries(THEME_QUERIES)) {
      for (const [type, limit, toEntry] of [
        ["photo", PHOTOS_PER_THEME, photoEntry],
        ["video", VIDEOS_PER_THEME, videoEntry],
      ]) {
        for (const query of queries) {
          if (themeCount([...selected.values()], theme, type) >= limit) break;
          const hits = await search(type, query);
          if (selectForTheme(hits.map(toEntry), selected, theme, type, limit)) break;
        }
        console.log(`${theme}: ${themeCount([...selected.values()], theme, type)} ${type === "photo" ? "Fotos" : "Videos"}`);
      }
    }
    const pending = [...selected.values()].filter(
      (entry) => !names.has(entry.file) || !names.has(entry.thumb),
    );
    console.log(`${selected.size} Einträge, ${pending.length} neu herunterzuladen.`);
    if (dryRun) {
      for (const entry of pending) console.log(`[dry-run] ${entry.file} <- ${entry.download} (${entry.themes.join(", ")})`);
      return;
    }
    ensureRelease();
    const ready = [];
    for (const entry of selected.values()) {
      if (!pending.includes(entry)) {
        ready.push(entry);
        continue;
      }
      if (!entry.download) continue;
      const file = path.join(dir, entry.file);
      const thumb = path.join(dir, entry.thumb);
      try {
        await download(entry.download, file);
        await download(entry.thumbDownload, thumb);
        gh(["release", "upload", STOCK_TAG, file, thumb, "--clobber"]);
        ready.push(entry);
        console.log(`hochgeladen: ${entry.file}`);
      } catch (error) {
        console.error(`übersprungen: ${entry.id}: ${error.message}`);
      } finally {
        await rm(file, { force: true });
        await rm(thumb, { force: true });
      }
    }
    const manifest = mergeManifest([], ready);
    const manifestPath = path.join(dir, MANIFEST);
    await writeFile(manifestPath, JSON.stringify(manifest, null, 2));
    gh(["release", "upload", STOCK_TAG, manifestPath, "--clobber"]);
    console.log(`${MANIFEST} mit ${manifest.length} Einträgen gespeichert.`);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
