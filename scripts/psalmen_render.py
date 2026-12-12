"""Renders one Psalmen-Studio export inside GitHub Actions."""
import hashlib
import itertools
import json
import math
import os
import random
import re
import subprocess
import sys
import textwrap
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

FPS = 25
SAMPLE_RATE = 48000
INTRO_SECONDS = 5
OUTRO_SECONDS = 8
PAUSE_SECONDS = 3
CROSSFADE_SECONDS = 1.5
TITLE_FADE_SECONDS = 1.5
KEN_BURNS_ZOOM = 0.06
CHANNEL_HANDLE = '@hoffnungaufjesus'
# Measured on the 2-CPU runner: a Ken-Burns photo renders at about 1.5x realtime, so 90 weighted
# seconds per chunk is about one minute of rendering. 19 chunks plus the finish job that starts
# alongside them stay within GitHub's 20 concurrent jobs.
CHUNK_SECONDS = 90
# GitHub runs at most 20 jobs at once per account; with 19 parts one part waited 75 s for a runner.
MAX_CHUNKS = 17
# A looping stock video costs about twice the CPU of a Ken-Burns photo per frame (decode plus x264 on
# real motion), so its frames count double when chunks are cut.
VIDEO_WEIGHT = 2
STOCK_RELEASE = 'psalmen-stock'
STOCK_ID = re.compile(r'pb-(photo|video)-\d+')
TEXT_COLOR = '0xF5F0E7'
# One lookup pass in YUV: slightly darker, less saturated, chroma nudged towards warm. Much cheaper
# per frame than eq plus colorbalance, which matters for long looping stock videos.
GRADE = ("lutyuv=y='val*0.92+3':u='(val-128)*0.84+125':v='(val-128)*0.84+131',"
         'vignette=angle=PI/5')
STYLES = ('ruhig', 'jesus', 'natur')
TIKTOK_RELEASE = 'psalmen-tiktok'
TIKTOK_MANIFEST = 'tiktok.json'
TIKTOK_FILE = re.compile(r't[jv]-[A-Za-z0-9_-]+\.(jpg|mp4)')
WORDS_FILE = 'words.json'
# Must match STYLE_PACING in src/psalmen/selection.js.
STYLE_PAUSE_SECONDS = 1.0
STYLE_TAIL_SECONDS = 0.8
STYLE_SHOT_FRAMES = 125
STYLE_XFADE_FRAMES = 20
JESUS_ZOOM = 0.04
FADE_IN_FRAMES = 25
INTRO_FRAMES = 75
# The intro picture fades in from black, stands, then dips through black into the first clip:
# INTRO_DIP_FRAMES to fade out after INTRO_FRAMES, the same again for the clip to fade in.
INTRO_FADE_IN_FRAMES = 50
INTRO_DIP_FRAMES = 8
# Natur: the track starts with the video, from its very first note. Only silence before that
# note is cut, and the fades are just long enough to avoid a click.
NATUR_MUSIC_LEAD = 'silenceremove=start_periods=1:start_threshold=-50dB'
NATUR_MUSIC_FADE_IN = 0.1
NATUR_MUSIC_FADE_OUT = 0.6
# With a `rotation` in the request the shots walk through one fixed shuffled deck, so exports
# that follow each other show different clips and start differently.
ROTATION_ROUNDS = 50
# The natur window is a full-width square: the clips are 1080x1080, so nothing is scaled or cropped.
NATUR_WINDOW_RATIO = 1.0
# Share of the window the white bar with the opening line takes above the intro picture.
HOOK_BAR_SHARE = 0.21
# Natur: the voice waits this long, with or without an intro picture.
INTRO_LEAD_SECONDS = 1.0
# Natur clips: a little more colour and slightly darker, so the white subtitles stand out.
NATUR_GRADE = 'eq=saturation=1.25:brightness=-0.05'
HOOK_UNTIL_FRAME = INTRO_FRAMES
HOOK_FADE_MS = 300
STARTS_FILE = 'starts.json'
CLIP_FADE_SECONDS = 0.05
# The heading ends shortly before the body starts; this keeps the breath before the first word.
BODY_START_MARGIN = 0.15
FADE_OUT_FRAMES = 38
# Clips that lie on their side in the psalmen-tiktok release (landscape footage saved as portrait).
SIDEWAYS_CLIPS = {'tv-6bdea94b108e.mp4', 'tv-6b1e6681b10f.mp4', 'tv-2bff7ae30d16.mp4', 'tv-8b415894fdfb.mp4'}
# TikTok plays next to loud videos; the readings alone sit near -24 LUFS.
STYLE_LOUDNESS = 'loudnorm=I=-16:TP=-1.5:LRA=11'
SERIF = 'Liberation Serif'
SANS = 'DejaVu Sans'
ENCODE = ['-an', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '21', '-pix_fmt', 'yuv420p',
          '-r', str(FPS), '-video_track_timescale', '12800']


def size(request):
    width, height = (1920, 1080) if request['resolution'] == '1080' else (1280, 720)
    return (height, width) if request['format'] == 'portrait' else (width, height)


def escape_path(path):
    return str(path).replace('\\', '\\\\').replace(':', '\\:').replace("'", "\\'")


def background_plan(request):
    plan = request.get('backgroundPlan')
    if not plan:
        return None
    if not isinstance(plan, list) or len(plan) != len(request['clips']):
        raise ValueError('backgroundPlan braucht genau einen Eintrag pro Abschnitt.')
    for entry in plan:
        if not isinstance(entry, str) or not STOCK_ID.fullmatch(entry):
            raise ValueError(f'Ungültiger Hintergrund im backgroundPlan: {entry!r}')
    return plan


def stock_name(identifier):
    return identifier + ('.mp4' if identifier.startswith('pb-video-') else '.jpg')


def clip_background(request, work, index):
    """Returns (path, kind) with kind in kenburns, still, video, color."""
    plan = background_plan(request)
    if plan:
        name = stock_name(plan[index])
        return work / 'stock' / name, 'video' if name.endswith('.mp4') else 'kenburns'
    if request.get('background'):
        kind = {'video': 'video', 'motion': 'kenburns'}.get(request.get('mode'), 'still')
        return work / request['background'], kind
    return None, 'color'


