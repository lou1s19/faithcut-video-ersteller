import { createGitHub } from "./_lib/github.mjs";
import { route } from "./_lib/router.mjs";

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > 4_500_000) {
        reject(Object.assign(new Error("Upload-Abschnitt zu groß."), { status: 413 }));
        req.destroy();
      } else chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

export default async function handler(req, res) {
  const url = new URL(req.url, "http://localhost");
  // vercel.json rewrites /api/psalmen/<rest> to /api/psalmen?route=<rest>.
  const rest = url.searchParams.get("route") ?? url.pathname.replace(/^\/api\/psalmen\/?/, "");
  url.searchParams.delete("route");
  const segments = rest.split("/").filter(Boolean);
  let body;
  const raw = async () => (body ??= await readBody(req));
  try {
    const result = await route(
      {
        method: req.method,
        segments,
        query: Object.fromEntries(url.searchParams),
        cookie: req.headers.cookie,
        raw,
        json: async () => {
          try {
            return JSON.parse((await raw()).toString("utf8") || "null");
          } catch {
            throw Object.assign(new Error("Ungültige Anfrage."), { status: 400 });
          }
        },
      },
      { github: () => createGitHub(), password: process.env.PSALMEN_PASSWORD },
    );
    if (result.cookie) res.setHeader("Set-Cookie", result.cookie);
    res.setHeader("Cache-Control", result.cacheControl || "no-store");
    if (result.location) {
      res.statusCode = 302;
      res.setHeader("Location", result.location);
      return res.end();
    }
    res.statusCode = result.status;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify(result.json));
  } catch (error) {
    const status = error.status || 500;
    if (status >= 500) console.error(error.message, error.detail || "");
    res.statusCode = status;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify({ detail: status === 500 ? "Interner Fehler." : error.message }));
  }
}
