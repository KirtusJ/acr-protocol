"""Verify the fixed stimuli and reader/observer pages of the publication study."""
from hashlib import sha256
from html.parser import HTMLParser
from io import BytesIO
from pypdf import PdfReader

class StudyPage(HTMLParser):
    def __init__(self):
        super().__init__()
        self.destinations=set()
        self.fields=set()
    def handle_starttag(self, tag, attrs):
        attrs=dict(attrs)
        if tag=='a':
            self.destinations.add(attrs.get('href',''))
        if tag in ('input','select','textarea'):
            self.fields.add(attrs.get('name',''))

def verify_study(report, request, origin):
    study=report['current_release_checks']['publication_reader_exercise']
    prefix='design-system/reader-evaluation/'
    tasks=('web','file','sheet')
    files=study['files']
    expected={prefix+'index.html', prefix+'report.html'} | {prefix+task+'/'+name for task in tasks for name in ('index.html','observation.html')}
    if set(files)!=expected:
        raise ValueError('Publication reading exercise has missing or unexpected pages')
    pages={}
    for path,expected_digest in files.items():
        with request(f'{origin}/scarlett/{path}') as response:
            data=response.read()
        if sha256(data).hexdigest()!=expected_digest:
            raise ValueError('Study page differs: '+path)
        page=StudyPage()
        page.feed(data.decode('utf8'))
        pages[path.removeprefix(prefix)]=page
    materials=pages['index.html'].destinations
    if 'report.html' not in materials:
        raise ValueError('Facilitator guide lacks the local reporting tool')
    for task in tasks:
        worksheet=task+'/observation.html'
        prompt=pages[task+'/index.html']
        if (task+'/' not in materials or worksheet not in materials or prompt.fields
                or any('observation.html' in link for link in prompt.destinations)):
            raise ValueError('Participant and observer materials must remain separate')
        if not {'response','source','exposure','observer','outcome','medium','help','basis3','rating3'} <= pages[worksheet].fields:
            raise ValueError('Incomplete observation worksheet')
    if study['direct_entry'] not in pages['web/index.html'].destinations:
        raise ValueError('Direct-entry stimulus differs')
    sheet=f"{origin}/scarlett/p/{study['printed_copy']}/reading-copy.pdf"
    number=study['printed_page']
    if sheet+f'#page={number}' not in materials:
        raise ValueError('The detached-page stimulus differs')
    with request(sheet) as response:
        text=PdfReader(BytesIO(response.read())).pages[number-1].extract_text()
    if not all(value in text for value in ('C19','Caption checked','PH-41',study['printed_copy'])):
        raise ValueError('The assigned sheet lacks the intended evidence')
    saved=[a for a in materials if a.startswith('https://raw.githubusercontent.com/KirtusJ/scarlett/') and a.endswith('/science/overview/colour.pdf')]
    if len(saved)!=1:
        raise ValueError('Expected one deposited Science guide')
    with request(saved[0]) as response:
        if sha256(response.read()).hexdigest()!=study['source_file_sha256']:
            raise ValueError('The saved study PDF differs from its deposit')
