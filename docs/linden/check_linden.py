"""Reconstruct the Linden descriptive comparison from one or more source registers.

Percent and percentage-point values are returned as exact rational strings.
For example, 250/3 percent is 83 and one third percent. All comparisons use
exact arithmetic. Rounding may be applied for display after the decision.
The bounds cover missing timing outcomes in the two finite cohorts.
"""
import argparse
import csv
from fractions import Fraction
from hashlib import sha256
import json
from pathlib import Path

PERIODS = ('April', 'May')
STRATA = ('routine', 'complex')
WEIGHTS = {'routine': 60, 'complex': 40}
COUNT_FIELDS = ('eligible', 'on_time', 'late', 'unknown')
FIELDS = ('row_id', 'period', 'stratum', *COUNT_FIELDS)


def validate(record):
    if not isinstance(record, dict):
        raise ValueError('Expected a register object.')
    case = record.get('case')
    if not isinstance(case, str) or not case:
        raise ValueError('A case identifier is required.')
    if (record.get('periods') != list(PERIODS) or record.get('strata') != list(STRATA)
            or record.get('cutoff') != '2026-06-05T23:59:59Z'
            or record.get('owner') != 'Service director'):
        raise ValueError('Register differs from the commissioned periods, strata, cutoff or decision owner.')
    w = record.get('weight_record')
    if (not isinstance(w, dict) or w.get('id') != 'MX-60' or w.get('adopted') != '2026-03-20'
            or record.get('weights_percent') != WEIGHTS or record.get('threshold_pp') != 5):
        raise ValueError('Register differs from the predeclared MX-60 mix or the five-point criterion.')
    rows = record.get('rows')
    if not isinstance(rows, list) or len(rows) != 4:
        raise ValueError('The comparison requires exactly four distinct month-by-class rows.')
    table = {}
    for row in rows:
        if not isinstance(row, dict) or any(k not in row for k in FIELDS):
            raise ValueError('A source row lacks a required field.')
        period, stratum = row['period'], row['stratum']
        if period not in PERIODS or stratum not in STRATA or (period, stratum) in table:
            raise ValueError('Duplicate or unexpected month and class.')
        if row['row_id'] != case + '-' + period[0] + stratum[0].upper():
            raise ValueError('Row identifier disagrees with its case, month or class.')
        if any(type(row[k]) is not int or row[k] < 0 for k in COUNT_FIELDS):
            raise ValueError('Counts must be nonnegative integers.')
        if row['eligible'] != row['on_time'] + row['late'] + row['unknown']:
            raise ValueError('Observed and unknown counts do not exhaust the eligible denominator.')
        if not row['eligible']:
            raise ValueError('A positive-weight class has no denominator. Its rate cannot be reconstructed.')
        table[period, stratum] = row
    return table


def rate_range(rows):
    eligible = sum(r['eligible'] for r in rows)
    on_time = sum(r['on_time'] for r in rows)
    unknown = sum(r['unknown'] for r in rows)
    return (Fraction(100 * on_time, eligible), Fraction(100 * (on_time + unknown), eligible))


def difference(may, april):
    # Opposite month endpoints attain both extremes under free completion of missing outcomes.
    return (may[0] - april[1], may[1] - april[0])


def interval(pair):
    return {'lower': str(pair[0]), 'upper': str(pair[1])}


def assess(record):
    table = validate(record)
    reports = {}
    pooled, standardized = {}, {}
    for period in PERIODS:
        rows = [table[period, s] for s in STRATA]
        strata = {r['stratum']: rate_range([r]) for r in rows}
        pooled[period] = rate_range(rows)
        standardized[period] = tuple(
            sum(Fraction(WEIGHTS[s], 100) * strata[s][i] for s in STRATA) for i in (0, 1)
        )
        reports[period] = {
            'eligible_requests': sum(r['eligible'] for r in rows),
            'observed_on_time': sum(r['on_time'] for r in rows),
            'observed_late': sum(r['late'] for r in rows),
            'unknown_timing': sum(r['unknown'] for r in rows),
            'class_rate_percent': {s: interval(values) for s, values in strata.items()},
            'pooled_rate_percent': interval(pooled[period]),
            'fixed_mix_rate_percent': interval(standardized[period]),
        }
    delta = difference(standardized['May'], standardized['April'])
    threshold = record['threshold_pp']
    if delta[0] >= threshold:
        finding = 'SUPPORTED_IN_SCOPE'
    elif delta[1] < threshold:
        finding = 'REFUTED_IN_SCOPE'
    else:
        finding = 'NOT_IDENTIFIED_IN_SCOPE'

    witnesses = {}
    for endpoint, change in zip(('lower', 'upper'), delta):
        allocation = {}
        for (period, _), row in table.items():
            give_on_time = (endpoint == 'upper') == (period == 'May')
            allocation[row['row_id']] = row['unknown'] if give_on_time else 0
        witnesses[endpoint] = {
            'unknown_requests_completed_as_on_time': allocation,
            'change_pp': str(change),
            'meets_inclusive_threshold': change >= threshold,
        }
    return {
        'case': record['case'], 'outcome': 'On-time completion',
        'cutoff': record['cutoff'], 'weights_percent': WEIGHTS.copy(), 'weight_record_id': 'MX-60',
        'months': reports, 'change_direction': 'May minus April',
        'pooled_change_pp': interval(difference(pooled['May'], pooled['April'])),
        'fixed_mix_change_pp': interval(delta), 'threshold_pp': threshold, 'finding': finding,
        'endpoint_witnesses': witnesses, 'source_rows': [table[p, s]['row_id'] for p in PERIODS for s in STRATA],
        'decision_owner': record['owner'], 'publication_authorization': None, 'operational_action': None,
        'interpretation': 'Descriptive comparison of the admitted aggregate cohorts, with the specified mix. Missing-outcome bounds are identification bounds. No sampling, causal or forecast conclusion is supplied.',
    }


def assess_file(path):
    material = path.read_bytes()
    record = json.loads(material)
    result = assess(record)
    result['register_sha256'] = sha256(material).hexdigest()
    path_csv = path.with_name('counts.csv')
    result['csv_compared'] = path_csv.is_file()
    if path_csv.is_file():
        with path_csv.open(encoding='utf-8', newline='') as f:
            csv_rows = csv.DictReader(f)
            expected = [{k: str(row[k]) for k in FIELDS} for row in record['rows']]
            if tuple(csv_rows.fieldnames or ()) != FIELDS or list(csv_rows) != expected:
                raise ValueError('CSV counts or locators differ from the JSON register.')
        result['counts_csv_sha256'] = sha256(path_csv.read_bytes()).hexdigest()
    return result


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('records', type=Path, nargs='+', help='Path to record.json')
    args = parser.parse_args()
    try:
        print(json.dumps([assess_file(p) for p in args.records], indent=2))
    except (OSError, ValueError, KeyError, TypeError) as exc:
        parser.exit(1, str(exc) + '\n')
