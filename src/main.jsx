import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import PhotoLoops from "./PhotoLoops";
import PsalmenStudio from "./psalmen/PsalmenStudio";
import "./shell.css";

function App() {
  const [mode, setMode] = useState(() =>
    location.hash === "#foto-loop" ? "foto-loop" : "psalmen",
  );
  useEffect(() => {
    const update = () =>
      setMode(location.hash === "#foto-loop" ? "foto-loop" : "psalmen");
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);
  return (
    <>
      <nav className="mode-nav" aria-label="Video-Modus">
        <span>FaithCut</span>
        <a
          href="#psalmen"
          aria-current={mode === "psalmen" ? "page" : undefined}
        >
          Psalmen-Studio
        </a>
        <a
          href="#foto-loop"
          aria-current={mode === "foto-loop" ? "page" : undefined}
        >
          Foto-Loops
        </a>
      </nav>
      <div className="psalmen-studio" hidden={mode !== "psalmen"}>
        <PsalmenStudio />
      </div>
      <div className="photo-loops" hidden={mode !== "foto-loop"}>
        <PhotoLoops />
      </div>
    </>
  );
}

createRoot(document.getElementById("root")).render(<App />);