def timeline(lengths, relaxing, crossfade=CROSSFADE_SECONDS):
    """Plans video segments in frames so that crossfades never change the total length.

    Each segment except the last runs `xfade` frames past the next segment's start; that overlap
    is blended, so the sum stays at intro + readings + pauses + outro exactly as in selection.js.
    """
    count = len(lengths)
    lead = INTRO_SECONDS if relaxing else 0
    pause = PAUSE_SECONDS if relaxing else 0
    readings, cursor = [], lead
    for length in lengths:
        readings.append(cursor)
        cursor += length + pause
    total = cursor - pause + (OUTRO_SECONDS if relaxing else 0) if count else 0
    xfade = round((min(crossfade, pause) if relaxing else crossfade) * FPS)
    fade = xfade / FPS

    starts, kinds = [], []
    if relaxing:
        starts.append(0)
        kinds.append(('intro', None))
    for index in range(count):
        if relaxing:
            start = INTRO_SECONDS - fade if index == 0 else readings[index] - pause + (pause - fade) / 2
        else:
            start = 0 if index == 0 else readings[index] - fade / 2
        starts.append(start)
        kinds.append(('clip', index))
    if relaxing:
        starts.append(total - OUTRO_SECONDS)
        kinds.append(('outro', None))

    total_frames = round(total * FPS)
    start_frames = [round(s * FPS) for s in starts]
    for _ in range(2):
        segments = []
        for position, (kind, clip) in enumerate(kinds):
            last = position == len(kinds) - 1
            end = total_frames if last else start_frames[position + 1] + xfade
            segments.append({'kind': kind, 'clip': clip, 'start': start_frames[position],
                             'frames': end - start_frames[position],
                             'head': xfade if position else 0, 'tail': 0 if last else xfade})
        if all(s['frames'] - s['head'] - s['tail'] >= 1 for s in segments):
            break
        xfade = 0

    for segment in segments:
        offset = segment['start'] / FPS
        seconds = segment['frames'] / FPS
        if segment['kind'] == 'clip':
            begin = readings[segment['clip']] - offset
            segment['text'] = (begin, begin + lengths[segment['clip']])
        elif segment['kind'] == 'intro':
            segment['text'] = (0.4, min(INTRO_SECONDS, seconds))
        else:
            segment['text'] = (segment['head'] / FPS + 0.3, seconds - 0.6)
    return {'total': total, 'frames': total_frames, 'xfade': xfade, 'segments': segments,
            'readings': readings, 'pacing': relaxed_pacing(relaxing)}


def relaxed_pacing(relaxing):
    return (INTRO_SECONDS, PAUSE_SECONDS, OUTRO_SECONDS) if relaxing else (0, 0, 0)


def audio_pieces(lengths, relaxing, pacing=None):
    lead, pause, tail = pacing or relaxed_pacing(relaxing)
    pieces = []
    for index in range(len(lengths)):
        gap = lead if index == 0 else pause
        if gap:
            pieces.append(('silence', gap))
        pieces.append(('clip', index))
    if tail and lengths:
        pieces.append(('silence', tail))
    return pieces


def fade_alpha(start, end, fade=TITLE_FADE_SECONDS):
    fade = max(0.04, min(fade, (end - start) / 2))
    a, b = f'{start:.3f}', f'{end:.3f}'
    f = f'{fade:.3f}'
    return (f"if(lt(t,{a}),0,if(lt(t,{a}+{f}),(t-{a})/{f},"
            f"if(lt(t,{b}-{f}),1,if(lt(t,{b}),({b}-t)/{f},0))))")


def drawtext(text_file, font, fontsize, color, y, shadow, alpha=None, window=None):
    chain = (f"drawtext=textfile='{escape_path(text_file)}':expansion=none:font={font}:fontcolor={color}"
             f":fontsize={fontsize}:line_spacing={max(4, fontsize // 4)}:x=(w-text_w)/2:y={y}:{shadow}")
    if alpha:
        chain += f":alpha='{alpha}'"
    if window:
        chain += f":enable='between(t,{window[0]:.3f},{window[1]:.3f})'"
    return chain


def base_filter(kind, width, height, frames, first=0, loop_at=0.0, zoom_by=KEN_BURNS_ZOOM, grade=True):
    """Photos arrive already scaled and graded by prepared_photo; only the motion happens here.
    `first` is the segment frame a piece starts at, so a zoom split across pieces stays continuous;
    `loop_at` is where a stock video stands then, so the 25 fps grid hits the same source frames."""
    if kind == 'kenburns':
        zoom = f'1+{zoom_by}*(on+{first})/{max(frames - 1, 1)}'
        return (f"zoompan=z='{zoom}':x='iw/2-iw/zoom/2':y='ih/2-ih/zoom/2':d=1:s={width}x{height}:fps={FPS}")
    cover = (f'scale={width}:{height}:force_original_aspect_ratio=increase:flags=lanczos,'
             f'crop={width}:{height},setsar=1')
    if kind == 'still':
        return 'setsar=1'
    if kind == 'video':
        # Timestamps stay those of the file (-copyts in source_input) and the 25 fps grid starts at 0,
        # so every piece picks exactly the source frames an unsplit render picks; frames before the
        # piece are padding from the seek and get trimmed before the grade.
        return (f'{cover},fps={FPS}:start_time=0,trim=start_frame={round(loop_at * FPS)}'
                + (f',{GRADE}' if grade else ''))
    return f'{cover},fps={FPS}'


def segment_filter(width, height, kind, segment, title_file, handle_file, card, relaxing, first=0, end=None,
                   loop_at=0.0):
    frames = segment['frames']
    end = frames if end is None else end
    seconds = frames / FPS
    # Timestamps are shifted to segment time, so title fade, enable window and intro/outro fades
    # land on the same frames whichever piece of the segment is rendered.
    chain = (base_filter(kind, width, height, frames, first, loop_at)
             + f',trim=end_frame={end - first},setpts=PTS-STARTPTS+{first}/({FPS}*TB)')
    window = segment['text']
    # Sized on the short side so a 9:16 TikTok gets the same readable text as a 16:9 video.
    short = min(width, height)
    # The intro line is long; on 9:16 it must also stay narrow enough to keep a margin.
    size_text = int(min(short * .064, width * .05) if card else short * .058)
    y = '(h-text_h)/2'
    chain += ',' + drawtext(title_file, 'serif', size_text, TEXT_COLOR, y,
                            'shadowcolor=black@0.6:shadowx=0:shadowy=3:borderw=2:bordercolor=black@0.35',
                            fade_alpha(*window), (window[0], window[1]))
    chain += ',' + drawtext(handle_file, 'sans', max(10, int(short * .025)), f'{TEXT_COLOR}@0.7',
                            'h*0.92-text_h/2', 'shadowcolor=black@0.35:shadowx=1:shadowy=1')
    if relaxing and segment['kind'] == 'intro':
        chain += ',fade=t=in:st=0:d=1.5'
    if relaxing and segment['kind'] == 'outro':
        chain += f',fade=t=out:st={max(0, seconds - 2.5):.3f}:d=2.5'
    return chain + ',setpts=PTS-STARTPTS,format=yuv420p'


def photo_scale(kind):
    # zoompan crops at whole input pixels; working at 3x size keeps that rounding below a third
    # of an output pixel, so the slow zoom does not shake.
    return 3 if kind == 'kenburns' else 1


def photo_filter(kind, width, height, grade=True):
    scale = photo_scale(kind)
    w, h = width * scale, height * scale
    return (f'scale={w}:{h}:force_original_aspect_ratio=increase:flags=lanczos,crop={w}:{h},setsar=1'
            + (f',{GRADE}' if grade else ''))


def prepared_photo(kind, path, width, height, grade=True):
    """Scales and grades a photo once and stores it as raw YUV. FFmpeg then reads it as a paced
    image stream: an endless loop filter inside the graph ran ahead of the encoders and filled 8 GB
    on the runner (FFmpeg 6.1). Raw instead of JPEG because -loop 1 decodes the file again for every
    frame, and a 5760x3240 JPEG decode cost more than zoompan and x264 together."""
    target = path.with_name(f"{path.stem}-{kind}-{width}x{height}{'' if grade else '-plain'}.yuv")
    if not target.exists():
        ffmpeg(['-i', str(path), '-vf', photo_filter(kind, width, height, grade), '-frames:v', '1',
                '-f', 'rawvideo', '-pix_fmt', 'yuv420p', str(target)])
    return target


