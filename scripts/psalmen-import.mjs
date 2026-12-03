#!/usr/bin/env node
// Lädt einen Ordner mit Kapitelaufnahmen in den GitHub-Speicher des Psalmen-Studios.
// Aufruf: node scripts/psalmen-import.mjs <ordner> [HFA|"Schlachter 2000"] [Psalmen|...]
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import {
  AUDIO_TAG,
  COLLECTIONS,
  TRANSLATIONS,
  audioExtension,
  findAudioAsset,
  recordingId,
  titleFromFilename,
} from "../api/_lib/core.mjs";
import { createGitHub } from "../api/_lib/github.mjs";

const [folder, translation = "HFA", collection = "Psalmen"] = process.argv.slice(2);
if (!folder || !TRANSLATIONS.includes(translation) || !COLLECTIONS.includes(collection)) {
  console.error("Aufruf: node scripts/psalmen-import.mjs <ordner> [Übersetzung] [Sammlung]");
  process.exit(1);
}

const token = process.env.GITHUB_TOKEN || execFileSync("gh", ["auth", "token"]).toString().trim();
const github = createGitHub({ token });
const ffprobe = process.env.FFPROBE_PATH || "ffprobe";

const files = readdirSync(folder)
  .filter((name) => /\.(mp3|wav|m4a|ogg|flac)$/i.test(name))
  .sort();
const rows = await github.readCatalog();
const assets = await github.assets(AUDIO_TAG);
let added = 0;

for (const filename of files) {
  const file = path.join(folder, filename);
  const data = readFileSync(file);
  const id = recordingId(
    crypto.createHash("sha256").update(data).digest("hex"),
    translation,
    collection,
  );
  const name = id + audioExtension(filename);
  if (!findAudioAsset(assets, id)) {
    await github.upload(AUDIO_TAG, name, data, "audio/mpeg");
    console.log(`hochgeladen ${filename}`);
  }
  if (rows.some((row) => row.id === id)) continue;
  const duration = Number(
    execFileSync(ffprobe, ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file])
      .toString()
      .trim(),
  );
  rows.push({
    id,
    filename,
    duration,
    title: titleFromFilename(filename),
    translation,
    collection,
    themes: [],
    approved: false,
    verses: [],
  });
  added++;
}

await github.writeCatalog(rows);
console.log(`${files.length} Dateien geprüft, ${added} neu im Katalog, ${rows.length} gesamt.`);
