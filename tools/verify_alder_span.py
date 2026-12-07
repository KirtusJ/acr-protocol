"""Check the published synthetic observations independently of the browser model."""
import csv
import json
from decimal import Decimal
from hashlib import sha256
from pathlib import Path
from zipfile import ZipFile

def verify(folder):
    outcomes = {}
    for number, expected in enumerate(('meets', 'unresolved', 'below', 'unresolved'), 1):
        code = f'AS-{number:02}'
        directory = folder / 'packets' / code.lower()
        record = json.loads((directory / 'record.json').read_bytes())
        rows = list(csv.DictReader((directory / 'readings.csv').read_text().splitlines()))
        assert [r['row_id'] for r in rows] == [code + '-' + s for s in 'WME']
        assert record['minimum_tenths_mm'] == 200 and record['required_configuration'] == 'B'
        stations = {'W': 'West end', 'M': 'Joint midlength', 'E': 'East end'}
        assert record['required_stations'] == list(stations)
        assert len(record['rows']) == len(rows) == len(stations)
        assert record['joint'] == 'J-04' and record['instrument'] == 'GG-07'
        assert record['ambient_c'] == 12 and record['inspection_utc'] == '2026-12-03T09:00:00Z'
        statuses = []
        for r, source in zip(rows, record['rows']):
            station = r['row_id'][-1]
            assert source['station'] == station
            assert source['location'] == r['station'] == stations[station]
            assert source['allowance_tenths_mm'] == 5
            x, allowance = Decimal(r['opening_mm']), Decimal(r['allowance_mm'])
            assert (r['row_id'], x*10, allowance*10, r['configuration']) == (source['row_id'], source['opening_tenths_mm'], source['allowance_tenths_mm'], source['configuration'])
            assert r['joint'] == 'J-04' and r['air_temperature_C'] == '12' and r['gauge'] == 'GG-07' and r['inspection_utc']==record['inspection_utc']
            status = 'unresolved'
            if r['configuration'] == 'B':
                if x - allowance >= 20: status = 'meets'
                elif x + allowance < 20: status = 'below'
            statuses.append(status)
        assert statuses == ['meets', expected, 'meets']
        outcomes[code] = expected
        with ZipFile(directory / 'reviewer-packet.zip') as z:
            assert set(z.namelist()) == {'record.json', 'readings.csv', 'commission.txt'}
            for n in z.namelist(): assert z.read(n) == (directory / n).read_bytes()
    receipt = json.loads((folder/'art/render-receipt.json').read_bytes())
    for name, view in receipt['views'].items():
        assert view['boot']['measured'] and view['native_export']['guest_sha256_checked']
        assert sha256((folder/'art'/(name+'.svg')).read_bytes()).hexdigest() == view['source_sha256']
        for asset, meta in view['outputs'].items():
            assert sha256((folder/'art'/asset).read_bytes()).hexdigest() == meta['sha256']
    archive=folder/'alder-span-workbench.zip'
    with ZipFile(archive) as z:
        files = {p.relative_to(folder).as_posix() for p in folder.rglob('*') if p.is_file() and p!=archive}
        assert files==set(z.namelist())
        for n in files: assert z.read(n)==(folder/n).read_bytes()
    return outcomes

if __name__=='__main__':
    print(verify(Path(__file__).resolve().parents[1]/'docs/alder-span'))