def loop_start(first, loop_seconds):
    """Where a looping stock video stands at segment frame `first`."""
    return (first / FPS) % loop_seconds if loop_seconds > 0 else 0.0


def source_input(kind, path, seconds, width, height, loop_at=0.0):
    duration = f'{seconds + 1:.3f}'
    if kind in ('kenburns', 'still'):
        scale = photo_scale(kind)
        return ['-loop', '1', '-framerate', str(FPS), '-t', duration, '-f', 'image2', '-c:v', 'rawvideo',
                '-pixel_format', 'yuv420p', '-video_size', f'{width * scale}x{height * scale}', '-i', str(path)]
    if kind == 'video':
        # One frame early, so the source frame nearest to the piece start is still decoded.
        seek = max(0.0, loop_at - 1 / FPS)
        return ['-copyts', '-stream_loop', '-1', '-ss', f'{seek:.6f}', '-t', f'{seconds + 2:.3f}', '-i', str(path)]
    return ['-f', 'lavfi', '-t', duration, '-i', f'color=c=0x181818:s={width}x{height}:r={FPS}']


def unit_parts(segment, first, end):
    """Cuts segment frames [first, end) into head and tail, which get blended with the neighbours,
    and a body piece that is copied as is."""
    head, tail_start = segment['head'], segment['frames'] - segment['tail']
    if 0 < first < head or tail_start < end < segment['frames'] or 0 < end < head or tail_start < first < segment['frames']:
        raise ValueError(f'Schnitt in einer Überblendung: {first}..{end}')
    parts = []
    if first < head:
        parts.append(('head', first, head))
    if max(first, head) < min(end, tail_start):
        parts.append(('body', max(first, head), min(end, tail_start)))
    if end > tail_start:
        parts.append(('tail', tail_start, end))
    return parts


def split_outputs(segment):
    return unit_parts(segment, 0, segment['frames'])


def ffmpeg(args):
    command = [os.environ.get('FFMPEG_PATH', 'ffmpeg'), '-hide_banner', '-loglevel', 'error', '-y', *args]
    result = subprocess.run(command, capture_output=True, text=True)
    if result.returncode:
        raise RuntimeError(result.stderr[-2000:])


def probe_duration(path):
    result = subprocess.run([os.environ.get('FFPROBE_PATH', 'ffprobe'), '-v', 'error', '-show_entries',
                             'format=duration', '-of', 'csv=p=0', str(path)], capture_output=True, text=True)
    return float(result.stdout.strip() or 0)


def segment_background_index(segment, clip_count):
    if segment['kind'] == 'clip':
        return segment['clip']
    return 0 if segment['kind'] == 'intro' else clip_count - 1


def segment_label(request, segment):
    if segment['kind'] == 'clip':
        return '\n'.join(textwrap.wrap(request['clips'][segment['clip']]['label'], width=28))
    return 'Entspannen mit den Psalmen' if segment['kind'] == 'intro' else 'Gott ist bei dir'


def piece_path(folder, position, part, first=0):
    suffix = f'body-{first:05d}' if part == 'body' else part
    return folder / f'seg-{position:03d}-{suffix}.mp4'


def segment_source(request, work, segment):
    if segment['kind'] == 'shot' and segment['source'] == 'intro':
        return work / segment['file'], 'still'
    if segment['kind'] == 'shot':
        return work / 'tiktok' / segment['file'], segment['source']
    return clip_background(request, work, segment_background_index(segment, len(request['clips'])))


def render_unit(request, work, pieces, width, height, plan, unit, relaxing, handle_file, subtitles=None):
    position, first, end = unit
    segment = plan['segments'][position]
    if segment['kind'] == 'shot':
        path, kind = segment_source(request, work, segment)
        canvas = shot_canvas(segment, width, height)
        loop_at = 0.0
        if kind in ('kenburns', 'still'):
            path = prepared_photo(kind, path, *canvas, grade=shot_grade(segment))
        else:
            loop_at = loop_start(first, probe_duration(path))
        chain = shot_filter(width, height, kind, segment, subtitles, first, end, loop_at)
        encode_parts(pieces, position, segment, chain, first, end,
                     source_input(kind, path, (end - first) / FPS, *canvas, loop_at))
        return
    title_file = work / f'seg-{position:03d}-title.txt'
    title_file.write_text(segment_label(request, segment), encoding='utf-8')
    path, kind = clip_background(request, work, segment_background_index(segment, len(request['clips'])))
    loop_at = 0.0
    if kind in ('kenburns', 'still'):
        path = prepared_photo(kind, path, width, height)
    elif kind == 'video':
        loop_at = loop_start(first, probe_duration(path))
    chain = segment_filter(width, height, kind, segment, title_file, handle_file,
                           segment['kind'] != 'clip', relaxing, first, end, loop_at)
    encode_parts(pieces, position, segment, chain, first, end,
                 source_input(kind, path, (end - first) / FPS, width, height, loop_at))


def encode_parts(pieces, position, segment, chain, first, end, source):
    parts = unit_parts(segment, first, end)
    graph = f'[0:v]{chain},split={len(parts)}' + ''.join(f'[s{i}]' for i in range(len(parts)))
    outputs = []
    for i, (part, part_first, part_end) in enumerate(parts):
        graph += (f';[s{i}]trim=start_frame={part_first - first}:end_frame={part_end - first},'
                  f'setpts=PTS-STARTPTS[o{i}]')
        outputs += ['-map', f'[o{i}]', *ENCODE, str(piece_path(pieces, position, part, part_first))]
    ffmpeg([*source, '-filter_complex', graph, *outputs])


def render_crossfade(tail, head, frames, target):
    graph = (f'[0:v]settb=AVTB,fps={FPS}[a];[1:v]settb=AVTB,fps={FPS}[b];'
             f'[a][b]xfade=transition=fade:duration={frames / FPS:.3f}:offset=0,trim=end_frame={frames}[v]')
    # -frames:v as well: FFmpeg 6.0 writes one extra frame after the trim, which adds up over many blends.
    ffmpeg(['-i', str(tail), '-i', str(head), '-filter_complex', graph, '-map', '[v]', *ENCODE,
            '-frames:v', str(frames), str(target)])


def render_audio(request, work, lengths, pacing):
    pieces = []
    for number, (kind, value) in enumerate(audio_pieces(lengths, False, pacing)):
        target = work / f'audio-{number}.wav'
        seconds = value if kind == 'silence' else lengths[value]
        samples = round(seconds * SAMPLE_RATE)
        if kind == 'silence':
            source = ['-f', 'lavfi', '-i', f'anullsrc=r={SAMPLE_RATE}:cl=stereo']
        else:
            clip = request['clips'][value]
            source = ['-ss', str(clip['start']), '-t', str(lengths[value]), '-i', str(work / 'audio' / clip['id'])]
        # A passage starts and ends inside a recording; two short fades keep the cuts free of clicks.
        edges = (f',afade=t=in:d={CLIP_FADE_SECONDS},afade=t=out:st={max(0.0, seconds - CLIP_FADE_SECONDS):.3f}'
                 f':d={CLIP_FADE_SECONDS}' if kind == 'clip' else '')
        ffmpeg([*source, '-vn', '-af', f'aresample={SAMPLE_RATE}{edges},apad,atrim=end_sample={samples}',
                '-ar', str(SAMPLE_RATE), '-ac', '2', '-c:a', 'pcm_s16le', str(target)])
        pieces.append(target)
    listing = work / 'audio.txt'
    listing.write_text('\n'.join(f"file '{p.resolve()}'" for p in pieces))
    combined = work / 'speech.wav'
    ffmpeg(['-f', 'concat', '-safe', '0', '-i', str(listing), '-c', 'copy', str(combined)])
    return combined


