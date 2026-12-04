import React, { useState } from "react";
import { api, json, time } from "./api";
import { THEMES } from "./selection";
import ConfirmDelete from "./ConfirmDelete";

export function MetadataEditor({ row, onSave, onClose, onDelete, report }) {
  const [draft, setDraft] = useState({ ...row });
  const [verseText, setVerseText] = useState(
    row.verses.map((v) => `${v.number}, ${v.start}, ${v.end}`).join("\n"),
  );
  async function save() {
    try {
      const verses = verseText.trim()
        ? verseText
            .trim()
            .split("\n")
            .map((line) => {
              const values = line
                .split(",")
                .map((value) => Number(value.trim()));
              if (
                values.length !== 3 ||
                values.some((value) => !Number.isFinite(value))
              )
                throw new Error(
                  "Pro Zeile bitte Versnummer, Startsekunde und Endsekunde eingeben.",
                );
              return { number: values[0], start: values[1], end: values[2] };
            })
        : [];
      onSave(
        await api("/catalog/" + row.id, json("PUT", { ...draft, verses })),
      );
      onClose();
    } catch (error) {
      report(error.message);
    }
  }
  return (
    <section className="editor" aria-label="Aufnahme bearbeiten">
      <h2>Aufnahme bearbeiten</h2>
      <label>
        Titel
        <input
          value={draft.title}
          onChange={(e) => setDraft({ ...draft, title: e.target.value })}
        />
      </label>
      <label>
        Themen, mit Komma getrennt
        <input
          value={draft.themes.join(",")}
          onChange={(e) =>
            setDraft({ ...draft, themes: e.target.value.split(",") })
          }
        />
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={draft.approved}
          onChange={(e) => setDraft({ ...draft, approved: e.target.checked })}
        />
        Für Zufallsauswahl freigeben
      </label>
      <audio controls src={"/api/psalmen/audio/" + row.id} />
      <label>
        Versmarken
        <textarea
          rows="5"
          placeholder={"1, 0, 12.5\n2, 12.5, 24"}
          value={verseText}
          onChange={(e) => setVerseText(e.target.value)}
        />
      </label>
      <p className="hint">
        Eine Zeile pro Vers mit Versnummer, Startsekunde und Endsekunde. Die
        Schnittpunkte beim Anhören prüfen.
      </p>
      <div className="actions">
        <button onClick={save}>Speichern</button>
        <button onClick={onClose}>Schließen</button>
        {onDelete && <ConfirmDelete label={row.title} onConfirm={() => onDelete(row)} />}
      </div>
    </section>
  );
}

export default function Library({
  rows,
  selected,
  toggle,
  edit,
  upload,
  busy,
  translation,
  setTranslation,
  collection,
  setCollection,
  random,
}) {
  const [search, setSearch] = useState("");
  const [theme, setTheme] = useState("Ruhe");
  const [minutes, setMinutes] = useState(30);
  const filtered = rows.filter(
    (row) =>
      row.translation === translation &&
      (collection === "Alle Bücher" || row.collection === collection) &&
      row.title.toLowerCase().includes(search.toLowerCase()),
  );
  return (
    <aside className="panel library">
      <h2>Audiothek</h2>
      <label className="file-button">
        {busy ? "Import läuft …" : "Ordner importieren"}
        <input
          type="file"
          webkitdirectory=""
          multiple
          disabled={busy}
          onChange={(e) => upload(e.target.files)}
        />
      </label>
      <label className="file-button secondary">
        Audiodateien auswählen
        <input
          type="file"
          accept="audio/*"
          multiple
          disabled={busy}
          onChange={(e) => upload(e.target.files)}
        />
      </label>
      <label>
        Übersetzung
        <select
          value={translation}
          onChange={(e) => setTranslation(e.target.value)}
        >
          <option>HFA</option>
          <option>Schlachter 2000</option>
        </select>
      </label>
      <label>
        Sammlung
        <select
          value={collection}
          onChange={(e) => setCollection(e.target.value)}
        >
          {["Psalmen", "Neues Testament", "Weitere Bücher", "Alle Bücher"].map(
            (x) => (
              <option key={x}>{x}</option>
            ),
          )}
        </select>
      </label>
      <input
        aria-label="Aufnahme suchen"
        placeholder="Suchen …"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      <div className="recordings">
        {filtered.map((row) => (
          <div className="recording" key={row.id}>
            <label className="check">
              <input
                type="checkbox"
                checked={selected.includes(row.id)}
                onChange={() => toggle(row)}
              />
              <span>
                {row.title}
                <small>
                  {row.approved
                    ? row.themes.join(" · ") || "Für Zufall freigegeben"
                    : "Manuelle Auswahl"}
                </small>
              </span>
            </label>
            <span>{time(row.duration)}</span>
            <button
              aria-label={row.title + " bearbeiten"}
              onClick={() => edit(row)}
            >
              Bearbeiten
            </button>
          </div>
        ))}
        {!filtered.length && (
          <p className="hint">
            Importiere deine Kapitelaufnahmen in diese Sammlung.
          </p>
        )}
      </div>
      <h3>Gezielte Zufallsauswahl</h3>
      <label>
        Thema
        <select value={theme} onChange={(e) => setTheme(e.target.value)}>
          {THEMES.map((name) => <option key={name}>{name}</option>)}
        </select>
      </label>
      <label>
        Maximale Länge in Minuten
        <input
          type="number"
          min="1"
          max="240"
          value={minutes}
          onChange={(e) => setMinutes(e.target.value)}
        />
      </label>
      <button onClick={() => random(filtered, theme, Number(minutes))}>
        Auswahl zusammenstellen
      </button>
      <p className="hint">
        Verwendet freigegebene Aufnahmen ohne Wiederholung. Ganze Kapitel werden
        innerhalb der gewünschten Länge ausgewählt.
      </p>
    </aside>
  );
}

