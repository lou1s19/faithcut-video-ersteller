"""Renders one Psalmen-Studio export inside GitHub Actions."""
import json
import os
import subprocess
import sys
import textwrap
from pathlib import Path

FPS = 25


def size(request):
    width, height = (1920, 1080) if request['resolution'] == '1080' else (1280, 720)
    return (height, width) if request['format'] == 'portrait' else (width, height)


def escape_path(path):
    return str(path).replace('\\', '\\\\').replace(':', '\\:').replace("'", "\\'")


def visual_filter(width, height, mode, has_background, title_file, subtitle_file, relaxation=False):
    chain = f'scale={width}:{height}:force_original_aspect_ratio=increase,crop={width}:{height},setsar=1,fps={FPS}'
    if mode == 'motion' and has_background:
        chain += f",zoompan=z='1+0.00015*on':x='iw/2-iw/zoom/2':y='ih/2-ih/zoom/2':d=1:s={width}x{height}:fps={FPS}"
    show = ':enable=between(t\\,0\\,4)' if relaxation else ''
    chain += (f",drawtext=textfile='{escape_path(title_file)}':expansion=none:font=serif:fontcolor=0xF5F0E7"
              f":fontsize={int(width * (.033 if relaxation else .04))}:line_spacing=12:x=(w-text_w)/2:y=(h-text_h)/2+h*0.25{show}"
              ":shadowcolor=black:shadowx=2:shadowy=2")
    chain += (f",drawtext=textfile='{escape_path(subtitle_file)}':expansion=none:font=serif:fontcolor=0xF5F0E7"
              f":fontsize={int(width * .015)}:x=(w-text_w)/2:y=h*0.82{show}:shadowcolor=black:shadowx=2:shadowy=2")
    return chain


def subtitle(translation):
    return 'Hoffnung für alle' if translation == 'HFA' else translation


def ffmpeg(args):
    command = [os.environ.get('FFMPEG_PATH', 'ffmpeg'), '-hide_banner', '-loglevel', 'error', '-y', *args]
    result = subprocess.run(command, capture_output=True, text=True)
    if result.returncode:
        raise RuntimeError(result.stderr[-2000:])


def clip_inputs(request, clip, work, width, height):
    background = work / request['background'] if request.get('background') else None
    if background:
        loop = ['-stream_loop', '-1'] if request['mode'] == 'video' else ['-loop', '1']
        video = [*loop, '-i', str(background)]
    else:
        video = ['-f', 'lavfi', '-i', f'color=c=0x181818:s={width}x{height}:r={FPS}']
    audio = ['-ss', str(clip['start']), '-t', str(clip['end'] - clip['start']), '-i', str(work / 'audio' / clip['id'])]
    return [*video, *audio]


def render_card(work, width, height, label, seconds, name):
    title = work / f'{name}-title.txt'
    title.write_text(label, encoding='utf-8')
    part = work / f'{name}.mp4'
    chain = (f"drawtext=textfile='{escape_path(title)}':expansion=none:font=serif:"
             f"fontcolor=0xF5F0E7:fontsize={int(width * .038)}:"
             "x=(w-text_w)/2:y=(h-text_h)/2:shadowcolor=black:shadowx=2:shadowy=2")
    ffmpeg(['-f', 'lavfi', '-i', f'color=c=0x181818:s={width}x{height}:r={FPS}',
            '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo', '-vf', chain,
            '-t', str(seconds), '-c:v', 'libx264', '-preset', 'veryfast',
            '-tune', 'stillimage', '-crf', '22', '-pix_fmt', 'yuv420p',
            '-c:a', 'aac', '-ar', '48000', '-ac', '2', str(part)])
    return part