def loudness_filter(style):
    """loudnorm works at 192 kHz internally, so the rate is set back afterwards."""
    return '' if style == 'ruhig' else f'{STYLE_LOUDNESS},aresample={SAMPLE_RATE}'


def music_filter(volume, total, style='ruhig'):
    loud = loudness_filter(style)
    natur = style == 'natur'
    fade_in, out = (NATUR_MUSIC_FADE_IN, NATUR_MUSIC_FADE_OUT) if natur else (3, 4)
    fade_out = max(0.0, total - out)
    lead = f'{NATUR_MUSIC_LEAD},' if natur else ''
    return (f'[1:a]{lead}aresample={SAMPLE_RATE},volume={volume},afade=t=in:st=0:d={fade_in:g},'
            f'afade=t=out:st={fade_out:.3f}:d={out:g}[music];'
            '[0:a][music]amix=inputs=2:duration=first:dropout_transition=0:normalize=0,'
            + (loud + ',' if loud else '') + 'alimiter=limit=0.95[a]')


def request_style(request):
    style = request.get('style') or 'ruhig'
    if style not in STYLES:
        raise ValueError(f'Unbekannter Stil: {style!r}')
    return style


def request_plan(request):
    lengths = [clip['end'] - clip['start'] for clip in request['clips']]
    style = request_style(request)
    if style != 'ruhig':
        intro = request.get('intro') if style == 'natur' else None
        bar = bool(intro and clean_text(request.get('hook') or ''))
        return False, lengths, style_timeline(lengths, style, tiktok_files(style), shot_seed(request), intro, bar,
                                              request.get('rotation'))
    relaxing = bool(request.get('relaxation', False))
    return relaxing, lengths, timeline(lengths, relaxing)


def worker_count():
    try:
        return max(1, len(os.sched_getaffinity(0)))
    except AttributeError:
        return max(1, os.cpu_count() or 1)


def segment_weight(request, segment):
    """Render cost per frame: a looping stock video costs about twice a Ken-Burns photo."""
    _, kind = segment_source(request, Path('.'), segment)
    return VIDEO_WEIGHT if kind == 'video' else 1


def chunk_count(total_weight, max_chunks=MAX_CHUNKS, chunk_seconds=CHUNK_SECONDS):
    return max(1, min(max_chunks, math.ceil(total_weight / (chunk_seconds * FPS))))


def timeline_regions(plan):
    """The output in frame order: crossfade s blends the tail of s-1 into the head of s, body s is
    segment s alone. Chunks may only be cut at region borders or inside a body."""
    regions = []
    for position, segment in enumerate(plan['segments']):
        start = segment['start']
        if segment['head']:
            regions.append(('xfade', position, start, start + segment['head']))
        regions.append(('body', position, start + segment['head'], start + segment['frames'] - segment['tail']))
    return regions


def chunk_cuts(plan, weights, count):
    """Output frames where chunks begin and end, chosen so every chunk has about the same render cost."""
    regions = timeline_regions(plan)
    rates = [weights[s] if kind == 'body' else weights[s - 1] + weights[s] for kind, s, _, _ in regions]
    costs = [(end - start) * rate for (_, _, start, end), rate in zip(regions, rates)]
    total = sum(costs)
    cuts, before, index = [0], 0, 0
    for k in range(1, count):
        target = total * k / count
        while index < len(regions) - 1 and before + costs[index] <= target:
            before += costs[index]
            index += 1
        kind, _, start, end = regions[index]
        if kind == 'body':
            cut = min(end, start + round((target - before) / rates[index]))
        else:
            cut = start if target - before < costs[index] / 2 else end
        if cut > cuts[-1] and cut < plan['frames']:
            cuts.append(cut)
    return cuts + [plan['frames']]


def chunk_units(plan, first, end):
    """Segment frame ranges a chunk of output frames [first, end) has to render."""
    units = []
    for position, segment in enumerate(plan['segments']):
        a = max(0, first - segment['start'])
        b = min(segment['frames'], end - segment['start'])
        if a < b:
            units.append((position, a, b))
    return units


def split_units(plan, units, pieces):
    """Splits bodies so a chunk has about `pieces` units of similar size for the worker pool."""
    total = sum(b - a for _, a, b in units)
    target = max(FPS, math.ceil(total / max(1, pieces)))
    result = []
    for position, a, b in units:
        segment = plan['segments'][position]
        low, high = max(a, segment['head']), min(b, segment['frames'] - segment['tail'])
        count = max(1, round((b - a) / target))
        cuts = sorted({c for c in (min(high, max(low, a + round((b - a) * i / count))) for i in range(1, count))
                       if a < c < b})
        bounds = [a, *cuts, b]
        result += [(position, x, y) for x, y in zip(bounds, bounds[1:])]
    return result


def chunk_sequence(plan, units):
    """Order of a chunk's finished pieces; tails never appear alone, only inside the next crossfade."""
    sequence = []
    for position, a, b in sorted(units):
        for part, part_first, _ in unit_parts(plan['segments'][position], a, b):
            if part == 'head':
                sequence.append(('xfade', position, 0))
            elif part == 'body':
                sequence.append(('body', position, part_first))
    return sequence


def plan_chunks(request, plan):
    weights = [segment_weight(request, segment) for segment in plan['segments']]
    total = sum(segment['frames'] * weight for segment, weight in zip(plan['segments'], weights))
    cuts = chunk_cuts(plan, weights, chunk_count(total))
    return [chunk_units(plan, first, end) for first, end in zip(cuts, cuts[1:])]


def chunk_path(folder, index):
    return folder / f'teil-{index}.mp4'


def concat(files, listing, output, extra=()):
    listing.write_text('\n'.join(f"file '{Path(part).resolve()}'" for part in files))
    ffmpeg(['-f', 'concat', '-safe', '0', '-i', str(listing), *extra, str(output)])


