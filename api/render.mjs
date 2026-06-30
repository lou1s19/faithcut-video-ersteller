import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import formidable from "formidable";
import { defaultAutoImageLimit, normalizeOptions, renderVideo } from "../server/render-core.mjs";

const serverlessRenderMs = 45_000;
const maxServerlessImages = defaultAutoImageLimit;
const maxServerlessUploads = 40;
const maxServerlessDuration = 60;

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

function enforceServerlessLimits({ options, images }) {
  if (options.count > maxServerlessImages) {
    throw new Error(`Auf Vercel sind maximal ${maxServerlessImages} Bilder pro Render vorgesehen. Nutze Auto oder rendere lokal mit npm run dev.`);
  }
  if (images.length > maxServerlessUploads) {
    throw new Error(`Bitte lade auf Vercel hoechstens ${maxServerlessUploads} Bilder auf einmal hoch oder nutze Google Drive. Fuer groessere Projekte ist lokales Rendern stabiler.`);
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

    const images = values(parsed.files.images).map((file) => file.filepath).filter(Boolean);
    const options = normalizeOptions(body, { imageCount: images.length, maxAutoCount: maxServerlessImages });
    enforceServerlessLimits({ options, images });
    const jobId = crypto.randomUUID();
    const workDir = path.join(os.tmpdir(), `faithcut-${jobId}`);
    await fs.mkdir(workDir, { recursive: true });

    const outputPath = path.join(workDir, "faithcut.mp4");
    const renderResult = await renderVideo({
      images,
      options,
      workDir,
      outputPath,
      deadlineMs: Date.now() + serverlessRenderMs,
      maxTargetDuration: maxServerlessDuration
    });
    const buffer = await fs.readFile(outputPath);
    if (buffer.length > 4_300_000) {
      throw new Error("Das MP4 ist groesser als das Vercel-Limit von ca. 4,5 MB. Reduziere Sekunden pro Bild oder Wiederholungen.");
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
