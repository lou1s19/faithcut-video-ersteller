import { describe, expect, it } from "vitest";
import {
  HttpError,
  cleanMetadata,
  findAudioAsset,
  jobStatus,
  mergeImport,
  newestCatalogAsset,
  partCount,
  partName,
  recordingId,
  tagForName,
  titleFromFilename,
  addLibraryEntry,
  isStockName,
  mediaType,
  sortLibrary,
  validateRender,
} from "../api/_lib/core.mjs";

const row = { id: "a".repeat(24), filename: "PSA_001.mp3", duration: 70, title: "Psalm 1", translation: "HFA", collection: "Psalmen", themes: [], approved: false, verses: [] };

describe("titles and ids", () => {
  it("reads psalm numbers from file names", () => {
    expect(titleFromFilename("PSA_023.mp3")).toBe("Psalm 23");
    expect(titleFromFilename("psalm-119.mp3")).toBe("Psalm 119");
    expect(titleFromFilename("Johannes 3.mp3")).toBe("Johannes 3");
  });
  it("keeps the id formula of the old local server", () => {
    const sha = "f".repeat(64);
    expect(recordingId(sha, "HFA", "Psalmen")).toMatch(/^[a-f0-9]{24}$/);
    expect(recordingId(sha, "HFA", "Psalmen")).not.toBe(recordingId(sha, "Schlachter 2000", "Psalmen"));
  });
});

describe("asset names", () => {
  it("maps names to their release", () => {
    expect(tagForName("a".repeat(24) + ".mp3")).toBe("psalmen-audio");
    expect(tagForName("b".repeat(32) + ".jpg")).toBe("psalmen-media");
    expect(() => tagForName("../x.mp3")).toThrow(HttpError);
  });
  it("splits files into 4 MB parts", () => {
    expect(partCount(1)).toBe(1);
    expect(partCount(4_000_000)).toBe(1);
    expect(partCount(4_000_001)).toBe(2);
    expect(() => partCount(0)).toThrow();
    expect(partName("x.mp3", 7)).toBe("x.mp3.part007");
  });
  it("finds the newest catalog by timestamp, not string order", () => {
    const assets = [{ name: "catalog-900.json" }, { name: "catalog-1000.json" }, { name: "other.json" }];
    expect(newestCatalogAsset(assets).name).toBe("catalog-1000.json");
    expect(newestCatalogAsset([])).toBeUndefined();
  });
  it("ignores upload parts when looking for audio", () => {
    const id = "c".repeat(24);
    expect(findAudioAsset([{ name: `${id}.mp3.part000` }], id)).toBeUndefined();
    expect(findAudioAsset([{ name: `${id}.mp3.part000` }, { name: `${id}.mp3` }], id).name).toBe(`${id}.mp3`);
  });
});

describe("metadata", () => {
  it("cleans themes and accepts valid verses", () => {
    const result = cleanMetadata({ title: " Psalm 1 ", themes: ["Trost", " ", " Hoffnung"], approved: 1, verses: [{ number: 1, start: 0, end: 5 }, { number: 2, start: 5, end: 70 }] }, row);
    expect(result.title).toBe("Psalm 1");
    expect(result.themes).toEqual(["Trost", "Hoffnung"]);
    expect(result.approved).toBe(true);
  });
  it("rejects overlapping or too long verses", () => {
    expect(() => cleanMetadata({ title: "x", verses: [{ number: 1, start: 0, end: 5 }, { number: 2, start: 4, end: 6 }] }, row)).toThrow(/Versmarken/);
    expect(() => cleanMetadata({ title: "x", verses: [{ number: 1, start: 0, end: 71 }] }, row)).toThrow(/Versmarken/);
    expect(() => cleanMetadata({ title: "" }, row)).toThrow(/Titel/);
    expect(() => cleanMetadata({ title: "x", translation: "Luther" }, row)).toThrow(/Sammlung/);
  });
  it("imports metadata by file name and translation", () => {
    const { rows, updated } = mergeImport([row], [{ filename: "PSA_001.mp3", translation: "HFA", title: "Psalm 1", themes: ["Weisheit"], approved: true }, { filename: "PSA_002.mp3", translation: "HFA", title: "x" }]);
    expect(updated).toBe(1);
    expect(rows[0].themes).toEqual(["Weisheit"]);
    expect(rows[0].id).toBe(row.id);
  });
});

