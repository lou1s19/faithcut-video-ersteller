import { beforeEach, describe, expect, it } from "vitest";
import { route } from "../api/_lib/router.mjs";
import { sessionValue } from "../api/_lib/auth.mjs";

const PASSWORD = "geheim";
const cookie = `psalmen_auth=${sessionValue(PASSWORD)}`;
const id = "a".repeat(24);

function fakeGitHub() {
  const state = { catalog: [{ id, filename: "PSA_001.mp3", duration: 70, title: "Psalm 1", translation: "HFA", collection: "Psalmen", themes: [], approved: false, verses: [] }], uploads: [], dispatches: [], assets: { "psalmen-audio": [{ id: 1, name: `${id}.mp3` }], "psalmen-media": [], "psalmen-exports": [] } };
  return {
    state,
    readCatalog: async () => structuredClone(state.catalog),
    writeCatalog: async (rows) => (state.catalog = rows),
    assets: async (tag) => state.assets[tag],
    upload: async (tag, name, data) => state.uploads.push({ tag, name, size: data.length }),
    downloadUrl: async (assetId) => `https://signed.example/${assetId}`,
    dispatch: async (workflow, inputs) => state.dispatches.push({ workflow, inputs }),
    findRun: async () => ({ id: 9, status: "completed", conclusion: "success" }),
    runSteps: async () => [],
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
  it("links finished jobs to the export download", async () => {
    const job = "f".repeat(32);
    const result = await call("GET", `jobs/${job}`);
    expect(result.json.url).toBe(`/api/psalmen/exports/${job}`);
  });
  it("redirects audio to a signed GitHub link", async () => {
    expect(await call("GET", `audio/${id}`)).toEqual({ status: 302, location: "https://signed.example/1" });
    await expect(call("GET", `audio/${"9".repeat(24)}`)).rejects.toMatchObject({ status: 404 });
  });
});
