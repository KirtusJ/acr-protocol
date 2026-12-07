"""Verify the public mathematics records, desk inputs and archive against the source tables."""
import csv
import json
import sys
from html.parser import HTMLParser
from pathlib import Path
from zipfile import ZipFile

class PageRegister(HTMLParser):
    def __init__(self):
        super().__init__()
        self.in_record=False
        self.data=''
        self.rows = []
        self.row = None
        self.cell = None

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == 'script' and attrs.get('id') == 'register':
            self.in_record = True
        elif tag == 'tr':
            self.row = []
            self.rows.append(self.row)
        elif tag in ('th', 'td') and self.row is not None:
            self.cell = [tag, attrs.get('scope'), '']
            self.row.append(self.cell)

    def handle_endtag(self, tag):
        if tag == 'script':
            self.in_record = False
        elif tag in ('th', 'td'):
            self.cell = None
        elif tag == 'tr':
            self.row = None

    def handle_data(self, data):
        if self.in_record:
            self.data += data
        if self.cell is not None:
            self.cell[2] += data


def verify(folder):
    sys.path.insert(0,str(folder))
    previous=sys.dont_write_bytecode
    try:
        sys.dont_write_bytecode=True
        from check_matching import check
    finally:
        sys.dont_write_bytecode=previous
        sys.path.pop(0)
    tests=[('MR-01','index.html','REFUTED_IN_SCOPE',0,0),('MR-02','confirmed.html','SUPPORTED_IN_SCOPE',1,1),('MR-03','pending.html','NOT_IDENTIFIED_IN_SCOPE',0,1)]
    results=[]
    for case,page,expected,low,high in tests:
        path=folder/'records'/case.lower()
        record=json.loads((path/'register.json').read_bytes())
        parser=PageRegister();s=(folder/page).read_text(encoding='utf8');parser.feed(s)
        assert s.index('Glossary for the review')<s.index('|N(S)|')
        assert record['case']==case and json.loads(parser.data)==record
        labels={'eligible':'Yes','excluded':'No','pending':'Pending'}
        headings = [['th', 'col', name] for name in ['Paper', *record['reviewers']]]
        expected_rows = [headings]
        for paper, eligibility in zip(record['papers'], record['matrix'], strict=True):
            expected_rows.append([['th', 'row', paper], *[['td', None, labels[v]] for v in eligibility]])
        if parser.rows != expected_rows:
            raise ValueError(f'{case}: visible eligibility table differs from the source register.')
        rows=list(csv.reader((path/'eligibility.csv').read_text().splitlines()))
        assert rows[1:]==[[paper,person,v] for paper,line in zip(record['papers'],record['matrix']) for person,v in zip(record['reviewers'],line)]
        with ZipFile(path/'reviewer-packet.zip') as z:
            assert set(z.namelist())=={'commission.txt','register.json','eligibility.csv'}
            for n in z.namelist():assert z.read(n)==(path/n).read_bytes()
        result=check(record)
        assert result['finding']==expected and result['appointment_decision'] is None
        assert [result[k]['distinct_full_assignments'] for k in ('all_pending_excluded','all_pending_eligible')]==[low,high]
        results.append(result)
    with ZipFile(folder/'meridian-workbench.zip') as z:
        expected_files={p.relative_to(folder).as_posix() for p in folder.rglob('*') if p.is_file() and p.name!='meridian-workbench.zip' and '__pycache__' not in p.parts}
        assert set(z.namelist())==expected_files
        for n in expected_files:assert z.read(n)==(folder/n).read_bytes()
    return results


if __name__ == '__main__':
    for result in verify(Path(__file__).resolve().parents[1] / 'docs/meridian'):
        print(result['case'], result['finding'])
