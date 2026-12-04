"""Build or verify self-contained worksheets for the three issued North Quay packets."""
from argparse import ArgumentParser
from hashlib import sha256
from pathlib import Path
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED
import io

ROOT = Path(__file__).resolve().parents[1]
TEMPLATES = ROOT / 'tools/north_quay_templates'
MEMBERS = ('packet.txt', 'received-copy.bin', 'reference.json', 'worksheet.html')

def worksheet(folder):
    reference = (folder / 'reference.json').read_bytes()
    page = (TEMPLATES / 'worksheet.html').read_text(encoding='utf-8')
    script = (TEMPLATES / 'worksheet.js').read_text(encoding='utf-8')
    page = page.replace('__SCRIPT__', script).replace('__REFERENCE__', sha256(reference).hexdigest())
    return (page.replace('__CASE__', folder.name.upper()).replace('__SLUG__', folder.name).rstrip()+'\n').encode('utf-8')

def generate(check=False):
    for code in ('nq-01','nq-02','nq-03'):
        folder = ROOT / 'docs/north-quay' / code
        sheet = folder / 'worksheet.html'
        contents = worksheet(folder)
        if check:
            if sheet.read_bytes() != contents:
                raise ValueError(f'{code}: the worksheet differs from its template or reference record')
            with ZipFile(folder / 'reviewer-packet.zip') as archive:
                if sorted(archive.namelist()) != list(MEMBERS):
                    raise ValueError(f'{code}: unexpected packet contents')
                for name in MEMBERS:
                    if archive.read(name) != (folder/name).read_bytes():
                        raise ValueError(f'{code}: the archived {name} differs')
            continue
        sheet.write_bytes(contents)
        output = io.BytesIO()
        with ZipFile(output,'w') as archive:
            for name in MEMBERS:
                entry = ZipInfo(name)
                entry.compress_type = ZIP_DEFLATED
                archive.writestr(entry,(folder/name).read_bytes())
        (folder/'reviewer-packet.zip').write_bytes(output.getvalue())

if __name__=='__main__':
    parser=ArgumentParser(description=__doc__)
    parser.add_argument('--check',action='store_true')
    generate(parser.parse_args().check)
