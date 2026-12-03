import React, { useEffect, useRef, useState } from "react";
import { time } from "./api";
export default function Sequence({
  clips,
  rows,
  setClips,
  background,
  mode,
  format,
}) {
  const [active, setActive] = useState(0);
  const [playing, setPlaying] = useState(false);
  const audio = useRef(null);
  const clip = clips[Math.min(active, Math.max(0, clips.length - 1))];
  const row = rows.find((row) => row.id === clip?.id);
  useEffect(() => {
    if (!clip || !audio.current) return;
    audio.current.currentTime = clip.start;
    if (playing) audio.current.play().catch(() => setPlaying(false));
  }, [clip?.key, clip?.start]);
  function update(index, patch) {
    setClips(
      clips.map((clip, i) => (i === index ? { ...clip, ...patch } : clip)),
    );
  }
  function next() {
    if (active < clips.length - 1) setActive(active + 1);
    else {
      setPlaying(false);
      audio.current?.pause();
    }
  }
  function move(index, delta) {
    const nextClips = [...clips];
    [nextClips[index], nextClips[index + delta]] = [
      nextClips[index + delta],
      nextClips[index],
    ];
    setClips(nextClips);
    setPlaying(false);
    audio.current?.pause();
  }
  return (
    <main className="workspace">
      <section className={"preview " + format}>
        {background &&
          (mode === "video" ? (
            <video
              src={"/api/psalmen/media/" + background.id}
              autoPlay
              muted
              loop
              playsInline
            />
          ) : (
            <img
              className={mode === "motion" ? "moving" : ""}
              src={"/api/psalmen/media/" + background.id}
              alt="Gewählter Hintergrund"
            />
          ))}
        <div className="preview-title">
          <h1>{clip?.label || "Dein Psalmvideo"}</h1>
          <p>
            {row?.translation === "HFA"
              ? "Hoffnung für alle"
              : row?.translation || "Wähle eine Aufnahme aus"}
          </p>
        </div>
      </section>
      {clip && (
        <audio
          ref={audio}
          controls
          src={"/api/psalmen/audio/" + clip.id}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={next}
          onTimeUpdate={() => {
            if (audio.current.currentTime >= clip.end && !audio.current.paused)
              next();
          }}
        />
      )}
      <section className="panel sequence">
        <div className="section-head">
          <h2>Sequenz</h2>
          <span>
            {time(
              clips.reduce(
                (sum, clip) => sum + Math.max(0, clip.end - clip.start),
                0,
              ),
            )}
          </span>
        </div>
        {!clips.length && (
          <p className="hint">Wähle links die Psalmen für dein Video.</p>
        )}
        {clips.map((clip, index) => {
          const source = rows.find((row) => row.id === clip.id);
          return (
            <div className="clip" key={clip.key}>
              <div className="clip-title">
                <button
                  className={active === index ? "selected" : ""}
                  onClick={() => setActive(index)}
                >
                  {source?.title}
                </button>
                <button
                  aria-label="Nach oben"
                  disabled={index === 0}
                  onClick={() => move(index, -1)}
                >
                  ↑
                </button>
                <button
                  aria-label="Nach unten"
                  disabled={index === clips.length - 1}
                  onClick={() => move(index, 1)}
                >
                  ↓
                </button>
                <button
                  onClick={() => setClips(clips.filter((_, i) => i !== index))}
                >
                  Entfernen
                </button>
              </div>
              <div className="clip-fields">
                <label>
                  Einblendung
                  <input
                    value={clip.label}
                    maxLength="80"
                    onChange={(e) => update(index, { label: e.target.value })}
                  />
                </label>
                <label>
                  Start (s)
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={clip.start}
                    onChange={(e) =>
                      update(index, { start: Number(e.target.value) })
                    }
                  />
                </label>
                <label>
                  Ende (s)
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    max={source?.duration}
                    value={clip.end}
                    onChange={(e) =>
                      update(index, { end: Number(e.target.value) })
                    }
                  />
                </label>
              </div>
              {source?.verses.length > 0 && (
                <div className="actions">
                  <label>
                    Ab Vers
                    <select
                      value={clip.fromVerse || ""}
                      onChange={(e) => {
                        const verse = source.verses.find(
                          (v) => v.number === Number(e.target.value),
                        );
                        if (verse)
                          update(index, {
                            start: verse.start,
                            fromVerse: verse.number,
                            label: `${source.title},${verse.number}–${clip.toVerse || verse.number}`,
                          });
                      }}
                    >
                      <option value="">Wählen</option>
                      {source.verses.map((v) => (
                        <option key={v.number}>{v.number}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Bis Vers
                    <select
                      value={clip.toVerse || ""}
                      onChange={(e) => {
                        const verse = source.verses.find(
                          (v) => v.number === Number(e.target.value),
                        );
                        if (verse)
                          update(index, {
                            end: verse.end,
                            toVerse: verse.number,
                            label: `${source.title},${clip.fromVerse || verse.number}–${verse.number}`,
                          });
                      }}
                    >
                      <option value="">Wählen</option>
                      {source.verses.map((v) => (
                        <option key={v.number}>{v.number}</option>
                      ))}
                    </select>
                  </label>
                </div>
              )}
            </div>
          );
        })}
      </section>
    </main>
  );
}
