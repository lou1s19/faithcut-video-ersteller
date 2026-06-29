import fs from "node:fs/promises";
import path from "node:path";

export function extractDriveId(input) {
  const value = String(input || "").trim();
  if (!value) return "";

  const folderMatch = value.match(/\/folders\/([a-zA-Z0-9_-]+)/);
  if (folderMatch) return folderMatch[1];

  const fileMatch = value.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (fileMatch) return fileMatch[1];

  try {
    const url = new URL(value);
    return url.searchParams.get("id") || "";
  } catch {
    return value;
  }
}

export async function listDriveImages({ folderUrl, apiKey, maxFiles = 200 }) {
  const folderId = extractDriveId(folderUrl);
  if (!folderId) throw new Error("Google-Drive-Ordnerlink ist ungueltig.");
  if (!apiKey) throw new Error("GOOGLE_DRIVE_API_KEY fehlt.");

  const files = [];
  let pageToken = "";

  while (files.length < maxFiles) {
    const url = new URL("https://www.googleapis.com/drive/v3/files");
    url.searchParams.set("key", apiKey);
    url.searchParams.set("pageSize", String(Math.min(100, maxFiles - files.length)));
    url.searchParams.set("fields", "nextPageToken,files(id,name,mimeType,size,md5Checksum)");
    url.searchParams.set("q", `'${folderId}' in parents and trashed=false and mimeType contains 'image/'`);
    if (pageToken) url.searchParams.set("pageToken", pageToken);

    const response = await fetch(url);
    if (!response.ok) {
      const text = await response.text();
      throw new Error(`Google Drive konnte nicht gelesen werden: ${text}`);
    }

    const data = await response.json();
    files.push(...(data.files || []));
    pageToken = data.nextPageToken || "";
    if (!pageToken) break;
  }

  const seen = new Set();
  return files.filter((file) => {
    const key = file.md5Checksum || file.id;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function driveThumbnailUrl(fileId, size = 240) {
  const id = extractDriveId(fileId);
  return `https://drive.google.com/thumbnail?id=${encodeURIComponent(id)}&sz=w${size}`;
}

export function serializeDriveImage(file) {
  return {
    id: file.id,
    name: file.name,
    mimeType: file.mimeType,
    size: file.size ? Number(file.size) : null,
    checksum: file.md5Checksum || null,
    thumbnailUrl: driveThumbnailUrl(file.id)
  };
}

export async function downloadDriveFile({ fileId, name, apiKey, outputDir }) {
  if (!apiKey) throw new Error("GOOGLE_DRIVE_API_KEY fehlt.");
  const id = extractDriveId(fileId);
  const url = new URL(`https://www.googleapis.com/drive/v3/files/${id}`);
  url.searchParams.set("alt", "media");
  url.searchParams.set("key", apiKey);

  const response = await fetch(url);
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Drive-Datei konnte nicht geladen werden: ${text}`);
  }

  const safeName = String(name || `${id}.jpg`).replace(/[^\w.\- ]+/g, "_");
  const targetPath = path.join(outputDir, `${id}-${safeName}`);
  const arrayBuffer = await response.arrayBuffer();
  await fs.writeFile(targetPath, Buffer.from(arrayBuffer));
  return targetPath;
}
