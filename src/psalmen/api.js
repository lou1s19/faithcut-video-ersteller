export class AuthError extends Error {}

export async function api(path, options = {}) {
  const response = await fetch("/api/psalmen" + path, options);
  const data = await response.json().catch(() => ({}));
  if (response.status === 401 && path !== "/login")
    throw new AuthError(data.detail || "Bitte anmelden.");
  if (!response.ok)
    throw new Error(
      typeof data.detail === "string" ? data.detail : "Bitte Eingaben prüfen.",
    );
  return data;
}
export function json(method, data) {
  return {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  };
}
export const time = (seconds) =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
export function download(data, name) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
  );
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function sha256(file) {
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}

function audioDuration(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const audio = new Audio();
    audio.preload = "metadata";
    audio.onloadedmetadata = () => {
      URL.revokeObjectURL(url);
      resolve(audio.duration);
    };
    audio.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(`${file.name} konnte nicht gelesen werden.`));
    };
    audio.src = url;
  });
}

// Vercel accepts at most 4.5 MB per request, so files travel in pieces.
export async function uploadFile(file, kind, extra = {}, onProgress = () => {}) {
  const meta = { kind, filename: file.name, size: file.size, ...extra };
  if (kind === "audio") {
    meta.sha256 = await sha256(file);
    meta.duration = await audioDuration(file);
  }
  const start = await api("/uploads", json("POST", meta));
  if (start.row) return start.row;
  for (let index = 0; index < start.parts; index++) {
    const piece = file.slice(
      index * start.chunkSize,
      (index + 1) * start.chunkSize,
    );
    await api(`/uploads/${start.name}/${index}?parts=${start.parts}`, {
      method: "PUT",
      headers: { "Content-Type": "application/octet-stream" },
      body: piece,
    });
    onProgress((index + 1) / start.parts);
  }
  return api(
    `/uploads/${start.name}/finish`,
    json("POST", { ...meta, parts: start.parts }),
  );
}
