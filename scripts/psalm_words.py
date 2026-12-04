"""Word timings for subtitles: transcribes every catalog recording and uploads words.json
(id -> [[start_ms, end_ms, word], ...]) to the psalmen-audio release.

Needs faster-whisper (pip, any venv) and the large-v3-turbo CTranslate2 model:
  <venv>/bin/python scripts/psalm_words.py <workdir> [--model DIR] [--device mps|cpu] [--only ID ...] [--redo]
Already transcribed ids are kept unless --redo is given."""
import argparse
import glob
import json
import re
import subprocess
from pathlib import Path

REPO = 'lou1s19/faithcut-video-ersteller'
TAG = 'psalmen-audio'
MODEL_GLOB = str(Path.home() / '.cache/huggingface/hub/models--deepdml--faster-whisper-large-v3-turbo-ct2/snapshots/*')
SILENCE = re.compile(r'silence_(start|end): ([\d.]+)')


def gh(*args):
    return subprocess.run(['gh', *args, '-R', REPO], check=True, capture_output=True, text=True).stdout


def silences(path):
    log = subprocess.run(['ffmpeg', '-hide_banner', '-i', str(path), '-af', 'silencedetect=n=-40dB:d=0.25',
                          '-f', 'null', '-'], capture_output=True, text=True).stderr
    spans, start = [], None
    for kind, value in SILENCE.findall(log):
        if kind == 'start':
            start = float(value)
        elif start is not None:
            spans.append((start, float(value)))
            start = None
    return spans


def snap_to_speech(words, quiet):
    """Whisper lets a word after a pause start inside the pause; the reader really starts when
    the silence ends, so the subtitle would otherwise appear up to two seconds early."""
    snapped = []
    for start, end, text in words:
        for q_start, q_end in quiet:
            if q_start <= start < q_end and q_end < end:
                start = q_end
                break
        snapped.append([round(start * 1000), round(end * 1000), text])
    return snapped


_assets = None


def assets():
    global _assets
    if _assets is None:
        _assets = gh('release', 'view', TAG, '--json', 'assets', '-q', '.assets[].name').split()
    return _assets


def transcribe(model, work, row):
    audio = work / f"{row['id']}.audio"
    name = next(a for a in assets() if a.startswith(row['id'] + '.'))
    gh('release', 'download', TAG, '-p', name, '-O', str(audio), '--clobber')
    segments, _ = model.transcribe(str(audio), language='de', word_timestamps=True)
    raw = [(float(w.start), float(w.end), w.word.strip()) for s in segments for w in s.words if w.word.strip()]
    words = snap_to_speech(raw, silences(audio))
    audio.unlink(missing_ok=True)
    return words


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('workdir', type=Path)
    parser.add_argument('--model', default=(glob.glob(MODEL_GLOB) or [''])[0])
    parser.add_argument('--device', default='mps')
    parser.add_argument('--only', nargs='*')
    parser.add_argument('--redo', action='store_true')
    args = parser.parse_args()
    from faster_whisper import WhisperModel
    model = WhisperModel(args.model, device=args.device, compute_type='float16' if args.device != 'cpu' else 'int8')
    work = args.workdir
    work.mkdir(parents=True, exist_ok=True)
    catalogs = sorted(a for a in assets() if a.startswith('catalog-'))
    gh('release', 'download', TAG, '-p', catalogs[-1], '-O', str(work / 'catalog.json'), '--clobber')
    rows = json.loads((work / 'catalog.json').read_text())
    known = {}
    if 'words.json' in assets() and not args.redo:
        gh('release', 'download', TAG, '-p', 'words.json', '-O', str(work / 'words-old.json'), '--clobber')
        known = json.loads((work / 'words-old.json').read_text())
    todo = [r for r in rows if r['duration'] < 1200 and (args.redo or r['id'] not in known)
            and (not args.only or r['id'] in args.only)]
    for position, row in enumerate(todo, 1):
        known[row['id']] = transcribe(model, work, row)
        print(f"{position}/{len(todo)} {row['title']}: {len(known[row['id']])} Wörter", flush=True)
    target = work / 'words.json'
    target.write_text(json.dumps(known, ensure_ascii=False, separators=(',', ':')))
    gh('release', 'upload', TAG, str(target), '--clobber')
    print(f'words.json hochgeladen, {len(known)} Aufnahmen')


if __name__ == '__main__':
    main()
