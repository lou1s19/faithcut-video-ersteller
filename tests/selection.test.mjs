import { describe, expect, it } from "vitest";
import { choosePsalms, withEditorial } from "../src/psalmen/selection.js";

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
});
