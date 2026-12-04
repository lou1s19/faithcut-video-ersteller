import { describe, expect, it } from "vitest";
import { choosePsalms, platformDefaults, videoSeconds, withEditorial } from "../src/psalmen/selection.js";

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
