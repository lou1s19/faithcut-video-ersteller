import { beforeEach, describe, expect, it } from "vitest";
import { resetStockCache, route } from "../api/_lib/router.mjs";
import { sessionValue } from "../api/_lib/auth.mjs";

const PASSWORD = "geheim";
const cookie = `psalmen_auth=${sessionValue(PASSWORD)}`;
const id = "a".repeat(24);

function fakeGitHub() {
  const state = { catalog: [{ id, filename: "PSA_001.mp3", duration: 70, title: "Psalm 1", translation: "HFA", collection: "Psalmen", themes: [], approved: false, verses: [] }], uploads: [], dispatches: [], assets: { "psalmen-audio": [{ id: 1, name: `${id}.mp3` }], "psalmen-media": [], "psalmen-exports": [] }, json: {}, deleted: [] };
  return {
    state,
    readCatalog: async () => structuredClone(state.catalog),
    writeCatalog: async (rows) => (state.catalog = rows),
    assets: async (tag) => state.assets[tag],
    existingAssets: async (tag) => state.assets[tag] || [],
    cachedAssets: async (tag) => state.assets[tag] || [],
    readLibrary: async () => structuredClone(state.json["psalmen-media/library.json"] ?? []),
    writeLibrary: async (list) => (state.json["psalmen-media/library.json"] = list),
    readJsonAsset: async (tag, name) => structuredClone(state.json[`${tag}/${name}`] ?? null),
    deleteAsset: async (assetId) => {
      state.deleted.push(assetId);
      for (const tag of Object.keys(state.assets)) state.assets[tag] = state.assets[tag].filter((a) => a.id !== assetId);
    },
    upload: async (tag, name, data) => state.uploads.push({ tag, name, size: data.length }),
    downloadUrl: async (assetId) => `https://signed.example/${assetId}`,
    dispatch: async (workflow, inputs) => state.dispatches.push({ workflow, inputs }),
    findRun: async () => ({ id: 9, status: "completed", conclusion: "success" }),
    runJobs: async () => [],
  };
}

let gh;
const call = (method, path, { body, raw, query = {}, withCookie = true } = {}) =>
  route(
    { method, segments: path.split("/").filter(Boolean), query, cookie: withCookie ? cookie : undefined, json: async () => body, raw: async () => raw },
    { github: () => gh, password: PASSWORD },
  );

beforeEach(() => {
  gh = fakeGitHub();
  resetStockCache();
});

describe("auth", () => {
  it("blocks requests without a session", async () => {
    await expect(call("GET", "catalog", { withCookie: false })).rejects.toMatchObject({ status: 401 });
  });
  it("sets a cookie on the right password only", async () => {
    await expect(call("POST", "login", { body: { password: "falsch" }, withCookie: false })).rejects.toMatchObject({ status: 401 });
    const result = await call("POST", "login", { body: { password: PASSWORD }, withCookie: false });
    expect(result.cookie).toContain(sessionValue(PASSWORD));
    expect(result.cookie).toContain("HttpOnly");
  });
});

describe("catalog", () => {
  it("updates one recording and saves the catalog", async () => {
    const result = await call("PUT", `catalog/${id}`, { body: { title: "Psalm 1", themes: ["Trost"], approved: true, verses: [] } });
    expect(result.json.approved).toBe(true);
    expect(gh.state.catalog[0].themes).toEqual(["Trost"]);
  });
  it("returns 404 for unknown recordings", async () => {
    await expect(call("PUT", `catalog/${"b".repeat(24)}`, { body: { title: "x" } })).rejects.toMatchObject({ status: 404 });
  });
});

