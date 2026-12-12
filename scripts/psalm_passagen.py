"""Baut src/psalmen/passagen.json: handverlesene, warme Abschnitte aus den Psalm-Aufnahmen.

Aufruf: psalm_passagen.py <words.json> <katalog.json> <starts.json> [--zeigen]

Die TikTok-Stile Jesus und Natur mischen aus diesen Abschnitten statt aus ganzen Psalmen, damit
keine Feind-, Rache- oder Gerichtsstellen in einem ruhigen Video landen. Ein Abschnitt ist eine
Reihe ganzer Sätze (Nummern wie von --zeigen ausgegeben), die Schnittzeiten kommen aus den
Wortzeiten in words.json. Nach neuen Aufnahmen oder neuen Wortzeiten neu erzeugen.
"""
import json
import re
import sys
from pathlib import Path

LEAD_MS = 150
TAIL_MS = 400
GAP_MS = 60

# (Psalm, erster Satz, letzter Satz, Themen, Beschreibung für TikTok)
PASSAGES = [
    (4, 17, 20, 'Schlaf Ruhe Schutz', 'Ruhig schlafen in Gottes Schutz 🌙'),
    (8, 5, 10, 'Lob Schlaf Dank Trost', 'Gott denkt an dich ✨'),
    (16, 6, 10, 'Vertrauen Dank Ruhe', 'Gott gibt, was du brauchst 🤍'),
    (16, 11, 17, 'Schutz Vertrauen Schlaf', 'Bei Gott bist du sicher 🕊️'),
    (16, 19, 22, 'Hoffnung Führung Dank', 'Er zeigt dir den Weg ✨'),
    (19, 0, 5, 'Lob Ruhe', 'Der Himmel erzählt von Gott ✨'),
    (23, 0, 11, 'Ruhe Schlaf Trost Vertrauen Schutz Führung Angst', 'Der Herr ist mein Hirte 🤍'),
    (23, 0, 7, 'Ruhe Schlaf Trost Vertrauen Schutz Führung Angst', 'Du bist nicht allein 🕊️'),
    (25, 6, 9, 'Führung Vertrauen Hoffnung', 'Gott zeigt dir den Weg 🙏'),
    (27, 0, 4, 'Angst Schutz Vertrauen Hoffnung', 'Der Herr ist mein Licht ✨'),
    (27, 8, 12, 'Ruhe Schutz Trost', 'Geborgen in Gottes Nähe 🤍'),
    (27, 28, 31, 'Hoffnung Vertrauen Angst', 'Sei stark und mutig 🙏'),
    (30, 6, 7, 'Trost Hoffnung Klage Schlaf', 'Am Morgen kommt die Freude ☀️'),
    (30, 16, 20, 'Dank Trost Klage Lob', 'Aus Klage wird Freude ✨'),
    (31, 4, 6, 'Schutz Führung', 'Gott ist dein sicherer Fels 🕊️'),
    (31, 8, 10, 'Vertrauen Schlaf Ruhe', 'Leg dein Leben in Gottes Hände 🤍'),
    (32, 0, 1, 'Vergebung', 'Vergeben und frei 🕊️'),
    (32, 5, 8, 'Vergebung', 'Gott vergibt dir alles 🤍'),
    (32, 11, 16, 'Führung Schutz Vertrauen', 'Gott sieht dich immer 🤍'),
    (34, 6, 11, 'Angst Hoffnung Trost Dank', 'Gott befreit dich von Angst 🕊️'),
    (34, 12, 14, 'Schutz Vertrauen', 'Erlebe, wie gut Gott ist ✨'),
    (34, 27, 29, 'Trost Hoffnung Klage Angst', 'Gott ist dir ganz nah 🤍'),
    (36, 7, 15, 'Lob Dank Ruhe Trost Schutz', 'Gottes Güte ist grenzenlos ✨'),
    (37, 2, 8, 'Vertrauen Führung Ruhe Hoffnung', 'Vertrau Gott dein Leben an 🙏'),
    (42, 0, 1, 'Hoffnung Klage', 'Sehnsucht nach Gott 🤍'),
    (42, 10, 13, 'Klage Trost Hoffnung', 'Wenn dein Herz schwer ist 🕊️'),
    (46, 0, 2, 'Angst Schutz Vertrauen', 'Gott ist deine Zuflucht 🕊️'),
    (61, 3, 6, 'Schutz Angst Trost', 'Zuflucht unter Gottes Flügeln 🕊️'),
    (62, 0, 3, 'Ruhe Schlaf Vertrauen Schutz', 'Bei Gott zur Ruhe kommen 🌙'),
    (62, 8, 16, 'Ruhe Hoffnung Trost Vertrauen', 'Schütte dein Herz bei Gott aus 🤍'),
    (63, 0, 6, 'Lob Dank Hoffnung', 'Gottes Liebe ist mehr als alles ❤️'),
    (63, 9, 14, 'Schlaf Ruhe Schutz Vertrauen', 'Gott hält dich in der Nacht 🌙'),
    (65, 18, 27, 'Dank Lob', 'Gott beschenkt die Erde 🌿'),
    (73, 30, 34, 'Trost Vertrauen Führung Hoffnung', 'Gott hält deine Hand 🤍'),
    (84, 17, 21, 'Lob Vertrauen Schutz Dank', 'Gott ist deine Sonne ☀️'),
    (90, 28, 36, 'Hoffnung Klage Dank', 'Jeden Morgen neue Liebe ☀️'),
    (91, 0, 2, 'Schutz Ruhe Vertrauen Schlaf', 'Ruhe finden bei Gott 🕊️'),
    (91, 10, 16, 'Schutz Trost Angst Schlaf', 'Engel beschützen dich 🤍'),
    (91, 19, 24, 'Hoffnung Trost Schutz', 'Gott sagt: Ich bin bei dir 🙏'),
    (92, 0, 2, 'Dank Lob Schlaf', 'Danke, Gott, für alles 🙏'),
    (92, 9, 13, 'Hoffnung Vertrauen Schutz', 'Bei Gott blühst du auf 🌿'),
    (94, 28, 29, 'Trost Angst Klage', 'Gott tröstet dich 🤍'),
    (100, 0, 8, 'Lob Dank', 'Seine Gnade hört nie auf ✨'),
    (103, 0, 5, 'Lob Dank Vergebung Trost', 'Vergiss nicht, was Gott tut ✨'),
    (103, 9, 16, 'Vergebung Trost Hoffnung', 'Gottes Liebe ist grenzenlos ❤️'),
    (116, 7, 14, 'Trost Dank Klage Hoffnung', 'Gott trocknet deine Tränen 🤍'),
    (118, 4, 6, 'Angst Vertrauen Schutz Klage', 'Gott ist auf deiner Seite 🙏'),
    (121, 0, 12, 'Schutz Schlaf Ruhe Vertrauen Angst Führung', 'Gott passt auf dich auf 🌙'),
    (126, 5, 8, 'Hoffnung Trost Klage', 'Aus Tränen wird Freude ✨'),
    (130, 3, 8, 'Vergebung Hoffnung Klage', 'Bei Gott ist Vergebung 🕊️'),
    (131, 0, 4, 'Ruhe Schlaf Trost', 'Mein Herz ist still 🤍'),
    (138, 11, 13, 'Hoffnung Vertrauen Führung', 'Gott ist für dich da 🤍'),
    (139, 0, 6, 'Vertrauen Trost Ruhe', 'Gott kennt dich ganz genau 🤍'),
    (139, 12, 14, 'Schlaf Angst Trost', 'Kein Dunkel ist zu dunkel ✨'),
    (139, 15, 26, 'Dank Trost Vertrauen Hoffnung Lob Führung', 'Du bist wunderbar gemacht ❤️'),
    (143, 12, 16, 'Führung Vertrauen Hoffnung', 'Gott führt dich gut 🙏'),
    (145, 16, 21, 'Trost Vertrauen Dank Hoffnung', 'Gott hält dich fest 🤍'),
    (145, 22, 27, 'Vertrauen Schutz', 'Gott ist allen nah 🕊️'),
    (146, 7, 14, 'Hoffnung Trost Lob', 'Hoffnung, die trägt ✨'),
    (147, 5, 7, 'Trost Lob Schlaf Klage Hoffnung', 'Gott heilt dein Herz ❤️'),
]


