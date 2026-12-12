import io
import json
import os
import sys
import tempfile
from contextlib import redirect_stdout
from unittest import mock
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / 'scripts'))
import psalmen_render as r  # noqa: E402


class SizeTest(unittest.TestCase):
    def test_landscape_and_portrait(self):
        self.assertEqual(r.size({'resolution': '1080', 'format': 'landscape'}), (1920, 1080))
        self.assertEqual(r.size({'resolution': '720', 'format': 'portrait'}), (720, 1280))


def clips(*lengths):
    return [{'id': f'a{i}', 'start': 0, 'end': length, 'label': f'Psalm {i}'} for i, length in enumerate(lengths)]


class TimelineTest(unittest.TestCase):
    def assert_exact(self, plan):
        segments = plan['segments']
        covered = sum(s['frames'] for s in segments) - plan['xfade'] * (len(segments) - 1)
        self.assertEqual(covered, plan['frames'])
        for before, after in zip(segments, segments[1:]):
            self.assertEqual(before['start'] + before['frames'] - plan['xfade'], after['start'])

    def test_relaxation_length_matches_selection_js(self):
        lengths = [60, 40.5, 123.25]
        plan = r.timeline(lengths, True)
        self.assertAlmostEqual(plan['total'], 5 + sum(lengths) + 3 * 2 + 8)
        self.assertEqual([s['kind'] for s in plan['segments']], ['intro', 'clip', 'clip', 'clip', 'outro'])
        self.assert_exact(plan)

    def test_crossfades_stay_inside_the_silence(self):
        lengths = [60, 40.5, 30]
        plan = r.timeline(lengths, True)
        for segment in plan['segments'][1:]:
            begin = segment['start'] / r.FPS
            blend_end = begin + plan['xfade'] / r.FPS
            if segment['kind'] == 'clip':
                self.assertLessEqual(blend_end, plan['readings'][segment['clip']] + 1e-9)
            if segment['kind'] == 'outro':
                self.assertGreaterEqual(begin, plan['readings'][-1] + lengths[-1] - 1e-9)

    def test_title_window_is_the_reading(self):
        plan = r.timeline([60, 40], True)
        second = plan['segments'][2]
        start, end = second['text']
        self.assertAlmostEqual(start + second['start'] / r.FPS, 5 + 60 + 3)
        self.assertAlmostEqual(end - start, 40)

    def test_plain_sequence_without_relaxation(self):
        plan = r.timeline([10, 20, 5], False)
        self.assertAlmostEqual(plan['total'], 35)
        self.assertEqual([s['kind'] for s in plan['segments']], ['clip'] * 3)
        self.assert_exact(plan)

    def test_single_clip_has_no_crossfade_parts(self):
        segment = r.timeline([10], False)['segments'][0]
        self.assertEqual((segment['head'], segment['tail'], segment['frames']), (0, 0, 250))
        self.assertEqual(r.split_outputs(segment), [('body', 0, 250)])

    def test_tiny_clips_fall_back_to_cuts(self):
        plan = r.timeline([1, 1, 1], False)
        self.assertEqual(plan['xfade'], 0)
        self.assert_exact(plan)

    def test_split_outputs(self):
        segment = {'frames': 100, 'head': 38, 'tail': 38}
        self.assertEqual(r.split_outputs(segment), [('head', 0, 38), ('body', 38, 62), ('tail', 62, 100)])

    def test_audio_pieces(self):
        self.assertEqual(r.audio_pieces([4, 5], True),
                         [('silence', 5), ('clip', 0), ('silence', 3), ('clip', 1), ('silence', 8)])
        self.assertEqual(r.audio_pieces([4, 5], False), [('clip', 0), ('clip', 1)])


class BackgroundTest(unittest.TestCase):
    def test_plan_is_validated(self):
        request = {'clips': clips(3, 4), 'backgroundPlan': ['pb-photo-12', 'pb-video-9']}
        self.assertEqual(r.background_plan(request), ['pb-photo-12', 'pb-video-9'])
        for bad in (['pb-photo-1'], ['pb-photo-1', 'px-photo-2'], ['pb-photo-1', 'pb-video-1.mp4'],
                    ['pb-photo-1', '../x'], ['pb-photo-1', 'pb-photo-2\n'], 'pb-photo-1'):
            with self.assertRaises(ValueError):
                r.background_plan({'clips': clips(3, 4), 'backgroundPlan': bad})
        self.assertIsNone(r.background_plan({'clips': clips(3)}))

    def test_plan_wins_over_upload(self):
        work = Path('/w')
        request = {'clips': clips(3, 4), 'background': 'up.jpg', 'mode': 'still',
                   'backgroundPlan': ['pb-photo-12', 'pb-video-9']}
        self.assertEqual(r.clip_background(request, work, 0), (work / 'stock' / 'pb-photo-12.jpg', 'kenburns'))
        self.assertEqual(r.clip_background(request, work, 1), (work / 'stock' / 'pb-video-9.mp4', 'video'))

    def test_upload_modes(self):
        work = Path('/w')
        for mode, kind in (('still', 'still'), ('motion', 'kenburns'), ('video', 'video')):
            request = {'clips': clips(3), 'background': 'b', 'mode': mode}
            self.assertEqual(r.clip_background(request, work, 0), (work / 'b', kind))
        self.assertEqual(r.clip_background({'clips': clips(3)}, work, 0), (None, 'color'))

    def test_every_background_gets_the_same_grade(self):
        for kind in ('kenburns', 'still', 'video'):
            graded = r.photo_filter(kind, 1920, 1080) if kind in ('kenburns', 'still') else r.base_filter(kind, 1920, 1080, 100)
            self.assertIn(r.GRADE, graded)
        self.assertNotIn('vignette', r.base_filter('color', 1920, 1080, 100))

    def test_ken_burns_is_smooth_and_bounded(self):
        prepared = r.photo_filter('kenburns', 1920, 1080)
        self.assertIn('scale=5760:3240', prepared)
        self.assertIn('flags=lanczos', prepared)
        self.assertIn('scale=1920:1080', r.photo_filter('still', 1920, 1080))
        chain = r.base_filter('kenburns', 1920, 1080, 101)
        self.assertIn(f"z='1+{r.KEN_BURNS_ZOOM}*(on+0)/100'", chain)
        self.assertIn('d=1:s=1920x1080', chain)

    def test_split_zoom_continues_where_the_piece_starts(self):
        self.assertIn(f"z='1+{r.KEN_BURNS_ZOOM}*(on+40)/100'", r.base_filter('kenburns', 1920, 1080, 101, 40))

    def test_split_video_continues_its_loop(self):
        self.assertAlmostEqual(r.loop_start(250, 7.5), 2.5)
        self.assertAlmostEqual(r.loop_start(0, 7.5), 0)
        self.assertEqual(r.loop_start(250, 0), 0)
        args = r.source_input('video', r.Path('v.mp4'), 4, 1920, 1080, 2.5)
        self.assertEqual(args[:3], ['-copyts', '-stream_loop', '-1'])
        self.assertAlmostEqual(float(args[args.index('-ss') + 1]), 2.5 - 1 / r.FPS)
        self.assertEqual(r.source_input('video', r.Path('v.mp4'), 4, 1920, 1080, 0.01)[4], '0.000000')
        chain = r.base_filter('video', 1920, 1080, 500, 250, 2.5)
        self.assertIn('fps=25:start_time=0,trim=start_frame=62,', chain)

    def test_split_titles_use_segment_time(self):
        segment = r.timeline([10, 10], True)['segments'][1]
        chain = r.segment_filter(1920, 1080, 'still', segment, Path('t'), Path('h'), False, True, 60, 200)
        self.assertIn('trim=end_frame=140,setpts=PTS-STARTPTS+60/(25*TB),drawtext', chain)
        self.assertIn(f"alpha='{r.fade_alpha(*segment['text'])}'", chain)
        self.assertTrue(chain.endswith(',setpts=PTS-STARTPTS,format=yuv420p'))
        outro = r.timeline([10, 10], True)['segments'][-1]
        late = r.segment_filter(1920, 1080, 'color', outro, Path('t'), Path('h'), True, True, 150, outro['frames'])
        self.assertIn(f"fade=t=out:st={outro['frames'] / r.FPS - 2.5:.3f}", late)

    def test_photos_are_read_as_paced_stream(self):
        # an endless loop filter inside the graph filled 8 GB RAM on the runner
        for kind in ('kenburns', 'still'):
            self.assertNotIn('loop=', r.base_filter(kind, 1920, 1080, 100))
            args = r.source_input(kind, r.Path('x.yuv'), 4, 1920, 1080)
            self.assertEqual(args[:2], ['-loop', '1'])
            self.assertIn('-t', args)
            # raw frames: a JPEG would be decoded again for every single frame
            self.assertIn('rawvideo', args)
        self.assertIn('5760x3240', r.source_input('kenburns', r.Path('x.yuv'), 4, 1920, 1080))
        self.assertIn('1920x1080', r.source_input('still', r.Path('x.yuv'), 4, 1920, 1080))


