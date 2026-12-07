"""Exercise custody changes while keeping the file comparison and packet build valid."""
import json
import shutil
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import build_north_quay_worksheets as worksheets
from verify_north_quay import verify_north_quay


class ReferenceCustody(unittest.TestCase):
    def test_regenerated_packets_with_changed_custody(self):
        issued = worksheets.ROOT / 'docs/north-quay'
        for target, donor in [('nq-01', 'nq-03'), ('nq-02', 'nq-03'), ('nq-03', 'nq-01')]:
            for field in ('source', 'provenance', 'both records', 'packet only'):
                with self.subTest(packet=target, change=field), tempfile.TemporaryDirectory() as tmp:
                    root = Path(tmp)
                    cases = root / 'docs/north-quay'
                    shutil.copytree(issued, cases)
                    path = cases / target / 'reference.json'
                    ref = json.loads(path.read_bytes())
                    other = json.loads((cases / donor / 'reference.json').read_bytes())
                    if field in ('both records', 'packet only'):
                        brief = path.with_name('packet.txt')
                        text = brief.read_text(encoding='utf8')
                        self.assertIn(ref['provenance'], text)
                        brief.write_text(text.replace(ref['provenance'], other['provenance']), encoding='utf8')
                    if field != 'packet only':
                        for key in (('source', 'provenance') if field == 'both records' else (field,)):
                            ref[key] = other[key]
                        path.write_text(json.dumps(ref, ensure_ascii=False), encoding='utf8')
                    with patch.object(worksheets, 'ROOT', root):
                        worksheets.generate()
                        worksheets.generate(check=True)
                        with self.assertRaisesRegex(ValueError, 'custody'):
                            verify_north_quay(cases)
