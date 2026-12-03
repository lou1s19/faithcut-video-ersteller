import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import crypto from "node:crypto";

// One local Python worker owns the catalog and export queue.
export function mountPsalmen(app, rootDir, binaries) {
  const port = Number(process.env.PSALMEN_PORT || 3334);
  const instance = crypto.randomUUID();
  const virtualPython = path.join(
    rootDir,
    ".venv",
    process.platform === "win32" ? "Scripts/python.exe" : "bin/python",
  );
  const python =
    process.env.PYTHON ||
    (existsSync(virtualPython)
      ? virtualPython
      : process.platform === "win32"
        ? "python"
        : "python3");
  let worker;
  let ready;
  let failure = "";

  function start() {
    if (ready) return ready;
    ready = (async () => {
      worker = spawn(
        python,
        [
          "-m",
          "uvicorn",
          "server:app",
          "--app-dir",
          path.join(rootDir, "server/psalmen"),
          "--host",
          "127.0.0.1",
          "--port",
          String(port),
        ],
        {
          env: {
            ...process.env,
            ...binaries,
            FFMPEG_PATH: process.env.FFMPEG_PATH || "ffmpeg",
            PSALMEN_INSTANCE_ID: instance,
          },
          stdio: ["ignore", "inherit", "pipe"],
        },
      );
      worker.stderr.on("data", (chunk) => process.stderr.write(chunk));
      worker.on("error", (error) => {
        failure = error.message;
      });
      worker.on("exit", (code) => {
        failure = `Psalmen-Dienst beendet (${code}).`;
      });
      for (let attempt = 0; attempt < 100; attempt++) {
        if (failure) break;
        try {
          const response = await fetch(`http://127.0.0.1:${port}/api/health`, {
            signal: AbortSignal.timeout(500),
          });
          const health = await response.json();
          if (health.instance === instance) return;
        } catch {
          /* Wait for this worker to bind its port. */
        }
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      throw new Error(
        "Psalmen-Dienst nicht bereit. Installiere Python 3.11+ und die Pakete aus server/psalmen/requirements.txt. Details stehen im Server-Terminal.",
      );
    })();
    return ready;
  }

  app.use("/api/psalmen", async (req, res) => {
    try {
      await start();
      if (failure)
        throw new Error(failure + " Bitte den lokalen Server neu starten.");
      const upstream = http.request(
        {
          hostname: "127.0.0.1",
          port,
          path: "/api" + req.url,
          method: req.method,
          headers: { ...req.headers, host: `127.0.0.1:${port}` },
        },
        (response) => {
          res.writeHead(response.statusCode, response.headers);
          response.pipe(res);
        },
      );
      upstream.on("error", () => {
        if (!res.headersSent)
          res
            .status(503)
            .json({
              detail: "Der lokale Psalmen-Dienst ist nicht erreichbar.",
            });
        else res.destroy();
      });
      res.on("close", () => upstream.destroy());
      req.pipe(upstream);
    } catch (error) {
      res.status(503).json({ detail: error.message });
    }
  });
  const stop = () => worker?.kill("SIGTERM");
  process.once("exit", stop);
  for (const signal of ["SIGINT", "SIGTERM"]) {
    process.once(signal, () => {
      stop();
      process.exit(0);
    });
  }
}
