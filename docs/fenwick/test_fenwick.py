"""Exercise the Fenwick acceptance rule with independent constructed controls."""
import csv
import io
import itertools
import json
import tempfile
import unittest
from pathlib import Path

from check_fenwick import assess, assess_file


def fixture():
    return {
        'case':'control', 'claim':'All four prescribed first prints give the required address.',
        'trial':'T-17', 'configuration':'C2', 'requirement_id':'QA-17',
        'expected_address':'18 Willow Lane', 'owner':'Dispatch quality manager',
        'trial_start':'2026-12-03T10:00:00Z','cutoff':'2026-12-03T11:00:00Z',
        'required_routes':[{'desk':desk,'mode':mode,'first_specimen_id':spec} for desk,mode,spec in
                           [('North','connected','T17-NC-1'),('North','fallback','T17-NF-1'),
                            ('South','connected','T17-SC-1'),('South','fallback','T17-SF-1')]],
        'observations':[]}


def specimen(r,i,correct=True):
    route=r['required_routes'][i]
    return {'evidence_id':f'V{i+1}', 'specimen_id':route['first_specimen_id'],
            'trial':'T-17','configuration':'C2','desk':route['desk'],'mode':route['mode'],
            'stage':'first','observed_address':'18 Willow Lane' if correct else '81 Willow Lane',
            'inspected_at':'2026-12-03T10:45:00Z','inspector':'Inspection witness'}


def full():
    r=fixture()
    r['observations']=[specimen(r,i) for i in range(4)]
    return r


class TrialControls(unittest.TestCase):
    def test_all_route_state_combinations(self):
        for conditions in itertools.product(('right','wrong','missing','contradictory'),repeat=4):
            r=fixture()
            for i,s in enumerate(conditions):
                if s=='missing':continue
                row=specimen(r,i,correct=s!='wrong')
                r['observations'].append(row)
                if s=='contradictory':r['observations'].append(dict(row,evidence_id='X'+str(i),observed_address='81 Willow Lane'))
            expected='REFUTED_IN_SCOPE' if 'wrong' in conditions else 'SUPPORTED_IN_SCOPE' if all(s=='right' for s in conditions) else 'UNRESOLVED'
            result=assess(r)
            self.assertEqual(result['finding'],expected,conditions)
            self.assertEqual(result['coverage']['routes_with_first_print_observation'],4-conditions.count('missing'))
            for field in ('exception_closure','containment_retirement','shipment_release','recurrence_estimate'):
                self.assertIsNone(result[field])

    def test_conflicting_repeat_at_the_cutoff_on_the_issued_trial(self):
        path = Path(__file__).parent / 'packets/fd-01/record.json'
        for when, separate_failure, finding, conflicts in [
            ('2026-12-03T11:00:00Z', False, 'UNRESOLVED', 1),
            ('2026-12-03T11:00:01Z', False, 'SUPPORTED_IN_SCOPE', 0),
            ('2026-12-03T12:00:00.000000001+01:00', False, 'SUPPORTED_IN_SCOPE', 0),
            ('2026-12-03T12:00:00.000000000+01:00', False, 'UNRESOLVED', 1),
            ('2026-12-03T11:00:00Z', True, 'REFUTED_IN_SCOPE', 1),
        ]:
            record = json.loads(path.read_bytes())
            rows = record['observations']
            by_specimen = {row['specimen_id']: row for row in rows}
            if separate_failure:
                by_specimen['T17-NC-1']['observed_address'] = '81 Willow Lane'
            repeat = dict(by_specimen['T17-SF-1'], evidence_id='REPEAT',
                          inspector='Second inspector', inspected_at=when,
                          observed_address='81 Willow Lane')
            for order in itertools.permutations([*rows, repeat]):
                result = assess(dict(record, observations=list(order)))
                with self.subTest(when=when, separate_failure=separate_failure,
                                  order=[row['evidence_id'] for row in order]):
                    self.assertEqual(result['finding'], finding)
                    self.assertEqual(result['coverage']['routes_with_first_print_observation'], 4)
                    self.assertEqual(result['coverage']['conflicting'], conflicts)
                    self.assertIsNone(result['shipment_release'])

    def test_one_extra_inspection_is_not_a_fourth_route(self):
        r=full()
        r['observations'][3]=dict(r['observations'][2],evidence_id='extra')
        result=assess(r)
        self.assertEqual(result['coverage']['source_observations'],4)
        self.assertEqual(result['coverage']['routes_with_first_print_observation'],3)
        self.assertEqual(result['decisive_routes'],['South fallback'])
        self.assertEqual(result['routes'][2]['evidence_ids'],['V3','extra'])

    def test_observation_identity_and_contemporaneous_scope(self):
        for change in ({'trial':'T-16'},{'configuration':'C1'},{'mode':'service'},
                       {'stage':'manual_reprint'},{'specimen_id':'different'},
                       {'inspected_at':'2026-12-03T11:00:01Z'},{'inspected_at':'2026-12-03T09:59:59Z'}):
            r=full();r['observations'][3].update(change)
            self.assertEqual(assess(r)['finding'],'UNRESOLVED',change)
            self.assertEqual([row['evidence_id'] for row in assess(r)['excluded']],['V4'])
        for time in ('2026-12-03T11:00:00Z','2026-12-03T10:00:00Z','2026-12-03T12:00:00+01:00'):
            r=full();r['observations'][3]['inspected_at']=time
            self.assertEqual(assess(r)['finding'],'SUPPORTED_IN_SCOPE')
        r=full();r['observations'][3]['observed_address']='81 Willow Lane'
        r['observations'].append(dict(r['observations'][3],evidence_id='extra',stage='manual_reprint',observed_address='18 Willow Lane'))
        self.assertEqual(assess(r)['finding'],'REFUTED_IN_SCOPE')

    def test_ambiguous_sources_and_scope_drift(self):
        for key,value in [('expected_address','81 Willow Lane'),('configuration','C1'),
                          ('required_routes',[]),('cutoff','2026-12-03T12:00:00Z')]:
            r=full();r[key]=value
            with self.assertRaises(ValueError):assess(r)
        for key,value in [('evidence_id','V1'),('inspector',' '),('inspected_at','2026-12-03T10:30:00')]:
            r=full();r['observations'][3][key]=value
            with self.assertRaises(ValueError):assess(r)

    def test_csv_disagreement(self):
        r=full()
        with tempfile.TemporaryDirectory() as temp:
            path=Path(temp)/'record.json'
            path.write_text(json.dumps(r),encoding='utf-8')
            self.assertFalse(assess_file(path)['csv_compared'])
            stream=io.StringIO(newline='')
            writer=csv.DictWriter(stream,fieldnames=list(r['observations'][0]),lineterminator='\n')
            writer.writeheader();writer.writerows(r['observations'])
            csv_path=path.with_name('observations.csv')
            csv_path.write_bytes(stream.getvalue().encode())
            self.assertTrue(assess_file(path)['csv_compared'])
            csv_path.write_bytes(stream.getvalue().replace('18 Willow Lane','81 Willow Lane',1).encode())
            with self.assertRaisesRegex(ValueError,'CSV observations differ'):assess_file(path)


if __name__=='__main__':
    unittest.main()