describe("uploads", () => {
  it("returns the existing row for a duplicate audio file", async () => {
    const sha = "0".repeat(64);
    const { recordingId } = await import("../api/_lib/core.mjs");
    gh.state.catalog[0].id = recordingId(sha, "HFA", "Psalmen");
    const result = await call("POST", "uploads", { body: { kind: "audio", filename: "PSA_001.mp3", size: 10, sha256: sha, translation: "HFA", collection: "Psalmen" } });
    expect(result.json.row.id).toBe(gh.state.catalog[0].id);
  });
  it("stores large files as parts and starts the merge workflow", async () => {
    const start = await call("POST", "uploads", { body: { kind: "audio", filename: "PSA_119.mp3", size: 9_000_000, sha256: "1".repeat(64), translation: "HFA", collection: "Psalmen" } });
    expect(start.json.parts).toBe(3);
    await call("PUT", `uploads/${start.json.name}/0`, { query: { parts: "3" }, raw: Buffer.alloc(10) });
    expect(gh.state.uploads[0].name).toBe(`${start.json.name}.part000`);
    const row = await call("POST", `uploads/${start.json.name}/finish`, { body: { parts: 3, filename: "PSA_119.mp3", duration: 900, translation: "HFA", collection: "Psalmen" } });
    expect(row.json.title).toBe("Psalm 119");
    expect(gh.state.dispatches[0].workflow).toBe("psalmen-merge.yml");
    expect(gh.state.catalog).toHaveLength(2);
  });
  it("stores small media files under their final name", async () => {
    const start = await call("POST", "uploads", { body: { kind: "media", filename: "Berg.JPG", size: 100 } });
    expect(start.json.name).toMatch(/^[a-f0-9]{32}\.jpg$/);
    await call("PUT", `uploads/${start.json.name}/0`, { query: { parts: "1" }, raw: Buffer.alloc(100) });
    expect(gh.state.uploads[0]).toMatchObject({ tag: "psalmen-media", name: start.json.name });
    const done = await call("POST", `uploads/${start.json.name}/finish`, { body: { parts: 1, filename: "Berg.JPG" } });
    expect(done.json).toEqual({ id: start.json.name, name: "Berg.JPG" });
    expect(gh.state.dispatches).toHaveLength(0);
  });
  it("rejects bad part numbers and file types", async () => {
    await expect(call("PUT", `uploads/${"e".repeat(32)}.jpg/2`, { query: { parts: "2" }, raw: Buffer.alloc(1) })).rejects.toMatchObject({ status: 400 });
    await expect(call("POST", "uploads", { body: { kind: "media", filename: "virus.exe", size: 1 } })).rejects.toMatchObject({ status: 400 });
  });
});

describe("render and downloads", () => {
  it("dispatches the render workflow with a validated request", async () => {
    const result = await call("POST", "render", { body: { clips: [{ id, start: 0, end: 70, label: "Psalm 1" }], mode: "still", format: "landscape", resolution: "1080" } });
    expect(result.json.id).toMatch(/^[a-f0-9]{32}$/);
    const { workflow, inputs } = gh.state.dispatches[0];
    expect(workflow).toBe("psalmen-render.yml");
    expect(JSON.parse(inputs.request).translations[id]).toBe("HFA");
  });
  it("rejects background plans with ids missing from the stock manifest", async () => {
    gh.state.json["psalmen-stock/stock.json"] = [{ id: "pb-photo-1" }];
    const body = (plan) => ({ body: { clips: [{ id, start: 0, end: 70, label: "Psalm 1" }], backgroundPlan: plan } });
    await expect(call("POST", "render", body(["pb-photo-2"]))).rejects.toMatchObject({
      status: 400,
      message: "Hintergrundbild nicht gefunden, bitte „Andere Bilder“ tippen.",
    });
    expect(gh.state.dispatches).toHaveLength(0);
    await call("POST", "render", body(["pb-photo-1"]));
    expect(JSON.parse(gh.state.dispatches[0].inputs.request).backgroundPlan).toEqual(["pb-photo-1"]);
  });
  it("reloads a cached stock manifest before rejecting a new id", async () => {
    gh.state.json["psalmen-stock/stock.json"] = [{ id: "pb-photo-1" }];
    await call("GET", "stock");
    gh.state.json["psalmen-stock/stock.json"] = [{ id: "pb-photo-1" }, { id: "pb-video-5" }];
    await call("POST", "render", { body: { clips: [{ id, start: 0, end: 70, label: "Psalm 1" }], backgroundPlan: ["pb-video-5"] } });
    expect(gh.state.dispatches).toHaveLength(1);
  });
  it("links finished jobs to the export download", async () => {
    const job = "f".repeat(32);
    const result = await call("GET", `jobs/${job}`);
    expect(result.json.url).toBe(`/api/psalmen/exports/${job}`);
  });
  it("reads the jobs of a running fan-out run and links the upload once it is in the release", async () => {
    const job = "e".repeat(32);
    const asked = [];
    gh.findRun = async () => ({ id: 7, status: "in_progress" });
    gh.runJobs = async (runId) => {
      asked.push(runId);
      return [{ name: "Planen", status: "completed", steps: [] }, { name: "Teil 0", status: "completed", steps: [] },
        { name: "Fertigstellen", status: "in_progress", steps: [{ name: "Video hochladen", status: "completed", conclusion: "success" }] }];
    };
    const result = await call("GET", `jobs/${job}`);
    expect(asked).toEqual([7]);
    expect(result.json).toMatchObject({ status: "done", url: `/api/psalmen/exports/${job}` });
  });
  it("redirects audio to a signed GitHub link", async () => {
    expect(await call("GET", `audio/${id}`)).toEqual({ status: 302, location: "https://signed.example/1" });
    await expect(call("GET", `audio/${"9".repeat(24)}`)).rejects.toMatchObject({ status: 404 });
  });
});