def thirty_minutes(plan_ids=None):
    lengths = [95, 140, 357, 180, 160, 75, 200, 130, 190, 170, 120, 70]
    request = {'clips': clips(*lengths), 'relaxation': True, 'resolution': '1080', 'format': 'landscape'}
    if plan_ids:
        request['backgroundPlan'] = plan_ids(len(lengths))
    return request


def global_frames(plan, chunks):
    """Output frames each chunk produces, as (kind, segment, first, end) in chunk order."""
    covered = []
    for units in chunks:
        for kind, position, first in r.chunk_sequence(plan, units):
            segment = plan['segments'][position]
            if kind == 'xfade':
                covered.append((segment['start'], segment['start'] + segment['head']))
            else:
                end = next(p_end for part, p_first, p_end in
                           (x for u in units if u[0] == position for x in r.unit_parts(segment, u[1], u[2]))
                           if part == 'body' and p_first == first)
                covered.append((segment['start'] + first, segment['start'] + end))
    return covered


class ChunkTest(unittest.TestCase):
    def setUp(self):
        self.request = thirty_minutes(lambda n: ['pb-video-1' if i % 3 == 1 else 'pb-photo-1' for i in range(n)])
        self.plan = r.request_plan(self.request)[2]
        self.chunks = r.plan_chunks(self.request, self.plan)

    def test_every_output_frame_comes_from_exactly_one_chunk(self):
        covered = global_frames(self.plan, self.chunks)
        self.assertEqual(covered[0][0], 0)
        self.assertEqual(covered[-1][1], self.plan['frames'])
        for (_, end), (start, _) in zip(covered, covered[1:]):
            self.assertEqual(end, start)

    def test_every_segment_frame_is_rendered_exactly_once(self):
        for position, segment in enumerate(self.plan['segments']):
            ranges = sorted((a, b) for units in self.chunks for p, a, b in units if p == position)
            self.assertEqual(ranges[0][0], 0)
            self.assertEqual(ranges[-1][1], segment['frames'])
            for (_, end), (start, _) in zip(ranges, ranges[1:]):
                self.assertEqual(end, start)

    def test_crossfades_never_straddle_chunks(self):
        for units in self.chunks:
            for kind, position, _ in r.chunk_sequence(self.plan, units):
                if kind == 'xfade':
                    tail = self.plan['segments'][position - 1]
                    self.assertIn((position - 1, tail['frames'] - tail['tail'], tail['frames']),
                                  [(p, max(a, tail['frames'] - tail['tail']), b) for p, a, b in units if p == position - 1])

    def test_long_psalm_is_split_and_chunks_are_balanced(self):
        weights = [r.segment_weight(self.request, s) for s in self.plan['segments']]
        costs = [sum((b - a) * weights[p] for p, a, b in units) for units in self.chunks]
        self.assertGreater(len([u for units in self.chunks for u in units if u[0] == 3]), 2)
        average = sum(costs) / len(costs)
        # a cut may move by one crossfade (two segments' worth of 38 frames) from its ideal place
        self.assertLess(max(costs), average + 4 * self.plan['xfade'] * r.VIDEO_WEIGHT)
        self.assertGreater(min(costs), average - 4 * self.plan['xfade'] * r.VIDEO_WEIGHT)

    def test_layout_is_deterministic(self):
        again = r.request_plan(thirty_minutes(lambda n: ['pb-video-1' if i % 3 == 1 else 'pb-photo-1' for i in range(n)]))[2]
        self.assertEqual(r.plan_chunks(self.request, again), self.chunks)

    def test_chunk_count(self):
        per_chunk = r.CHUNK_SECONDS * r.FPS
        self.assertEqual(r.chunk_count(1), 1)
        self.assertEqual(r.chunk_count(per_chunk), 1)
        self.assertEqual(r.chunk_count(per_chunk + 1), 2)
        self.assertEqual(r.chunk_count(4 * 3600 * r.FPS), r.MAX_CHUNKS)
        self.assertLessEqual(r.MAX_CHUNKS + 1, 20)
        self.assertEqual(len(self.chunks), r.MAX_CHUNKS)

    def test_short_video_stays_one_chunk(self):
        request = {'clips': clips(20, 15), 'relaxation': True}
        plan = r.request_plan(request)[2]
        self.assertEqual(r.plan_chunks(request, plan),
                         [[(position, 0, s['frames']) for position, s in enumerate(plan['segments'])]])

    def test_video_frames_weigh_double(self):
        segments = self.plan['segments']
        self.assertEqual(r.segment_weight(self.request, segments[1]), 1)
        self.assertEqual(r.segment_weight(self.request, segments[2]), r.VIDEO_WEIGHT)
        self.assertEqual(r.segment_weight(thirty_minutes(), segments[2]), 1)

    def test_cuts_snap_out_of_crossfades(self):
        plan = r.timeline([10, 10], False)
        regions = r.timeline_regions(plan)
        fade = next(region for region in regions if region[0] == 'xfade')
        allowed = {fade[2], fade[3]}
        cuts = r.chunk_cuts(plan, [1, 1], 2)
        self.assertEqual(len(cuts), 3)
        self.assertIn(cuts[1], allowed)

    def test_units_split_inside_bodies_for_the_worker_pool(self):
        plan = r.timeline([30], True)
        units = r.chunk_units(plan, 0, plan['frames'])
        split = r.split_units(plan, units, 4)
        self.assertGreater(len(split), len(units))
        for position, a, b in split:
            segment = plan['segments'][position]
            for cut in (a, b):
                self.assertFalse(0 < cut < segment['head'] or segment['frames'] - segment['tail'] < cut < segment['frames'])
        self.assertEqual(sum(b - a for _, a, b in split), sum(b - a for _, a, b in units))
        self.assertEqual(r.split_units(plan, units, 1), units)

    def test_unit_parts(self):
        segment = {'frames': 100, 'head': 38, 'tail': 38}
        self.assertEqual(r.unit_parts(segment, 0, 50), [('head', 0, 38), ('body', 38, 50)])
        self.assertEqual(r.unit_parts(segment, 50, 62), [('body', 50, 62)])
        self.assertEqual(r.unit_parts(segment, 62, 100), [('tail', 62, 100)])
        self.assertEqual(r.unit_parts(segment, 55, 100), [('body', 55, 62), ('tail', 62, 100)])
        for first, end in ((10, 50), (0, 20), (40, 80), (70, 100)):
            with self.assertRaises(ValueError):
                r.unit_parts(segment, first, end)

    def test_chunk_downloads_only_its_backgrounds(self):
        request = {'clips': clips(10, 10, 10), 'relaxation': True,
                   'backgroundPlan': ['pb-photo-1', 'pb-video-2', 'pb-photo-3']}
        plan = r.request_plan(request)[2]
        self.assertEqual(r.chunk_backgrounds(request, plan, [(0, 0, 5)]), {'stock': ['pb-photo-1.jpg'], 'media': []})
        self.assertEqual(r.chunk_backgrounds(request, plan, [(2, 0, 5), (4, 0, 5)]),
                         {'stock': ['pb-photo-3.jpg', 'pb-video-2.mp4'], 'media': []})
        upload = {'clips': clips(10), 'background': 'b.jpg', 'mode': 'motion'}
        self.assertEqual(r.chunk_backgrounds(upload, r.request_plan(upload)[2], [(0, 0, 5)]),
                         {'stock': [], 'media': ['b.jpg']})

    def test_plan_command_prints_the_matrix(self):
        out = io.StringIO()
        with mock.patch.dict(os.environ, {'PSALMEN_REQUEST': json.dumps(self.request)}), redirect_stdout(out):
            r.main(['plan'])
        self.assertEqual(json.loads(out.getvalue()), list(range(len(self.chunks))))

    def test_unknown_command_exits(self):
        with mock.patch.dict(os.environ, {'PSALMEN_REQUEST': '{}'}), self.assertRaises(SystemExit):
            r.main(['render'])


