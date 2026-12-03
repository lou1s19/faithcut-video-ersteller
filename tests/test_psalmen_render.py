import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / 'scripts'))
import psalmen_render as r  # noqa: E402


class SizeTest(unittest.TestCase):
    def test_landscape_and_portrait(self):
        self.assertEqual(r.size({'resolution': '1080', 'format': 'landscape'}), (1920, 1080))
        self.assertEqual(r.size({'resolution': '720', 'format': 'portrait'}), (720, 1280))


class FilterTest(unittest.TestCase):
    def test_motion_only_with_background(self):
        self.assertIn('zoompan', r.visual_filter(1920, 1080, 'motion', True, Path('t'), Path('s')))
        self.assertNotIn('zoompan', r.visual_filter(1920, 1080, 'motion', False, Path('t'), Path('s')))
        self.assertNotIn('zoompan', r.visual_filter(1920, 1080, 'still', True, Path('t'), Path('s')))

    def test_paths_are_escaped_for_drawtext(self):
        chain = r.visual_filter(1280, 720, 'still', False, Path("/tmp/a:b'c"), Path('s'))
        self.assertIn("textfile='/tmp/a\\:b\\'c'", chain)

    def test_subtitle(self):
        self.assertEqual(r.subtitle('HFA'), 'Hoffnung für alle')
        self.assertEqual(r.subtitle('Schlachter 2000'), 'Schlachter 2000')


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
