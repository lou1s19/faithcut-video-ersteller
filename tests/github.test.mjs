import { beforeEach, describe, expect, it } from "vitest";
import { createGitHub, resetAssetCache } from "../api/_lib/github.mjs";
import { libraryAssets, libraryFromAssets } from "../api/_lib/core.mjs";

const REPO = "o/r";
const media = (c, ext = "mp3") => c.repeat(32) + "." + ext;

function fakeRest() {
  const state = { assets: [], bodies: new Map(), log: [], listCalls: 0, nextId: 100, afterList: null };
  const json = (data, status = 200) => new Response(JSON.stringify(data), { status });
  async function fetchImpl(url, options = {}) {
    const method = options.method || "GET";
    const path = url.replace(`https://api.github.com/repos/${REPO}`, "");
    state.log.push(`${method} ${path.split("?")[0]}`);
    if (path === "/releases/tags/psalmen-media")
      return json({ id: 1, upload_url: "https://uploads.example/releases/1/assets{?name,label}" });
    if (path.startsWith("/releases/1/assets?")) {
      state.listCalls++;
      const listed = state.assets.map((a) => ({ ...a }));
      const hook = state.afterList;
      state.afterList = null;
      hook?.();
      return json(listed);
    }
    if (url.startsWith("https://uploads.example/")) {
      const name = decodeURIComponent(url.split("name=")[1]);
      const asset = { id: state.nextId++, name, created_at: "2026-12-01T00:00:00Z" };
      state.assets.push(asset);
      state.bodies.set(asset.id, options.body);
      return json(asset, 201);
    }
    const assetMatch = /^\/releases\/assets\/(\d+)$/.exec(path);
    if (assetMatch) {
      const assetId = Number(assetMatch[1]);
      const exists = state.assets.some((a) => a.id === assetId);
      if (method === "DELETE") {
        state.assets = state.assets.filter((a) => a.id !== assetId);
        return new Response(null, { status: 204 });
      }
      return exists
        ? new Response(null, { status: 302, headers: { location: `https://dl.example/${assetId}` } })
        : new Response("", { status: 404 });
    }
    if (path.startsWith("/actions/runs/5/jobs?")) {
      state.jobsQuery = path.split("?")[1];
      return json({ total_count: 2, jobs: [{ name: "Planen", status: "completed" }, { name: "Teil 0", status: "queued" }] });
    }
    if (url.startsWith("https://dl.example/")) {
      const body = state.bodies.get(Number(url.split("/").pop()));
      return body == null ? new Response("", { status: 404 }) : new Response(body);
    }
    throw new Error(`unexpected ${method} ${url}`);
  }
  return { state, gh: createGitHub({ token: "t", repo: REPO, fetchImpl }) };
}

const seedLibrary = (state, name, list) => {
  const asset = { id: state.nextId++, name, created_at: "2026-01-01T00:00:00Z" };
  state.assets.push(asset);
  state.bodies.set(asset.id, JSON.stringify(list));
  return asset;
};

beforeEach(() => resetAssetCache());

