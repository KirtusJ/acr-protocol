"""Regression checks for the four fixed Linden teaching packets."""
import csv
import json
import shutil
import tempfile
import unittest
from pathlib import Path
from zipfile import ZipFile

from verify_linden_delivery import audit


class DeliveryControls(unittest.TestCase):
    def test_preserving_a_class_rate_cannot_change_the_cohort_size(self):
        packets = Path(__file__).resolve().parents[1] / 'docs/linden/packets'
        with tempfile.TemporaryDirectory() as scratch:
            copy = Path(scratch) / 'packets'
            shutil.copytree(packets, copy)
            audit(copy)
            folder = copy / 'ls-02'
            path = folder / 'record.json'
            record = json.loads(path.read_bytes())
            row = next(r for r in record['rows']
                       if (r['period'], r['stratum']) == ('May', 'complex'))
            for field in ('eligible', 'on_time', 'late', 'unknown'):
                row[field] *= 2
            path.write_text(json.dumps(record), encoding='utf-8')
            with (folder / 'counts.csv').open('w', newline='', encoding='utf-8') as stream:
                writer = csv.DictWriter(stream, fieldnames=list(row))
                writer.writeheader()
                writer.writerows(record['rows'])
            with ZipFile(folder / 'reviewer-packet.zip', 'w') as archive:
                for name in ('counts.csv', 'record.json', 'commission.txt'):
                    archive.write(folder / name, name)
            with self.assertRaisesRegex(ValueError, 'May complex denominator'):
                audit(copy)

    def test_changed_deadline_with_unchanged_counts(self):
        packets = Path(__file__).resolve().parents[1] / 'docs/linden/packets'
        with tempfile.TemporaryDirectory() as scratch:
            copy = Path(scratch) / 'packets'
            shutil.copytree(packets, copy)
            folder = copy / 'ls-04'
            path = folder / 'record.json'
            record = json.loads(path.read_bytes())
            record['scope']['outcome'] = record['scope']['outcome'].replace('17:00', '18:00')
            path.write_text(json.dumps(record), encoding='utf8')
            with ZipFile(folder / 'reviewer-packet.zip', 'w') as archive:
                for name in ('record.json', 'counts.csv', 'commission.txt'):
                    archive.write(folder / name, name)
            with self.assertRaisesRegex(ValueError, 'register definitions'):
                audit(copy)
