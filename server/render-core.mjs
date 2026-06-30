import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";
import ffmpegStatic from "ffmpeg-static";
import ffprobeStatic from "ffprobe-static";

export const imageExtensions = new Set([".jpg", ".jpeg", ".png", ".webp", ".bmp", ".tif", ".tiff"]);
export const defaultAutoImageLimit = 9;
export const videoExportSettings = {
  width: 960,
  height: 540,
  fps: 24,
  targetBytes: 3_600_000,
  minBitrateKbps: 380,
  maxBitrateKbps: 1100
};

function frameFitFilter({ includeFormat = false } = {}) {
  const filters = [
    `scale=${videoExportSettings.width}:${videoExportSettings.height}:force_original_aspect_ratio=increase`,
    `crop=${videoExportSettings.width}:${videoExportSettings.height}`
  ];
  if (includeFormat) filters.push("format=rgb24");
  return filters.join(",");
}

export const filterPresets = {
  nostalgie:
    `fps=${videoExportSettings.fps},${frameFitFilter()},eq=saturation=1.35:contrast=1.08:brightness=0.02,curves=vintage,vignette=PI/5`,
  lebendig:
    `fps=${videoExportSettings.fps},${frameFitFilter()},eq=saturation=1.55:contrast=1.12:brightness=0.015,vignette=PI/6`,
  clean:
    `fps=${videoExportSettings.fps},${frameFitFilter()},eq=saturation=1.18:contrast=1.04`
};

export const ffmpegPath = process.env.FFMPEG_PATH || ffmpegStatic || "ffmpeg";
export const ffprobePath = process.env.FFPROBE_PATH || ffprobeStatic.path || "ffprobe";

export function run(command, args, { timeoutMs } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args);
    let stderr = "";
    let timedOut = false;
    const timer = timeoutMs
      ? setTimeout(() => {
          timedOut = true;
          child.kill("SIGKILL");
        }, timeoutMs)
      : null;
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (timer) clearTimeout(timer);
      if (timedOut) {
        reject(new Error("Rendern dauert auf Vercel zu lange. Reduziere Bilderanzahl, Sekunden pro Bild oder Wiederholungen, oder rendere lokal mit npm run dev."));
        return;
      }
      if (code === 0) resolve();
      else reject(new Error(stderr || `${command} exited with code ${code}`));
    });
  });
}

export function ffprobeDuration(audioPath, { timeoutMs } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(ffprobePath, [
      "-v",
      "error",
      "-show_entries",
      "format=duration",
      "-of",
      "default=noprint_wrappers=1:nokey=1",
      audioPath
    ]);
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString();
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });
    let timedOut = false;
    const timer = timeoutMs
      ? setTimeout(() => {
          timedOut = true;
          child.kill("SIGKILL");
        }, timeoutMs)
      : null;
    child.on("error", reject);
    child.on("close", (code) => {
      if (timer) clearTimeout(timer);
      if (timedOut) reject(new Error("Audio-Laenge konnte nicht schnell genug gelesen werden. Bitte nutze eine kuerzere Datei oder rendere lokal."));
      else if (code !== 0) reject(new Error(stderr || "Audio-Laenge konnte nicht gelesen werden."));
      else resolve(Number.parseFloat(stdout.trim()));
    });
  });
}

export async function validateVideo(videoPath, { timeoutMs } = {}) {
  await run(ffprobePath, [
    "-v",
    "error",
    "-select_streams",
    "v:0",
    "-show_entries",
    "stream=codec_name,width,height",
    "-of",
    "json",
    videoPath
  ], { timeoutMs });
}

export async function validateImage(imagePath, { timeoutMs } = {}) {
  await run(ffprobePath, [
    "-v",
    "error",
    "-select_streams",
    "v:0",
    "-show_entries",
    "stream=codec_name,width,height",
    "-of",
    "json",
    imagePath
  ], { timeoutMs });
}

