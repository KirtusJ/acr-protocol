"""Verify the public HTML reading copies against repository and PDF deposits."""
from hashlib import sha256
from html.parser import HTMLParser
import json
import re

class ReadingCopy(HTMLParser):
    def __init__(self):
        super().__init__()
        self.pages = []
        self.images = self.rows = 0
        self.ids = set()
        self.references = set()

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        target = attrs.get('id')
        if target:
            if target in self.ids:
                raise ValueError(f'Duplicate target {target}')
            self.ids.add(target)
        if tag == 'p' and attrs.get('class') == 'page-label':
            self.pages.append(target)
        if tag == 'img':
            self.images += 1
            if not attrs.get('src','').startswith('data:image/') or not attrs.get('alt'):
                raise ValueError('An illustration lacks offline image data or a description')
        if tag == 'tr':
            self.rows += 1
        if tag == 'a' and attrs.get('href','').startswith('#'):
            self.references.add(attrs['href'][1:])

def check_markup(markup, row):
    reader = ReadingCopy()
    reader.feed(markup.decode('utf-8'))
    reader.close()
    if (reader.pages != [f'printed-page-{i}' for i in range(1,row['pages']+1)]
            or reader.references - reader.ids or reader.images != row['images'] or reader.rows != row['table_rows']):
        raise ValueError('Printed pages, local references, illustrations or table rows differ')

class EvidenceLinks(HTMLParser):
    """Read the resolution of each evidence citation and the cells of its target."""
    def __init__(self):
        super().__init__()
        self.citations = []
        self.rows = {}
        self.row = None
        self.cell = None

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == 'a' and 'data-source' in attrs:
            self.citations.append(attrs)
        if tag == 'tr':
            self.row = attrs.get('id')
            if self.row in ('R1','R2','D1'):
                if self.row in self.rows:
                    raise ValueError('Duplicate decision row')
                self.rows[self.row] = []
        if self.row in self.rows and tag in ('th','td'):
            self.cell = []

    def handle_data(self, text):
        if self.cell is not None:
            self.cell.append(text)

    def handle_endtag(self, tag):
        if self.cell is not None and tag in ('td','th'):
            self.rows[self.row].append(' '.join(''.join(self.cell).split()))
            self.cell = None
        if tag == 'tr':
            self.row = None

def check_evidence(body, reference_rows, registers, is_brand, base):
    import base64
    from collections import Counter
    reader = EvidenceLinks()
    reader.feed(body.decode('utf8'))
    reader.close()
    if set(reference_rows) != {'R1','R2','D1'} or reader.rows != reference_rows:
        raise ValueError('Saved decision rows differ from their published sources')
    origins = Counter(a['data-source'] for a in reader.citations)
    expected = {base+'#'+key:1 for key in ('R2','D1')}
    expected.update({base+'evidence/'+name:1 if is_brand else 2 for name in registers})
    if origins != expected:
        raise ValueError('Evidence citations differ from the references in the overview')
    for a in reader.citations:
        origin = a['data-source']
        if origin.startswith(base+'#'):
            if a['href'] != '#'+origin.split('#',1)[1]:
                raise ValueError('A finding or decision citation leads to a different record')
        else:
            name = origin.rsplit('/',1)[1]
            prefix = 'data:text/csv;base64,'
            if a.get('download') != name or not a['href'].startswith(prefix):
                raise ValueError('A source register cannot be saved offline under its own name')
            if base64.b64decode(a['href'][len(prefix):],validate=True) != registers[name]:
                raise ValueError('Embedded register differs from the published bytes')

def verify_readers(report, registered, refs, request, origin):
    entries = report['current_release_checks']['overview_html']
    expected = {path:digest for path,digest in registered.items() if path.rsplit('/',1)[0] in
                ('/scarlett/publications/acr','/scarlett/publications/scarlett/brand')}
    with request(origin+'/scarlett/p/index.json') as response:
        codes = json.load(response)
    if len(expected) != 4 or len(entries) != 4 or set(expected.values()) != {r['pdf_sha256'] for r in entries.values()}:
        raise ValueError('Expected one HTML reading copy per current overview PDF')
    base=origin+'/scarlett/publications/acr/'
    reference=EvidenceLinks()
    with request(base) as response:
        reference.feed(response.read().decode('utf8'))
    reference.close()
    registers={}
    for name in ('pm-2-placements.csv','ir-7-checks.csv'):
        with request(base+'evidence/'+name) as response:
            registers[name]=response.read()
    for code,row in entries.items():
        code_record = codes[code]
        if (not re.fullmatch(r'[0-9]{6}',code) or row['path'] != f'/scarlett/p/{code}/reader.html'
                or row['pdf_sha256'] != code_record['sha256'] or row['pages'] != code_record['pages']):
            raise ValueError('HTML reading copy and printed reference do not identify the same PDF')
        directory = code_record['path'].rsplit('/',1)[0]
        repo = 'scarlett' if directory.endswith('/brand') else 'acr-protocol'
        raw = f'https://raw.githubusercontent.com/KirtusJ/{repo}/{refs[repo]}/{directory}/reading/{code}.html'
        for address in [origin+row['path'],raw]:
            with request(address) as response:
                body = response.read()
            if sha256(body).hexdigest() != row['sha256'] or len(body) != row['bytes']:
                raise ValueError(f'Published HTML differs at {address}')
        check_markup(body,row)
        check_evidence(body,reference.rows,registers,repo=="scarlett",base)