describe("render requests", () => {
  const rows = new Map([[row.id, row]]);
  const clip = { id: row.id, start: 0, end: 70, label: "Psalm 1" };
  it("accepts a valid request and adds translations", () => {
    const result = validateRender({ clips: [clip], mode: "still", format: "portrait", resolution: "720" }, rows);
    expect(result.translations).toEqual({ [row.id]: "HFA" });
    expect(result.background).toBeNull();
    expect(result.volume).toBe(0.12);
  });
  it("passes a clean theme through and rejects odd ones", () => {
    expect(validateRender({ clips: [clip], theme: "Führung" }, rows).theme).toBe("Führung");
    expect(validateRender({ clips: [clip] }, rows).theme).toBeNull();
    expect(() => validateRender({ clips: [clip], theme: "../x" }, rows)).toThrow(/Thema/);
  });
  it("rejects clips outside the recording or unknown ids", () => {
    expect(() => validateRender({ clips: [{ ...clip, end: 80 }] }, rows)).toThrow(/Audioausschnitt/);
    expect(() => validateRender({ clips: [{ ...clip, id: "b".repeat(24) }] }, rows)).toThrow(/Audioausschnitt/);
    expect(() => validateRender({ clips: [] }, rows)).toThrow();
  });
  it("rejects videos over four hours", () => {
    const long = { ...row, duration: 20_000 };
    expect(() => validateRender({ clips: [{ ...clip, end: 15_000 }] }, new Map([[row.id, long]]))).toThrow(/vier Stunden/);
  });
  it("requires a video file for video mode and an image otherwise", () => {
    const image = "d".repeat(32) + ".jpg";
    expect(() => validateRender({ clips: [clip], mode: "video", background: image }, rows)).toThrow(/passendes/);
    expect(validateRender({ clips: [clip], mode: "motion", background: image }, rows).background).toBe(image);
    expect(() => validateRender({ clips: [clip], background: "../etc/passwd" }, rows)).toThrow(/Mediendatei/);
  });
});

describe("background plan and channel", () => {
  const rows = new Map([[row.id, row]]);
  const clip = { id: row.id, start: 0, end: 30, label: "Psalm 1" };
  it("passes a valid plan and channel through", () => {
    const result = validateRender({ clips: [clip, { ...clip, start: 30, end: 70 }], backgroundPlan: ["pb-photo-1", "pb-video-22"], channel: " Ruhe Kanal " }, rows);
    expect(result.backgroundPlan).toEqual(["pb-photo-1", "pb-video-22"]);
    expect(result.channel).toBe("Ruhe Kanal");
  });
  it("defaults both to null", () => {
    const result = validateRender({ clips: [clip] }, rows);
    expect(result.backgroundPlan).toBeNull();
    expect(result.channel).toBeNull();
  });
  it("strips control characters and newlines from the channel", () => {
    expect(validateRender({ clips: [clip], channel: "Ruhe\n\r\tKanal\u0000\u2028x" }, rows).channel).toBe("Ruhe Kanal x");
    expect(validateRender({ clips: [clip], channel: "\n\u0007" }, rows).channel).toBeNull();
  });
  it("rejects wrong lengths, foreign ids and long channel names", () => {
    expect(() => validateRender({ clips: [clip], backgroundPlan: [] }, rows)).toThrow(/Bildplan/);
    expect(() => validateRender({ clips: [clip], backgroundPlan: ["pb-photo-1", "pb-photo-2"] }, rows)).toThrow(/Bildplan/);
    expect(() => validateRender({ clips: [clip], backgroundPlan: ["../x"] }, rows)).toThrow(/Bildplan/);
    expect(() => validateRender({ clips: [clip], backgroundPlan: "pb-photo-1" }, rows)).toThrow(/Bildplan/);
    expect(() => validateRender({ clips: [clip], channel: "x".repeat(41) }, rows)).toThrow(/40/);
    expect(validateRender({ clips: [clip], channel: "x".repeat(40) }, rows).channel).toHaveLength(40);
  });
  it("still counts relaxation intro and pauses toward the limit", () => {
    const long = new Map([[row.id, { ...row, duration: 14_400 }]]);
    expect(() => validateRender({ clips: [{ ...clip, end: 14_390 }], relaxation: true }, long)).toThrow(/vier Stunden/);
    expect(validateRender({ clips: [{ ...clip, end: 14_390 }] }, long).relaxation).toBe(false);
  });
  it("validates the TikTok style", () => {
    const tiktok = { clips: [clip], format: "portrait" };
    expect(validateRender(tiktok, rows).style).toBe("ruhig");
    const natur = validateRender({ ...tiktok, style: "natur", hook: "Hallo", relaxation: true,
      background: "d".repeat(32) + ".jpg", backgroundPlan: ["pb-photo-1"] }, rows);
    expect(natur).toMatchObject({ style: "natur", relaxation: false, background: null, backgroundPlan: null });
    expect(natur.hook).toBe("Hallo");
    expect(() => validateRender({ ...tiktok, style: "disco" }, rows)).toThrow(/Videostil/);
    expect(() => validateRender({ clips: [clip], style: "natur" }, rows)).toThrow(/Hochformat/);
  });
  it("keeps intro picture and hook only for natur", () => {
    const image = "e".repeat(32) + ".png";
    const tiktok = { clips: [clip], format: "portrait" };
    const natur = validateRender({ ...tiktok, style: "natur", intro: image, hook: " Wie ich\n\tschlafe\u0000 … " }, rows);
    expect(natur).toMatchObject({ intro: image, hook: "Wie ich schlafe …" });
    expect(validateRender({ ...tiktok, style: "natur" }, rows)).toMatchObject({ intro: null, hook: null, rotation: null });
    expect(validateRender({ ...tiktok, style: "natur", rotation: 14 }, rows).rotation).toBe(14);
    expect(validateRender({ ...tiktok, style: "jesus", rotation: 3 }, rows).rotation).toBe(3);
    for (const bad of [-1, 1.5, "7", 2e9])
      expect(validateRender({ ...tiktok, style: "natur", rotation: bad }, rows).rotation).toBeNull();
    expect(validateRender({ clips: [clip], rotation: 5 }, rows).rotation).toBeNull();
    expect(validateRender({ ...tiktok, style: "natur", hook: "   " }, rows).hook).toBeNull();
    expect(validateRender({ ...tiktok, style: "natur", hook: "ä".repeat(80) }, rows).hook).toHaveLength(80);
    expect(() => validateRender({ ...tiktok, style: "natur", hook: "x".repeat(81) }, rows)).toThrow(/80 Zeichen/);
    expect(validateRender({ ...tiktok, style: "jesus", intro: image, hook: "Hallo" }, rows)).toMatchObject({ intro: null, hook: null });
    expect(validateRender({ ...tiktok, intro: image, hook: "Hallo" }, rows)).toMatchObject({ intro: null, hook: null });
    for (const bad of ["../x.jpg", "e".repeat(32) + ".mp4", "e".repeat(32) + ".mp3", "e".repeat(32) + ".pdf"])
      expect(() => validateRender({ ...tiktok, style: "natur", intro: bad }, rows)).toThrow(/Intro/);
  });
  it("counts the short TikTok pauses toward the limit", () => {
    const long = new Map([[row.id, { ...row, duration: 14_400 }]]);
    expect(() => validateRender({ clips: [{ ...clip, end: 14_399.5 }], style: "jesus", format: "portrait" }, long)).toThrow(/vier Stunden/);
    expect(validateRender({ clips: [{ ...clip, end: 14_399 }], style: "jesus", format: "portrait" }, long).style).toBe("jesus");
  });
});