def render_chunk(request, work, output, index):
    """Renders one contiguous stretch of the video, crossfades inside it included, as one file."""
    width, height = size(request)
    relaxing, _, plan = request_plan(request)
    workers = worker_count()
    units = split_units(plan, plan_chunks(request, plan)[index], workers)
    pieces = work / 'pieces'
    pieces.mkdir(parents=True, exist_ok=True)
    handle_file = work / 'handle.txt'
    handle_file.write_text(request.get('channel') or CHANNEL_HANDLE, encoding='utf-8')
    subtitles = None
    if request_style(request) != 'ruhig':
        subtitles = work / 'untertitel.ass'
        subtitles.write_text(build_ass(request, plan, load_words(work), width, height), encoding='utf-8')
    # Prepared before the pool starts, so two units on the same photo never write the same file.
    photos = {}
    for position in sorted({unit[0] for unit in units}):
        segment = plan['segments'][position]
        path, kind = segment_source(request, work, segment)
        if kind in ('kenburns', 'still'):
            canvas = shot_canvas(segment, width, height)
            grade = shot_grade(segment) if segment['kind'] == 'shot' else True
            photos[(kind, str(path), canvas, grade)] = (kind, path, canvas, grade)
    with ThreadPoolExecutor(max_workers=workers) as pool:
        for job in [pool.submit(prepared_photo, kind, path, *canvas, grade)
                    for kind, path, canvas, grade in photos.values()]:
            job.result()
    order = sorted(units, key=lambda unit: (unit[1] - unit[2], unit))
    with ThreadPoolExecutor(max_workers=workers) as pool:
        jobs = [pool.submit(render_unit, request, work, pieces, width, height, plan, unit, relaxing, handle_file,
                            subtitles)
                for unit in order]
        for done, job in enumerate(as_completed(jobs), 1):
            job.result()
            print(f'Stück {done} von {len(units)} fertig', flush=True)
    files, blends = [], []
    for kind, position, first in chunk_sequence(plan, units):
        if kind == 'body':
            files.append(piece_path(pieces, position, 'body', first))
            continue
        blend = pieces / f'xfade-{position:03d}.mp4'
        blends.append((piece_path(pieces, position - 1, 'tail'), piece_path(pieces, position, 'head'), blend))
        files.append(blend)
    with ThreadPoolExecutor(max_workers=workers) as pool:
        for job in [pool.submit(render_crossfade, tail, head, plan['xfade'], blend) for tail, head, blend in blends]:
            job.result()
    output.parent.mkdir(parents=True, exist_ok=True)
    concat(files, work / 'chunk.txt', output, ['-c', 'copy'])


def render_sound(request, work, output):
    _, lengths, plan = request_plan(request)
    speech = render_audio(request, work, lengths, plan['pacing'])
    style = request_style(request)
    args = ['-i', str(speech)]
    if request.get('music'):
        args += ['-stream_loop', '-1', '-i', str(work / request['music']),
                 '-filter_complex', music_filter(request['volume'], plan['total'], style), '-map', '[a]']
    else:
        args += ['-map', '0:a']
        if loudness_filter(style):
            args += ['-af', loudness_filter(style)]
    output.parent.mkdir(parents=True, exist_ok=True)
    ffmpeg([*args, '-ar', str(SAMPLE_RATE), '-c:a', 'aac', '-b:a', '192k', str(output)])


def finish(request, chunks, sound, output):
    _, _, plan = request_plan(request)
    files = [chunk_path(chunks, index) for index in range(len(plan_chunks(request, plan)))]
    missing = [str(path) for path in files if not path.exists()]
    if missing:
        raise RuntimeError('Teile fehlen: ' + ', '.join(missing[:5]))
    concat(files, chunks / 'video.txt', output,
           ['-i', str(sound), '-map', '0:v', '-map', '1:a', '-c', 'copy', '-movflags', '+faststart'])
    actual = probe_duration(output)
    print(f'Videolänge {actual:.2f} s, geplant {plan["total"]:.2f} s', flush=True)
    if abs(actual - plan['total']) > 0.5:
        print(f'::warning::Videolänge weicht um {actual - plan["total"]:.2f} s ab', flush=True)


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


def chunk_backgrounds(request, plan, units):
    if request_style(request) != 'ruhig':
        shots = [plan['segments'][unit[0]] for unit in units]
        return {'tiktok': sorted({s['file'] for s in shots if s['source'] != 'intro'}), 'stock': [],
                'media': sorted({s['file'] for s in shots if s['source'] == 'intro'})}
    stock = background_plan(request)
    clip_count = len(request['clips'])
    indices = {segment_background_index(plan['segments'][unit[0]], clip_count) for unit in units}
    if stock:
        return {'stock': sorted({stock_name(stock[i]) for i in indices}), 'media': []}
    return {'stock': [], 'media': [request['background']] if request.get('background') else []}


def fetch_backgrounds(request, work, index):
    _, _, plan = request_plan(request)
    needed = chunk_backgrounds(request, plan, plan_chunks(request, plan)[index])
    incoming = work / 'incoming'
    incoming.mkdir(parents=True, exist_ok=True)
    (work / 'stock').mkdir(parents=True, exist_ok=True)
    for name in needed['stock']:
        download(STOCK_RELEASE, name + '*', incoming)
        assemble(incoming, name, work / 'stock' / name)
    for name in needed['media']:
        download('psalmen-media', name + '*', incoming)
        assemble(incoming, name, work / name)
    if request_style(request) != 'ruhig':
        (work / 'tiktok').mkdir(parents=True, exist_ok=True)
        for name in needed['tiktok']:
            download(TIKTOK_RELEASE, name + '*', incoming)
            assemble(incoming, name, work / 'tiktok' / name)
        if request_style(request) == 'natur' and subprocess.run(
                ['gh', 'release', 'download', 'psalmen-audio', '-p', WORDS_FILE, '-D', str(work), '--clobber']).returncode:
            print(f'::warning::{WORDS_FILE} fehlt, das Video bekommt keine Untertitel.', flush=True)


def fetch_sound(request, work):
    incoming = work / 'incoming'
    (work / 'audio').mkdir(parents=True, exist_ok=True)
    incoming.mkdir(parents=True, exist_ok=True)
    for identifier in sorted({clip['id'] for clip in request['clips']}):
        download('psalmen-audio', identifier + '.*', incoming)
        names = {p.name.split('.part')[0] for p in incoming.glob(identifier + '.*')}
        if len(names) != 1:
            raise RuntimeError(f'Aufnahme {identifier} nicht eindeutig im Speicher.')
        assemble(incoming, names.pop(), work / 'audio' / identifier)
    if request.get('music'):
        download('psalmen-media', request['music'] + '*', incoming)
        assemble(incoming, request['music'], work / request['music'])


_manifest = None


def tiktok_manifest():
    """The plan job reads tiktok.json once and hands it on in TIKTOK_MANIFEST_JSON, so an upload
    during a running export cannot give the parts other shots than the plan."""
    global _manifest
    if _manifest is None and os.environ.get('TIKTOK_MANIFEST_JSON'):
        _manifest = json.loads(os.environ['TIKTOK_MANIFEST_JSON'])
    if _manifest is None:
        folder = Path(os.environ.get('RUNNER_TEMP') or '.') / 'tiktok-manifest'
        folder.mkdir(parents=True, exist_ok=True)
        download(TIKTOK_RELEASE, TIKTOK_MANIFEST, folder)
        _manifest = json.loads((folder / TIKTOK_MANIFEST).read_text(encoding='utf-8'))
    return _manifest


def manifest_names(entries, extension):
    names = set()
    for entry in entries if isinstance(entries, list) else []:
        if isinstance(entry, dict):
            entry = entry.get('file') or entry.get('name') or (entry.get('id') or '') + extension
        if isinstance(entry, str) and entry.endswith(extension) and TIKTOK_FILE.fullmatch(entry):
            names.add(entry)
    return sorted(names)