class AssemblyTest(unittest.TestCase):
    def fake(self):
        calls = []

        def fake_ffmpeg(args):
            calls.append(args)
            for index, arg in enumerate(args):
                if arg.endswith('.mp4') and (index == len(args) - 1 or args[index - 1] not in ('-i',)):
                    Path(arg).write_bytes(b'v')
        return calls, fake_ffmpeg

    def test_chunk_blends_and_concats_its_pieces_in_timeline_order(self):
        base = Path(tempfile.mkdtemp())
        request = {'clips': clips(10, 10), 'relaxation': True, 'resolution': '720', 'format': 'landscape'}
        calls, fake_ffmpeg = self.fake()
        with mock.patch.object(r, 'ffmpeg', fake_ffmpeg), mock.patch.object(r, 'worker_count', lambda: 1), \
                mock.patch.object(r, 'plan_chunks', lambda req, plan: [r.chunk_units(plan, 0, plan['frames'])]), \
                redirect_stdout(io.StringIO()):
            r.render_chunk(request, base / 'work', base / 'teil-0.mp4', 0)
        listing = [line.split('/')[-1].rstrip("'") for line in (base / 'work' / 'chunk.txt').read_text().splitlines()]
        self.assertEqual(listing, ['seg-000-body-00000.mp4', 'xfade-001.mp4', 'seg-001-body-00038.mp4', 'xfade-002.mp4',
                                   'seg-002-body-00038.mp4', 'xfade-003.mp4', 'seg-003-body-00038.mp4'])
        blend = next(c for c in calls if c[-1].endswith('xfade-002.mp4'))
        self.assertTrue(blend[1].endswith('seg-001-tail.mp4'))
        self.assertTrue(blend[3].endswith('seg-002-head.mp4'))
        self.assertEqual(calls[-1][-1], str(base / 'teil-0.mp4'))
        self.assertIn('copy', calls[-1])

    def test_finish_joins_chunks_in_index_order_with_the_sound(self):
        base = Path(tempfile.mkdtemp())
        request = thirty_minutes()
        plan = r.request_plan(request)[2]
        count = len(r.plan_chunks(request, plan))
        for index in reversed(range(count)):
            r.chunk_path(base, index).write_bytes(b'x')
        calls, fake_ffmpeg = self.fake()
        with mock.patch.object(r, 'ffmpeg', fake_ffmpeg), \
                mock.patch.object(r, 'probe_duration', lambda path: plan['total']), redirect_stdout(io.StringIO()):
            r.finish(request, base, base / 'ton.m4a', base / 'out.mp4')
        listing = [line.split('/')[-1].rstrip("'") for line in (base / 'video.txt').read_text().splitlines()]
        self.assertEqual(listing, [f'teil-{index}.mp4' for index in range(count)])
        self.assertIn(str(base / 'ton.m4a'), calls[-1])
        self.assertIn('+faststart', calls[-1])

    def test_finish_stops_when_a_chunk_is_missing(self):
        base = Path(tempfile.mkdtemp())
        with mock.patch.object(r, 'ffmpeg', lambda args: None), self.assertRaises(RuntimeError):
            r.finish(thirty_minutes(), base, base / 's', base / 'o')


