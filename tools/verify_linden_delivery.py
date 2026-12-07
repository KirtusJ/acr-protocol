"""Reconstruct the four published finite-cohort examples from their CSV counts."""
import csv
import json
from fractions import Fraction
from hashlib import sha256
from pathlib import Path
from zipfile import ZipFile

def read_packet(folder):
    record=json.loads((folder/'record.json').read_bytes())
    commission = (folder / 'commission.txt').read_text(encoding='utf8')
    heading = 'Counts and service deadline'
    sections = commission.split('\n\n')
    paragraph, = [section for section in sections if section.startswith(heading + '\n')]
    scope = record['scope']
    definitions = ' '.join(scope[field] for field in ('outcome', 'denominator', 'missing'))
    if paragraph != heading + '\n' + definitions:
        raise ValueError(f"{record['case']}: register definitions differ from the issued commission.")
    with (folder/'counts.csv').open(newline='',encoding='utf8') as f:
        rows=list(csv.DictReader(f))
    for row in rows:
        for key in ('eligible','on_time','late','unknown'):row[key]=int(row[key])
        assert row['on_time']+row['late']+row['unknown']==row['eligible']
    assert rows==record['rows']
    assert len(rows)==4 and len({r['row_id'] for r in rows})==4
    assert record['weights_percent']=={'routine':60,'complex':40} and record['threshold_pp']==5
    with ZipFile(folder/'reviewer-packet.zip') as z:
        assert set(z.namelist())=={'counts.csv','record.json','commission.txt'}
        for n in z.namelist():assert z.read(n)==(folder/n).read_bytes()
    return record,{(r['period'],r['stratum']):r for r in rows}

def fixed(rows,month,known_on_time):
    routine,complex_row=(rows[month,k] for k in ('routine','complex'))
    return 60*Fraction(routine['on_time'],routine['eligible'])+40*Fraction(complex_row['on_time']+known_on_time,complex_row['eligible'])

def observed_mix(rows,month,known_on_time):
    group=[rows[month,k] for k in ('routine','complex')]
    return 100*Fraction(sum(r['on_time'] for r in group)+known_on_time,sum(r['eligible'] for r in group))

def audit(base):
    checks=[];sensitivity=[]
    expected=[(7,7,'SUPPORTED_IN_SCOPE'),(-4,-4,'REFUTED_IN_SCOPE'),(1,7,'NOT_IDENTIFIED_IN_SCOPE'),(5,5,'SUPPORTED_IN_SCOPE')]
    for i,(lo,hi,verdict) in enumerate(expected,1):
        code=f'LS-{i:02}';record,rows=read_packet(base/code.lower())
        assert record['case']==code and record['owner']=='Service director'
        assert [(rows[m,s]['eligible'],rows[m,s]['unknown']) for m,s in [('April','routine'),('April','complex'),('May','routine')]]==[(100,0),(20,0),(110 if i==2 else 20,0)]
        if rows['May','complex']['eligible'] != (10 if code == 'LS-02' else 100):
            raise ValueError(f'{code}: May complex denominator differs from the published cohort.')
        assert rows['May','complex']['unknown']==(15 if i==3 else 0)
        ref=fixed(rows,'April',0);assert ref==74
        candidates=[]
        for u in range(rows['May','complex']['unknown']+1):
            may=fixed(rows,'May',u);change=may-ref;candidates.append(change)
            if i==3:
                may_raw=rows['May','routine']['on_time']+rows['May','complex']['on_time']+u
                sensitivity.append(dict(case=code,assumed_on_time_of_15=u,assumed_late_of_15=15-u,may_on_time_total=may_raw,may_eligible_total=120,may_pooled_percent_3dp=f"{float(observed_mix(rows,'May',u)):.3f}",april_fixed_mix_percent='74.0',may_fixed_mix_percent=f'{float(may):.1f}',change_percentage_points=f'{float(change):.1f}',meets_five_points=change>=5))
        assert (min(candidates),max(candidates))==(lo,hi)
        derived='SUPPORTED_IN_SCOPE' if min(candidates)>=5 else 'REFUTED_IN_SCOPE' if max(candidates)<5 else 'NOT_IDENTIFIED_IN_SCOPE'
        assert derived==verdict
        checks.append(dict(case=code,finding=verdict,april_fixed_mix_percent=74,may_fixed_mix_percent_bounds=[74+lo,74+hi],change_pp_bounds=[lo,hi],pooled_april_percent_exact=str(observed_mix(rows,'April',0)),pooled_may_percent_bounds_exact=[str(observed_mix(rows,'May',k)) for k in (0,rows['May','complex']['unknown'])],source_sha256=sha256((base/code.lower()/'record.json').read_bytes()).hexdigest()))
    assert [r['assumed_on_time_of_15'] for r in sensitivity if r['meets_five_points']]==list(range(10,16))
    return checks,sensitivity

def verify(root):
    result,rows=audit(root/'packets')
    with (root/'worked-sensitivity.csv').open(encoding='utf8',newline='') as f:
        assert list(csv.DictReader(f))==[{k:str(v) for k,v in row.items()} for row in rows]
    archive=root/'linden-workbench.zip'
    with ZipFile(archive) as z:
        files={p.relative_to(root).as_posix() for p in root.rglob('*') if p.is_file() and p!=archive and '__pycache__' not in p.parts}
        assert set(z.namelist())==files
        for n in files:assert z.read(n)==(root/n).read_bytes()
    return result


if __name__ == '__main__':
    for result in verify(Path(__file__).resolve().parents[1] / 'docs/linden'):
        print(result['case'], result['finding'])
