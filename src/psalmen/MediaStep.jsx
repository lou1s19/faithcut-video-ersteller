import React, { useEffect, useRef, useState } from "react";
import ConfirmDelete from "./ConfirmDelete";

const thumbUrl = (item) => "/api/psalmen/stock/" + encodeURIComponent(item.thumb);

function BackgroundStrip({ plan, stock, replan }) {
  const byId = new Map(stock.map((item) => [item.id, item]));
  const items = plan.map((id) => byId.get(id)).filter(Boolean);
  if (!items.length) return null;
  return <>
    <div className="stock-strip" aria-label="Geplante Hintergründe">
      {items.map((item, index) => <span key={index} className={item.type === "video" ? "stock-thumb is-video" : "stock-thumb"}>
        <img src={thumbUrl(item)} alt="" loading="lazy" decoding="async" width="96" height="54" />
      </span>)}
    </div>
    <div className="stock-actions">
      <a className="stock-source" href="https://pixabay.com" target="_blank" rel="noreferrer">Bilder: Pixabay</a>
      <button type="button" onClick={replan}>Andere Bilder</button>
    </div>
  </>;
}

function MusicList({ tracks, music, chooseMusic, addMusic, musicUpload, deleteMusic }) {
  const player = useRef(null);
  const [playing, setPlaying] = useState(null);
  useEffect(() => () => player.current?.pause(), []);
  function preview(track) {
    if (!player.current) {
      player.current = new Audio();
      player.current.onended = () => setPlaying(null);
    }
    if (playing === track.id) {
      player.current.pause();
      setPlaying(null);
      return;
    }
    player.current.src = "/api/psalmen/media/" + encodeURIComponent(track.id);
    player.current.play().then(() => setPlaying(track.id)).catch(() => setPlaying(null));
  }
  return <div className="music-list" role="radiogroup" aria-label="Musik wählen">
    <button type="button" role="radio" aria-checked={!music} className={!music ? "music-row chosen" : "music-row"} onClick={() => chooseMusic(null)}>
      <span className="music-name">Ohne Musik</span>
    </button>
    {tracks.map((track) => {
      const selected = music?.id === track.id;
      return <div key={track.id} className={selected ? "music-row chosen" : "music-row"}>
        <button type="button" role="radio" aria-checked={selected} className="music-pick" onClick={() => chooseMusic(track)}>
          <span className="music-name">{track.name}</span>
        </button>
        <button type="button" className="music-play" aria-label={(playing === track.id ? "Anhören stoppen: " : "Anhören: ") + track.name} onClick={() => preview(track)}>
          <span className={playing === track.id ? "icon-pause" : "icon-play"} aria-hidden="true" />
        </button>
        <ConfirmDelete label={track.name} onConfirm={() => deleteMusic(track)} />
      </div>;
    })}
    {musicUpload
      ? <div className="music-row music-uploading" role="status">
          <span className="music-name">{musicUpload.name} wird hochgeladen · {Math.round(musicUpload.progress * 100)} %</span>
          <progress max="1" value={musicUpload.progress} />
        </div>
      : <label className="file-button music-row music-add">Musik hinzufügen
          <input type="file" accept="audio/*,.mp3,.m4a,.wav" onChange={(e) => { addMusic(e.target.files[0]); e.target.value = ""; }} />
        </label>}
  </div>;
}

const STYLE_BACKGROUND = {
  jesus: "Die Jesus-Bilder wechseln etwa alle fünf Sekunden mit sanfter Überblendung.",
  natur: "Die Naturvideos wechseln etwa alle fünf Sekunden mit hartem Schnitt.",
};

function IntroList({ images, intro, chooseIntro, addIntro, introUpload, deleteIntro }) {
  return <div className="music-list intro-list" role="radiogroup" aria-label="Intro-Bild wählen">
    <button type="button" role="radio" aria-checked={!intro} className={!intro ? "music-row chosen" : "music-row"} onClick={() => chooseIntro(null)}>
      <span className="music-name">Ohne Intro-Bild</span>
    </button>
    {images.map((image) => {
      const selected = intro?.id === image.id;
      return <div key={image.id} className={selected ? "music-row chosen" : "music-row"}>
        <button type="button" role="radio" aria-checked={selected} className="music-pick" onClick={() => chooseIntro(image)}>
          <img className="intro-thumb" src={"/api/psalmen/media/" + encodeURIComponent(image.id)} alt="" loading="lazy" decoding="async" width="40" height="40" />
          <span className="music-name">{image.name}</span>
        </button>
        <ConfirmDelete label={image.name} onConfirm={() => deleteIntro(image)} />
      </div>;
    })}
    {introUpload
      ? <div className="music-row music-uploading" role="status">
          <span className="music-name">{introUpload.name} wird hochgeladen · {Math.round(introUpload.progress * 100)} %</span>
          <progress max="1" value={introUpload.progress} />
        </div>
      : <label className="file-button music-row music-add">Bild hinzufügen
          <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => { addIntro(e.target.files[0]); e.target.value = ""; }} />
        </label>}
  </div>;
}

export default function MediaStep({ style = "ruhig", images = [], intro, chooseIntro, addIntro, introUpload, deleteIntro, background, setBackground, setMode, media, stock, plan, replan, tracks, music, chooseMusic, addMusic, musicUpload, deleteMusic }) {
  return <section className="panel step"><span className="step-number">2</span><h2>Bild und Musik</h2>
    <h3 className="step-subhead">Hintergrund</h3>
    {STYLE_BACKGROUND[style] ? <p className="hint">{STYLE_BACKGROUND[style]}</p> : <>
    <div className="background-choice">
      <button type="button" className={!background ? "auto-background chosen" : "auto-background"} onClick={() => { setBackground(null); setMode("still"); }} aria-pressed={!background}>
        Automatisch zum Thema
      </button>
      <label className="file-button">Eigenes Bild oder Video<input type="file" accept="image/png,image/jpeg,image/webp,video/mp4,video/webm,video/quicktime" onChange={(e) => {
        const file = e.target.files[0]; if (file) { setMode(file.type.startsWith("video/") ? "video" : "still"); media(file, setBackground); }
      }} /></label>
    </div>
    {background
      ? <p className="filename">{background.name} <button type="button" onClick={() => setBackground(null)}>Entfernen</button></p>
      : stock.length
        ? <BackgroundStrip plan={plan} stock={stock} replan={replan} />
        : <p className="hint">Naturbilder werden noch geladen. Bis dahin bekommt das Video einen ruhigen, dunklen Hintergrund.</p>}
    </>}
    {style === "natur" && <>
      <h3 className="step-subhead">Intro-Bild</h3>
      <p className="hint">Blendet 2 Sekunden lang ein, der Satz aus Schritt 3 steht in einem weißen Balken darüber. Nach Sekunde 3 blendet es kurz ab und die Naturvideos blenden auf.</p>
      <IntroList {...{ images, intro, chooseIntro, addIntro, introUpload, deleteIntro }} />
    </>}
    <h3 className="step-subhead">Musik</h3>
    <MusicList tracks={tracks} music={music} chooseMusic={chooseMusic} addMusic={addMusic} musicUpload={musicUpload} deleteMusic={deleteMusic} />
  </section>;
}
