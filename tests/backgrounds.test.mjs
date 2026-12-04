import { describe, expect, it } from "vitest";
import { creditText, planBackgrounds, stockCredits } from "../src/psalmen/selection.js";

const clips = (n) => Array.from({ length: n }, (_, i) => ({ key: String(i), id: String(i) }));
const item = (id, type, themes, extra = {}) => ({
  id, type, themes, author: "Autor " + id, sourceUrl: "https://pixabay.com/" + id, ...extra,
});
const seeded = (seed = 1) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

describe("planBackgrounds", () => {
  const stock = [
    item("trost-a", "photo", ["Trost"]),
    item("trost-b", "video", ["Trost"]),
    item("ruhe-a", "photo", ["Ruhe"]),
    item("hoffnung-a", "video", ["Hoffnung"]),
    item("lob-a", "photo", ["Lob"]),
  ];

  it("returns an empty plan without stock or clips", () => {
    expect(planBackgrounds(clips(3), [], "Ruhe")).toEqual([]);
    expect(planBackgrounds(clips(3), undefined, "Ruhe")).toEqual([]);
    expect(planBackgrounds([], stock, "Ruhe")).toEqual([]);
  });

  it("plans one item per clip", () => {
    for (const n of [1, 4, 5, 12]) expect(planBackgrounds(clips(n), stock, "Trost", seeded(n))).toHaveLength(n);
  });

  it("prefers items tagged with the theme", () => {
    const plan = planBackgrounds(clips(2), stock, "Trost", seeded(3));
    expect([...plan].sort()).toEqual(["trost-a", "trost-b"]);
  });

  it("falls back to Ruhe and Hoffnung before anything else", () => {
    const plan = planBackgrounds(clips(4), stock, "Trost", seeded(5));
    expect([...plan.slice(2)].sort()).toEqual(["hoffnung-a", "ruhe-a"]);
    expect(plan).not.toContain("lob-a");
  });

  it("uses any item when nothing matches", () => {
    expect(planBackgrounds(clips(1), [item("lob-a", "photo", ["Lob"])], "Schlaf")).toEqual(["lob-a"]);
  });

  it("does not repeat until every item was used", () => {
    const plan = planBackgrounds(clips(12), stock, "Trost", seeded(7));
    expect(new Set(plan.slice(0, 5)).size).toBe(5);
    expect(new Set(plan.slice(5, 10)).size).toBe(5);
    plan.slice(1).forEach((id, i) => expect(id).not.toBe(plan[i]));
  });

  it("alternates photos and videos inside a theme", () => {
    const mixed = [
      item("p1", "photo", ["Ruhe"]), item("p2", "photo", ["Ruhe"]),
      item("v1", "video", ["Ruhe"]), item("v2", "video", ["Ruhe"]),
    ];
    const types = planBackgrounds(clips(4), mixed, "Ruhe", seeded(9)).map((id) => id[0]);
    types.slice(1).forEach((type, i) => expect(type).not.toBe(types[i]));
  });
});

describe("credits", () => {
  const stock = [
    item("pb-photo-1", "photo", ["Ruhe"], { author: "Anna", sourceUrl: "https://pixabay.com/photos/1", authorUrl: "https://pixabay.com/users/anna" }),
    item("pb-video-2", "video", ["Ruhe"], { author: "Ben", sourceUrl: "https://pixabay.com/videos/2" }),
  ];

  it("builds one line per used item without duplicates", () => {
    expect(creditText(["pb-photo-1", "pb-video-2", "pb-photo-1"], stock)).toBe(
      "Foto: Anna (Pixabay) https://pixabay.com/photos/1\nVideo: Ben (Pixabay) https://pixabay.com/videos/2",
    );
  });

  it("ignores unknown ids and handles empty input", () => {
    expect(creditText(["missing"], stock)).toBe("");
    expect(creditText([], [])).toBe("");
    expect(stockCredits(null, null)).toEqual([]);
  });

  it("keeps the author link for the credit list", () => {
    expect(stockCredits(["pb-photo-1"], stock)[0]).toMatchObject({ kind: "Foto", author: "Anna", authorUrl: "https://pixabay.com/users/anna" });
  });
});

import { sameTrack } from "../src/psalmen/selection.js";
describe("sameTrack", () => {
  const tracks = [{ id: "a.m4a", name: "Jacob 1 hour.m4a" }];
  it("finds an already uploaded file by name, ignoring case and spaces", () => {
    expect(sameTrack(tracks, " jacob 1 hour.m4a")).toBe(tracks[0]);
  });
  it("returns null for a new file", () => {
    expect(sameTrack(tracks, "regen.mp3")).toBeNull();
    expect(sameTrack([], undefined)).toBeNull();
  });
});
