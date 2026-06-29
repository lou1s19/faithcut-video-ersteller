import { ffmpegPath, ffprobePath, run } from "../server/render-core.mjs";

export default async function handler(_req, res) {
  try {
    await run(ffmpegPath, ["-version"]);
    await run(ffprobePath, ["-version"]);
    res.status(200).json({ ffmpeg: true });
  } catch {
    res.status(200).json({ ffmpeg: false });
  }
}
