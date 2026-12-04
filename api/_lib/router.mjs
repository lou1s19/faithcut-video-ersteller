import crypto from "node:crypto";
import {
  AUDIO_TAG,
  CHUNK_SIZE,
  COLLECTIONS,
  EXPORT_TAG,
  isExportFor,
  HttpError,
  MAX_VIDEO_SECONDS,
  MEDIA_TAG,
  STOCK_MANIFEST,
  STOCK_TAG,
  addLibraryEntry,
  TRANSLATIONS,
  audioExtension,
  cleanMetadata,
  findAudioAsset,
  isMediaName,
  isStockName,
  jobStatus,
  mediaExtension,
  mediaType,
  mergeImport,
  partCount,
  partName,
  recordingId,
  runTitle,
  sortLibrary,
  tagForName,
  titleFromFilename,
  validateRender,
} from "./core.mjs";
import { checkPassword, isAuthorized, sessionCookie } from "./auth.mjs";

const RENDER_WORKFLOW = "psalmen-render.yml";
const MERGE_WORKFLOW = "psalmen-merge.yml";

const STOCK_CACHE_MS = 5 * 60_000;
let stockCache = null;
export const resetStockCache = () => {
  stockCache = null;
};

async function stockList(gh, fresh = false) {
  if (!fresh && stockCache && Date.now() - stockCache.at < STOCK_CACHE_MS) return stockCache.list;
  const manifest = await gh.readJsonAsset(STOCK_TAG, STOCK_MANIFEST);
  const list = Array.isArray(manifest) ? manifest : [];
  stockCache = { at: Date.now(), list };
  return list;
}

const ok = (json, status = 200) => ({ status, json });
const redirect = (location) => ({ status: 302, location });

