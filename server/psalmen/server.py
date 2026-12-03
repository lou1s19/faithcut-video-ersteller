"""Local media library and FFmpeg rendering service."""
import hashlib
import json
import math
import os
import mimetypes
import re
import shutil
import subprocess
import tempfile
import textwrap
import threading
import uuid
from pathlib import Path
from typing import Literal

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

ROOT = Path(__file__).parent
DATA = Path(os.environ.get('PSALMEN_DATA_DIR', ROOT / 'data'))
for directory in ('audio', 'media', 'exports'):
    (DATA / directory).mkdir(parents=True, exist_ok=True)
CATALOG = DATA / 'catalog.json'
lock = threading.RLock()
render_lock = threading.Lock()
jobs = {}
app = FastAPI()


def read_catalog():
    with lock:
        return json.loads(CATALOG.read_text()) if CATALOG.exists() else []


def save_catalog(rows):
    with lock:
        temporary = CATALOG.with_suffix('.tmp')
        temporary.write_text(json.dumps(rows, ensure_ascii=False, indent=2))
        temporary.replace(CATALOG)


def probe(path):
    result = subprocess.run([os.environ.get('FFPROBE_PATH', 'ffprobe'), '-v', 'error', '-show_format', '-show_streams', '-of', 'json', str(path)], capture_output=True, text=True, timeout=30)
    if result.returncode:
        raise HTTPException(400, 'Diese Mediendatei konnte nicht gelesen werden.')
    return json.loads(result.stdout)


def duration(path):
    value = float(probe(path)['format']['duration'])
    if not math.isfinite(value) or value <= 0:
        raise HTTPException(400, 'Ungültige Audiodauer.')
    return value


class Verse(BaseModel):
    number: int = Field(ge=1)
    start: float = Field(ge=0, allow_inf_nan=False)
    end: float = Field(gt=0, allow_inf_nan=False)


class Metadata(BaseModel):
    title: str = Field(min_length=1, max_length=80)
    translation: Literal['HFA', 'Schlachter 2000'] = 'HFA'
    collection: Literal['Psalmen', 'Neues Testament', 'Weitere Bücher'] = 'Psalmen'
    themes: list[str] = Field(default_factory=list, max_length=20)
    approved: bool = False
    verses: list[Verse] = Field(default_factory=list, max_length=200)


def validate_verses(verses, length):
    previous_end = 0
    previous_number = 0
    for verse in verses:
        if not (previous_end <= verse.start < verse.end <= length + .01) or verse.number <= previous_number:
            raise HTTPException(400, 'Versmarken müssen aufsteigend, überlappungsfrei und innerhalb der Aufnahme liegen.')
        previous_end, previous_number = verse.end, verse.number


@app.get('/api/catalog')
def catalog():
    return read_catalog()


@app.post('/api/audio')
def upload_audio(file: UploadFile = File(...), translation: str = Form('HFA'), collection: str = Form('Psalmen')):
    if translation not in ('HFA', 'Schlachter 2000') or collection not in ('Psalmen', 'Neues Testament', 'Weitere Bücher'):
        raise HTTPException(400, 'Unbekannte Sammlung.')
    with tempfile.NamedTemporaryFile(dir=DATA, suffix='.upload') as temp:
        shutil.copyfileobj(file.file, temp)
        temp.flush()
        length = duration(temp.name)
        with open(temp.name, 'rb') as source:
            digest = hashlib.file_digest(source, 'sha256').hexdigest()
        identifier = hashlib.sha256((digest + translation + collection).encode()).hexdigest()[:24]
        filename = Path(file.filename or 'audio.mp3').name
        match = re.search(r'(?:PSA|Psalm)[_\s-]*0*(\d+)', filename, re.I)
        title = f'Psalm {int(match[1])}' if match else Path(filename).stem
        with lock:
            rows = read_catalog()
            existing = next((row for row in rows if row['id'] == identifier), None)
            if existing:
                return existing
            shutil.copyfile(temp.name, DATA / 'audio' / identifier)
            row = dict(id=identifier, filename=filename, duration=length, title=title, translation=translation, collection=collection, themes=[], approved=False, verses=[])
            rows.append(row)
            save_catalog(rows)
            return row


@app.put('/api/catalog/{identifier}')
def update_metadata(identifier: str, metadata: Metadata):
    with lock:
        rows = read_catalog()
        row = next((row for row in rows if row['id'] == identifier), None)
        if row is None:
            raise HTTPException(404, 'Aufnahme fehlt.')
        validate_verses(metadata.verses, row['duration'])
        row.update(metadata.model_dump())
        save_catalog(rows)
        return row


