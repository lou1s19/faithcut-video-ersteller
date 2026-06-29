import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import formidable from "formidable";
import { downloadDriveFile, listDriveImages } from "../server/drive.mjs";
import { normalizeOptions, renderVideo, sample, validateImage } from "../server/render-core.mjs";

export const config = {
  api: {
    bodyParser: false
  },
  maxDuration: 60
};

function firstValue(value) {
  return Array.isArray(value) ? value[0] : value;
}

function parseForm(req) {
  return new Promise((resolve, reject) => {
    const form = formidable({
      multiples: false,
      keepExtensions: true,
      maxFileSize: 25 * 1024 * 1024
    });
    form.parse(req, (error, fields, files) => {
      if (error) reject(error);
      else resolve({ fields, files });
    });
  });
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.status(405).json({ error: "Method not allowed" });
    return;
  }

  try {
    const apiKey = process.env.GOOGLE_DRIVE_API_KEY;
    const contentType = req.headers["content-type"] || "";
    let body = {};
    let audioPath = null;

    if (contentType.includes("multipart/form-data")) {
      const parsed = await parseForm(req);
      body = Object.fromEntries(Object.entries(parsed.fields).map(([key, value]) => [key, firstValue(value)]));
      const audioFile = firstValue(parsed.files.audio);
      audioPath = audioFile?.filepath || null;
    } else {
      body = typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};
    }

    const options = normalizeOptions(body);
    const jobId = crypto.randomUUID();
    const workDir = path.join(os.tmpdir(), `faithcut-${jobId}`);
    await fs.mkdir(workDir, { recursive: true });

    const driveImages = await listDriveImages({ folderUrl: body.driveFolderUrl, apiKey });
    if (driveImages.length < options.count) {
      throw new Error(`Nur ${driveImages.length} Drive-Bilder gefunden. Bitte mindestens ${options.count} Bilder bereitstellen.`);
    }

    const chosenMeta = sample(driveImages, driveImages.length, options.seed);
    const images = [];
    for (const file of chosenMeta) {
      const imagePath = await downloadDriveFile({ fileId: file.id, name: file.name, apiKey, outputDir: workDir });
      try {
        await validateImage(imagePath);
        images.push(imagePath);
        if (images.length === options.count) break;
      } catch {
        // Skip files that Drive reports as images but FFmpeg cannot decode.
      }
    }

    if (images.length < options.count) {
      throw new Error(`Nur ${images.length} gueltige Drive-Bilder konnten geladen werden. Entferne HEIC/Shortcuts/kaputte Dateien oder reduziere die Bilderanzahl.`);
    }

    const outputPath = path.join(workDir, "faithcut.mp4");
    const renderResult = await renderVideo({ images, audioPath, options, workDir, outputPath });
    const buffer = await fs.readFile(outputPath);
    if (buffer.length > 4_300_000) {
      throw new Error("Das MP4 ist groesser als das Vercel-Limit von ca. 4,5 MB. Reduziere Bilderanzahl oder Sekunden pro Bild.");
    }

    res.setHeader("Content-Type", "video/mp4");
    res.setHeader("Content-Length", String(buffer.length));
    res.setHeader("Content-Disposition", `attachment; filename="faithcut-${jobId}.mp4"`);
    res.setHeader("X-FaithCut-Duration", String(renderResult.duration));
    res.setHeader("X-FaithCut-Selected", encodeURIComponent(JSON.stringify(renderResult.selected)));
    res.status(200).send(buffer);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
}
