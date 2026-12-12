import { describe, expect, it } from "vitest";
import { tiktokDescription } from "../src/psalmen/prompts.js";
import passages from "../src/psalmen/passagen.json";
import { HOOK_SUGGESTIONS, STYLES, choosePassages, passageKey, THEMES, choosePsalms, imageItems, effectiveStyle, platformDefaults, videoSeconds, withEditorial } from "../src/psalmen/selection.js";

const row = (n, duration = 120) => ({
  id: String(n), filename: `PSA_${String(n).padStart(3, "0")}.mp3`,
  translation: "HFA", collection: "Psalmen", title: `Psalm ${n}`,
  duration, approved: false, themes: [],
});

describe("mobile Psalm selection", () => {
  it("applies editorial themes and excludes a violent Psalm", () => {
    expect(withEditorial(row(23)).themes).toContain("Ruhe");
    expect(withEditorial(row(137)).approved).toBe(false);
    const clips = choosePsalms([row(23), row(137), row(131)], "Ruhe", 10, () => 0.2);
    expect(clips.map((clip) => clip.id)).toEqual(expect.arrayContaining(["23", "131"]));
    expect(clips.some((clip) => clip.id === "137")).toBe(false);
  });
  it("uses exact themes and never cuts a recording", () => {
    const clips = choosePsalms([row(23), row(91), row(131)], "Schlaf", 5, () => 0.5);
    expect(clips.every((clip) => clip.start === 0 && clip.end === 120)).toBe(true);
    expect(clips.length).toBe(2);
  });
  it("keeps manually edited catalog metadata", () => {
    const edited = { ...row(23), approved: false, themes: ["Lob"] };
    expect(withEditorial(edited)).toEqual(edited);
  });
  it("counts intro, outro and pauses in the video length", () => {
    expect(videoSeconds([])).toBe(0);
    expect(videoSeconds([{ start: 0, end: 120 }])).toBe(133);
    expect(videoSeconds([{ start: 0, end: 120 }, { start: 10, end: 70 }])).toBe(196);
  });
  it("keeps the whole video within the chosen length", () => {
    const rows = Array.from({ length: 30 }, (_, i) => row(i + 1, 60));
    const clips = choosePsalms(rows.map((r) => ({ ...r, approved: true, themes: ["Ruhe"] })), "Ruhe", 10, () => 0.3);
    expect(clips.length).toBe(9);
    expect(videoSeconds(clips)).toBeLessThanOrEqual(630);
  });
});

describe("recently used Psalms", () => {
  const ruhe = (n, duration) => ({ ...row(n, duration), approved: true, themes: ["Ruhe"] });
  it("stay out while the rest still fills the length", () => {
    const rows = [ruhe(1, 45), ruhe(2, 46), ruhe(3, 44)];
    for (let i = 0; i < 20; i++)
      expect(choosePsalms(rows, "Ruhe", 1, Math.random, "ruhig", ["1", "3"]).map((clip) => clip.id)).toEqual(["2"]);
  });
  it("come back oldest first when nothing else fits", () => {
    const rows = [ruhe(1, 45), ruhe(2, 46), ruhe(3, 300)];
    for (let i = 0; i < 20; i++)
      expect(choosePsalms(rows, "Ruhe", 1, Math.random, "ruhig", ["1", "2"]).map((clip) => clip.id)).toEqual(["2"]);
    expect(choosePsalms([ruhe(1, 45)], "Ruhe", 1, Math.random, "ruhig", ["1"]).map((clip) => clip.id)).toEqual(["1"]);
  });
});

