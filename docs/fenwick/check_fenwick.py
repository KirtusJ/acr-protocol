"""Reconstruct a Fenwick Dispatch trial finding from its source register.

Run: python check_fenwick.py records/fd-01/record.json
When observations.csv is present beside the register, the checker also verifies
that its rows encode precisely the same observations. The Commission fixes
the four routes and the scope of T-17. This checker assesses that commission.
"""
import argparse
import csv
import json
import re
from datetime import datetime, timezone
from hashlib import sha256
from pathlib import Path

PLAN = {('North', 'connected'): 'T17-NC-1', ('North', 'fallback'): 'T17-NF-1',
        ('South', 'connected'): 'T17-SC-1', ('South', 'fallback'): 'T17-SF-1'}
FIELDS = ('evidence_id', 'specimen_id', 'trial', 'configuration', 'desk', 'mode',
          'stage', 'observed_address', 'inspected_at', 'inspector')


def instant(value):
    if not isinstance(value, str):
        raise ValueError('Timestamp must be a string with an explicit timezone.')
    timestamp = datetime.fromisoformat(value.replace('Z', '+00:00'))
    if timestamp.tzinfo is None:
        raise ValueError('Timestamp must include its timezone.')
    # datetime retains six fractional digits. Compare any remaining digits exactly.
    fraction = re.search(r'[T ]\d{2}:\d{2}:\d{2}[.,](\d+)', value)
    remainder = fraction[1][6:].rstrip('0') if fraction else ''
    return timestamp.astimezone(timezone.utc), remainder


def ensure_scope(record):
    if not isinstance(record, dict):
        raise ValueError('Supply the JSON object from the Fenwick reviewer packet.')
    fixed = {'trial':'T-17', 'configuration':'C2', 'requirement_id':'QA-17',
             'expected_address':'18 Willow Lane', 'owner':'Dispatch quality manager'}
    if any(record.get(k) != v for k, v in fixed.items()):
        raise ValueError('The register differs from the commissioned T-17 scope.')
    start, stop = instant(record['trial_start']), instant(record['cutoff'])
    if start != instant('2026-12-03T10:00:00Z') or stop != instant('2026-12-03T11:00:00Z'):
        raise ValueError('The register does not use the commissioned trial window.')
    plan = record['required_routes']
    if len(plan)!=4 or {(r['desk'],r['mode']):r['first_specimen_id'] for r in plan} != PLAN:
        raise ValueError('The four prescribed routes or their source specimens differ.')
    return start, stop


def assess(record):
    start, stop = ensure_scope(record)
    by_route = {route: [] for route in PLAN}
    excluded = []
    seen = set()
    for row in record['observations']:
        if not isinstance(row, dict) or any(not isinstance(row.get(k), str) or not row[k].strip() for k in FIELDS):
            raise ValueError('Each observation requires the complete named evidence fields.')
        rid = row['evidence_id']
        if rid in seen:
            raise ValueError('Duplicate evidence identifier: '+rid)
        seen.add(rid)
        route = (row['desk'], row['mode'])
        when = instant(row['inspected_at'])
        if row['trial'] != record['trial'] or row['configuration'] != record['configuration']:
            reason = 'Outside the commissioned trial or configuration.'
        elif not start <= when <= stop:
            reason = 'Outside the commissioned time window.'
        elif route not in PLAN:
            reason = 'Outside the planned desk and mode.'
        elif row['stage'] != 'first':
            reason = 'The observation is not a first print.'
        elif row['specimen_id'] != PLAN[route]:
            reason = 'The specimen differs from the prescribed first specimen.'
        else:
            by_route[route].append(row)
            continue
        excluded.append({'evidence_id': rid, 'reason': reason})

    routes = []
    for (desk, mode), rows in by_route.items():
        addresses = {r['observed_address'] for r in rows}
        if not rows:
            state = 'missing'
        elif len(addresses) != 1:
            state = 'conflicting'
        elif record['expected_address'] in addresses:
            state = 'meets'
        else:
            state = 'fails'
        routes.append({'desk':desk, 'mode':mode, 'specimen_id':PLAN[desk, mode], 'state':state,
                       'observed_addresses':sorted(addresses), 'evidence_ids':[r['evidence_id'] for r in rows]})
    counts = {state:sum(r['state']==state for r in routes) for state in ('meets','fails','conflicting','missing')}
    if counts['fails']:
        finding, decisive = 'REFUTED_IN_SCOPE', [r for r in routes if r['state']=='fails']
    elif counts['meets']==len(PLAN):
        finding, decisive = 'SUPPORTED_IN_SCOPE', routes
    else:
        finding, decisive = 'UNRESOLVED', [r for r in routes if r['state'] in ('conflicting','missing')]
    coverage = {'required_routes':len(PLAN), 'source_observations':len(seen),
                'routes_with_first_print_observation':len(PLAN)-counts['missing'], **counts}
    return {'case':record['case'], 'trial':record['trial'], 'configuration':record['configuration'],
            'requirement_id':record['requirement_id'], 'cutoff':record['cutoff'], 'finding':finding,
            'decisive_routes':[r['desk']+' '+r['mode'] for r in decisive],
            'decisive_evidence':[rid for r in decisive for rid in r['evidence_ids']],
            'coverage':coverage, 'routes':routes, 'excluded':excluded,
            'decision_owner':record['owner'], 'exception_closure':None, 'containment_retirement':None,
            'shipment_release':None, 'recurrence_estimate':None}


def assess_file(path):
    material = path.read_bytes()
    record = json.loads(material)
    result = assess(record)
    result['register_sha256'] = sha256(material).hexdigest()
    path_csv = path.with_name('observations.csv')
    result['csv_compared'] = path_csv.exists()
    if result['csv_compared']:
        with path_csv.open(encoding='utf-8', newline='') as file:
            reader = csv.DictReader(file)
            if tuple(reader.fieldnames or ()) != FIELDS or list(reader) != record['observations']:
                raise ValueError('CSV observations differ from the source register.')
        result['observations_csv_sha256'] = sha256(path_csv.read_bytes()).hexdigest()
    return result


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('register', type=Path, nargs='+')
    args = parser.parse_args()
    try:
        print(json.dumps([assess_file(p) for p in args.register], ensure_ascii=True, indent=2))
    except (OSError, ValueError, KeyError, TypeError) as exc:
        parser.exit(1, str(exc)+'\n')