def render(request, work, output):
    width, height = size(request)
    parts = []
    total = len(request['clips'])
    relaxing = request.get('relaxation', False)
    if relaxing:
        parts.append(render_card(work, width, height, 'Entspannen mit den Psalmen', 5, 'intro'))
    for index, clip in enumerate(request['clips']):
        length = clip['end'] - clip['start']
        title_file = work / f'title-{index}.txt'
        title_file.write_text('\n'.join(textwrap.wrap(clip['label'], width=28)))
        subtitle_file = work / f'subtitle-{index}.txt'
        subtitle_file.write_text(subtitle(request['translations'][clip['id']]))
        chain = visual_filter(width, height, request['mode'], bool(request.get('background')), title_file, subtitle_file, relaxing)
        pause = 3 if relaxing and index < total - 1 else 0
        if pause:
            chain += f',tpad=stop_mode=clone:stop_duration={pause}'
        part = work / f'part-{index}.mp4'
        ffmpeg([*clip_inputs(request, clip, work, width, height), '-map', '0:v:0', '-map', '1:a:0', '-vf', chain,
                '-af', 'apad', '-t', str(length + pause), '-c:v', 'libx264', '-preset', 'veryfast', '-tune', 'stillimage',
                '-crf', '22', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-ar', '48000', '-ac', '2', str(part)])
        parts.append(part)
        print(f'Abschnitt {index + 1} von {total} fertig', flush=True)
    if relaxing:
        parts.append(render_card(work, width, height, 'Gott ist bei dir', 8, 'outro'))
    listing = work / 'concat.txt'
    listing.write_text('\n'.join(f"file '{part}'" for part in parts))
    combined = work / 'combined.mp4'
    ffmpeg(['-f', 'concat', '-safe', '0', '-i', str(listing), '-c', 'copy', str(combined)])
    if request.get('music'):
        duration = sum(c['end'] - c['start'] for c in request['clips']) + (13 + max(0, total - 1) * 3 if relaxing else 0)
        fade = f',afade=t=in:st=0:d=2,afade=t=out:st={max(0, duration - 3)}:d=3' if relaxing else ''
        mix = (f"[1:a]volume={request['volume']}{fade}[music];[0:a][music]amix=inputs=2:duration=first:normalize=0,"
               "alimiter=limit=0.95[a]")
        ffmpeg(['-i', str(combined), '-stream_loop', '-1', '-i', str(work / request['music']), '-filter_complex', mix,
                '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-movflags', '+faststart', str(output)])
    else:
        ffmpeg(['-i', str(combined), '-c', 'copy', '-movflags', '+faststart', str(output)])


def assemble(folder, name, target):
    """Large uploads arrive as name.part000, name.part001 ... next to or instead of the full file."""
    whole = folder / name
    if whole.exists():
        whole.replace(target)
        return
    parts = sorted(folder.glob(name + '.part*'))
    if not parts:
        raise RuntimeError(f'Datei fehlt im GitHub-Speicher: {name}')
    with target.open('wb') as out:
        for part in parts:
            out.write(part.read_bytes())


def download(tag, pattern, folder):
    subprocess.run(['gh', 'release', 'download', tag, '-p', pattern, '-D', str(folder), '--clobber'], check=True)


def fetch_inputs(request, work):
    incoming = work / 'incoming'
    (work / 'audio').mkdir(parents=True, exist_ok=True)
    incoming.mkdir(parents=True, exist_ok=True)
    for identifier in sorted({clip['id'] for clip in request['clips']}):
        download('psalmen-audio', identifier + '.*', incoming)
        names = {p.name.split('.part')[0] for p in incoming.glob(identifier + '.*')}
        if len(names) != 1:
            raise RuntimeError(f'Aufnahme {identifier} nicht eindeutig im Speicher.')
        assemble(incoming, names.pop(), work / 'audio' / identifier)
    for key in ('background', 'music'):
        if request.get(key):
            download('psalmen-media', request[key] + '*', incoming)
            assemble(incoming, request[key], work / request[key])


def main():
    request = json.loads(os.environ['PSALMEN_REQUEST'])
    work = Path(sys.argv[1])
    output = Path(sys.argv[2])
    fetch_inputs(request, work)
    render(request, work, output)


if __name__ == '__main__':
    main()