describe("library versions", () => {
  it("orders versioned library files newest first with the legacy file last", () => {
    const sorted = libraryAssets([
      { name: "library.json" },
      { name: "library-200.json" },
      { name: media("a") },
      { name: "library-1000.json" },
    ]);
    expect(sorted.map((a) => a.name)).toEqual(["library-1000.json", "library-200.json", "library.json"]);
  });

  it("builds a library from existing media files only", () => {
    expect(
      libraryFromAssets([
        { name: media("a"), created_at: "2026-01-02T00:00:00Z" },
        { name: media("b", "mov") },
        { name: `${media("c")}.part000` },
        { name: "library.json" },
      ]),
    ).toEqual([
      { id: media("a"), name: media("a"), type: "audio", uploadedAt: "2026-01-02T00:00:00Z" },
      { id: media("b", "mov"), name: media("b", "mov"), type: "video", uploadedAt: undefined },
    ]);
  });

  it("backfills from media assets when no library file exists", async () => {
    const { state, gh } = fakeRest();
    state.assets.push({ id: 5, name: media("a", "jpg"), created_at: "2026-03-01T00:00:00Z" });
    expect(await gh.readLibrary()).toEqual([
      { id: media("a", "jpg"), name: media("a", "jpg"), type: "image", uploadedAt: "2026-03-01T00:00:00Z" },
    ]);
  });

  it("reads the newest version and still reads the legacy library.json", async () => {
    const { state, gh } = fakeRest();
    seedLibrary(state, "library.json", [{ id: "legacy" }]);
    expect(await gh.readLibrary()).toEqual([{ id: "legacy" }]);
    seedLibrary(state, "library-5.json", [{ id: "new" }]);
    expect(await gh.readLibrary()).toEqual([{ id: "new" }]);
  });

  it("lists again instead of returning an empty library when the newest file vanished", async () => {
    const { state, gh } = fakeRest();
    seedLibrary(state, "library-2.json", [{ id: "old" }]);
    const listed = seedLibrary(state, "library-3.json", [{ id: "listed" }]);
    state.afterList = () => {
      seedLibrary(state, "library-4.json", [{ id: "current" }]);
      state.assets = state.assets.filter((asset) => asset.id !== listed.id);
    };
    expect(await gh.readLibrary()).toEqual([{ id: "current" }]);
  });

  it("fails instead of returning [] when a listed library cannot be downloaded", async () => {
    const { state, gh } = fakeRest();
    const broken = seedLibrary(state, "library-9.json", []);
    state.bodies.delete(broken.id);
    await expect(gh.readLibrary()).rejects.toMatchObject({ status: 502 });
  });

  it("uploads the new version before deleting old ones and keeps the two newest", async () => {
    const { state, gh } = fakeRest();
    seedLibrary(state, "library.json", [{ id: "legacy" }]);
    seedLibrary(state, "library-1.json", [{ id: "one" }]);
    seedLibrary(state, "library-2.json", [{ id: "two" }]);
    await gh.writeLibrary([{ id: "three" }]);
    const firstDelete = state.log.findIndex((line) => line.startsWith("DELETE"));
    const upload = state.log.findIndex((line) => line.startsWith("POST https://uploads"));
    expect(upload).toBeGreaterThanOrEqual(0);
    expect(upload).toBeLessThan(firstDelete);
    const names = libraryAssets(state.assets).map((a) => a.name);
    expect(names).toHaveLength(2);
    expect(names[0]).toMatch(/^library-\d+\.json$/);
    expect(names[1]).toBe("library-2.json");
    expect(await gh.readLibrary()).toEqual([{ id: "three" }]);
  });
});

describe("asset cache", () => {
  it("reuses the asset list until an upload to that tag invalidates it", async () => {
    const { state, gh } = fakeRest();
    state.assets.push({ id: 5, name: media("a") });
    await gh.cachedAssets("psalmen-media");
    await gh.cachedAssets("psalmen-media");
    expect(state.listCalls).toBe(1);
    await gh.upload("psalmen-media", media("b"), "x");
    expect((await gh.cachedAssets("psalmen-media")).map((a) => a.name)).toEqual([media("a"), media("b")]);
    expect(state.listCalls).toBe(2);
  });

  it("drops the cached list after a delete", async () => {
    const { state, gh } = fakeRest();
    state.assets.push({ id: 5, name: media("a") });
    await gh.cachedAssets("psalmen-media");
    await gh.deleteAsset(5);
    expect(await gh.cachedAssets("psalmen-media")).toEqual([]);
  });
});

describe("run jobs", () => {
  it("returns every job of the run, not only the first page of 30", async () => {
    const { state, gh } = fakeRest();
    const jobs = await gh.runJobs(5);
    expect(jobs.map((j) => j.name)).toEqual(["Planen", "Teil 0"]);
    expect(state.jobsQuery).toContain("per_page=100");
  });
});
