import { listDriveImages, serializeDriveImage } from "../server/drive.mjs";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.status(405).json({ error: "Method not allowed" });
    return;
  }

  try {
    const apiKey = process.env.GOOGLE_DRIVE_API_KEY;
    const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};
    const files = await listDriveImages({ folderUrl: body.driveFolderUrl, apiKey, maxFiles: 300 });
    res.status(200).json({
      count: files.length,
      images: files.map(serializeDriveImage)
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
}
