"""Delivery controls for the Fenwick first-print and correction examples."""
import csv
import json
import shutil
import tempfile
import unittest
from pathlib import Path
from zipfile import ZipFile

from verify_fenwick_delivery import inspect_sources

ROOT = Path(__file__).resolve().parents[1] / 'docs/fenwick'


class CorrectionEvidence(unittest.TestCase):
    def test_reprint_evidence_can_change_while_first_print_finding_stays_fixed(self):
        for code in ('fd-02', 'fd-03'):
            for change in ({'observed_address': '81 Willow Lane'},
                           {'desk': 'North'}, {'trial': 'T-16'}, {'stage': 'copy'},
                           {'inspected_at': '2026-12-03T12:00:00Z'}):
                with self.subTest(code=code, change=change), tempfile.TemporaryDirectory() as tmp:
                    packets = Path(tmp) / 'packets'
                    shutil.copytree(ROOT / 'packets', packets)
                    folder = packets / code
                    source = folder / 'record.json'
                    record = json.loads(source.read_bytes())
                    reprint, = [r for r in record['observations'] if r['stage'] == 'manual_reprint']
                    reprint.update(change)
                    source.write_text(json.dumps(record), encoding='utf8')
                    with (folder / 'observations.csv').open('w', newline='', encoding='utf8') as stream:
                        writer = csv.DictWriter(stream, fieldnames=list(reprint))
                        writer.writeheader()
                        writer.writerows(record['observations'])
                    with ZipFile(folder / 'reviewer-packet.zip', 'w') as archive:
                        for name in ('record.json', 'observations.csv', 'commission.txt'):
                            archive.write(folder / name, name)
                    with self.assertRaisesRegex(ValueError, 'reprint'):
                        inspect_sources(packets)