@app.post('/api/catalog/import')
def import_catalog(entries: list[dict]):
    if len(entries) > 10000:
        raise HTTPException(400, 'Katalog zu groß.')
    with lock:
        rows = read_catalog()
        updated = 0
        for row in rows:
            incoming = next((item for item in entries if item.get('filename') == row['filename'] and item.get('translation') == row['translation']), None)
            if incoming:
                try:
                    metadata = Metadata.model_validate(incoming)
                except ValueError:
                    raise HTTPException(400, 'Ungültiger Katalog.')
                validate_verses(metadata.verses, row['duration'])
                row.update(metadata.model_dump())
                updated += 1
        save_catalog(rows)
        return {'updated': updated}


@app.post('/api/media')
def upload_media(file: UploadFile = File(...)):
    suffix = Path(file.filename or '').suffix.lower()
    if suffix not in ('.jpg', '.jpeg', '.png', '.webp', '.mp4', '.mov', '.webm', '.mp3', '.wav', '.m4a', '.ogg'):
        raise HTTPException(400, 'Nicht unterstütztes Dateiformat.')
    identifier = uuid.uuid4().hex + suffix
    path = DATA / 'media' / identifier
    with path.open('wb') as target:
        shutil.copyfileobj(file.file, target)
    try:
        probe(path)
    except Exception:
        path.unlink(missing_ok=True)
        raise
    return {'id': identifier, 'name': file.filename}


@app.get('/api/audio/{identifier}')
def get_audio(identifier: str):
    if not re.fullmatch('[a-f0-9]{24}', identifier) or not (DATA / 'audio' / identifier).exists():
        raise HTTPException(404)
    row = next((row for row in read_catalog() if row['id'] == identifier), {})
    media_type = mimetypes.guess_type(row.get('filename', 'audio.mp3'))[0] or 'application/octet-stream'
    return FileResponse(DATA / 'audio' / identifier, media_type=media_type)


@app.get('/api/media/{identifier}')
def get_media(identifier: str):
    return FileResponse(media_path(identifier))


def media_path(identifier):
    if not re.fullmatch(r'[a-f0-9]{32}\.[a-z0-9]+', identifier or ''):
        raise HTTPException(400, 'Ungültige Mediendatei.')
    path = DATA / 'media' / identifier
    if not path.is_file():
        raise HTTPException(404, 'Mediendatei fehlt.')
    return path


class Clip(BaseModel):
    id: str
    start: float = Field(ge=0, allow_inf_nan=False)
    end: float = Field(gt=0, allow_inf_nan=False)
    label: str = Field(min_length=1, max_length=80)


class RenderRequest(BaseModel):
    clips: list[Clip] = Field(min_length=1, max_length=150)
    background: str | None = None
    mode: Literal['still', 'motion', 'video'] = 'still'
    music: str | None = None
    volume: float = Field(default=.12, ge=0, le=1, allow_inf_nan=False)
    format: Literal['landscape', 'portrait'] = 'landscape'
    resolution: Literal['720', '1080'] = '1080'


def ffmpeg(args):
    result = subprocess.run([os.environ.get('FFMPEG_PATH', 'ffmpeg'), '-hide_banner', '-loglevel', 'error', '-y', '-threads', '2', *args], capture_output=True, text=True)
    if result.returncode:
        raise RuntimeError(result.stderr[-2000:])


