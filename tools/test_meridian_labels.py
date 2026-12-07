"""Check that a synchronized workbench can still be wrong about visible eligibility."""
import shutil
import tempfile
import unittest
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

from verify_meridian import verify


class EligibilityLabels(unittest.TestCase):
    def test_repacked_page_with_wrong_table_headings(self):
        issued = Path(__file__).resolve().parents[1] / 'docs/meridian'
        for scope, first, second in [('col', 'Noor', 'Ravi'), ('row', 'Birch', 'Cedar')]:
            with self.subTest(scope=scope), tempfile.TemporaryDirectory() as tmp:
                folder = Path(tmp) / 'meridian'
                shutil.copytree(issued, folder, ignore=shutil.ignore_patterns('__pycache__'))
                page = folder / 'pending.html'
                text = page.read_text(encoding='utf8')
                a, b = [f'<th scope="{scope}">{name}</th>' for name in (first, second)]
                self.assertEqual((text.count(a), text.count(b)), (1, 1))
                page.write_text(text.replace(a, 'TEMP_HEADER').replace(b, a).replace('TEMP_HEADER', b),
                                encoding='utf8')
                archive = folder / 'meridian-workbench.zip'
                with ZipFile(archive, 'w', ZIP_DEFLATED) as bundle:
                    for path in folder.rglob('*'):
                        if path.is_file() and path != archive:
                            bundle.write(path, path.relative_to(folder).as_posix())
                with self.assertRaisesRegex(ValueError, 'visible eligibility table'):
                    verify(folder)
