import {
  HttpError,
  catalogAssetName,
  newestCatalogAsset,
  libraryAssetName,
  libraryAssets,
  libraryFromAssets,
  AUDIO_TAG,
  MEDIA_TAG,
} from "./core.mjs";

const API = "https://api.github.com";
const ASSET_CACHE_MS = 5 * 60_000;
const assetCache = new Map();
export const resetAssetCache = () => assetCache.clear();

export function createGitHub({
  token = process.env.GITHUB_TOKEN,
  repo = process.env.PSALMEN_REPOSITORY || "lou1s19/faithcut-video-ersteller",
  fetchImpl = fetch,
} = {}) {
  if (!token)
    throw new HttpError(503, "Auf dem Server fehlt GITHUB_TOKEN für das Psalmen-Studio.");
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "FaithCut-Psalmen-Studio",
  };

  async function call(path, options = {}) {
    const url = path.startsWith("https://") ? path : `${API}/repos/${repo}${path}`;
    const response = await fetchImpl(url, {
      ...options,
      headers: { ...headers, ...options.headers },
    });
    if (options.raw) return response;
    if (!response.ok) {
      const text = await response.text().catch(() => "");
      const error = new HttpError(
        response.status === 404 ? 404 : 502,
        `GitHub meldet HTTP ${response.status}.`,
      );
      error.githubStatus = response.status;
      error.detail = text.slice(0, 300);
      throw error;
    }
    return response.status === 204 ? null : response.json();
  }

  const releases = new Map();
  async function release(tag) {
    if (releases.has(tag)) return releases.get(tag);
    let found;
    try {
      found = await call(`/releases/tags/${tag}`);
    } catch (error) {
      if (error.githubStatus !== 404) throw error;
      found = await call("/releases", {
        method: "POST",
        body: JSON.stringify({
          tag_name: tag,
          name: tag,
          body: "Speicher für das Psalmen-Studio. Nicht löschen.",
          prerelease: true,
          make_latest: "false",
        }),
      });
    }
    releases.set(tag, found);
    return found;
  }

  async function existingRelease(tag) {
    if (releases.has(tag)) return releases.get(tag);
    try {
      const found = await call(`/releases/tags/${tag}`);
      releases.set(tag, found);
      return found;
    } catch (error) {
      if (error.githubStatus === 404) return null;
      throw error;
    }
  }

  async function existingAssets(tag) {
    return (await existingRelease(tag)) ? assets(tag) : [];
  }

  async function assets(tag) {
    const { id } = await release(tag);
    const all = [];
    for (let page = 1; page < 50; page++) {
      const batch = await call(`/releases/${id}/assets?per_page=100&page=${page}`);
      all.push(...batch);
      if (batch.length < 100) break;
    }
    assetCache.set(`${repo}/${tag}`, { at: Date.now(), list: all });
    return all;
  }

  async function cachedAssets(tag) {
    const hit = assetCache.get(`${repo}/${tag}`);
    if (hit && Date.now() - hit.at < ASSET_CACHE_MS) return hit.list;
    return existingAssets(tag);
  }

  async function deleteAsset(assetId) {
    await call(`/releases/assets/${assetId}`, { method: "DELETE" });
    for (const key of assetCache.keys()) if (key.startsWith(`${repo}/`)) assetCache.delete(key);
  }

  async function upload(tag, name, body, contentType = "application/octet-stream") {
    const { upload_url } = await release(tag);
    const url = upload_url.replace(/\{.*\}$/, "") + `?name=${encodeURIComponent(name)}`;
    const send = () =>
      call(url, { method: "POST", body, headers: { "Content-Type": contentType } });
    try {
      return await send();
    } catch (error) {
      if (error.githubStatus !== 422) throw error;
      const existing = (await assets(tag)).find((asset) => asset.name === name);
      if (!existing) throw error;
      await deleteAsset(existing.id);
      return send();
    } finally {
      assetCache.delete(`${repo}/${tag}`);
    }
  }

  async function downloadUrl(assetId) {
    const response = await call(`/releases/assets/${assetId}`, {
      raw: true,
      redirect: "manual",
      headers: { Accept: "application/octet-stream" },
    });
    if (response.status === 404)
      throw Object.assign(new HttpError(404, "Datei fehlt."), { githubStatus: 404 });
    const location = response.headers.get("location");
    if (!location) throw new HttpError(502, "GitHub liefert keinen Download-Link.");
    return location;
  }

  async function readCatalog() {
    const asset = newestCatalogAsset(await assets(AUDIO_TAG));
    if (!asset) return [];
    const response = await fetchImpl(await downloadUrl(asset.id));
    if (!response.ok) throw new HttpError(502, "Katalog konnte nicht geladen werden.");
    return response.json();
  }

  async function readJsonAsset(tag, name) {
    const asset = (await existingAssets(tag)).find((a) => a.name === name);
    if (!asset) return null;
    const response = await fetchImpl(await downloadUrl(asset.id));
    if (!response.ok) throw new HttpError(502, `${name} konnte nicht geladen werden.`);
    return response.json();
  }

  // Reads fall back to the asset list again instead of to an empty library:
  // a concurrent writer may have deleted the version listed a moment ago.
  async function readLibrary() {
    for (let attempt = 0; attempt < 3; attempt++) {
      const all = await existingAssets(MEDIA_TAG);
      const [newest] = libraryAssets(all);
      if (!newest) return libraryFromAssets(all);
      let response;
      try {
        response = await fetchImpl(await downloadUrl(newest.id));
      } catch (error) {
        if (error.githubStatus === 404) continue;
        throw error;
      }
      if (response.ok) return response.json();
      if (response.status !== 404) break;
    }
    throw new HttpError(502, "Mediathek konnte nicht geladen werden.");
  }

  async function writeLibrary(list) {
    const created = await upload(
      MEDIA_TAG,
      libraryAssetName(),
      JSON.stringify(list, null, 2),
      "application/json",
    );
    const stale = libraryAssets(await assets(MEDIA_TAG))
      .slice(2)
      .filter((asset) => asset.id !== created.id);
    for (const asset of stale) await deleteAsset(asset.id);
    return list;
  }

  async function writeCatalog(rows) {
    const sorted = [...rows].sort((a, b) =>
      a.title.localeCompare(b.title, "de", { numeric: true }),
    );
    const created = await upload(
      AUDIO_TAG,
      catalogAssetName(),
      JSON.stringify(sorted, null, 2),
      "application/json",
    );
    const older = (await assets(AUDIO_TAG))
      .filter((asset) => /^catalog-\d+\.json$/.test(asset.name) && asset.id !== created.id)
      .sort((a, b) => Number(a.name.slice(8, -5)) - Number(b.name.slice(8, -5)));
    // Two older versions stay as a quick undo path.
    for (const asset of older.slice(0, -2)) await deleteAsset(asset.id);
    return sorted;
  }

  async function dispatch(workflow, inputs) {
    await call(`/actions/workflows/${workflow}/dispatches`, {
      method: "POST",
      body: JSON.stringify({ ref: "main", inputs }),
    });
  }

  async function findRun(workflow, title) {
    const { workflow_runs } = await call(
      `/actions/workflows/${workflow}/runs?event=workflow_dispatch&per_page=30`,
    );
    return workflow_runs.find((run) => run.display_title === title) || null;
  }

  async function runSteps(runId) {
    const { jobs } = await call(`/actions/runs/${runId}/jobs`);
    return jobs.flatMap((job) => job.steps || []);
  }

  return { call, release, assets, existingAssets, cachedAssets, readJsonAsset, readLibrary, writeLibrary, upload, deleteAsset, downloadUrl, readCatalog, writeCatalog, dispatch, findRun, runSteps };
}