def render(identifier, request, rows):
    job = jobs[identifier]
    try:
        width, height = (1920, 1080) if request.resolution == '1080' else (1280, 720)
        if request.format == 'portrait':
            width, height = height, width
        with tempfile.TemporaryDirectory(dir=DATA) as temporary:
            work = Path(temporary)
            parts = []
            for index, clip in enumerate(request.clips):
                row = rows[clip.id]
                length = clip.end - clip.start
                title = work / 'title.txt'
                title.write_text('\n'.join(textwrap.wrap(clip.label, width=28)))
                subtitle = work / 'subtitle.txt'
                subtitle.write_text('Hoffnung für alle' if row['translation'] == 'HFA' else row['translation'])
                inputs = ['-f', 'lavfi', '-i', f'color=c=0x181818:s={width}x{height}:r=25']
                if request.background:
                    path = media_path(request.background)
                    inputs = (['-stream_loop', '-1'] if request.mode == 'video' else ['-loop', '1']) + ['-i', str(path)]
                inputs += ['-ss', str(clip.start), '-t', str(length), '-i', str(DATA / 'audio' / clip.id)]
                visual = f'scale={width}:{height}:force_original_aspect_ratio=increase,crop={width}:{height},setsar=1,fps=25'
                if request.mode == 'motion' and request.background:
                    visual += f",zoompan=z='1+0.00015*on':x='iw/2-iw/zoom/2':y='ih/2-ih/zoom/2':d=1:s={width}x{height}:fps=25"
                visual += f",drawtext=textfile={title}:expansion=none:font=serif:fontcolor=white:fontsize={int(width*.04)}:line_spacing=12:x=(w-text_w)/2:y=(h-text_h)/2-h*0.035:shadowcolor=black:shadowx=2:shadowy=2"
                visual += f",drawtext=textfile={subtitle}:expansion=none:font=serif:fontcolor=white:fontsize={int(width*.018)}:x=(w-text_w)/2:y=h*0.57:shadowcolor=black:shadowx=2:shadowy=2"
                part = work / f'part-{index}.mp4'
                ffmpeg([*inputs, '-map', '0:v:0', '-map', '1:a:0', '-vf', visual, '-af', 'apad', '-t', str(length), '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '20', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-ar', '48000', '-ac', '2', '-threads', '2', str(part)])
                parts.append(part)
                job.update(progress=round(90 * (index + 1) / len(request.clips)), message=f'Abschnitt {index + 1} von {len(request.clips)} erstellt')
            listing = work / 'concat.txt'
            listing.write_text('\n'.join(f"file '{part}'" for part in parts))
            combined = work / 'combined.mp4'
            ffmpeg(['-f', 'concat', '-safe', '0', '-i', str(listing), '-c', 'copy', str(combined)])
            output = DATA / 'exports' / f'{identifier}.mp4'
            if request.music:
                ffmpeg(['-i', str(combined), '-stream_loop', '-1', '-i', str(media_path(request.music)), '-filter_complex', f'[1:a]volume={request.volume}[music];[0:a][music]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.95[a]', '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-movflags', '+faststart', str(output)])
            else:
                ffmpeg(['-i', str(combined), '-c', 'copy', '-movflags', '+faststart', str(output)])
            job.update(status='done', progress=100, message='Dein Video ist fertig.', url=f'/api/psalmen/exports/{identifier}')
    except Exception as error:
        job.update(status='error', message=f'Export fehlgeschlagen: {error}')
    finally:
        render_lock.release()


@app.post('/api/render')
def create_render(request: RenderRequest):
    if not shutil.which(os.environ.get('FFMPEG_PATH', 'ffmpeg')):
        raise HTTPException(400, 'Bitte FFmpeg auf diesem Rechner installieren, zum Beispiel mit brew install ffmpeg unter macOS.')
    rows = {row['id']: row for row in read_catalog()}
    for clip in request.clips:
        if clip.id not in rows or not clip.start < clip.end <= rows[clip.id]['duration'] + .01:
            raise HTTPException(400, 'Ungültiger Audioausschnitt.')
    if sum(clip.end - clip.start for clip in request.clips) > 14400:
        raise HTTPException(400, 'Maximale Videolänge ist vier Stunden.')
    if request.background:
        background = media_path(request.background)
        is_video = background.suffix in ('.mp4', '.mov', '.webm')
        if (request.mode == 'video') != is_video or not any(s['codec_type'] == 'video' for s in probe(background)['streams']):
            raise HTTPException(400, 'Bitte ein passendes Bild oder Video zum Hintergrundmodus wählen.')
    if request.music and not any(s['codec_type'] == 'audio' for s in probe(media_path(request.music))['streams']):
        raise HTTPException(400, 'Die Musikdatei enthält keine Audiospur.')
    if not render_lock.acquire(blocking=False):
        raise HTTPException(409, 'Ein Export läuft bereits.')
    identifier = uuid.uuid4().hex
    jobs[identifier] = dict(status='running', progress=0, message='Export wird vorbereitet')
    threading.Thread(target=render, args=(identifier, request, rows), daemon=True).start()
    return {'id': identifier}


@app.get('/api/jobs/{identifier}')
def get_job(identifier: str):
    if identifier not in jobs:
        raise HTTPException(404, 'Export nicht gefunden. Der Server wurde möglicherweise neu gestartet.')
    return jobs[identifier]


@app.get('/api/exports/{identifier}')
def export(identifier: str):
    if not re.fullmatch('[a-f0-9]{32}', identifier) or not (DATA / 'exports' / f'{identifier}.mp4').exists():
        raise HTTPException(404)
    return FileResponse(DATA / 'exports' / f'{identifier}.mp4', media_type='video/mp4', filename='psalmen-video.mp4')


from github_catalog import GitHubTarget, load as github_load, save as github_save


@app.post('/api/github/load')
def load_github_catalog(target: GitHubTarget):
    return import_catalog(github_load(target))


@app.post('/api/github/save')
def save_github_catalog(target: GitHubTarget):
    return github_save(target, read_catalog())


@app.get('/api/health')
def health():
    return {'service': 'psalmen', 'instance': os.environ.get('PSALMEN_INSTANCE_ID')}
