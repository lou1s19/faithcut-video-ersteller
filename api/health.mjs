import { ffmpegPath, ffprobePath, run } from "../server/render-core.mjs";

export default async function handler(_req, res) {
  try {
    await run(ffmpegPath, ["-version"], { timeoutMs: 5000 });
    await run(ffprobePath, ["-version"], { timeoutMs: 5000 });
    res.status(200).json({ ffmpeg: true });
  } catch {
    res.status(200).json({ ffmpeg: false });
  }
}
