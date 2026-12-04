import { describe, expect, it } from "vitest";
import { pinterestSearches, pinterestUrl, thumbnailHeadline, thumbnailPrompt } from "../src/psalmen/prompts.js";
import { THEMES } from "../src/psalmen/selection.js";

describe("thumbnail prompt", () => {
  it("uses a landscape YouTube thumbnail with headline and duration", () => {
    const prompt = thumbnailPrompt({ platform: "youtube", theme: "Ruhe", minutes: 30, psalms: ["Psalm 23", "Psalm 131"] });
    expect(prompt).toContain("16:9");
    expect(prompt).toContain("1280x720");
    expect(prompt).toContain('"Psalmen für Ruhe"');
    expect(prompt).toContain('"30 Min"');
    expect(prompt).toContain("Psalm 23, Psalm 131");
    expect(prompt).not.toContain("1080x1920");
  });
  it("uses a portrait TikTok cover with the headline in the upper third", () => {
    const prompt = thumbnailPrompt({ platform: "tiktok", theme: "Schlaf", minutes: 3, psalms: [] });
    expect(prompt).toContain("9:16");
    expect(prompt).toContain("1080x1920");
    expect(prompt).toMatch(/upper third[^.]*headline/i);
    expect(prompt).toContain('"Psalmen zum Einschlafen"');
    expect(prompt).toContain('"3 Min"');
    expect(prompt).not.toContain("1280x720");
    expect(prompt).not.toContain("The video contains");
  });
  it("adapts the mood to the theme", () => {
    expect(thumbnailPrompt({ platform: "youtube", theme: "Schlaf", minutes: 60 })).toMatch(/moonlit night/);
    expect(thumbnailPrompt({ platform: "youtube", theme: "Angst", minutes: 20 })).toMatch(/stormy sea[^.]*calm[^.]*light/);
    expect(thumbnailPrompt({ platform: "youtube", theme: "Dank", minutes: 20 })).toMatch(/golden sunrise/);
    expect(thumbnailPrompt({ platform: "youtube", theme: "Lob", minutes: 20 })).toMatch(/golden sunrise/);
  });
  it("forbids extra text, watermarks, logos and real likenesses", () => {
    const prompt = thumbnailPrompt({ platform: "youtube", theme: "Trost", minutes: 10 });
    expect(prompt).toMatch(/No other text/);
    expect(prompt).toMatch(/no watermark/);
    expect(prompt).toMatch(/no logos/);
    expect(prompt).toMatch(/must not look like any specific real person/);
  });
  it("has a headline and non-empty prompt for every theme", () => {
    for (const theme of THEMES) {
      expect(thumbnailHeadline(theme)).toMatch(/^Psalmen /);
      const prompt = thumbnailPrompt({ platform: "tiktok", theme, minutes: 1, psalms: ["Psalm 1", ""] });
      expect(prompt.split("\n\n").every((part) => part.trim().length > 0)).toBe(true);
      expect(prompt).toContain(`"${thumbnailHeadline(theme)}"`);
    }
  });
  it("falls back to the calm look for unknown themes", () => {
    expect(thumbnailPrompt({ platform: "youtube", theme: "Unbekannt", minutes: 10 })).toContain('"Psalmen für Ruhe"');
  });
});

describe("Pinterest searches", () => {
  it("returns three to five non-empty phrases for every theme and platform", () => {
    for (const theme of THEMES) for (const platform of ["youtube", "tiktok"]) {
      const searches = pinterestSearches({ theme, platform });
      expect(searches.length).toBeGreaterThanOrEqual(3);
      expect(searches.length).toBeLessThanOrEqual(5);
      expect(new Set(searches).size).toBe(searches.length);
      expect(searches.every((query) => query.trim().length > 3)).toBe(true);
    }
  });
  it("asks for vertical wallpapers on TikTok and wide 4k images on YouTube", () => {
    const portrait = pinterestSearches({ theme: "Angst", platform: "tiktok" });
    expect(portrait.every((query) => /(wallpaper|vertical)$/.test(query))).toBe(true);
    expect(portrait.some((query) => query.includes("4k landscape"))).toBe(false);
    const landscape = pinterestSearches({ theme: "Angst", platform: "youtube" });
    expect(landscape.every((query) => query.endsWith("4k landscape"))).toBe(true);
    expect(landscape[0]).toMatch(/jesus calming storm/);
  });
  it("builds an encoded Pinterest search link", () => {
    expect(pinterestUrl("psalm 23 calm & still")).toBe("https://www.pinterest.com/search/pins/?q=psalm%2023%20calm%20%26%20still");
  });
});
