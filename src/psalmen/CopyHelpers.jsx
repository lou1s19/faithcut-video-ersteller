import React, { useEffect, useRef, useState } from "react";
import { pinterestSearches, pinterestUrl, thumbnailPrompt, tiktokDescription } from "./prompts";

function useCopy() {
  const [copied, setCopied] = useState(null);
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  function flash(id, text) {
    setCopied({ id, text });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(null), 2000);
  }
  async function copy(id, text, field) {
    try {
      await navigator.clipboard.writeText(text);
      flash(id, "Kopiert");
    } catch {
      field?.focus();
      field?.select();
      let ok = false;
      try { ok = document.execCommand("copy"); } catch {}
      flash(id, ok ? "Kopiert" : "Text ist markiert, bitte kopieren");
    }
  }
  const label = (id) => (copied?.id === id ? copied.text : "Kopieren");
  return { copy, label };
}

function SearchRow({ query, copy, label }) {
  const field = useRef(null);
  const id = "pin:" + query;
  return <li className="copy-search">
    <input ref={field} readOnly value={query} aria-label="Pinterest-Suchbegriff" onFocus={(e) => e.target.select()} />
    <div className="copy-actions">
      <button type="button" onClick={() => copy(id, query, field.current)}>{label(id)}</button>
      <a href={pinterestUrl(query)} target="_blank" rel="noreferrer">Auf Pinterest öffnen</a>
    </div>
  </li>;
}

export default function CopyHelpers({ platform, theme, minutes, psalms, clips = [] }) {
  const { copy, label } = useCopy();
  const promptField = useRef(null);
  const prompt = thumbnailPrompt({ platform, theme, minutes, psalms });
  const searches = pinterestSearches({ theme, platform });
  const descriptionField = useRef(null);
  const description = tiktokDescription({ theme, clips });
  return <div className="copy-helpers">
    <h3>Zum Kopieren</h3>
    {platform === "tiktok" && clips.length > 0 && <div className="copy-item">
      <div className="copy-head"><span>Beschreibung für TikTok</span>
        <button type="button" onClick={() => copy("description", description, descriptionField.current)}>{label("description")}</button></div>
      <textarea ref={descriptionField} readOnly rows={2} value={description} aria-label="Beschreibung für TikTok" />
    </div>}
    <div className="copy-item">
      <div className="copy-head"><span>Thumbnail-Prompt für ChatGPT</span>
        <button type="button" onClick={() => copy("prompt", prompt, promptField.current)}>{label("prompt")}</button></div>
      <textarea ref={promptField} readOnly rows={4} value={prompt} aria-label="Thumbnail-Prompt" />
    </div>
    <div className="copy-item">
      <div className="copy-head"><span>Pinterest-Suche</span></div>
      <ul className="copy-searches">{searches.map((query) => <SearchRow key={query} query={query} copy={copy} label={label} />)}</ul>
      <p className="hint">Pinterest-Bilder nur mit Erlaubnis des Urhebers ins Video nehmen.</p>
    </div>
  </div>;
}