function timeoutBefore(deadlineMs, reserveMs = 1500) {
  if (!deadlineMs) return undefined;
  return Math.max(1000, deadlineMs - Date.now() - reserveMs);
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function targetBitrateKbps(durationSeconds) {
  const seconds = Math.max(1, Number(durationSeconds) || 1);
  const targetKbps = Math.floor((videoExportSettings.targetBytes * 8) / seconds / 1000);
  return clamp(targetKbps, videoExportSettings.minBitrateKbps, videoExportSettings.maxBitrateKbps);
}

export async function findImages(folder) {
  const entries = await fs.readdir(folder, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const fullPath = path.join(folder, entry.name);
    if (entry.isDirectory()) files.push(...(await findImages(fullPath)));
    if (entry.isFile() && imageExtensions.has(path.extname(entry.name).toLowerCase())) files.push(fullPath);
  }
  return files.sort((a, b) => a.localeCompare(b));
}

export function seededRandom(seed) {
  if (!seed) return Math.random;
  let state = crypto.createHash("sha256").update(String(seed)).digest().readUInt32LE(0);
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export function sample(files, count, seed) {
  const rand = seededRandom(seed);
  const copy = [...files];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, count);
}

function concatLine(filePath) {
  return `file '${path.resolve(filePath).replaceAll("'", "'\\''")}'`;
}

export async function writeConcatFile({ selectedImages, imageDuration, outputPath, repeatCount }) {
  const loops = Math.max(1, Number(repeatCount || 1));
  const timeline = Array.from({ length: loops }, () => selectedImages).flat();
  const lines = [];
  for (const image of timeline) {
    lines.push(concatLine(image));
    lines.push(`duration ${imageDuration.toFixed(6)}`);
  }
  lines.push(concatLine(timeline[timeline.length - 1]));
  await fs.writeFile(outputPath, `${lines.join("\n")}\n`, "utf8");
}

export async function normalizeFrameImages({ images, workDir, deadlineMs = null }) {
  const frameDir = path.join(workDir, "frames");
  await fs.mkdir(frameDir, { recursive: true });

  const normalized = [];
  for (const [index, image] of images.entries()) {
    const outputFrame = path.join(frameDir, `frame-${String(index + 1).padStart(3, "0")}.png`);
    await run(ffmpegPath, [
      "-y",
      "-i",
      image,
      "-vf",
      frameFitFilter({ includeFormat: true }),
      "-frames:v",
      "1",
      "-update",
      "1",
      outputFrame
    ], { timeoutMs: timeoutBefore(deadlineMs) });
    await validateImage(outputFrame, { timeoutMs: timeoutBefore(deadlineMs, 500) });
    normalized.push(outputFrame);
  }

  return normalized;
}

export async function renderVideo({
  images,
  options,
  workDir,
  outputPath,
  imagesAlreadySelected = false,
  deadlineMs = null,
  maxTargetDuration = Infinity
}) {
  if (images.length < options.count) {
    throw new Error(`Nur ${images.length} Bilder gefunden. Bitte mindestens ${options.count} Bilder bereitstellen.`);
  }

  const selectedImages = imagesAlreadySelected ? images.slice(0, options.count) : sample(images, options.count, options.seed);
  const targetDuration = selectedImages.length * options.imageDuration * options.repeatCount;
  if (targetDuration > maxTargetDuration) {
    throw new Error(`Das Video waere ${Math.round(targetDuration)} Sekunden lang. Auf Vercel sind fuer diesen Render maximal ${maxTargetDuration} Sekunden vorgesehen. Reduziere Bilder, Sekunden pro Bild oder Wiederholungen, oder rendere lokal mit npm run dev.`);
  }
  const concatPath = path.join(workDir, "bilder.txt");
  const normalizedImages = await normalizeFrameImages({ images: selectedImages, workDir, deadlineMs });

  await writeConcatFile({
    selectedImages: normalizedImages,
    imageDuration: options.imageDuration,
    outputPath: concatPath,
    repeatCount: options.repeatCount
  });

  const bitrateKbps = targetBitrateKbps(targetDuration);
  const args = ["-y", "-f", "concat", "-safe", "0", "-i", concatPath];
  args.push(
    "-vf",
    filterPresets[options.preset],
    "-t",
    targetDuration.toFixed(3),
    "-an",
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-tune",
    "stillimage",
    "-b:v",
    `${bitrateKbps}k`,
    "-maxrate",
    `${bitrateKbps}k`,
    "-bufsize",
    `${bitrateKbps * 2}k`,
    "-profile:v",
    "baseline",
    "-level",
    "3.1",
    "-pix_fmt",
    "yuv420p",
    "-movflags",
    "+faststart",
    "-r",
    String(videoExportSettings.fps)
  );
  args.push(outputPath);

  await run(ffmpegPath, args, { timeoutMs: timeoutBefore(deadlineMs) });
  await run(ffprobePath, [
    "-v",
    "error",
    "-select_streams",
    "v:0",
    "-show_entries",
    "stream=codec_name,width,height",
    "-of",
    "json",
    outputPath
  ], { timeoutMs: timeoutBefore(deadlineMs, 500) });
  return {
    duration: Number(targetDuration.toFixed(2)),
    selected: selectedImages.map((image) => path.basename(image))
  };
}

function positiveInteger(value, fallback) {
  if (value === undefined || value === null || value === "") return fallback;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(1, Math.floor(parsed));
}

function positiveNumber(value, fallback, minimum = 0) {
  if (value === undefined || value === null || value === "") return fallback;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(minimum, parsed);
}

function availableImageCount(value) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return 0;
  return Math.max(0, Math.floor(parsed));
}

export function normalizeOptions(body, { imageCount = 0, maxAutoCount = defaultAutoImageLimit } = {}) {
  const isAutoCount = String(body.count || "").trim().toLowerCase() === "auto";
  const autoLimit = positiveInteger(maxAutoCount, defaultAutoImageLimit);
  const detectedCount = availableImageCount(imageCount);
  const autoCount = detectedCount > 0 ? Math.min(detectedCount, autoLimit) : autoLimit;

  return {
    count: isAutoCount ? autoCount : positiveInteger(body.count, defaultAutoImageLimit),
    imageDuration: positiveNumber(body.imageDuration, 0.2, 0.05),
    repeatCount: positiveInteger(body.repeatCount, 20),
    length: positiveNumber(body.length, 12, 1),
    audioDelay: positiveNumber(body.audioDelay, 1, 0),
    tailPadding: positiveNumber(body.tailPadding, 1, 0),
    preset: filterPresets[body.preset] ? body.preset : "nostalgie",
    seed: body.seed || ""
  };
}
