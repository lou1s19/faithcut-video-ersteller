import React, { useEffect, useState } from "react";

// Two taps instead of window.confirm, which blocks the page and looks out of place on phones.
export default function ConfirmDelete({ label, onConfirm, className = "" }) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!asking) return undefined;
    const timer = setTimeout(() => setAsking(false), 4000);
    return () => clearTimeout(timer);
  }, [asking]);
  async function click() {
    if (!asking) return setAsking(true);
    setBusy(true);
    try { await onConfirm(); } finally { setBusy(false); setAsking(false); }
  }
  return <button type="button" className={`delete-button ${asking ? "asking" : ""} ${className}`}
    aria-label={asking ? `Wirklich löschen: ${label}` : `Löschen: ${label}`} disabled={busy} onClick={click}>
    {busy ? "Löscht …" : asking ? "Wirklich löschen?" : "Löschen"}
  </button>;
}
