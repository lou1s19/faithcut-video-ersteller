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
        self.assertIn(f"z='1+{r.KEN_BURNS_ZOOM}*on/100'", chain)
        self.assertIn('d=1:s=1920x1080', chain)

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
    lengths = [95, 140, 210, 180, 160, 75, 200, 130, 190, 170, 120, 70]
    request = {'clips': clips(*lengths), 'relaxation': True, 'resolution': '1080', 'format': 'landscape'}
    if plan_ids:
        request['backgroundPlan'] = plan_ids(len(lengths))
    return request


class ChunkTest(unittest.TestCase):
    def test_every_segment_lands_in_exactly_one_chunk(self):
        weights = [3750, 120, 4100, 900, 900, 2500, 60, 3000, 77]
        chunks = r.balance_chunks(weights, 4)
        self.assertEqual(sorted(p for chunk in chunks for p in chunk), list(range(len(weights))))
        for chunk in chunks:
            self.assertEqual(chunk, sorted(chunk))

    def test_chunks_are_balanced(self):
        weights = [3750, 120, 4100, 900, 900, 2500, 60, 3000, 77, 1800, 2200, 1400]
        chunks = r.balance_chunks(weights, 5)
        loads = [sum(weights[p] for p in chunk) for chunk in chunks]
        # greedy longest-first never leaves a gap bigger than the largest single piece
        self.assertLessEqual(max(loads) - min(loads), max(weights))
        self.assertLess(max(loads), sum(weights) / 5 + max(weights))
        self.assertEqual(r.balance_chunks([10, 10, 10, 10], 2), [[0, 2], [1, 3]])

    def test_balancing_is_deterministic(self):
        weights = [500, 500, 500, 200, 200, 800]
        self.assertEqual(r.balance_chunks(weights, 3), r.balance_chunks(list(weights), 3))
        self.assertEqual(r.balance_chunks(weights, 3), [[5], [0, 2], [1, 3, 4]])

    def test_chunk_count(self):
        per_chunk = r.CHUNK_SECONDS * r.FPS
        self.assertEqual(r.chunk_count(1, 5), 1)
        self.assertEqual(r.chunk_count(per_chunk, 5), 1)
        self.assertEqual(r.chunk_count(per_chunk + 1, 5), 2)
        self.assertEqual(r.chunk_count(30 * 60 * r.FPS, 40), 12)
        self.assertEqual(r.chunk_count(4 * 3600 * r.FPS, 200), r.MAX_CHUNKS)
        self.assertEqual(r.chunk_count(30 * 60 * r.FPS, 3), 3)

    def test_thirty_minutes_fan_out_to_twelve_balanced_jobs(self):
        request = thirty_minutes()
        _, _, plan = r.request_plan(request)
        self.assertAlmostEqual(plan['total'], 30 * 60, delta=60)
        chunks = r.plan_chunks(request, plan)
        self.assertEqual(len(chunks), 12)
        frames = [sum(plan['segments'][p]['frames'] for p in chunk) for chunk in chunks]
        self.assertLessEqual(max(frames), max(s['frames'] for s in plan['segments']) + 1)
        self.assertEqual(sorted(p for chunk in chunks for p in chunk), list(range(len(plan['segments']))))

    def test_video_segments_weigh_double(self):
        request = thirty_minutes(lambda n: ['pb-video-1' if i % 2 else 'pb-photo-1' for i in range(n)])
        _, _, plan = r.request_plan(request)
        segments = plan['segments']
        photo, video = segments[1], segments[2]
        self.assertEqual(r.segment_weight(request, photo), photo['frames'])
        self.assertEqual(r.segment_weight(request, video), 2 * video['frames'])
        self.assertEqual(r.segment_weight(thirty_minutes(), video), video['frames'])

    def test_chunk_downloads_only_its_backgrounds(self):
        request = {'clips': clips(10, 10, 10), 'relaxation': True,
                   'backgroundPlan': ['pb-photo-1', 'pb-video-2', 'pb-photo-3']}
        _, _, plan = r.request_plan(request)
        self.assertEqual(r.chunk_backgrounds(request, plan, [0]), {'stock': ['pb-photo-1.jpg'], 'media': []})
        self.assertEqual(r.chunk_backgrounds(request, plan, [2, 4]),
                         {'stock': ['pb-photo-3.jpg', 'pb-video-2.mp4'], 'media': []})
        upload = {'clips': clips(10), 'background': 'b.jpg', 'mode': 'motion'}
        self.assertEqual(r.chunk_backgrounds(upload, r.request_plan(upload)[2], [0]), {'stock': [], 'media': ['b.jpg']})
        self.assertEqual(r.chunk_backgrounds({'clips': clips(10)}, plan, [0]), {'stock': [], 'media': []})

    def test_plan_command_prints_the_matrix(self):
        out = io.StringIO()
        with mock.patch.dict(os.environ, {'PSALMEN_REQUEST': json.dumps(thirty_minutes())}), redirect_stdout(out):
            r.main(['plan'])
        self.assertEqual(json.loads(out.getvalue()), list(range(12)))

    def test_unknown_command_exits(self):
        with mock.patch.dict(os.environ, {'PSALMEN_REQUEST': '{}'}), self.assertRaises(SystemExit):
            r.main(['render'])