describe("hand-picked passages for Jesus and Natur", () => {
  const rows = [...new Set(passages.map((item) => item.psalm))].map((n) => ({ ...row(n, 400), id: `id${n}` }));
  it("every passage is a sane cut with themes and a short caption", () => {
    for (const item of passages) {
      expect(item.end - item.start).toBeGreaterThan(8);
      expect(item.end - item.start).toBeLessThan(70);
      expect(item.themes.length && item.themes.every((name) => THEMES.includes(name))).toBe(true);
      expect(item.caption.split(" ").length).toBeLessThanOrEqual(7);
      expect(/[–—]/.test(item.caption)).toBe(false);
    }
    expect(new Set(passages.map(passageKey)).size).toBe(passages.length);
    for (const theme of THEMES) expect(passages.some((item) => item.themes.includes(theme))).toBe(true);
  });
  it("fills the length with passages of the theme, one per Psalm", () => {
    for (const minutes of [1, 2, 3, 5]) {
      const clips = choosePassages(rows, "Ruhe", minutes);
      const seconds = videoSeconds(clips, "natur");
      expect(seconds).toBeLessThanOrEqual(minutes * 60 + 30);
      expect(seconds).toBeGreaterThan(minutes * 60 - 25);
      expect(new Set(clips.map((clip) => clip.label)).size).toBe(clips.length);
      expect(clips.every((clip) => clip.id.startsWith("id") && clip.start < clip.end && clip.caption && clip.passage)).toBe(true);
    }
    const one = choosePassages(rows, "Schlaf", 1);
    const fitting = new Set(passages.filter((item) => item.themes.includes("Schlaf") || item.themes.includes("Ruhe")).map(passageKey));
    expect(one.every((clip) => fitting.has(clip.passage))).toBe(true);
  });
  it("skips what was used lately and Psalms without a recording", () => {
    const first = choosePassages(rows, "Trost", 1);
    for (let i = 0; i < 10; i++) {
      const next = choosePassages(rows, "Trost", 1, Math.random, first.map((clip) => clip.passage));
      expect(next.some((clip) => first.some((used) => used.passage === clip.passage))).toBe(false);
    }
    const only23 = choosePassages([{ ...row(23, 400), id: "x" }], "Ruhe", 1);
    expect(only23.map((clip) => clip.label)).toEqual(["Psalm 23"]);
    expect(() => choosePassages([], "Ruhe", 1)).toThrow(/Abschnitte/);
  });
  it("writes a TikTok description with caption, hashtags and #fyp", () => {
    const clips = choosePassages(rows, "Hoffnung", 2);
    const [caption, tags] = tiktokDescription({ theme: "Hoffnung", clips }).split("\n");
    expect(caption).toBe(clips[0].caption);
    const list = tags.split(" ");
    expect(list[0]).toBe("#hoffnung");
    expect(list.at(-1)).toBe("#fyp");
    expect(list.length).toBe(4);
    expect(new Set(list).size).toBe(4);
    expect(tiktokDescription({ theme: "Hoffnung", clips })).toBe(tiktokDescription({ theme: "Hoffnung", clips }));
    expect(tiktokDescription({ theme: "Ruhe", clips: [{ id: "a" }] })).toMatch(/^Komm bei Gott zur Ruhe 🕊️\n#ruhe .* #fyp$/);
  });
});

describe("platform defaults", () => {
  it("uses landscape and long lengths for YouTube", () => {
    expect(platformDefaults("youtube")).toMatchObject({ format: "landscape", lengths: [10, 20, 30, 40, 60], minutes: 30 });
  });
  it("uses portrait and short lengths for TikTok", () => {
    const tiktok = platformDefaults("tiktok");
    expect(tiktok).toMatchObject({ format: "portrait", lengths: [1, 2, 3, 5] });
    expect(tiktok.lengths).toContain(tiktok.minutes);
  });
  it("falls back to YouTube for unknown platforms", () => {
    expect(platformDefaults("vimeo")).toBe(platformDefaults("youtube"));
  });
});

describe("short TikTok lengths", () => {
  const ruhe = (n, duration) => ({ ...row(n, duration), approved: true, themes: ["Ruhe"] });
  it("fits one short Psalm into a one minute video", () => {
    const clips = choosePsalms([ruhe(1, 45), ruhe(2, 200), ruhe(3, 300)], "Ruhe", 1, () => 0.4);
    expect(clips.map((clip) => clip.id)).toEqual(["1"]);
    expect(videoSeconds(clips)).toBe(58);
  });
  it("counts intro, outro and pauses for short targets", () => {
    const rows = Array.from({ length: 10 }, (_, i) => ruhe(i + 1, 40));
    const clips = choosePsalms(rows, "Ruhe", 3, () => 0.7);
    expect(videoSeconds(clips)).toBeLessThanOrEqual(210);
    expect(clips.length).toBe(4);
  });
  it("keeps a one minute video close to one minute", () => {
    expect(choosePsalms([ruhe(1, 45), ruhe(2, 70)], "Ruhe", 1, () => 0.4).map((clip) => clip.id)).toEqual(["1"]);
    expect(() => choosePsalms([ruhe(2, 70)], "Ruhe", 1, () => 0.4)).toThrow(/längere Dauer/);
  });
  it("explains that a longer length is needed when no Psalm fits", () => {
    expect(() => choosePsalms([ruhe(1, 200), ruhe(2, 300)], "Ruhe", 1, () => 0.5)).toThrow(/längere Dauer/);
  });
});

describe("TikTok styles", () => {
  it("only TikTok offers styles; unknown values fall back to Ruhig", () => {
    expect(effectiveStyle("tiktok", "jesus")).toBe("jesus");
    expect(effectiveStyle("youtube", "natur")).toBe("ruhig");
    expect(effectiveStyle("tiktok", "disco")).toBe("ruhig");
    expect(effectiveStyle("tiktok", "toString")).toBe("ruhig");
    expect(Object.keys(STYLES)).toEqual(["ruhig", "jesus", "natur"]);
  });
  it("counts the short pauses of the word-by-word styles", () => {
    const clips = [{ start: 0, end: 30 }, { start: 5, end: 25 }];
    expect(videoSeconds(clips, "jesus")).toBeCloseTo(50 + 1 + 0.8);
    expect(videoSeconds(clips, "natur")).toBeCloseTo(52.8);
    expect(videoSeconds(clips, "ruhig")).toBe(50 + 5 + 3 + 8);
    expect(videoSeconds([], "jesus")).toBe(0);
  });
  it("fits more reading into a short TikTok without intro and outro", () => {
    const ruhe = (n, duration) => ({ id: String(n), filename: `X${n}.mp3`, translation: "HFA", collection: "Psalmen",
      title: `Psalm ${n}`, duration, approved: true, themes: ["Ruhe"] });
    const rows = [ruhe(1, 35), ruhe(2, 20)];
    expect(choosePsalms(rows, "Ruhe", 1, () => 0.4).length).toBe(1);
    expect(choosePsalms(rows, "Ruhe", 1, () => 0.4, "natur").length).toBe(2);
  });
  it("describes every style in one line without dashes", () => {
    expect(STYLES.jesus.hint).toMatch(/CapCut/);
    expect(Object.values(STYLES).every((item) => item.hint && !/[–—]/.test(item.hint))).toBe(true);
  });
});

describe("natur intro and hook", () => {
  it("adds one second of lead for natur only", () => {
    const clips = [{ start: 0, end: 30 }];
    expect(videoSeconds(clips, "natur")).toBeCloseTo(31.8);
    expect(videoSeconds(clips, "jesus")).toBeCloseTo(30.8);
    expect(videoSeconds([], "natur")).toBe(0);
  });
  it("lists only uploaded pictures as intro candidates", () => {
    const id = (ext) => "a".repeat(32) + ext;
    const items = [
      { id: id(".jpg"), type: "image" }, { id: id(".png"), type: "image" }, { id: id(".mp3"), type: "audio" },
      { id: id(".mp4"), type: "video" }, { id: id(".gif"), type: "image" }, null,
    ];
    expect(imageItems(items).map((item) => item.id)).toEqual([id(".jpg"), id(".png")]);
    expect(imageItems(undefined)).toEqual([]);
  });
  it("offers three hook suggestions within the 80 character limit", () => {
    expect(HOOK_SUGGESTIONS).toHaveLength(3);
    expect(HOOK_SUGGESTIONS.every((text) => text.length <= 80 && !/[–—]/.test(text))).toBe(true);
  });
});
