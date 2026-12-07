"""Check delivered QA trial sources against a separate, route-level reconstruction."""
from collections import Counter
from csv import DictReader
from datetime import datetime
from html.parser import HTMLParser
from hashlib import sha256
import json
import re
from pathlib import Path
from zipfile import ZipFile

class CasePage(HTMLParser):
    def __init__(self):
        super().__init__()
        self.in_record = False
        self.records = []

    def handle_starttag(self, tag, attrs):
        if tag == 'script':
            self.in_record = dict(attrs).get('id') == 'case-record'

    def handle_data(self, data):
        if self.in_record:
            self.records.append(json.loads(data))

    def handle_endtag(self, tag):
        if tag == 'script':
            self.in_record = False


def instant(text):
    value = datetime.fromisoformat(text.replace('Z', '+00:00'))
    if value.tzinfo is None:
        raise ValueError('Trial times require a timezone.')
    # datetime retains six fractional digits. Compare any remaining digits exactly.
    fraction = re.search(r'[T ]\d{2}:\d{2}:\d{2}[.,](\d+)', text)
    remainder = fraction[1][6:].rstrip('0') if fraction else ''
    return value, remainder


def inspect_sources(base):
    results=[]
    for i,expected in enumerate(('SUPPORTED_IN_SCOPE','REFUTED_IN_SCOPE','UNRESOLVED','UNRESOLVED'),1):
        code=f'FD-{i:02}';p=base/code.lower()
        r=json.loads((p/'record.json').read_bytes())
        with (p/'observations.csv').open(encoding='utf8',newline='') as f: rows=list(DictReader(f))
        assert r['case']==code and rows==r['observations'] and r['expected_address']=='18 Willow Lane' and r['authority_record'] is None
        assert len({s['evidence_id'] for s in rows})==len(rows)
        planned={(route['desk'],route['mode'],route['first_specimen_id']) for route in r['required_routes']}
        assert len(planned)==4 and {(desk,mode) for desk,mode,_ in planned}=={(d,m) for d in ['North','South'] for m in ['connected','fallback']}
        original=[x for x in rows if x['stage']=='first' and (x['desk'],x['mode'],x['specimen_id']) in planned and x['configuration']=='C2' and x['trial']=='T-17' and instant(r['trial_start'])<=instant(x['inspected_at'])<=instant(r['cutoff'])]
        unique=Counter(x['specimen_id'] for x in original)
        # These four fixtures contain no conflicting readings for the same retained specimen.
        assert all(len({row['observed_address'] for row in original if row['specimen_id']==key})==1 for key in unique)
        failed=[x['evidence_id'] for x in original if x['observed_address']!=r['expected_address']]
        outcome='REFUTED_IN_SCOPE' if failed else 'SUPPORTED_IN_SCOPE' if len(unique)==4 else 'UNRESOLVED'
        assert (outcome,len(unique),len(rows))==(expected,[4,4,3,3][i-1],[4,5,4,4][i-1])
        if i in (2, 3):
            correction_id = code + ('-E05' if i == 2 else '-E04')
            correction = next((row for row in rows if row['evidence_id'] == correction_id), None)
            required = {'specimen_id': 'T17-SF-R1', 'stage': 'manual_reprint',
                        'desk': 'South', 'mode': 'fallback', 'trial': 'T-17',
                        'configuration': 'C2', 'observed_address': '18 Willow Lane'}
            if correction is None or any(correction[k] != v for k, v in required.items()):
                raise ValueError(f'{code}: the cited reprint does not establish the reported correction.')
            when = instant(correction['inspected_at'])
            if not instant(r['trial_start']) <= when <= instant(r['cutoff']):
                raise ValueError(f'{code}: reprint lies outside the trial window.')
            if i == 2:
                assert failed == [code + '-E04']
                first, = [row for row in original if row['evidence_id'] == failed[0]]
                if first['specimen_id'] != 'T17-SF-1' or instant(first['inspected_at']) >= when:
                    raise ValueError(f'{code}: reprint must follow the failing South fallback first print.')
        if i==4:assert sorted(unique.values())==[1,1,2]
        with ZipFile(p/'reviewer-packet.zip') as z:
            assert set(z.namelist())=={'record.json','observations.csv','commission.txt'} and z.testzip() is None
            for n in z.namelist():assert z.read(n)==(p/n).read_bytes()
        results.append({'case':code,'finding':outcome,'source_rows':len(rows),'covered_routes':len(unique),'required_routes':len(planned),'failed_observations':failed,'reviewer_packet_sha256':sha256((p/'reviewer-packet.zip').read_bytes()).hexdigest()})
    return results

def verify(root):
    results=inspect_sources(root/'packets')
    for case in results:
        slug = case['case'].lower()
        page = CasePage()
        filename = 'index.html' if slug == 'fd-02' else slug + '.html'
        page.feed((root / filename).read_text(encoding='utf8'))
        register = json.loads((root / 'packets' / slug / 'record.json').read_bytes())
        if page.records != [register]:
            raise ValueError(f'{slug}: browser register differs from the reviewer packet.')
    archive=root/'fenwick-workbench.zip'
    with ZipFile(archive) as z:
        expected={f.relative_to(root).as_posix() for f in root.rglob('*') if f.is_file() and f!=archive and '__pycache__' not in f.parts}
        assert set(z.namelist())==expected
        for n in expected:assert z.read(n)==(root/n).read_bytes()
    return results


if __name__ == '__main__':
    for case in verify(Path(__file__).resolve().parents[1] / 'docs/fenwick'):
        print(case['case'], case['finding'])