def tiktok_files(style):
    key, extension = ('jesus', '.jpg') if style == 'jesus' else ('videos', '.mp4')
    names = manifest_names(tiktok_manifest().get(key), extension)
    if not names:
        raise RuntimeError(f'Keine Dateien unter "{key}" in {TIKTOK_MANIFEST} ({TIKTOK_RELEASE}).')
    return names


def shot_seed(request):
    """Plan, parts and finish run on different machines and must pick the same images."""
    return os.environ.get('JOB') or hashlib.sha256(json.dumps(request['clips'], sort_keys=True).encode()).hexdigest()


def no_repeat_order(count, rng):
    """Endless indices: every file once per round, never the same twice in a row."""
    last = None
    while True:
        deck = list(range(count))
        rng.shuffle(deck)
        if count > 1 and deck[0] == last:
            deck[0], deck[-1] = deck[-1], deck[0]
        yield from deck
        last = deck[-1]


def style_shots(total_frames, files, order, source):
    count = max(1, round(total_frames / STYLE_SHOT_FRAMES))
    # Natur cuts hard from clip to clip, only the Jesus pictures blend.
    xfade = STYLE_XFADE_FRAMES if count > 1 and source == 'kenburns' else 0
    starts = [round(i * total_frames / count) for i in range(count)]
    shots = []
    for i, start in enumerate(starts):
        last = i == count - 1
        end = total_frames if last else starts[i + 1] + xfade
        shot = {'kind': 'shot', 'start': start, 'frames': end - start, 'head': xfade if i else 0,
                'tail': 0 if last else xfade, 'file': files[next(order)], 'source': source}
        if source == 'kenburns':
            shot['zoom'] = JESUS_ZOOM
        shots.append(shot)
    return shots, xfade


def shot_order(style, files, seed, rotation=None):
    """Endless file indices. Without a rotation the export id decides; with one, every export
    continues in the same deck where the previous one stopped."""
    if isinstance(rotation, int) and not isinstance(rotation, bool) and rotation >= 0:
        order = no_repeat_order(len(files), random.Random(f'{style}:deck'))
        return itertools.islice(order, rotation % (len(files) * ROTATION_ROUNDS), None)
    return no_repeat_order(len(files), random.Random(f'{style}:{seed}'))


def style_timeline(lengths, style, files, seed, intro=None, bar=False, rotation=None):
    """TikTok styles: the readings follow each other with a short pause, the picture is a row of
    fixed-length shots that ignores where a psalm starts. A natur intro picture stands first, fades
    to black and the first clip fades in (black layers in build_ass, the cut itself is hard); the
    clips are cut hard; the natur voice waits INTRO_LEAD_SECONDS. `bar` leaves room above the picture for the white bar with the opening line."""
    lead = INTRO_LEAD_SECONDS if style == 'natur' else 0
    readings, cursor = [], lead
    for length in lengths:
        readings.append(cursor)
        cursor += length + STYLE_PAUSE_SECONDS
    total = cursor - STYLE_PAUSE_SECONDS + STYLE_TAIL_SECONDS if lengths else 0
    total_frames = round(total * FPS)
    order = shot_order(style, files, seed, rotation)
    source = 'kenburns' if style == 'jesus' else 'video'
    intro_frames = INTRO_FRAMES + INTRO_DIP_FRAMES
    if intro and style == 'natur' and total_frames > intro_frames + INTRO_DIP_FRAMES:
        shots, xfade = style_shots(total_frames - intro_frames, files, order, source)
        for shot in shots:
            shot['start'] += intro_frames
        intro_shot = {'kind': 'shot', 'start': 0, 'frames': intro_frames, 'head': 0, 'tail': 0,
                      'file': intro, 'source': 'intro', 'bar': bool(bar)}
        segments = [intro_shot, *shots]
    else:
        segments, xfade = style_shots(total_frames, files, order, source)
    return {'total': total, 'frames': total_frames, 'xfade': xfade, 'segments': segments,
            'readings': readings, 'pacing': (lead, STYLE_PAUSE_SECONDS, STYLE_TAIL_SECONDS)}


def body_starts():
    """starts.json: where the spoken heading ("Psalm 23. Ein Lied von David") ends per recording.
    Read once by the plan job and handed on in PSALMEN_STARTS_JSON like the TikTok manifest."""
    if os.environ.get('PSALMEN_STARTS_JSON'):
        return json.loads(os.environ['PSALMEN_STARTS_JSON'])
    folder = Path(os.environ.get('RUNNER_TEMP') or '.') / 'starts'
    folder.mkdir(parents=True, exist_ok=True)
    result = subprocess.run(['gh', 'release', 'download', 'psalmen-audio', '-p', STARTS_FILE, '-D', str(folder),
                             '--clobber'], stdout=subprocess.DEVNULL)
    try:
        data = json.loads((folder / STARTS_FILE).read_text(encoding='utf-8')) if not result.returncode else {}
    except (OSError, ValueError):
        data = {}
    if not data:
        # stderr: the starts command prints its JSON result on stdout.
        print(f'::warning::{STARTS_FILE} fehlt, die Überschriften werden mitgesprochen.', file=sys.stderr, flush=True)
    return data if isinstance(data, dict) else {}


def skip_headings(request, starts):
    """TikTok styles start each reading with the psalm text itself, not the spoken heading."""
    if request_style(request) == 'ruhig':
        return request
    clips = []
    for clip in request['clips']:
        body = starts.get(clip['id'])
        if isinstance(body, (int, float)) and not isinstance(body, bool):
            start = max(clip['start'], body / 1000 - BODY_START_MARGIN)
            if start < clip['end'] - 1:
                clip = {**clip, 'start': round(start, 3)}
        clips.append(clip)
    return {**request, 'clips': clips}


def natur_window(width, height):
    """(w, h, x, y) of the picture window on the black canvas."""
    h = min(height, round(width * NATUR_WINDOW_RATIO / 2) * 2)
    return width, h, 0, (height - h) // 2


def hook_bar(width, height):
    """Height of the white bar at the top of the window."""
    return round(natur_window(width, height)[1] * HOOK_BAR_SHARE / 2) * 2


def shot_grade(segment):
    """Only the Jesus pictures get the calm grade with vignette; natur clips get NATUR_GRADE in
    shot_filter and the intro picture stays as it is."""
    return segment.get('source') == 'kenburns'


def shot_canvas(segment, width, height):
    if segment.get('source') == 'intro':
        w, h, _, _ = natur_window(width, height)
        return w, h - (hook_bar(width, height) if segment.get('bar') else 0)
    return width, height


def shot_filter(width, height, kind, segment, subtitles, first, end, loop_at=0.0):
    frames = segment['frames']
    w, h, x, y = natur_window(width, height)
    if segment.get('source') == 'intro':
        # The picture stands still below the bar; the bar itself is drawn by the subtitle file.
        bar = hook_bar(width, height) if segment.get('bar') else 0
        chain = base_filter('still', w, h - bar, frames, first) + f',pad={width}:{height}:{x}:{y + bar}:black'
    elif kind == 'kenburns':
        chain = base_filter('kenburns', width, height, frames, first, zoom_by=segment['zoom'])
    else:
        upright = 'transpose=2,' if segment.get('file') in SIDEWAYS_CLIPS else ''
        chain = (upright + base_filter('video', w, h, frames, first, loop_at, grade=False)
                 + f',{NATUR_GRADE},pad={width}:{height}:{x}:{y}:black')
    # Video time, not segment time: one subtitle file serves every piece of every chunk.
    chain += f',trim=end_frame={end - first},setpts=PTS-STARTPTS+{segment["start"] + first}/({FPS}*TB)'
    if subtitles:
        chain += f",ass=filename='{escape_path(subtitles)}'"
    return chain + ',setpts=PTS-STARTPTS,format=yuv420p'


