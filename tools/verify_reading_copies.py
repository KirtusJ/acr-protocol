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

def verify_readers(report, registered, refs, request, origin):
    entries = report['current_release_checks']['overview_html']
    expected = {path:digest for path,digest in registered.items() if path.rsplit('/',1)[0] in
                ('/scarlett/publications/acr','/scarlett/publications/scarlett/brand')}
    with request(origin+'/scarlett/p/index.json') as response:
        codes = json.load(response)
    if len(expected) != 4 or len(entries) != 4 or set(expected.values()) != {r['pdf_sha256'] for r in entries.values()}:
        raise ValueError('Expected one HTML reading copy per current overview PDF')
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
