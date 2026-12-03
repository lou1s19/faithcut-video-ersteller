export default function handler(_req, res) {
  res.status(503).json({
    detail:
      "Das Psalmen-Studio benötigt den lokalen FaithCut-Server für deine Audiothek und lange MP4-Exporte. Starte FaithCut auf deinem Rechner mit npm run dev. Die Einrichtung steht in der README unter Psalmen-Studio.",
  });
}