LINE_WORDS = 4
LINE_CHARS = 22
SUB_SIZE = 46
HOOK_SIZE = 50
# A sentence that needs less shrinking than this stays on one line, like in the model videos.
HOOK_ONE_LINE_SHRINK = 0.76
LINE_HOLD = 1.2
PHRASE_END = '.,;:!?'


def clean_text(text):
    return re.sub(r'\s+', ' ', str(text).replace('{', '(').replace('}', ')').replace('\\', '/')).strip()


def ends_phrase(text):
    stripped = text.rstrip('"\'»«“”„‘’)]')
    return bool(stripped) and stripped[-1] in PHRASE_END


def clip_words(clip, offset, words):
    """Word timings are relative to the recording; the clip may be trimmed at both ends."""
    timed = []
    for item in words if isinstance(words, list) else []:
        if not isinstance(item, (list, tuple)) or len(item) != 3:
            continue
        start, end, text = item[0] / 1000, item[1] / 1000, clean_text(item[2])
        if not text or start < clip['start'] or start >= clip['end']:
            continue
        timed.append((offset + start - clip['start'], offset + max(start, min(end, clip['end'])) - clip['start'], text))
    return timed


def group_lines(timed):
    lines, current = [], []
    for word in timed:
        if current:
            text = ' '.join(w[2] for w in current) + ' ' + word[2]
            if len(current) >= LINE_WORDS or len(text) > LINE_CHARS or word[0] - current[-1][1] > LINE_HOLD:
                lines.append(current)
                current = []
        current.append(word)
        if ends_phrase(word[2]):
            lines.append(current)
            current = []
    if current:
        lines.append(current)
    return lines


def subtitle_lines(request, plan, words):
    lines = []
    for index, clip in enumerate(request['clips']):
        if clip['id'] not in words:
            print(f"::warning::Keine Wortzeiten für {clip.get('label') or clip['id']}, ohne Untertitel.", flush=True)
            continue
        lines += group_lines(clip_words(clip, plan['readings'][index], words[clip['id']]))
    result = []
    for i, line in enumerate(lines):
        end = line[-1][1] + LINE_HOLD
        if i + 1 < len(lines):
            end = min(end, lines[i + 1][0][0])
        result.append({'start': line[0][0], 'end': end, 'words': [(w[0], w[2]) for w in line]})
    return result


def line_events(line):
    """(first frame, end frame, visible words): the line keeps its layout, later words stay invisible."""
    starts = [round(t * FPS) for t, _ in line['words']]
    end = round(line['end'] * FPS)
    events = []
    for k, start in enumerate(starts):
        stop = min(end, starts[k + 1]) if k + 1 < len(starts) else end
        if stop > start:
            events.append((start, stop, k + 1))
    return events


def ass_time(frame):
    centis = frame * 100 // FPS
    return f'{centis // 360000}:{centis // 6000 % 60:02d}:{centis // 100 % 60:02d}.{centis % 100:02d}'


def rounded_rect(x, y, w, h, r):
    k = r * 0.4477
    return ' '.join([f'm {x + r} {y}', f'l {x + w - r} {y}', f'b {x + w - k} {y} {x + w} {y + k} {x + w} {y + r}',
                     f'l {x + w} {y + h - r}', f'b {x + w} {y + h - k} {x + w - k} {y + h} {x + w - r} {y + h}',
                     f'l {x + r} {y + h}', f'b {x + k} {y + h} {x} {y + h - k} {x} {y + h - r}',
                     f'l {x} {y + r}', f'b {x} {y + k} {x + k} {y} {x + r} {y}'])


def hook_layout(hook, width, height):
    """The opening line inside the white bar: (lines, size). One line if it fits, else two; a very
    long sentence gets a smaller font instead of running out of the bar."""
    u = width / 1080
    room = natur_window(width, height)[0] - 2 * round(50 * u)
    size = round(HOOK_SIZE * u)
    # libass cannot measure text, so widths are estimated from the character count.
    fits = max(8, int(room / (size * 0.56)))
    count = 1 if len(hook) * HOOK_ONE_LINE_SHRINK <= fits else 2
    chars = math.ceil(len(hook) / count)
    while len(textwrap.wrap(hook, chars)) > count:
        chars += 1
    lines = textwrap.wrap(hook, chars) or [hook]
    longest = max(len(line) for line in lines)
    if longest > fits:
        size = max(round(24 * u), int(size * fits / longest))
    return lines, size


def hook_events(hook, width, height, until, fade_ms=HOOK_FADE_MS):
    w, _, x, y = natur_window(width, height)
    bar = hook_bar(width, height)
    lines, size = hook_layout(hook, width, height)
    rect = f'm {x} {y} l {x + w} {y} l {x + w} {y + bar} l {x} {y + bar}'
    text = '\\N'.join(lines)
    fade = f'\\fad(0,{fade_ms})' if fade_ms else ''
    return [(2, 0, until, 'Shape', f'{{\\an7\\pos(0,0)\\1c&HFFFFFF&{fade}\\p1}}{rect}'),
            (3, 0, until, 'Hook', f'{{\\an5\\pos({x + w // 2},{y + bar // 2})\\fs{size}{fade}}}{text}')]


def corner_masks(w, h, x, y, r):
    """Black corners over the window: rounded corners without an alpha mask input."""
    k = r * 0.4477
    shapes = []
    for cx, cy, sx, sy in ((x, y, 1, 1), (x + w, y, -1, 1), (x, y + h, 1, -1), (x + w, y + h, -1, -1)):
        def p(u, v):
            return f'{cx + sx * u:.1f} {cy + sy * v:.1f}'
        shapes.append(f'm {p(-2, -2)} l {p(r, -2)} l {p(r, 0)} b {p(k, 0)} {p(0, k)} {p(0, r)} l {p(-2, r)}')
    return ' '.join(shapes)


def intro_frames(plan):
    """Frame of the cut from the intro picture to the first clip, 0 without an intro picture."""
    first = (plan.get('segments') or [{}])[0]
    return first.get('frames', INTRO_FRAMES + INTRO_DIP_FRAMES) if first.get('source') == 'intro' else 0