def sentences(words, body_ms):
    """Words after the spoken heading, cut into sentences at . ! ?"""
    result, current = [], []
    for word in words:
        if word[0] < body_ms - LEAD_MS:
            continue
        current.append(word)
        if word[2].rstrip('"«»“”‘’\'').endswith(('.', '!', '?')):
            result.append(current)
            current = []
    if current:
        result.append(current)
    return result


def cut(words, first, last):
    """Start and end in seconds: a breath before the first word, the last word may ring out."""
    index = words.index(first)
    before = words[index - 1][1] if index else 0
    start = max(before, first[0] - LEAD_MS, 0)
    index = words.index(last)
    limit = words[index + 1][0] - GAP_MS if index + 1 < len(words) else last[1] + TAIL_MS
    end = max(last[1], min(last[1] + TAIL_MS, limit))
    return round(start / 1000, 2), round(end / 1000, 2)


def build(words, catalog, starts):
    rows = {}
    for row in catalog:
        match = re.fullmatch(r'PSA_(\d+)\.mp3', row.get('filename', ''))
        if match and row.get('translation') == 'HFA':
            rows[int(match.group(1))] = row
    result = []
    for psalm, first, last, themes, caption in PASSAGES:
        row = rows[psalm]
        timed = words[row['id']]
        parts = sentences(timed, starts.get(row['id'], 0))[first:last + 1]
        if len(parts) != last - first + 1:
            raise SystemExit(f'Psalm {psalm}: Sätze {first} bis {last} fehlen.')
        start, end = cut(timed, parts[0][0], parts[-1][-1])
        if end > row['duration']:
            end = round(row['duration'], 2)
        result.append({'psalm': psalm, 'start': start, 'end': end, 'themes': themes.split(), 'caption': caption,
                       'text': ' '.join(word[2] for part in parts for word in part)})
    return result


def main(argv):
    show = '--zeigen' in argv
    paths = [arg for arg in argv if arg != '--zeigen']
    if len(paths) != 3:
        sys.exit(__doc__)
    words, catalog, starts = (json.loads(Path(path).read_text(encoding='utf-8')) for path in paths)
    passages = build(words, catalog, starts)
    if show:
        for item in passages:
            print(f"Psalm {item['psalm']} · {item['end'] - item['start']:.0f} s · {' '.join(item['themes'])}\n"
                  f"  {item['caption']}\n  {item['text']}\n")
        return
    target = Path(__file__).resolve().parent.parent / 'src' / 'psalmen' / 'passagen.json'
    slim = [{key: value for key, value in item.items() if key != 'text'} for item in passages]
    target.write_text(json.dumps(slim, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    print(f'{len(slim)} Abschnitte nach {target}')


if __name__ == '__main__':
    main(sys.argv[1:])