// request: { method, segments, query, cookie, json(), raw() }
export async function route(request, { github, password }) {
  const { method, segments } = request;
  const [first, second, third] = segments;

  if (first === "login" && method === "POST") {
    if (!password) throw new HttpError(503, "Auf dem Server fehlt PSALMEN_PASSWORD.");
    const body = await request.json();
    if (!checkPassword(body?.password, password))
      throw new HttpError(401, "Das Passwort stimmt nicht.");
    return { ...ok({ ok: true }), cookie: sessionCookie(password) };
  }
  if (!isAuthorized(request.cookie, password))
    throw new HttpError(401, "Bitte anmelden.");
  const gh = github();

  if (first === "catalog" && !second && method === "GET") return ok(await gh.readCatalog());

  if (first === "catalog" && second === "import" && method === "POST") {
    const result = mergeImport(await gh.readCatalog(), await request.json());
    await gh.writeCatalog(result.rows);
    return ok({ updated: result.updated });
  }

  if (first === "catalog" && second && method === "PUT") {
    const rows = await gh.readCatalog();
    const index = rows.findIndex((row) => row.id === second);
    if (index < 0) throw new HttpError(404, "Aufnahme fehlt.");
    rows[index] = { ...rows[index], ...cleanMetadata(await request.json(), rows[index]) };
    await gh.writeCatalog(rows);
    return ok(rows[index]);
  }

  if (first === "uploads" && !second && method === "POST") {
    const body = await request.json();
    const parts = partCount(Number(body?.size));
    if (body?.kind === "audio") {
      const { translation, collection } = body;
      if (!TRANSLATIONS.includes(translation) || !COLLECTIONS.includes(collection))
        throw new HttpError(400, "Unbekannte Sammlung.");
      if (!/^[a-f0-9]{64}$/.test(body.sha256 || ""))
        throw new HttpError(400, "Prüfsumme fehlt.");
      const id = recordingId(body.sha256, translation, collection);
      const existing = (await gh.readCatalog()).find((row) => row.id === id);
      if (existing) return ok({ row: existing });
      return ok({ name: id + audioExtension(body.filename), parts, chunkSize: CHUNK_SIZE });
    }
    return ok({
      name: crypto.randomBytes(16).toString("hex") + mediaExtension(body?.filename),
      parts,
      chunkSize: CHUNK_SIZE,
    });
  }

  if (first === "uploads" && second && third && method === "PUT") {
    const parts = Number(request.query.parts);
    const index = Number(third);
    if (!Number.isInteger(parts) || parts < 1 || !Number.isInteger(index) || index < 0 || index >= parts)
      throw new HttpError(400, "Ungültiger Upload-Abschnitt.");
    const tag = tagForName(second);
    const data = await request.raw();
    if (!data.length || data.length > CHUNK_SIZE) throw new HttpError(400, "Ungültiger Upload-Abschnitt.");
    await gh.upload(tag, parts === 1 ? second : partName(second, index), data);
    return ok({ ok: true });
  }

  if (first === "uploads" && second && third === "finish" && method === "POST") {
    const tag = tagForName(second);
    const body = await request.json();
    const parts = Number(body?.parts);
    if (!Number.isInteger(parts) || parts < 1) throw new HttpError(400, "Ungültiger Upload.");
    if (parts > 1) await gh.dispatch(MERGE_WORKFLOW, { tag, name: second });
    if (tag !== AUDIO_TAG) {
      const media = { id: second, name: String(body.filename || second).slice(0, 120) };
      const library = await gh.readLibrary();
      const next = addLibraryEntry(library, {
        ...media,
        type: mediaType(second),
        uploadedAt: new Date().toISOString(),
      });
      if (next !== library) await gh.writeLibrary(next);
      return ok(media);
    }
    const duration = Number(body.duration);
    if (!(duration > 0 && duration <= MAX_VIDEO_SECONDS))
      throw new HttpError(400, "Ungültige Audiodauer.");
    const { translation, collection } = body;
    if (!TRANSLATIONS.includes(translation) || !COLLECTIONS.includes(collection))
      throw new HttpError(400, "Unbekannte Sammlung.");
    const id = second.slice(0, 24);
    const rows = await gh.readCatalog();
    const existing = rows.find((row) => row.id === id);
    if (existing) return ok(existing);
    const filename = String(body.filename || second).slice(0, 200);
    const row = {
      id,
      filename,
      duration,
      title: titleFromFilename(filename).slice(0, 80),
      translation,
      collection,
      themes: [],
      approved: false,
      verses: [],
    };
    await gh.writeCatalog([...rows, row]);
    return ok(row);
  }

  if (first === "audio" && second && method === "GET") {
    if (!/^[a-f0-9]{24}$/.test(second)) throw new HttpError(404, "Aufnahme fehlt.");
    const asset = findAudioAsset(await gh.assets(AUDIO_TAG), second);
    if (!asset) throw new HttpError(404, "Aufnahme wird noch verarbeitet.");
    return redirect(await gh.downloadUrl(asset.id));
  }

  if (first === "audio" && second && method === "DELETE") {
    if (!/^[a-f0-9]{24}$/.test(second)) throw new HttpError(404, "Aufnahme fehlt.");
    const rows = await gh.readCatalog();
    const rest = rows.filter((row) => row.id !== second);
    const files = (await gh.assets(AUDIO_TAG)).filter((a) => a.name.startsWith(second + "."));
    if (rest.length === rows.length && !files.length) throw new HttpError(404, "Aufnahme fehlt.");
    if (rest.length !== rows.length) await gh.writeCatalog(rest);
    for (const file of files) await gh.deleteAsset(file.id);
    return ok({ ok: true });
  }

  if (first === "media" && second && method === "GET") {
    if (!isMediaName(second)) throw new HttpError(404, "Mediendatei fehlt.");
    const asset = (await gh.assets(tagForName(second))).find((a) => a.name === second);
    if (!asset) throw new HttpError(404, "Mediendatei wird noch verarbeitet.");
    return redirect(await gh.downloadUrl(asset.id));
  }

  if (first === "library" && !second && method === "GET")
    return ok(sortLibrary(await gh.readLibrary()));

  if (first === "library" && second && method === "DELETE") {
    if (!isMediaName(second)) throw new HttpError(404, "Mediendatei fehlt.");
    const library = await gh.readLibrary();
    const files = (await gh.assets(MEDIA_TAG)).filter(
      (a) => a.name === second || a.name.startsWith(`${second}.part`),
    );
    const rest = library.filter((entry) => entry.id !== second);
    if (rest.length === library.length && !files.length)
      throw new HttpError(404, "Mediendatei fehlt.");
    if (rest.length !== library.length) await gh.writeLibrary(rest);
    for (const file of files) await gh.deleteAsset(file.id);
    return ok({ ok: true });
  }

  if (first === "stock" && !second && method === "GET") return ok(await stockList(gh));

  if (first === "stock" && second && method === "GET") {
    if (!isStockName(second)) throw new HttpError(404, "Stockdatei fehlt.");
    const find = (list) => list.find((a) => a.name === second);
    const asset = find(await gh.cachedAssets(STOCK_TAG)) || find(await gh.existingAssets(STOCK_TAG));
    if (!asset) throw new HttpError(404, "Stockdatei fehlt.");
    return { ...redirect(await gh.downloadUrl(asset.id)), cacheControl: "private, max-age=300" };
  }

  if (first === "render" && method === "POST") {
    const rows = await gh.readCatalog();
    const clean = validateRender(await request.json(), new Map(rows.map((r) => [r.id, r])));
    if (clean.backgroundPlan) {
      const known = async (fresh) => new Set((await stockList(gh, fresh)).map((entry) => entry?.id));
      let ids = await known(false);
      if (!clean.backgroundPlan.every((id) => ids.has(id))) ids = await known(true);
      if (!clean.backgroundPlan.every((id) => ids.has(id)))
        throw new HttpError(400, "Hintergrundbild nicht gefunden, bitte „Andere Bilder“ tippen.");
    }
    const job = crypto.randomBytes(16).toString("hex");
    const payload = JSON.stringify(clean);
    if (payload.length > 60_000) throw new HttpError(400, "Zu viele Abschnitte für einen Export.");
    await gh.dispatch(RENDER_WORKFLOW, { job, request: payload });
    return ok({ id: job });
  }

  if (first === "jobs" && second && method === "GET") {
    if (!/^[a-f0-9]{32}$/.test(second)) throw new HttpError(404, "Export nicht gefunden.");
    const run = await gh.findRun(RENDER_WORKFLOW, runTitle(second));
    const jobs = run && run.conclusion !== "success" ? await gh.runJobs(run.id) : [];
    const status = jobStatus(run, jobs);
    if (status.status === "done") status.url = `/api/psalmen/exports/${second}`;
    return ok(status);
  }

  if (first === "exports" && second && method === "GET") {
    if (!/^[a-f0-9]{32}$/.test(second)) throw new HttpError(404, "Export nicht gefunden.");
    const asset = (await gh.assets(EXPORT_TAG)).find((a) => isExportFor(a.name, second));
    if (!asset) throw new HttpError(404, "Export nicht gefunden oder schon gelöscht.");
    return redirect(await gh.downloadUrl(asset.id));
  }

  throw new HttpError(404, "Unbekannte Adresse.");
}