describe("media library", () => {
  const LIB = "psalmen-media/library.json";
  it("records finished uploads with their type and keeps the response shape", async () => {
    const name = "e".repeat(32) + ".mp3";
    const done = await call("POST", `uploads/${name}/finish`, { body: { parts: 1, filename: "Klavier.mp3" } });
    expect(done.json).toEqual({ id: name, name: "Klavier.mp3" });
    expect(gh.state.json[LIB]).toEqual([{ id: name, name: "Klavier.mp3", type: "audio", uploadedAt: expect.any(String) }]);
    await call("POST", `uploads/${name}/finish`, { body: { parts: 1, filename: "Klavier.mp3" } });
    expect(gh.state.json[LIB]).toHaveLength(1);
    await call("POST", `uploads/${"f".repeat(32)}.mov/finish`, { body: { parts: 1, filename: "See.mov" } });
    expect(gh.state.json[LIB][1].type).toBe("video");
  });
  it("lists newest first and returns [] without a library", async () => {
    expect((await call("GET", "library")).json).toEqual([]);
    gh.state.json[LIB] = [{ id: "a", uploadedAt: "2026-01-01T00:00:00.000Z" }, { id: "b", uploadedAt: "2026-02-01T00:00:00.000Z" }];
    expect((await call("GET", "library")).json.map((e) => e.id)).toEqual(["b", "a"]);
  });
  it("deletes the entry and its files", async () => {
    const name = "c".repeat(32) + ".mp3";
    gh.state.json[LIB] = [{ id: name, name: "x.mp3", type: "audio", uploadedAt: "2026-01-01" }];
    gh.state.assets["psalmen-media"] = [{ id: 5, name }, { id: 6, name: `${name}.part000` }, { id: 7, name: "d".repeat(32) + ".mp3" }];
    expect((await call("DELETE", `library/${name}`)).json).toEqual({ ok: true });
    expect(gh.state.json[LIB]).toEqual([]);
    expect(gh.state.deleted).toEqual([5, 6]);
    await expect(call("DELETE", `library/${name}`)).rejects.toMatchObject({ status: 404 });
    await expect(call("DELETE", "library/library.json")).rejects.toMatchObject({ status: 404 });
  });
});

describe("stock library", () => {
  it("returns [] when the release or manifest is missing", async () => {
    expect((await call("GET", "stock")).json).toEqual([]);
  });
  it("caches the manifest for five minutes", async () => {
    gh.state.json["psalmen-stock/stock.json"] = [{ id: "pb-photo-1" }];
    expect((await call("GET", "stock")).json).toEqual([{ id: "pb-photo-1" }]);
    gh.state.json["psalmen-stock/stock.json"] = [];
    expect((await call("GET", "stock")).json).toEqual([{ id: "pb-photo-1" }]);
  });
  it("falls back to a fresh asset list when the cached one misses a file", async () => {
    gh.cachedAssets = async () => [];
    gh.state.assets["psalmen-stock"] = [{ id: 13, name: "pb-photo-7.jpg" }];
    expect((await call("GET", "stock/pb-photo-7.jpg")).location).toBe("https://signed.example/13");
  });
  it("redirects valid stock files only", async () => {
    gh.state.assets["psalmen-stock"] = [{ id: 11, name: "pb-video-42.mp4" }, { id: 12, name: "pb-video-42-thumb.jpg" }];
    expect(await call("GET", "stock/pb-video-42-thumb.jpg")).toEqual({ status: 302, location: "https://signed.example/12", cacheControl: "private, max-age=300" });
    await expect(call("GET", "stock/pb-photo-9.jpg")).rejects.toMatchObject({ status: 404 });
    await expect(call("GET", "stock/stock.json")).rejects.toMatchObject({ status: 404 });
    await expect(call("GET", "stock", { withCookie: false })).rejects.toMatchObject({ status: 401 });
  });
});

describe("DELETE /audio/<id>", () => {
  it("removes the catalog row and all files of the recording", async () => {
    gh.state.assets["psalmen-audio"].push({ id: 2, name: `${id}.mp3.part000` }, { id: 3, name: `${"b".repeat(24)}.mp3` });
    const response = await call("DELETE", `audio/${id}`);
    expect(response.status).toBe(200);
    expect(gh.state.catalog.some((row) => row.id === id)).toBe(false);
    expect(gh.state.deleted.sort()).toEqual([1, 2]);
  });
  it("rejects unknown and malformed ids", async () => {
    await expect(call("DELETE", `audio/${"c".repeat(24)}`)).rejects.toMatchObject({ status: 404 });
    await expect(call("DELETE", "audio/..%2Fx")).rejects.toMatchObject({ status: 404 });
    expect(gh.state.catalog).toHaveLength(1);
  });
  it("needs a login", async () => {
    await expect(call("DELETE", `audio/${id}`, { withCookie: false })).rejects.toMatchObject({ status: 401 });
  });
});

