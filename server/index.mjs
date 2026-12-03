import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import { mountPsalmen } from "./psalmen-service.mjs";
import multer from "multer";
import { downloadDriveFile, listDriveImages, serializeDriveImage } from "./drive.mjs";
import { defaultAutoImageLimit, ffmpegPath, ffprobePath, findImages, normalizeOptions, renderVideo, run, sample, validateImage } from "./render-core.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const uploadDir = path.join(rootDir, "uploads");
const exportDir = path.join(rootDir, "exports");
const port = Number(process.env.PORT || 3333);

await fs.mkdir(uploadDir, { recursive: true });
await fs.mkdir(exportDir, { recursive: true });

const storage = multer.diskStorage({
  destination: async (req, _file, cb) => {
    const jobId = req.jobId || crypto.randomUUID();
    req.jobId = jobId;
    const folder = path.join(uploadDir, jobId);
    await fs.mkdir(folder, { recursive: true });
    cb(null, folder);
  },
  filename: (_req, file, cb) => {
    const safeName = file.originalname.replace(/[^\w.\- ]+/g, "_");
    cb(null, `${crypto.randomUUID()}-${safeName}`);
  }
});

const upload = multer({ storage });
const app = express();
mountPsalmen(app, rootDir, { FFMPEG_PATH: ffmpegPath, FFPROBE_PATH: ffprobePath });
app.use(express.json({ limit: "2mb" }));
app.use("/exports", express.static(exportDir));

if (process.env.NODE_ENV === "production") {
  app.use(express.static(path.join(rootDir, "dist")));
}

app.get("/api/health", async (_req, res) => {
  try {
    await run(ffmpegPath, ["-version"]);
    await run(ffprobePath, ["-version"]);
    res.json({ ffmpeg: true });
  } catch {
    res.json({ ffmpeg: false });
  }
});

app.post("/api/render", upload.fields([{ name: "images" }, { name: "audio", maxCount: 1 }]), async (req, res) => {
  try {
    const uploadedImages = req.files?.images?.map((file) => file.path) || [];
    const folderPath = String(req.body.folderPath || "").trim();
    const folderImages = folderPath ? await findImages(folderPath) : [];
    const images = [...uploadedImages, ...folderImages];
    const options = normalizeOptions(req.body, { imageCount: images.length, maxAutoCount: defaultAutoImageLimit });
    const audioPath = req.files?.audio?.[0]?.path;
    const jobId = req.jobId || crypto.randomUUID();
    const workDir = path.join(uploadDir, jobId);
    await fs.mkdir(workDir, { recursive: true });
    const outputFile = `faithcut-${jobId}.mp4`;
    const outputPath = path.join(exportDir, outputFile);
    const renderResult = await renderVideo({ images, audioPath, options, workDir, outputPath });
    res.json({ url: `/exports/${outputFile}`, ...renderResult });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.post("/api/render-drive", upload.fields([{ name: "audio", maxCount: 1 }]), async (req, res) => {
  try {
    const apiKey = process.env.GOOGLE_DRIVE_API_KEY;
    const jobId = crypto.randomUUID();
    const workDir = path.join(uploadDir, jobId);
    await fs.mkdir(workDir, { recursive: true });

    const driveImages = await listDriveImages({ folderUrl: req.body.driveFolderUrl, apiKey });
    const options = normalizeOptions(req.body, { imageCount: driveImages.length, maxAutoCount: defaultAutoImageLimit });
    if (driveImages.length < options.count) {
      throw new Error(`Nur ${driveImages.length} Drive-Bilder gefunden. Bitte mindestens ${options.count} Bilder bereitstellen.`);
    }

    const randomSeed = options.seed || crypto.randomUUID();
    const sampled = sample(driveImages, driveImages.length, randomSeed);
    const images = [];
    for (const file of sampled) {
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

    const outputFile = `faithcut-${jobId}.mp4`;
    const outputPath = path.join(exportDir, outputFile);
    const audioPath = req.files?.audio?.[0]?.path || null;
    const renderResult = await renderVideo({ images, audioPath, options, workDir, outputPath, imagesAlreadySelected: true });
    res.json({ url: `/exports/${outputFile}`, ...renderResult });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.post("/api/drive-images", async (req, res) => {
  try {
    const files = await listDriveImages({
      folderUrl: req.body.driveFolderUrl,
      apiKey: process.env.GOOGLE_DRIVE_API_KEY,
      maxFiles: 300
    });
    res.json({ count: files.length, images: files.map(serializeDriveImage) });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.listen(port, () => {
  console.log(`FaithCut server laeuft auf http://127.0.0.1:${port}`);
});
