import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { downloadDriveFile, listDriveImages } from "../server/drive.mjs";
import { normalizeOptions, renderVideo, sample } from "../server/render-core.mjs";

export const config = {
  maxDuration: 60
};

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.status(405).json({ error: "Method not allowed" });
    return;
  }

  try {
    const apiKey = process.env.GOOGLE_DRIVE_API_KEY;
    const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};
    const options = normalizeOptions(body);
    const jobId = crypto.randomUUID();
    const workDir = path.join(os.tmpdir(), `faithcut-${jobId}`);
    await fs.mkdir(workDir, { recursive: true });

    const driveImages = await listDriveImages({ folderUrl: body.driveFolderUrl, apiKey });
    if (driveImages.length < options.count) {
      throw new Error(`Nur ${driveImages.length} Drive-Bilder gefunden. Bitte mindestens ${options.count} Bilder bereitstellen.`);
    }

    const chosenMeta = sample(driveImages, options.count, options.seed);
    const images = [];
    for (const file of chosenMeta) {
      images.push(await downloadDriveFile({ fileId: file.id, name: file.name, apiKey, outputDir: workDir }));
    }

    const outputPath = path.join(workDir, "faithcut.mp4");
    const renderResult = await renderVideo({ images, audioPath: null, options, workDir, outputPath });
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
