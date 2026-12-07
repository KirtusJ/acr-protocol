"""Compare every offline Relay workbench member with its published source."""
from pathlib import Path
from zipfile import ZipFile


def verify(folder):
    archive = folder / 'relay-workbench.zip'
    sources = {p.relative_to(folder).as_posix(): p for p in folder.rglob('*')
               if p.is_file() and p != archive and '__pycache__' not in p.parts}
    with ZipFile(archive) as bundle:
        names = bundle.namelist()
        if len(names) != len(set(names)) or set(names) != set(sources):
            raise ValueError('Offline workbench inventory differs from the Relay source.')
        changed = [name for name in names if bundle.read(name) != sources[name].read_bytes()]
        if changed:
            raise ValueError('Offline workbench differs: ' + ', '.join(changed))
    return len(sources)


if __name__ == '__main__':
    count = verify(Path(__file__).resolve().parents[1] / 'docs/relay')
    print(f'Confirmed {count} offline workbench members.')
