import { describe, expect, it } from "vitest";
import {
  assetNames,
  clipLength,
  contentHash,
  emptyManifest,
  hasExtension,
  isUsableClip,
  mergeManifest,
  parseArgs,
  pendingAssets,
  pixFmtHasAlpha,
  signatureOf,
} from "../scripts/tiktok-assets.mjs";

describe("contentHash", () => {
  it("returns the first 12 hex chars of the sha1", () => {
    expect(contentHash(Buffer.from("abc"))).toBe("a9993e364706");
  });
});

describe("assetNames", () => {
  it("builds video names with mp4 and a separate jpg thumb", () => {
    expect(assetNames("tv", "0123456789ab")).toEqual({
      id: "tv-0123456789ab",
      file: "tv-0123456789ab.mp4",
      thumb: "tv-0123456789ab-thumb.jpg",
    });
  });

  it("keeps jesus file and thumb apart", () => {
    const names = assetNames("tj", "ffffffffffff");
    expect(names.file).toBe("tj-ffffffffffff.jpg");
    expect(names.thumb).toBe("tj-ffffffffffff-thumb.jpg");
  });

  it("gives figures a png and no thumb", () => {
    expect(assetNames("tp", "aaaaaaaaaaaa")).toEqual({ id: "tp-aaaaaaaaaaaa", file: "tp-aaaaaaaaaaaa.png", thumb: null });
  });
});

describe("clip filter", () => {
  it("drops clips shorter than 3 s and broken durations", () => {
    expect(isUsableClip(2.99)).toBe(false);
    expect(isUsableClip(3)).toBe(true);
    expect(isUsableClip(Number.NaN)).toBe(false);
  });

  it("caps clips at 20 s", () => {
    expect(clipLength(31.5)).toBe(20);
    expect(clipLength(7.2)).toBe(7.2);
  });
});

describe("hasExtension", () => {
  it("matches case-insensitively and ignores hidden files", () => {
    expect(hasExtension("001.MOV", [".mov"])).toBe(true);
    expect(hasExtension("005.mov", [".jpg"])).toBe(false);
    expect(hasExtension("._001.jpg", [".jpg"])).toBe(false);
  });
});

describe("signatureOf", () => {
  it("treats tiny brightness noise as the same picture", () => {
    const a = Array.from({ length: 256 }, (_, i) => (i * 7) % 256 & ~7);
    const b = a.map((v) => v + 3);
    expect(signatureOf(a)).toBe(signatureOf(b));
  });

  it("separates different pictures", () => {
    const a = Array.from({ length: 256 }, () => 0);
    const b = Array.from({ length: 256 }, () => 200);
    expect(signatureOf(a)).not.toBe(signatureOf(b));
  });
});

describe("pixFmtHasAlpha", () => {
  it("detects alpha formats only", () => {
    expect(pixFmtHasAlpha("rgba")).toBe(true);
    expect(pixFmtHasAlpha("ya8")).toBe(true);
    expect(pixFmtHasAlpha("yuvj420p")).toBe(false);
    expect(pixFmtHasAlpha("rgb24")).toBe(false);
  });
});

describe("mergeManifest", () => {
  it("keeps existing entries, overrides by id and stamps the date", () => {
    const existing = {
      ...emptyManifest(),
      videos: [{ id: "tv-1", file: "tv-1.mp4", duration: 5 }],
      figures: [{ id: "tp-1", file: "tp-1.png" }],
    };
    const merged = mergeManifest(existing, { videos: [{ id: "tv-1", duration: 6 }, { id: "tv-2", file: "tv-2.mp4" }] }, "T");
    expect(merged.updated).toBe("T");
    expect(merged.version).toBe(1);
    expect(merged.videos).toEqual([{ id: "tv-1", file: "tv-1.mp4", duration: 6 }, { id: "tv-2", file: "tv-2.mp4" }]);
    expect(merged.figures).toHaveLength(1);
    expect(merged.jesus).toEqual([]);
  });

  it("ignores a manifest of an unknown version and entries without id", () => {
    const merged = mergeManifest({ version: 2, videos: [{ id: "old" }] }, { jesus: [{ file: "x" }] }, "T");
    expect(merged.videos).toEqual([]);
    expect(merged.jesus).toEqual([]);
  });
});

describe("pendingAssets", () => {
  it("lists only files missing from the release", () => {
    const entry = assetNames("tv", "abcabcabcabc");
    expect(pendingAssets(entry, new Set([entry.file]))).toEqual([entry.thumb]);
    expect(pendingAssets(assetNames("tp", "a"), new Set())).toEqual(["tp-a.png"]);
  });
});

describe("parseArgs", () => {
  it("reads the source folder and dry-run flag", () => {
    expect(parseArgs(["--dry-run", "/x y"])).toEqual({ source: "/x y", dryRun: true });
    expect(parseArgs([])).toEqual({ source: undefined, dryRun: false });
  });
});
