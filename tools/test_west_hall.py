"""Verify the West Hall answer key against the evidence supplied to each reviewer."""
import csv
import hashlib
import json
import re
import unittest
from pathlib import Path


PACKETS = Path(__file__).resolve().parents[1] / 'publications/acr/evaluation/west-hall'


def table(packet, name):
    section = packet.split(name + '\n', 1)[1].split('\n\n', 1)[0]
    return list(csv.DictReader(section.splitlines()))


def finding(placement, checks, complete):
    matches = [row['Row'] for row in checks
               if row['Object'] == placement['Object']
               and row['Intended use'] == 'Catalogue'
               and row['Recorded words'] == 'Crop checked.']
    if matches:
        return 'SUPPORTED_IN_SCOPE', matches
    return ('REFUTED_IN_SCOPE' if complete else 'UNRESOLVED'), [row['Row'] for row in checks]


class WestHallEvidence(unittest.TestCase):
    def test_worksheet_key_from_issued_packets(self):
        page = (PACKETS / 'worksheet.html').read_text(encoding='utf8')
        key, _ = json.JSONDecoder().raw_decode(page.split('const cases = ', 1)[1])
        files = sorted(PACKETS.glob('wh-*.txt'))
        self.assertEqual(set(key), {p.stem.upper() for p in files})
        self.assertEqual(len(files), 3)
        for path in files:
            with self.subTest(packet=path.name):
                packet = path.read_text(encoding='utf8')
                answer = key[path.stem.upper()]
                target = re.search(r'placed as Figure (\d+) in proof (\w+)', packet)
                figure, proof = target.groups()
                placements = table(packet, 'Placement map PM-2')
                placement, = [r for r in placements if r['Proof'] == proof
                              and r['Position'] == 'Figure ' + figure]
                rows = table(packet, 'Check register IR-7')
                complete = 'Complete IR-7 register for the commission.' in packet
                self.assertNotEqual(complete, 'Partial IR-7 extract.' in packet)
                verdict, citations = finding(placement, rows, complete)
                self.assertEqual(answer['figure'], int(figure))
                self.assertEqual(answer['placement'], placement['Row'])
                self.assertEqual(answer['visible'], [r['Row'] for r in rows])
                self.assertEqual((answer['finding'], answer['required']), (verdict, citations))
                self.assertEqual(answer['sha256'], hashlib.sha256(path.read_bytes()).hexdigest())

    def test_reinspection_of_partial_extract_and_new_register_evidence(self):
        packet = (PACKETS / 'wh-02.txt').read_text(encoding='utf8')
        rows = table(packet, 'Check register IR-7')
        placement, = [r for r in table(packet, 'Placement map PM-2') if r['Row'] == 'M2']
        # A second reviewer reading the same exhibit has exactly the same evidence.
        self.assertEqual(finding(placement, rows, False)[0], 'UNRESOLVED')
        self.assertEqual(finding(placement, list(reversed(rows)), False)[0], 'UNRESOLVED')
        self.assertEqual(finding(placement, rows, True), ('REFUTED_IN_SCOPE', ['C17', 'C18']))
        for use, words, expected in [
            ('Exhibition panel', 'Crop checked.', 'UNRESOLVED'),
            ('Catalogue', 'Caption checked.', 'UNRESOLVED'),
            ('Catalogue', 'Crop checked.', 'SUPPORTED_IN_SCOPE'),
        ]:
            with self.subTest(use=use, words=words):
                additional = {'Row': 'C20', 'Object': 'PH-41', 'Intended use': use,
                              'Recorded words': words}
                verdict, cited = finding(placement, [*rows, additional], False)
                self.assertEqual(verdict, expected)
                if expected == 'SUPPORTED_IN_SCOPE':
                    self.assertEqual(cited, ['C20'])