describe("library helpers", () => {
  it("detects stock names and media types", () => {
    expect(isStockName("pb-photo-12.jpg")).toBe(true);
    expect(isStockName("pb-video-12-thumb.jpg")).toBe(true);
    expect(isStockName("pb-video-12.mov")).toBe(false);
    expect(isStockName("px-photo-12.jpg")).toBe(false);
    expect(mediaType("a.MP3")).toBe("audio");
    expect(mediaType("a.webm")).toBe("video");
    expect(mediaType("a.png")).toBe("image");
  });
  it("adds entries once and sorts newest first", () => {
    const first = addLibraryEntry(null, { id: "a", uploadedAt: "2026-01-01" });
    expect(addLibraryEntry(first, { id: "a", uploadedAt: "2026-03-01" })).toBe(first);
    const both = addLibraryEntry(first, { id: "b", uploadedAt: "2026-02-01" });
    expect(sortLibrary(both).map((e) => e.id)).toEqual(["b", "a"]);
    expect(sortLibrary(null)).toEqual([]);
  });
});

describe("job status", () => {
  const steps = (done, total) =>
    Array.from({ length: total }, (_, i) => ({ name: `s${i}`, status: i < done ? "completed" : "queued" }));
  const job = (name, status, extra = {}) => ({ name, status, steps: steps(status === "completed" ? 4 : 0, 4), ...extra });
  const running = { status: "in_progress", html_url: "https://github.com/run" };

  it("reports waiting, queue, success and failure of the whole run", () => {
    expect(jobStatus(null).message).toMatch(/Wartet/);
    expect(jobStatus({ status: "queued" }).message).toMatch(/Warteschlange/);
    expect(jobStatus({ status: "completed", conclusion: "success" }).status).toBe("done");
    const failed = jobStatus({ status: "completed", conclusion: "failure", html_url: "https://github.com/x" });
    expect(failed.status).toBe("error");
    expect(failed.log).toBe("https://github.com/x");
  });

  it("keeps step progress for single-job runs started before the fan-out", () => {
    const old = jobStatus(running, [{ name: "render", status: "in_progress", steps: [{ status: "completed", name: "a" }, { status: "in_progress", name: "Video rendern" }, { status: "queued", name: "c" }, { status: "queued", name: "d" }] }]);
    expect(old.progress).toBe(24);
    expect(old.message).toContain("Video rendern");
  });

  it("plans first, then counts finished parts", () => {
    expect(jobStatus(running, [job("Planen", "in_progress"), job("Ton", "in_progress")]).message).toMatch(/plant/);
    const parts = [job("Planen", "completed"), job("Teil 0", "completed"), job("Teil 1", "completed"), job("Teil 2", "queued"),
      { name: "Teil 3", status: "in_progress", steps: steps(2, 4) }, job("Ton", "completed"), job("Fertigstellen", "queued")];
    const status = jobStatus(running, parts);
    expect(status.status).toBe("running");
    expect(status.message).toBe("GitHub erstellt das Video, 2 von 4 Teilen fertig …");
    expect(status.progress).toBe(10 + Math.round((75 * 3.5) / 5));
  });

  it("assembles after all parts and is done as soon as the upload step succeeded", () => {
    const parts = [job("Planen", "completed"), job("Teil 0", "completed"), job("Ton", "completed")];
    const assembling = jobStatus(running, [...parts, { name: "Fertigstellen", status: "in_progress", steps: steps(2, 4) }]);
    expect(assembling.message).toMatch(/zusammen/);
    expect(assembling.progress).toBe(92);
    const uploaded = jobStatus(running, [...parts, { name: "Fertigstellen", status: "in_progress", steps: [
      { name: "Video hochladen", status: "completed", conclusion: "success" }, { name: "Alte Exporte aufräumen", status: "in_progress" }] }]);
    expect(uploaded.status).toBe("done");
    const cleanupFailed = jobStatus({ status: "completed", conclusion: "failure", html_url: "u" }, [...parts, { name: "Fertigstellen", status: "completed", conclusion: "failure", steps: [
      { name: "Video hochladen", status: "completed", conclusion: "success" }, { name: "Alte Exporte aufräumen", status: "completed", conclusion: "failure" }] }]);
    expect(cleanupFailed.status).toBe("done");
  });

  it("counts parts while the finish job mixes sound and waits next to them", () => {
    const finishSteps = (waitDone, after) => [
      { name: "FFmpeg installieren", status: "completed" }, { name: "Sprache und Musik mischen", status: "completed" },
      { name: "Teile abwarten", status: waitDone ? "completed" : "in_progress" },
      ...["Teile holen", "Video zusammensetzen", "Video hochladen", "Alte Exporte aufräumen"].map((name, i) =>
        ({ name, status: i < after ? "completed" : "queued" }))];
    const early = jobStatus(running, [job("Planen", "completed"), job("Teil 0", "completed"), job("Teil 1", "in_progress"),
      { name: "Fertigstellen", status: "in_progress", steps: finishSteps(false, 0) }]);
    expect(early.message).toBe("GitHub erstellt das Video, 1 von 2 Teilen fertig …");
    const late = jobStatus(running, [job("Planen", "completed"), job("Teil 0", "completed"), job("Teil 1", "completed"),
      { name: "Fertigstellen", status: "in_progress", steps: finishSteps(true, 2) }]);
    expect(late.message).toMatch(/zusammen/);
    expect(late.progress).toBe(85 + Math.round((14 * 2) / 4));
  });

  it("fails as soon as one part fails, without waiting for the run", () => {
    const status = jobStatus(running, [job("Planen", "completed"), job("Teil 0", "completed", { conclusion: "failure", html_url: "https://github.com/job" }),
      job("Teil 1", "in_progress"), job("Fertigstellen", "completed", { conclusion: "skipped" })]);
    expect(status.status).toBe("error");
    expect(status.log).toBe("https://github.com/job");
  });

  it("never runs backwards while parts finish", () => {
    const at = (done) => jobStatus(running, [job("Planen", "completed"),
      ...[0, 1, 2].map((i) => job(`Teil ${i}`, i < done ? "completed" : "queued")), job("Ton", "completed")]).progress;
    expect(at(0)).toBeLessThan(at(1));
    expect(at(1)).toBeLessThan(at(3));
    expect(at(3)).toBeLessThanOrEqual(85);
  });
});

import { isExportFor } from "../api/_lib/core.mjs";
describe("isExportFor", () => {
  const job = "ab12cd34" + "0".repeat(24);
  it("finds readable and old export names", () => {
    expect(isExportFor("Psalmen-Ruhe-30min-2026-12-04-ab12cd34.mp4", job)).toBe(true);
    expect(isExportFor(`${job}.mp4`, job)).toBe(true);
    expect(isExportFor("Psalmen-Ruhe-30min-2026-12-04-ffffffff.mp4", job)).toBe(false);
  });
});