class TextTest(unittest.TestCase):
    def test_fade_alpha(self):
        alpha = r.fade_alpha(2, 12)
        self.assertTrue(alpha.startswith('if(lt(t,2.000),0,if(lt(t,2.000+1.500),(t-2.000)/1.500'))
        self.assertIn('if(lt(t,12.000-1.500),1', alpha)
        self.assertIn('1.000', r.fade_alpha(0, 2))

    def test_paths_are_escaped_for_drawtext(self):
        chain = r.drawtext(Path("/tmp/a:b'c"), 'serif', 40, r.TEXT_COLOR, '0', 'shadowx=1')
        self.assertIn("textfile='/tmp/a\\:b\\'c'", chain)

    def test_segment_has_title_handle_and_no_translation(self):
        segment = r.timeline([10, 10], True)['segments'][1]
        chain = r.segment_filter(1920, 1080, 'still', segment, Path('t.txt'), Path('h.txt'), False, True)
        self.assertEqual(chain.count('drawtext'), 2)
        self.assertIn("textfile='h.txt'", chain)
        self.assertIn('fontcolor=0xF5F0E7@0.7', chain)
        self.assertIn('fontsize=27', chain)
        self.assertIn('fontsize=62:line_spacing=15:x=(w-text_w)/2:y=(h-text_h)/2:', chain)
        portrait = r.segment_filter(1080, 1920, 'still', segment, Path('t.txt'), Path('h.txt'), False, True)
        self.assertIn('fontsize=62:line_spacing=15:x=(w-text_w)/2:y=(h-text_h)/2:', portrait)
        self.assertIn('y=h*0.92-text_h/2', chain)
        self.assertNotIn('Hoffnung', chain)
        self.assertIn(f"alpha='{r.fade_alpha(*segment['text'])}'", chain)
        self.assertFalse(hasattr(r, 'subtitle'))

    def test_intro_and_outro_fade_through_black(self):
        plan = r.timeline([10, 10], True)
        intro = r.segment_filter(1280, 720, 'color', plan['segments'][0], Path('t'), Path('h'), True, True)
        outro = r.segment_filter(1280, 720, 'color', plan['segments'][-1], Path('t'), Path('h'), True, True)
        self.assertIn('fade=t=in:st=0', intro)
        self.assertIn('fade=t=out', outro)

    def test_default_handle(self):
        self.assertEqual(r.CHANNEL_HANDLE, '@hoffnungaufjesus')


class MusicTest(unittest.TestCase):
    def test_music_fades_and_keeps_speech_length(self):
        mix = r.music_filter(0.12, 100)
        self.assertIn('volume=0.12', mix)
        self.assertIn('afade=t=in:st=0:d=3', mix)
        self.assertIn('afade=t=out:st=96.000:d=4', mix)
        self.assertIn('amix=inputs=2:duration=first', mix)
        self.assertNotIn('loudnorm', mix)

    def test_tiktok_styles_are_raised_to_tiktok_loudness(self):
        for style in ('jesus', 'natur'):
            mix = r.music_filter(0.12, 100, style)
            self.assertIn('normalize=0,loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000,alimiter', mix)
        natur = r.music_filter(0.2, 100, 'natur')
        self.assertIn('[1:a]silenceremove=start_periods=1:start_threshold=-50dB,aresample=48000,volume=0.2,'
                      'afade=t=in:st=0:d=0.1,afade=t=out:st=99.400:d=0.6[music]', natur)
        self.assertNotIn('adelay', natur)
        self.assertNotIn('atrim', natur)
        self.assertIn('volume=0.2,afade=t=in:st=0:d=3,afade=t=out:st=96.000:d=4', r.music_filter(0.2, 100, 'jesus'))
        self.assertEqual(r.loudness_filter('ruhig'), '')


class AssembleTest(unittest.TestCase):
    def setUp(self):
        self.dir = Path(tempfile.mkdtemp())

    def test_whole_file_wins(self):
        (self.dir / 'x.mp3').write_bytes(b'whole')
        (self.dir / 'x.mp3.part000').write_bytes(b'part')
        r.assemble(self.dir, 'x.mp3', self.dir / 'out')
        self.assertEqual((self.dir / 'out').read_bytes(), b'whole')

    def test_parts_are_joined_in_order(self):
        for index, data in [(1, b'B'), (0, b'A'), (10, b'C')]:
            (self.dir / f'x.mp3.part{index:03d}').write_bytes(data)
        r.assemble(self.dir, 'x.mp3', self.dir / 'out')
        self.assertEqual((self.dir / 'out').read_bytes(), b'ABC')

    def test_missing_file_fails(self):
        with self.assertRaises(RuntimeError):
            r.assemble(self.dir, 'y.mp3', self.dir / 'out')


if __name__ == '__main__':
    unittest.main()


class ExportNameTest(unittest.TestCase):
    def request(self, theme=None):
        clips = [{'id': 'a', 'start': 0, 'end': 600, 'label': 'Psalm 1'}, {'id': 'b', 'start': 0, 'end': 1170, 'label': 'Psalm 2'}]
        return {'clips': clips, 'relaxation': True, **({'theme': theme} if theme else {})}

    def test_readable_name_with_theme_minutes_date_and_job_prefix(self):
        name = r.export_name(self.request('Führung'), 'ab12cd34' + '0' * 24, '2026-12-04')
        self.assertEqual(name, 'Psalmen-Fuehrung-30min-2026-12-04-ab12cd34.mp4')

    def test_without_theme_and_with_odd_characters(self):
        self.assertEqual(r.export_name(self.request(), 'f' * 32, '2026-12-04'), 'Psalmen-30min-2026-12-04-ffffffff.mp4')
        name = r.export_name(self.request('Ruhe/../x'), 'f' * 32, '2026-12-04')
        self.assertRegex(name, r'^[A-Za-z0-9-]+\.mp4$')



MANIFEST = {'jesus': ['tj-1.jpg', 'tj-2.jpg', 'tj-3.jpg', 'tj-4.jpg', 'bad.jpg'],
            'videos': [{'file': 'tv-1.mp4'}, {'file': 'tv-2.mp4'}, {'file': 'tv-3.mp4'}, {'file': '../x.mp4'}]}


def styled(style, *lengths, **extra):
    return {'clips': clips(*lengths), 'style': style, 'format': 'portrait', 'resolution': '1080', **extra}