class FinishTest(unittest.TestCase):
    def test_sequence_puts_each_crossfade_between_bodies(self):
        plan = r.timeline([10, 10], True)
        self.assertEqual(r.assembly_sequence(plan['segments']),
                         [('body', 0), ('xfade', 1), ('body', 1), ('xfade', 2), ('body', 2), ('xfade', 3), ('body', 3)])
        self.assertEqual(r.assembly_sequence(r.timeline([1, 1, 1], False)['segments']),
                         [('body', 0), ('body', 1), ('body', 2)])

    def test_finish_concats_pieces_in_timeline_order(self):
        base = Path(tempfile.mkdtemp())
        pieces, work = base / 'pieces', base / 'work'
        pieces.mkdir()
        request = {'clips': clips(10, 10), 'relaxation': True}
        plan = r.request_plan(request)[2]
        # pieces arrive from different jobs in arbitrary order; only names carry the position
        for position, segment in reversed(list(enumerate(plan['segments']))):
            for part, _, _ in r.split_outputs(segment):
                r.piece_path(pieces, position, part).write_bytes(b'x')
        calls = []

        def fake_ffmpeg(args):
            calls.append(args)
            Path(args[-1]).write_bytes(b'v')

        with mock.patch.object(r, 'ffmpeg', fake_ffmpeg), \
                mock.patch.object(r, 'probe_duration', lambda path: plan['total']), redirect_stdout(io.StringIO()):
            r.finish(request, work, pieces, base / 'sound.m4a', base / 'out.mp4')
        listing = [line.split('/')[-1].rstrip("'") for line in (work / 'concat.txt').read_text().splitlines()]
        self.assertEqual(listing, ['seg-000-body.mp4', 'xfade-001.mp4', 'seg-001-body.mp4', 'xfade-002.mp4',
                                   'seg-002-body.mp4', 'xfade-003.mp4', 'seg-003-body.mp4'])
        blend = next(c for c in calls if c[-1].endswith('xfade-002.mp4'))
        self.assertTrue(blend[1].endswith('seg-001-tail.mp4'))
        self.assertTrue(blend[3].endswith('seg-002-head.mp4'))
        final = calls[-1]
        self.assertIn('copy', final)
        self.assertEqual(final[-1], str(base / 'out.mp4'))

    def test_finish_stops_when_a_piece_is_missing(self):
        base = Path(tempfile.mkdtemp())
        (base / 'pieces').mkdir()
        with mock.patch.object(r, 'ffmpeg', lambda args: None), self.assertRaises(RuntimeError):
            r.finish({'clips': clips(10, 10), 'relaxation': True}, base / 'w', base / 'pieces', base / 's', base / 'o')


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
        self.assertIn('fontsize=26', chain)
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
