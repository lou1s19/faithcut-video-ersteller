"""Word timings for subtitles: transcribes every catalog recording with whisper.cpp and uploads
words.json (id -> [[start_ms, end_ms, word], ...]) to the psalmen-audio release.

Runs on a Mac with whisper-cli and the large-v3-turbo model (installed for `eyes`):
  python3 scripts/psalm_words.py <workdir> [--model PATH] [--only ID ...]
Already transcribed ids are kept, so a rerun only does new recordings."""
import argparse
import glob
import json
import os
import subprocess
from pathlib import Path

REPO = 'lou1s19/faithcut-video-ersteller'
TAG = 'psalmen-audio'
MODEL = Path.home() / '.cache/eyes/models/ggml-large-v3-turbo-q5_0.bin'


def gh(*args, cwd=None):
    return subprocess.run(['gh', *args, '-R', REPO], cwd=cwd, check=True, capture_output=True, text=True).stdout


def words_from_whisper(data):
    words = []
    for item in data['transcription']:
        text = item['text'].strip()
        if text:
            words.append([item['offsets']['from'], item['offsets']['to'], text])
    return words


def transcribe(work, row, model):
    audio = work / f"{row['id']}.audio"
    wav = work / f"{row['id']}.wav"
    name = next(a for a in assets() if a.startswith(row['id'] + '.'))
    gh('release', 'download', TAG, '-p', name, '-O', str(audio), '--clobber')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(audio), '-ar', '16000', '-ac', '1', str(wav)], check=True)
    out = work / row['id']
    subprocess.run(['whisper-cli', '-m', str(model), '-l', 'de', '-ml', '1', '-sow', '-ojf', '-np',
                    '-of', str(out), '-f', str(wav)], check=True, capture_output=True)
    words = words_from_whisper(json.loads(Path(f'{out}.json').read_text()))
    for path in (audio, wav, Path(f'{out}.json')):
        path.unlink(missing_ok=True)
    return words


_assets = None


def assets():
    global _assets
    if _assets is None:
        _assets = gh('release', 'view', TAG, '--json', 'assets', '-q', '.assets[].name').split()
    return _assets


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('workdir', type=Path)
    parser.add_argument('--model', type=Path, default=MODEL)
    parser.add_argument('--only', nargs='*')
    args = parser.parse_args()
    work = args.workdir
    work.mkdir(parents=True, exist_ok=True)
    catalogs = sorted(a for a in assets() if a.startswith('catalog-'))
    gh('release', 'download', TAG, '-p', catalogs[-1], '-O', str(work / 'catalog.json'), '--clobber')
    rows = json.loads((work / 'catalog.json').read_text())
    known = {}
    if 'words.json' in assets():
        gh('release', 'download', TAG, '-p', 'words.json', '-O', str(work / 'words-old.json'), '--clobber')
        known = json.loads((work / 'words-old.json').read_text())
    todo = [r for r in rows if r['duration'] < 1200 and r['id'] not in known and (not args.only or r['id'] in args.only)]
    for position, row in enumerate(todo, 1):
        known[row['id']] = transcribe(work, row, args.model)
        print(f"{position}/{len(todo)} {row['title']}: {len(known[row['id']])} Wörter", flush=True)
    target = work / 'words.json'
    target.write_text(json.dumps(known, ensure_ascii=False, separators=(',', ':')))
    gh('release', 'upload', TAG, str(target), '--clobber')
    print(f'words.json hochgeladen, {len(known)} Aufnahmen')


if __name__ == '__main__':
    main()
