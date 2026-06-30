import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";
import ffmpegStatic from "ffmpeg-static";
import ffprobeStatic from "ffprobe-static";

export const imageExtensions = new Set([".jpg", ".jpeg", ".png", ".webp", ".bmp", ".tif", ".tiff"]);

export const filterPresets = {
  nostalgie:
    "fps=30,scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720,eq=saturation=1.35:contrast=1.08:brightness=0.02,curves=vintage,vignette=PI/5",
  lebendig:
    "fps=30,scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720,eq=saturation=1.55:contrast=1.12:brightness=0.015,vignette=PI/6",
  clean:
    "fps=30,scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720,eq=saturation=1.18:contrast=1.04"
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
        reject(new Error("Rendern dauert auf Vercel zu lange. Reduziere Bilderanzahl, Audio-Laenge oder rendere lokal mit npm run dev."));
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

export async function validateVideo(videoPath) {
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
  ]);
}

export async function validateImage(imagePath) {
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
  ]);
}

function timeoutBefore(deadlineMs, reserveMs = 1500) {
  if (!deadlineMs) return undefined;
  return Math.max(1000, deadlineMs - Date.now() - reserveMs);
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

export async function writeConcatFile({ selectedImages, imageDuration, targetDuration, outputPath, repeat }) {
  const sequenceDuration = selectedImages.length * imageDuration;
  const loops = repeat ? Math.max(1, Math.ceil(targetDuration / sequenceDuration)) : 1;
  const timeline = Array.from({ length: loops }, () => selectedImages).flat();
  const lines = [];
  for (const image of timeline) {
    lines.push(concatLine(image));
    lines.push(`duration ${imageDuration.toFixed(6)}`);
  }
  lines.push(concatLine(timeline[timeline.length - 1]));
  await fs.writeFile(outputPath, `${lines.join("\n")}\n`, "utf8");
}

export async function normalizeFrameImages({ images, workDir }) {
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
      "scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720,format=rgb24",
      "-frames:v",
      "1",
      "-update",
      "1",
      outputFrame
    ]);
    await validateImage(outputFrame);
    normalized.push(outputFrame);
  }

  return normalized;
}

export async function renderVideo({
  images,
  audioPath,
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
  const audioDelay = audioPath ? options.audioDelay : 0;
  const tailPadding = audioPath ? options.tailPadding : 0;
  const targetDuration = audioPath
    ? (await ffprobeDuration(audioPath, { timeoutMs: timeoutBefore(deadlineMs) })) + audioDelay + tailPadding
    : selectedImages.length * options.imageDuration;
  if (targetDuration > maxTargetDuration) {
    throw new Error(`Das Video waere ${Math.round(targetDuration)} Sekunden lang. Auf Vercel sind fuer diesen Render maximal ${maxTargetDuration} Sekunden vorgesehen. Nutze eine kuerzere Audio-Datei oder rendere lokal mit npm run dev.`);
  }
  const concatPath = path.join(workDir, "bilder.txt");

  await writeConcatFile({
    selectedImages,
    imageDuration: options.imageDuration,
    targetDuration,
    outputPath: concatPath,
    repeat: Boolean(audioPath)
  });

  const args = ["-y", "-f", "concat", "-safe", "0", "-i", concatPath];
  if (audioPath) args.push("-i", audioPath);
  args.push(
    "-vf",
    filterPresets[options.preset],
    "-t",
    targetDuration.toFixed(3),
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-crf",
    "28",
    "-profile:v",
    "baseline",
    "-level",
    "3.1",
    "-pix_fmt",
    "yuv420p",
    "-movflags",
    "+faststart",
    "-r",
    "30"
  );
  if (audioPath) {
    const delayMs = Math.round(audioDelay * 1000);
    args.push(
      "-filter_complex",
      `[1:a]adelay=${delayMs}:all=1[aud]`,
      "-map",
      "0:v:0",
      "-map",
      "[aud]",
      "-c:a",
      "aac",
      "-b:a",
      "160k"
    );
  }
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

export function normalizeOptions(body) {
  return {
    count: Math.max(1, Number(body.count || 10)),
    imageDuration: Math.max(0.05, Number(body.imageDuration || 0.18)),
    length: Math.max(1, Number(body.length || 12)),
    audioDelay: Math.max(0, Number(body.audioDelay ?? 1)),
    tailPadding: Math.max(0, Number(body.tailPadding ?? 1)),
    preset: filterPresets[body.preset] ? body.preset : "nostalgie",
    seed: body.seed || ""
  };
}