def build_ass(request, plan, words, width, height):
    style = request_style(request)
    u = width / 1080
    total = plan['frames']
    events = []
    if style == 'jesus':
        handle_y = round(height * 0.93)
        lines = []
    else:
        w, h, x, y = natur_window(width, height)
        text_y, handle_y = y + h // 2, y + h - round(45 * u)
        # The intro picture has square corners; bar and corners change in the black between picture and clip.
        intro_cut = intro_frames(plan)
        events.append((0, min(intro_cut, total), total, 'Shape',
                       f'{{\\an7\\pos(0,0)\\p1}}{corner_masks(w, h, x, y, round(70 * u))}'))
        lines = subtitle_lines(request, plan, words)
        hook = clean_text(request.get('hook') or '')
        if hook:
            events += hook_events(hook, width, height, min(intro_cut or HOOK_UNTIL_FRAME, total),
                                  0 if intro_cut else HOOK_FADE_MS)
    handle = clean_text(request.get('channel') or CHANNEL_HANDLE)
    events.append((1, 0, total, 'Handle', f'{{\\an5\\pos({width // 2},{handle_y})}}{handle}'))
    # Fades as black ASS layers in video time, so they survive any chunk cut.
    black = f'm 0 0 l {width} 0 l {width} {height} l 0 {height}'
    # Natur clips start at once; only an intro picture fades in.
    intro_cut = intro_frames(plan) if style == 'natur' else 0
    fade_in = min(FADE_IN_FRAMES if style != 'natur' else INTRO_FADE_IN_FRAMES if intro_cut else 0, total)
    fade_out = min(FADE_OUT_FRAMES, total)
    if fade_in:
        events.append((9, 0, fade_in, 'Shape', f'{{\\an7\\pos(0,0)\\fad(0,{fade_in * 1000 // FPS})\\p1}}{black}'))
    events.append((9, total - fade_out, total, 'Shape',
                   f'{{\\an7\\pos(0,0)\\fad({(fade_out - 1) * 1000 // FPS},0)\\p1}}{black}'))
    if intro_cut:
        # Picture to clip: fade to black, hard cut in the dark, fade up again.
        dip_ms = INTRO_DIP_FRAMES * 1000 // FPS
        events.append((9, intro_cut - INTRO_DIP_FRAMES, intro_cut, 'Shape',
                       f'{{\\an7\\pos(0,0)\\fad({dip_ms},0)\\p1}}{black}'))
        events.append((9, intro_cut, min(intro_cut + INTRO_DIP_FRAMES, total), 'Shape',
                       f'{{\\an7\\pos(0,0)\\fad(0,{dip_ms})\\p1}}{black}'))
    # The intro picture carries the hook; subtitles start once the first clip has faded in.
    intro_end = intro_cut + INTRO_DIP_FRAMES if intro_cut else 0
    for line in lines:
        texts = [text for _, text in line['words']]
        for start, stop, visible in line_events(line):
            start = max(start, intro_end)
            if stop <= start:
                continue
            shown = ' '.join(texts[:visible])
            hidden = ' '.join(texts[visible:])
            body = shown + (' {\\alpha&HFF&}' + hidden if hidden else '')
            events.append((1, start, stop, 'Sub', f'{{\\an5\\pos({width // 2},{text_y})\\blur1}}{body}'))
    styles = [
        f'Sub,{SERIF},{round(SUB_SIZE * u)},&H00FFFFFF,&H00FFFFFF,&H30000000,&H50000000,0,0,0,0,100,100,0,0,1,'
        f'{max(1, round(2.5 * u))},{max(1, round(1.5 * u))},5,{round(60 * u)},{round(60 * u)},0,1',
        f'Handle,{SANS},{round(28 * u)},&H80FFFFFF,&H80FFFFFF,&HFF000000,&HB4000000,0,0,0,0,100,100,0,0,1,0,1,5,0,0,0,1',
        f'Hook,{SANS},{round(HOOK_SIZE * u)},&H00111111,&H00111111,&HFF000000,&HFF000000,-1,0,0,0,100,100,0,0,1,0,0,5,0,0,0,1',
        f'Shape,{SANS},20,&H00000000,&H00000000,&HFF000000,&HFF000000,0,0,0,0,100,100,0,0,1,0,0,7,0,0,0,1',
    ]
    head = ['[Script Info]', 'ScriptType: v4.00+', f'PlayResX: {width}', f'PlayResY: {height}', 'WrapStyle: 0',
            'ScaledBorderAndShadow: yes', 'YCbCr Matrix: None', '', '[V4+ Styles]',
            'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, '
            'Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, '
            'MarginL, MarginR, MarginV, Encoding',
            *[f'Style: {line}' for line in styles], '', '[Events]',
            'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text']
    body = [f'Dialogue: {layer},{ass_time(start)},{ass_time(stop)},{name},,0,0,0,,{text}'
            for layer, start, stop, name, text in events]
    return '\n'.join(head + body) + '\n'


def load_words(work):
    path = work / WORDS_FILE
    try:
        data = json.loads(path.read_text(encoding='utf-8'))
    except (OSError, ValueError):
        return {}
    return data if isinstance(data, dict) else {}


USAGE = """Aufruf:
  psalmen_render.py plan
  psalmen_render.py manifest
  psalmen_render.py starts
  psalmen_render.py chunk <nummer> <arbeitsordner> <teileordner>
  psalmen_render.py sound <arbeitsordner> <ton.m4a>
  psalmen_render.py finish <teileordner> <ton.m4a> <video.mp4>
  psalmen_render.py name <export-id> <JJJJ-MM-TT>"""


def export_name(request, job, day):
    """Readable download name; the job prefix keeps it unique and lets the API find it."""
    minutes = max(1, round(request_plan(request)[2]['total'] / 60))
    theme = (request.get('theme') or '').translate(str.maketrans({'ä': 'ae', 'ö': 'oe', 'ü': 'ue', 'Ä': 'Ae', 'Ö': 'Oe', 'Ü': 'Ue', 'ß': 'ss'}))
    theme = re.sub(r'[^A-Za-z]+', '-', theme).strip('-')
    parts = ['Psalmen', theme, f'{minutes}min', day, job[:8]]
    return '-'.join(part for part in parts if part) + '.mp4'


def main(argv):
    request = json.loads(os.environ['PSALMEN_REQUEST'])
    command, args = (argv[0], argv[1:]) if argv else ('', [])
    if command == 'starts' and not args:
        ids = {clip['id'] for clip in request['clips']}
        found = body_starts() if request_style(request) != 'ruhig' else {}
        print(json.dumps({key: value for key, value in found.items() if key in ids}, separators=(',', ':')))
        return
    if request_style(request) != 'ruhig' and command in ('plan', 'chunk', 'sound', 'name', 'finish'):
        request = skip_headings(request, body_starts())
    if command == 'plan' and not args:
        _, _, plan = request_plan(request)
        print(json.dumps(list(range(len(plan_chunks(request, plan))))))
    elif command == 'manifest' and not args:
        styled = request_style(request) != 'ruhig'
        print(json.dumps({key: tiktok_manifest().get(key, []) for key in ('jesus', 'videos')} if styled else {},
                         separators=(',', ':'), ensure_ascii=False))
    elif command == 'chunk' and len(args) == 3:
        index, work, chunks = int(args[0]), Path(args[1]), Path(args[2])
        fetch_backgrounds(request, work, index)
        render_chunk(request, work, chunk_path(chunks, index), index)
    elif command == 'sound' and len(args) == 2:
        work, output = Path(args[0]), Path(args[1])
        fetch_sound(request, work)
        render_sound(request, work, output)
    elif command == 'name' and len(args) == 2:
        print(export_name(request, args[0], args[1]))
    elif command == 'finish' and len(args) == 3:
        finish(request, Path(args[0]), Path(args[1]), Path(args[2]))
    else:
        sys.exit(USAGE)


if __name__ == '__main__':
    main(sys.argv[1:])
