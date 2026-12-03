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
  it("reports waiting, progress, success and failure", () => {
    expect(jobStatus(null).message).toMatch(/Wartet/);
    const running = jobStatus({ status: "in_progress" }, [{ status: "completed", name: "a" }, { status: "in_progress", name: "Video rendern" }, { status: "queued", name: "c" }, { status: "queued", name: "d" }]);
    expect(running.progress).toBe(24);
    expect(running.message).toContain("Video rendern");
    expect(jobStatus({ status: "completed", conclusion: "success" }).status).toBe("done");
    const failed = jobStatus({ status: "completed", conclusion: "failure", html_url: "https://github.com/x" });
    expect(failed.status).toBe("error");
    expect(failed.log).toBe("https://github.com/x");
  });
});
