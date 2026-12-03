import { describe, expect, it } from "vitest";
import {
  THEME_QUERIES,
  mergeManifest,
  parseArgs,
  photoEntry,
  pickVideoFile,
  selectForTheme,
  showsPeople,
  videoEntry,
  videoThumbnail,
} from "../scripts/stock-sync.mjs";
import { THEMES } from "../src/psalmen/selection.js";

const photo = {
  id: 7,
  tags: "lake, fog, sunrise",
  imageWidth: 4000,
  imageHeight: 2000,
  largeImageURL: "https://pixabay.com/get/large.jpg",
  webformatURL: "https://pixabay.com/get/web_640.jpg",
  pageURL: "https://pixabay.com/photos/lake-7/",
  user: "anna",
  user_id: 99,
};
const file = (width, height, url = `https://cdn/${width}.mp4`) => ({ url, width, height, thumbnail: `https://cdn/${width}.jpg` });
const video = {
  id: 5,
  tags: "sea, waves",
  duration: 20,
  pageURL: "https://pixabay.com/videos/sea-5/",
  user: "ben",
  user_id: 3,
  videos: { large: file(3840, 2160), medium: file(1920, 1080), small: file(1280, 720) },
};

describe("themes", () => {
  it("has five search terms for every studio theme", () => {
    expect(Object.keys(THEME_QUERIES)).toEqual(THEMES);
    for (const queries of Object.values(THEME_QUERIES)) expect(queries).toHaveLength(5);
  });
});

describe("filtering", () => {
  it("detects people words in tags as whole words only", () => {
    expect(showsPeople("beach, woman, sunset")).toBe(true);
    expect(showsPeople("Man, sea")).toBe(true);
    expect(showsPeople("mountain, romance, humanity")).toBe(false);
    expect(showsPeople(undefined)).toBe(false);
  });
  it("builds photo entries with credit and scaled size", () => {
    expect(photoEntry(photo)).toMatchObject({
      id: "pb-photo-7",
      type: "photo",
      file: "pb-photo-7.jpg",
      thumb: "pb-photo-7-thumb.jpg",
      width: 1280,
      height: 640,
      author: "anna",
      authorUrl: "https://pixabay.com/users/anna-99/",
      sourceUrl: "https://pixabay.com/photos/lake-7/",
      license: "Pixabay Content License",
      download: photo.largeImageURL,
    });
    expect(photoEntry({ ...photo, fullHDURL: "https://pixabay.com/get/hd.jpg" })).toMatchObject({ width: 1920, height: 960, download: "https://pixabay.com/get/hd.jpg" });
  });
  it("drops photos with people, portrait orientation or missing urls", () => {
    expect(photoEntry({ ...photo, tags: "girl, lake" })).toBeNull();
    expect(photoEntry({ ...photo, imageWidth: 1000, imageHeight: 2000 })).toBeNull();
    expect(photoEntry({ ...photo, largeImageURL: "" })).toBeNull();
  });
});

describe("videos", () => {
  it("prefers the 1920x1080 file and skips 4K", () => {
    expect(pickVideoFile(video.videos).width).toBe(1920);
    expect(pickVideoFile({ large: file(3840, 2160), medium: file(1280, 720) }).width).toBe(1280);
    expect(pickVideoFile({ medium: file(1080, 1920), small: file(640, 360) })).toBeNull();
    expect(pickVideoFile({ large: { url: "", width: 0, height: 0 }, medium: file(1920, 1080) }).width).toBe(1920);
  });
  it("uses a size thumbnail or falls back to the picture id", () => {
    expect(videoThumbnail(video)).toBe("https://cdn/1920.jpg");
    expect(videoThumbnail({ picture_id: "123", videos: {} })).toBe("https://i.vimeocdn.com/video/123_640x360.jpg");
    expect(videoThumbnail({ videos: {} })).toBeNull();
  });
  it("keeps only 10 to 60 second clips without people", () => {
    expect(videoEntry(video)).toMatchObject({ id: "pb-video-5", file: "pb-video-5.mp4", duration: 20, width: 1920, height: 1080, download: "https://cdn/1920.mp4" });
    expect(videoEntry({ ...video, duration: 9 })).toBeNull();
    expect(videoEntry({ ...video, duration: 61 })).toBeNull();
    expect(videoEntry({ ...video, tags: "people, beach" })).toBeNull();
  });
});

describe("selection and manifest", () => {
  const a = photoEntry(photo);
  const b = photoEntry({ ...photo, id: 8 });
  const c = photoEntry({ ...photo, id: 9 });
  it("fills a theme up to the limit and shares assets across themes", () => {
    const selected = new Map();
    expect(selectForTheme([a, null, a, b], selected, "Ruhe", "photo", 3)).toBe(false);
    expect(selected.get("pb-photo-7").themes).toEqual(["Ruhe"]);
    expect(selectForTheme([a, b, c], selected, "Trost", "photo", 2)).toBe(true);
    expect(selected.get("pb-photo-7").themes).toEqual(["Ruhe", "Trost"]);
    expect(selected.has("pb-photo-9")).toBe(false);
    expect(selectForTheme([c], selected, "Ruhe", "video", 1)).toBe(false);
  });
  it("merges themes, strips download urls and keeps order", () => {
    const merged = mergeManifest([{ ...publicOf(a), themes: ["Ruhe"] }], [{ ...a, themes: ["Trost"] }, { ...b, themes: ["Lob"] }]);
    expect(merged.map((e) => e.id)).toEqual(["pb-photo-7", "pb-photo-8"]);
    expect(merged[0].themes).toEqual(["Ruhe", "Trost"]);
    expect(merged[0]).not.toHaveProperty("download");
    expect(merged[1]).not.toHaveProperty("thumbDownload");
    expect(mergeManifest(null, [])).toEqual([]);
  });
  it("reads the dry-run flag", () => {
    expect(parseArgs(["--dry-run"]).dryRun).toBe(true);
    expect(parseArgs([]).dryRun).toBe(false);
  });
});

function publicOf({ download, thumbDownload, ...rest }) {
  return rest;
}
