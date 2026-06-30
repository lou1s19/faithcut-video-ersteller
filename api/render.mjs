import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import formidable from "formidable";
import { normalizeOptions, renderVideo } from "../server/render-core.mjs";

const serverlessRenderMs = 45_000;
const maxServerlessImages = 12;
const maxServerlessAudioSize = 12 * 1024 * 1024;
const maxServerlessDuration = 20;

export const config = {
  api: {
    bodyParser: false
  },
  maxDuration: 60
};

function firstValue(value) {
  return Array.isArray(value) ? value[0] : value;
}

function values(value) {
  if (!value) return [];
  return Array.isArray(value) ? value : [value];
}

function parseForm(req) {
  return new Promise((resolve, reject) => {
    const form = formidable({
      multiples: true,
      keepExtensions: true,
      maxFileSize: 25 * 1024 * 1024,
      maxTotalFileSize: 120 * 1024 * 1024
    });
    form.parse(req, (error, fields, files) => {
      if (error) reject(error);
      else resolve({ fields, files });
    });
  });
}

function enforceServerlessLimits({ options, images, audioFile }) {
  if (options.count > maxServerlessImages) {
    throw new Error(`Auf Vercel sind maximal ${maxServerlessImages} Bilder pro Render empfohlen. Reduziere "Zufaellige Bilder" oder rendere lokal mit npm run dev.`);
  }
  if (images.length > maxServerlessImages) {
    throw new Error(`Bitte lade auf Vercel hoechstens ${maxServerlessImages} Bilder pro Render hoch. Fuer groessere Projekte ist lokales Rendern stabiler.`);
  }
  if (audioFile?.size > maxServerlessAudioSize) {
    throw new Error("Die Audio-Datei ist fuer Vercel zu gross. Nutze eine kuerzere/kleinere Datei oder rendere lokal mit npm run dev.");
  }
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.status(405).json({ error: "Method not allowed" });
    return;
  }

  try {
    const parsed = await parseForm(req);
    const body = Object.fromEntries(Object.entries(parsed.fields).map(([key, value]) => [key, firstValue(value)]));
    const folderPath = String(body.folderPath || "").trim();
    if (folderPath && values(parsed.files.images).length === 0) {
      throw new Error("Lokale Ordnerpfade funktionieren nur beim lokalen Start mit npm run dev. Auf Vercel bitte Bilder hochladen oder Google Drive nutzen.");
    }

    const options = normalizeOptions(body);
    const images = values(parsed.files.images).map((file) => file.filepath).filter(Boolean);
    const audioFile = firstValue(parsed.files.audio);
    const audioPath = audioFile?.filepath || null;
    enforceServerlessLimits({ options, images, audioFile });
    const jobId = crypto.randomUUID();
    const workDir = path.join(os.tmpdir(), `faithcut-${jobId}`);
    await fs.mkdir(workDir, { recursive: true });

    const outputPath = path.join(workDir, "faithcut.mp4");
    const renderResult = await renderVideo({
      images,
      audioPath,
      options,
      workDir,
      outputPath,
      deadlineMs: Date.now() + serverlessRenderMs,
      maxTargetDuration: maxServerlessDuration
    });
    const buffer = await fs.readFile(outputPath);
    if (buffer.length > 4_300_000) {
      throw new Error("Das MP4 ist groesser als das Vercel-Limit von ca. 4,5 MB. Reduziere Bilderanzahl oder Sekunden pro Bild.");
    }

    res.setHeader("Content-Type", "video/mp4");
    res.setHeader("Content-Length", String(buffer.length));
    res.setHeader("Content-Disposition", `attachment; filename="faithcut-${jobId}.mp4"`);
    res.setHeader("X-FaithCut-Duration", String(renderResult.duration));
    res.status(200).send(buffer);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
}