class StylePlanTest(unittest.TestCase):
    def setUp(self):
        patcher = mock.patch.object(r, 'tiktok_manifest', return_value=MANIFEST)
        patcher.start()
        self.addCleanup(patcher.stop)

    def assert_exact(self, plan):
        segments = plan['segments']
        self.assertEqual(segments[0]['start'], 0)
        for before, after in zip(segments, segments[1:]):
            self.assertEqual(before['start'] + before['frames'] - plan['xfade'], after['start'])
        self.assertEqual(segments[-1]['start'] + segments[-1]['frames'], plan['frames'])
        self.assertTrue(all(s['frames'] - s['head'] - s['tail'] >= 1 for s in segments))

    def test_length_has_short_pauses_and_no_cards(self):
        plan = r.request_plan(styled('jesus', 20, 30.5))[2]
        self.assertAlmostEqual(plan['total'], 20 + 1.0 + 30.5 + 0.8)
        self.assertEqual(plan['readings'], [0.0, 21.0])
        self.assertEqual({s['kind'] for s in plan['segments']}, {'shot'})
        self.assertEqual(r.audio_pieces([20, 30.5], False, plan['pacing']),
                         [('clip', 0), ('silence', 1.0), ('clip', 1), ('silence', 0.8)])

    def test_jesus_is_calm_ken_burns_with_soft_crossfades(self):
        plan = r.request_plan(styled('jesus', 60))[2]
        self.assert_exact(plan)
        self.assertEqual(plan['xfade'], 20)
        steps = [b['start'] - a['start'] for a, b in zip(plan['segments'], plan['segments'][1:])]
        self.assertTrue(all(120 <= step <= 130 for step in steps))
        self.assertTrue(all(s['source'] == 'kenburns' and s['zoom'] == r.JESUS_ZOOM for s in plan['segments']))
        files = [s['file'] for s in plan['segments']]
        self.assertTrue(all(a != b for a, b in zip(files, files[1:])))
        self.assertEqual(set(files[:4]), {'tj-1.jpg', 'tj-2.jpg', 'tj-3.jpg', 'tj-4.jpg'})

    def test_natur_rotation(self):
        plan = r.request_plan(styled('natur', 61.3, 12))[2]
        self.assert_exact(plan)
        self.assertEqual(plan['xfade'], 0)
        self.assertTrue(all(s['head'] == 0 and s['tail'] == 0 for s in plan['segments']))
        steps = [b['start'] - a['start'] for a, b in zip(plan['segments'], plan['segments'][1:])]
        self.assertTrue(all(120 <= step <= 130 for step in steps))
        files = [s['file'] for s in plan['segments']]
        for start in range(0, len(files) // 3 * 3, 3):
            self.assertEqual(len(set(files[start:start + 3])), 3)
        self.assertTrue(all(a != b for a, b in zip(files, files[1:])))
        self.assertEqual(sorted(files[:3]), ['tv-1.mp4', 'tv-2.mp4', 'tv-3.mp4'])

    def test_short_natur_video_is_one_shot(self):
        plan = r.request_plan(styled('natur', 1.5))[2]
        self.assertEqual(len(plan['segments']), 1)
        self.assertEqual(plan['xfade'], 0)
        self.assert_exact(plan)

    def test_plan_is_deterministic_per_job(self):
        request = styled('jesus', 40)
        with mock.patch.dict(os.environ, {'JOB': 'a' * 32}):
            first = [s['file'] for s in r.request_plan(request)[2]['segments']]
            again = [s['file'] for s in r.request_plan(request)[2]['segments']]
        with mock.patch.dict(os.environ, {'JOB': 'b' * 32}):
            other = [s['file'] for s in r.request_plan(request)[2]['segments']]
        self.assertEqual(first, again)
        self.assertNotEqual(first, other)

    def test_rotation_walks_through_one_deck_so_exports_differ(self):
        def files(rotation, job):
            with mock.patch.dict(os.environ, {'JOB': job}):
                return [s['file'] for s in r.request_plan(styled('natur', 9, rotation=rotation))[2]['segments']]
        self.assertEqual(len(files(0, 'a')), 2)
        self.assertEqual(files(0, 'a'), files(0, 'b'))
        deck = files(0, 'a') + files(2, 'a')
        self.assertEqual(len(set(deck[:3])), 3)
        self.assertEqual(files(1, 'a')[0], files(0, 'a')[1])
        self.assertNotEqual(files(0, 'a')[0], files(1, 'a')[0])
        for bad in (None, -1, True, '3', 1.5):
            order = r.shot_order('natur', ['x', 'y', 'z'], 'job', bad)
            seeded = r.no_repeat_order(3, r.random.Random('natur:job'))
            self.assertEqual([next(order) for _ in range(6)], [next(seeded) for _ in range(6)])

    def test_no_repeat_order_with_one_file(self):
        order = r.no_repeat_order(1, r.random.Random(1))
        self.assertEqual([next(order) for _ in range(3)], [0, 0, 0])

    def test_chunks_cover_every_frame_once(self):
        with mock.patch.object(r, 'CHUNK_SECONDS', 10):
            for style in ('jesus', 'natur'):
                request = styled(style, 100, 80)
                plan = r.request_plan(request)[2]
                cuts = r.chunk_cuts(plan, [1] * len(plan['segments']), r.chunk_count(plan['frames'], chunk_seconds=10))
                self.assertGreater(len(cuts), 3)
                for first, end in zip(cuts, cuts[1:]):
                    sequence = r.chunk_sequence(plan, r.chunk_units(plan, first, end))
                    self.assertTrue(sequence)
                covered = sum(b - a for c in zip(cuts, cuts[1:]) for _, a, b in r.chunk_units(plan, *c))
                self.assertEqual(covered, sum(s['frames'] for s in plan['segments']))

    def test_natur_weighs_like_video_and_downloads_its_clips(self):
        request = styled('natur', 30)
        plan = r.request_plan(request)[2]
        self.assertEqual(r.segment_weight(request, plan['segments'][0]), r.VIDEO_WEIGHT)
        self.assertEqual(r.chunk_backgrounds(request, plan, [(0, 0, 5), (1, 0, 5)]),
                         {'tiktok': sorted({plan['segments'][0]['file'], plan['segments'][1]['file']}),
                          'stock': [], 'media': []})

    def test_unknown_style_fails(self):
        with self.assertRaises(ValueError):
            r.request_plan(styled('disco', 10))

    def test_missing_manifest_entries_fail_clearly(self):
        with mock.patch.object(r, 'tiktok_manifest', return_value={'jesus': []}), self.assertRaises(RuntimeError):
            r.request_plan(styled('jesus', 10))

    def test_manifest_names_accept_strings_and_objects(self):
        self.assertEqual(r.manifest_names(['tj-2.jpg', {'name': 'tj-1.jpg'}, {'id': 'tj-3'}, 'tv-1.mp4', 5], '.jpg'),
                         ['tj-1.jpg', 'tj-2.jpg', 'tj-3.jpg'])
        self.assertEqual(r.manifest_names(None, '.mp4'), [])


class ShotFilterTest(unittest.TestCase):
    def test_jesus_shot_zooms_and_burns_overlays_in_video_time(self):
        shot = {'start': 450, 'frames': 145, 'zoom': 0.04}
        chain = r.shot_filter(1080, 1920, 'kenburns', shot, Path('u.ass'), 0, 145)
        self.assertIn("z='1+0.04*(on+0)/144'", chain)
        self.assertIn('setpts=PTS-STARTPTS+450/(25*TB)', chain)
        self.assertIn("ass=filename='u.ass'", chain)
        self.assertNotIn('lutyuv', chain.split('vignette')[-1])
        self.assertTrue(chain.endswith('setpts=PTS-STARTPTS,format=yuv420p'))

    def test_natur_shot_is_a_full_width_square_and_continues_when_split(self):
        shot = {'start': 115, 'frames': 135, 'source': 'video'}
        chain = r.shot_filter(1080, 1920, 'video', shot, None, 60, 135, 2.4)
        self.assertIn('scale=1080:1080', chain)
        self.assertIn('pad=1080:1920:0:420:black', chain)
        self.assertIn('trim=start_frame=60', chain)
        self.assertIn('setpts=PTS-STARTPTS+175/(25*TB)', chain)
        self.assertNotIn('ass=', chain)
        self.assertEqual(r.natur_window(720, 1280), (720, 720, 0, 280))
        self.assertNotIn('transpose', chain)

    def test_natur_clips_keep_their_own_colours(self):
        shot = {'start': 0, 'frames': 125, 'source': 'video'}
        self.assertNotIn('vignette', r.shot_filter(1080, 1920, 'video', shot, None, 0, 125))
        self.assertFalse(r.shot_grade(shot))
        self.assertFalse(r.shot_grade({'source': 'intro'}))
        self.assertTrue(r.shot_grade({'source': 'kenburns'}))
        self.assertNotIn(r.GRADE, r.photo_filter('still', 1080, 852, grade=False))

    def test_sideways_clips_are_turned_upright_before_the_crop(self):
        shot = {'start': 0, 'frames': 125, 'file': sorted(r.SIDEWAYS_CLIPS)[0]}
        self.assertTrue(r.shot_filter(1080, 1920, 'video', shot, None, 0, 125).startswith('transpose=2,scale=1080:1080'))


class SubtitleTest(unittest.TestCase):
    def words(self, *texts, start=0, step=400):
        return [[start + i * step, start + i * step + 300, text] for i, text in enumerate(texts)]

    def test_lines_break_at_punctuation_and_limits(self):
        timed = r.clip_words({'start': 0, 'end': 99}, 0, self.words(
            'Der', 'Herr', 'ist', 'mein', 'Hirte,', 'nichts', 'wird', 'mir', 'fehlen.', 'Barmherzigkeit', 'Gerechtigkeit'))
        lines = [[w[2] for w in line] for line in r.group_lines(timed)]
        self.assertEqual(lines, [['Der', 'Herr', 'ist', 'mein'], ['Hirte,'], ['nichts', 'wird', 'mir'], ['fehlen.'],
                                 ['Barmherzigkeit'], ['Gerechtigkeit']])

    def test_quotes_after_punctuation_still_end_a_line(self):
        self.assertTrue(r.ends_phrase('Herr!«'))
        self.assertTrue(r.ends_phrase('gut.“'))
        self.assertFalse(r.ends_phrase('Herr'))

    def test_long_silence_starts_a_new_line(self):
        timed = [(0, 0.3, 'Ich'), (0.4, 0.7, 'rufe'), (3.0, 3.3, 'dich')]
        self.assertEqual(len(r.group_lines(timed)), 2)

    def test_trimmed_clip_shifts_and_drops_words(self):
        clip = {'start': 2.0, 'end': 4.0}
        words = [[1500, 1900, 'vorher'], [2000, 2400, 'Erstes'], [3900, 4500, 'knapp'], [4000, 4300, 'danach']]
        self.assertEqual(r.clip_words(clip, 10, words), [(10.0, 10.4, 'Erstes'), (11.9, 12.0, 'knapp')])

    def test_braces_and_backslashes_cannot_inject_ass_tags(self):
        self.assertEqual(r.clean_text(' {\\b1}Herr\n '), '(/b1)Herr')

    def test_missing_recording_is_skipped_with_a_warning(self):
        request = {'clips': clips(5, 5)}
        plan = {'readings': [0, 6]}
        out = io.StringIO()
        with redirect_stdout(out):
            lines = r.subtitle_lines(request, plan, {'a1': self.words('Lobe', 'den', 'Herrn.')})
        self.assertIn('::warning::', out.getvalue())
        self.assertEqual([w for _, w in lines[0]['words']], ['Lobe', 'den', 'Herrn.'])
        self.assertAlmostEqual(lines[0]['start'], 6.0)

    def test_line_ends_at_next_line_or_after_hold(self):
        request = {'clips': clips(20)}
        words = {'a0': [[0, 300, 'Halleluja!'], [600, 900, 'Lobt'], [10000, 10300, 'Gott.']]}
        lines = r.subtitle_lines(request, {'readings': [0]}, words)
        self.assertAlmostEqual(lines[0]['end'], 0.6)
        self.assertAlmostEqual(lines[1]['end'], 0.9 + r.LINE_HOLD)

    def test_words_appear_one_by_one_in_a_fixed_layout(self):
        line = {'start': 1.0, 'end': 3.0, 'words': [(1.0, 'Der'), (1.4, 'Herr'), (1.4, 'ist'), (2.0, 'gut.')]}
        self.assertEqual(r.line_events(line), [(25, 35, 1), (35, 50, 3), (50, 75, 4)])
        self.assertEqual(r.ass_time(25), '0:00:01.00')
        self.assertEqual(r.ass_time(90001), '1:00:00.04')

    def test_natur_ass(self):
        plan = {'frames': 270, 'readings': [0]}
        ass = r.build_ass(styled('natur', 10), plan, {'a0': [[0, 300, 'Der'], [400, 700, 'Herr.']]}, 1080, 1920)
        self.assertIn('PlayResX: 1080', ass)
        self.assertIn('Dialogue: 1,0:00:00.00,0:00:00.40,Sub,,0,0,0,,{\\an5\\pos(540,960)\\blur1}Der {\\alpha&HFF&}Herr.', ass)
        self.assertIn('Dialogue: 1,0:00:00.40,0:00:01.92,Sub,,0,0,0,,{\\an5\\pos(540,960)\\blur1}Der Herr.', ass)
        self.assertIn('Dialogue: 0,0:00:00.00,0:00:10.80,Shape', ass)
        self.assertIn('Dialogue: 1,0:00:00.00,0:00:10.80,Handle,,0,0,0,,{\\an5\\pos(540,1455)}@hoffnungaufjesus', ass)
        self.assertNotIn(',Hook,', ass)
        self.assertIn('Style: Sub,Liberation Serif,46,&H00FFFFFF,&H00FFFFFF,&H30000000,&H50000000,0,', ass)

    def test_subtitles_wait_for_the_intro_picture_to_end(self):
        plan = {'frames': 270, 'readings': [1.0], 'segments': [{'source': 'intro'}, {'source': 'video'}]}
        words = {'a0': [[0, 300, 'Der'], [400, 700, 'Herr'], [2200, 2500, 'ist.']]}
        ass = r.build_ass(styled('natur', 10, intro='f' * 32 + '.jpg'), plan, words, 1080, 1920)
        subs = [line for line in ass.splitlines() if ',Sub,,' in line]
        self.assertEqual(len(subs), 1)
        self.assertIn('Dialogue: 1,0:00:03.64,', subs[0])
        self.assertTrue(subs[0].endswith('}ist.'))

    def test_natur_starts_on_its_first_clip_but_an_intro_picture_fades_in(self):
        ass = r.build_ass(styled('natur', 10), {'frames': 270, 'readings': [0]}, {}, 1080, 1920)
        self.assertEqual(ass.count('Dialogue: 9,'), 1)
        plan = {'frames': 270, 'xfade': 10, 'readings': [1.0], 'segments': [{'source': 'intro'}, {'source': 'video'}]}
        intro = r.build_ass(styled('natur', 10, intro='f' * 32 + '.jpg'), plan, {}, 1080, 1920)
        self.assertIn('Dialogue: 9,0:00:00.00,0:00:02.00,Shape,,0,0,0,,{\\an7\\pos(0,0)\\fad(0,2000)\\p1}', intro)
        self.assertIn('Dialogue: 9,0:00:09.28,0:00:10.80,Shape,,0,0,0,,{\\an7\\pos(0,0)\\fad(1480,0)\\p1}', ass)

    def test_jesus_ass_has_handle_and_fades_but_no_subtitles(self):
        out = io.StringIO()
        with redirect_stdout(out):
            ass = r.build_ass(styled('jesus', 10), {'frames': 100, 'readings': [0]},
                              {'a0': [[0, 300, 'Der']]}, 1080, 1920)
        self.assertNotIn(',Sub,,', ass)
        self.assertEqual(ass.count(',Shape,'), 2)
        self.assertIn('\\pos(540,1786)}@hoffnungaufjesus', ass)
        self.assertIn('fad(0,1000)', ass)
        self.assertEqual(out.getvalue(), '')

    def test_words_file_is_optional(self):
        with tempfile.TemporaryDirectory() as folder:
            self.assertEqual(r.load_words(Path(folder)), {})
            (Path(folder) / 'words.json').write_text('{"a": [[0, 1, "x"]]}')
            self.assertEqual(r.load_words(Path(folder)), {'a': [[0, 1, 'x']]})
            (Path(folder) / 'words.json').write_text('[1]')
            self.assertEqual(r.load_words(Path(folder)), {})


class ManifestHandOverTest(unittest.TestCase):
    def tearDown(self):
        r._manifest = None

    def test_parts_use_the_manifest_the_plan_saw(self):
        r._manifest = None
        frozen = json.dumps({'jesus': ['tj-9.jpg'], 'videos': []})
        with mock.patch.dict(os.environ, {'TIKTOK_MANIFEST_JSON': frozen}), mock.patch.object(r, 'download') as fetch:
            self.assertEqual(r.tiktok_files('jesus'), ['tj-9.jpg'])
        fetch.assert_not_called()

    def test_manifest_command(self):
        for request, expected in (({'clips': [], 'style': 'natur'}, {'jesus': ['tj-1.jpg'], 'videos': []}),
                                  ({'clips': []}, {})):
            out = io.StringIO()
            with mock.patch.dict(os.environ, {'PSALMEN_REQUEST': json.dumps(request)}), \
                    mock.patch.object(r, 'tiktok_manifest', return_value={'jesus': ['tj-1.jpg'], 'x': 1}), \
                    redirect_stdout(out):
                r.main(['manifest'])
            self.assertEqual(json.loads(out.getvalue()), expected)


class NaturIntroTest(unittest.TestCase):
    def setUp(self):
        patcher = mock.patch.object(r, 'tiktok_manifest', return_value=MANIFEST)
        patcher.start()
        self.addCleanup(patcher.stop)

    def test_intro_shot_is_cut_hard_in_the_dark_and_delays_the_voice(self):
        request = styled('natur', 20, 9, intro='f' * 32 + '.jpg')
        plan = r.request_plan(request)[2]
        self.assertAlmostEqual(plan['total'], 1.0 + 20 + 1.0 + 9 + 0.8)
        self.assertEqual(plan['frames'], round(plan['total'] * r.FPS))
        self.assertEqual(plan['readings'], [1.0, 22.0])
        self.assertEqual(plan['pacing'], (1.0, 1.0, 0.8))
        self.assertEqual(r.audio_pieces([20, 9], False, plan['pacing']),
                         [('silence', 1.0), ('clip', 0), ('silence', 1.0), ('clip', 1), ('silence', 0.8)])
        intro, first = plan['segments'][:2]
        self.assertEqual(intro, {'kind': 'shot', 'start': 0, 'frames': 83, 'head': 0, 'tail': 0,
                                 'file': 'f' * 32 + '.jpg', 'source': 'intro', 'bar': False})
        self.assertEqual((first['start'], first['head'], first['tail'], first['source']), (83, 0, 0, 'video'))
        self.assertEqual(plan['xfade'], 0)
        self.assertEqual(r.intro_frames(plan), 83)
        segments = plan['segments']
        for before, after in zip(segments, segments[1:]):
            self.assertEqual(before['start'] + before['frames'], after['start'])
        self.assertEqual(segments[-1]['start'] + segments[-1]['frames'], plan['frames'])
        self.assertTrue(all(kind == 'body' for kind, _, _, _ in r.timeline_regions(plan)))

    def test_intro_with_a_single_clip_shot(self):
        plan = r.request_plan(styled('natur', 3, intro='f' * 32 + '.jpg'))[2]
        self.assertEqual([seg['source'] for seg in plan['segments']], ['intro', 'video'])
        self.assertEqual(plan['segments'][1]['start'], 83)
        self.assertEqual(plan['segments'][1]['start'] + plan['segments'][1]['frames'], plan['frames'])

    def test_without_intro_the_voice_still_waits_a_second_and_clips_cut_hard(self):
        plan = r.request_plan(styled('natur', 20))[2]
        self.assertEqual(plan['readings'], [1.0])
        self.assertAlmostEqual(plan['total'], 1.0 + 20 + 0.8)
        self.assertEqual(plan['xfade'], 0)
        self.assertNotIn('intro', {seg['source'] for seg in plan['segments']})

    def test_jesus_ignores_an_intro(self):
        plan = r.request_plan(styled('jesus', 20, intro='f' * 32 + '.jpg'))[2]
        self.assertEqual(plan['readings'], [0.0])
        self.assertNotIn('intro', {seg['source'] for seg in plan['segments']})

    def test_intro_picture_stands_still_below_the_bar_and_comes_from_the_media_release(self):
        request = styled('natur', 20, intro='f' * 32 + '.jpg', hook='Hör zu')
        plan = r.request_plan(request)[2]
        intro = plan['segments'][0]
        self.assertTrue(intro['bar'])
        bar = r.hook_bar(1080, 1920)
        self.assertEqual(bar, 226)
        chain = r.shot_filter(1080, 1920, 'still', intro, None, 0, 75)
        self.assertNotIn('zoompan', chain)
        self.assertIn(f'pad=1080:1920:0:{420 + bar}:black', chain)
        self.assertEqual(r.shot_canvas(intro, 1080, 1920), (1080, 1080 - bar))
        self.assertEqual(r.shot_canvas(plan['segments'][1], 1080, 1920), (1080, 1920))
        self.assertEqual(r.segment_source(request, Path('w'), intro), (Path('w') / ('f' * 32 + '.jpg'), 'still'))
        needed = r.chunk_backgrounds(request, plan, [(0, 0, 75), (1, 0, 20)])
        self.assertEqual(needed['media'], ['f' * 32 + '.jpg'])
        self.assertEqual(needed['tiktok'], [plan['segments'][1]['file']])

    def test_without_a_sentence_the_intro_picture_fills_the_window(self):
        plan = r.request_plan(styled('natur', 20, intro='f' * 32 + '.jpg'))[2]
        intro = plan['segments'][0]
        self.assertEqual(r.shot_canvas(intro, 1080, 1920), (1080, 1080))
        self.assertIn('pad=1080:1920:0:420:black', r.shot_filter(1080, 1920, 'still', intro, None, 0, 75))


class HookTest(unittest.TestCase):
    def test_sentence_stays_on_one_line_when_it_fits(self):
        lines, size = r.hook_layout('Wie ich schlafe, während ich das höre …', 1080, 1920)
        self.assertEqual(lines, ['Wie ich schlafe, während ich das höre …'])
        self.assertTrue(40 <= size <= r.HOOK_SIZE)
        self.assertEqual(r.hook_layout('Schlaf gut', 1080, 1920), (['Schlaf gut'], r.HOOK_SIZE))

    def test_long_sentence_gets_two_lines_that_fit(self):
        for width, height in ((1080, 1920), (720, 1280)):
            lines, size = r.hook_layout('x ' * 39 + 'x', width, height)
            self.assertEqual(len(lines), 2)
            self.assertLessEqual(max(len(line) for line in lines) * size * 0.56, width - 100 * width / 1080 + 1)
            self.assertLess(2 * size * 1.25, r.hook_bar(width, height))

    def test_bar_is_white_spans_the_window_and_fades_out(self):
        ass = r.build_ass(styled('natur', 10, hook='Hör {zu}'), {'frames': 270, 'readings': [0]}, {}, 1080, 1920)
        self.assertIn('Dialogue: 2,0:00:00.00,0:00:03.00,Shape,,0,0,0,,{\\an7\\pos(0,0)\\1c&HFFFFFF&\\fad(0,300)\\p1}'
                      'm 0 420 l 1080 420 l 1080 646 l 0 646', ass)
        self.assertIn('Dialogue: 3,0:00:00.00,0:00:03.00,Hook,,0,0,0,,{\\an5\\pos(540,533)\\fs50\\fad(0,300)}Hör (zu)', ass)
        self.assertNotIn('Hook,,', r.build_ass(styled('jesus', 10, hook='Hallo'), {'frames': 270, 'readings': [0]}, {}, 1080, 1920))
        short = r.build_ass(styled('natur', 1, hook='Hallo'), {'frames': 30, 'readings': [0]}, {}, 1080, 1920)
        self.assertIn('Dialogue: 3,0:00:00.00,0:00:01.20,Hook', short)

    def test_picture_dips_through_black_into_the_first_clip(self):
        plan = {'frames': 270, 'xfade': 0, 'readings': [1.0],
                'segments': [{'source': 'intro', 'frames': 83}, {'source': 'video'}]}
        ass = r.build_ass(styled('natur', 10, intro='f' * 32 + '.jpg', hook='Hallo'), plan, {}, 1080, 1920)
        self.assertIn('Dialogue: 3,0:00:00.00,0:00:03.32,Hook,,0,0,0,,{\\an5\\pos(540,533)\\fs50}Hallo', ass)
        self.assertIn('Dialogue: 0,0:00:03.32,0:00:10.80,Shape,,0,0,0,,{\\an7\\pos(0,0)\\p1}m ', ass)
        self.assertIn('Dialogue: 9,0:00:03.00,0:00:03.32,Shape,,0,0,0,,{\\an7\\pos(0,0)\\fad(320,0)\\p1}', ass)
        self.assertIn('Dialogue: 9,0:00:03.32,0:00:03.64,Shape,,0,0,0,,{\\an7\\pos(0,0)\\fad(0,320)\\p1}', ass)
        self.assertEqual(r.intro_frames({'segments': [{'source': 'video'}]}), 0)


class BodyStartTest(unittest.TestCase):
    def test_heading_is_skipped_for_tiktok_styles(self):
        request = styled('natur', 30, 30, 30)
        request['clips'][1]['start'] = 5.0
        out = r.skip_headings(request, {'a0': 4200, 'a1': 3000, 'zz': 1})
        self.assertEqual([clip['start'] for clip in out['clips']], [4.05, 5.0, 0])
        self.assertEqual(request['clips'][0]['start'], 0)
        self.assertEqual(r.skip_headings(styled('jesus', 30), {'a0': 2000})['clips'][0]['start'], 1.85)

    def test_ruhig_bad_values_and_late_starts_stay_unchanged(self):
        plain = {'clips': clips(30)}
        self.assertIs(r.skip_headings(plain, {'a0': 4000}), plain)
        for value in ('4000', True, None, 29_500):
            self.assertEqual(r.skip_headings(styled('natur', 30), {'a0': value})['clips'][0]['start'], 0)

    def test_trimmed_start_shortens_plan_audio_and_shifts_subtitles(self):
        with mock.patch.object(r, 'tiktok_manifest', return_value=MANIFEST):
            request = r.skip_headings(styled('natur', 20), {'a0': 3150})
            plan = r.request_plan(request)[2]
        self.assertAlmostEqual(plan['total'], 1.0 + 17.0 + 0.8)
        words = {'a0': [[500, 900, 'Psalm'], [3100, 3400, 'Der'], [3600, 3900, 'Herr']]}
        lines = r.subtitle_lines(request, plan, words)
        self.assertEqual([w for _, w in lines[0]['words']], ['Der', 'Herr'])
        self.assertAlmostEqual(lines[0]['start'], 1.1)

    def test_starts_come_from_the_plan_job_when_handed_on(self):
        with mock.patch.dict(os.environ, {'PSALMEN_STARTS_JSON': '{"a0": 1200}'}), \
                mock.patch.object(r.subprocess, 'run') as run:
            self.assertEqual(r.body_starts(), {'a0': 1200})
        run.assert_not_called()

    def test_missing_starts_file_is_a_warning(self):
        failed = mock.Mock(returncode=1)
        err = io.StringIO()
        with tempfile.TemporaryDirectory() as folder, \
                mock.patch.dict(os.environ, {'PSALMEN_STARTS_JSON': '', 'RUNNER_TEMP': folder}), \
                mock.patch.object(r.subprocess, 'run', return_value=failed), mock.patch.object(r.sys, 'stderr', err):
            self.assertEqual(r.body_starts(), {})
        self.assertIn('::warning::', err.getvalue())

    def test_starts_command_prints_only_the_requested_ids(self):
        out = io.StringIO()
        request = styled('natur', 10)
        with mock.patch.dict(os.environ, {'PSALMEN_REQUEST': json.dumps(request)}), \
                mock.patch.object(r, 'body_starts', return_value={'a0': 2500, 'other': 1}), redirect_stdout(out):
            r.main(['starts'])
        self.assertEqual(json.loads(out.getvalue()), {'a0': 2500})

    def test_render_commands_use_the_trimmed_clips(self):
        request = styled('natur', 10)
        seen = {}
        with mock.patch.dict(os.environ, {'PSALMEN_REQUEST': json.dumps(request)}), \
                mock.patch.object(r, 'body_starts', return_value={'a0': 2000}), \
                mock.patch.object(r, 'finish', side_effect=lambda req, *a: seen.setdefault('req', req)):
            r.main(['finish', 'a', 'b', 'c'])
        self.assertEqual(seen['req']['clips'][0]['start'], 1.85)
