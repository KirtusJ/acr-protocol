"""Run exact reconstruction and adverse controls with Python's standard library."""
import csv
from fractions import Fraction
from itertools import product
import json
from pathlib import Path
import tempfile
import unittest

from check_linden import FIELDS, assess, assess_file


def fixture(cells):
    record = {
        'case': 'control', 'periods': ['April', 'May'], 'strata': ['routine', 'complex'],
        'cutoff': '2026-06-05T23:59:59Z', 'owner': 'Service director',
        'weight_record': {'id':'MX-60','adopted':'2026-03-20'},
        'weights_percent': {'routine':60, 'complex':40}, 'threshold_pp':5, 'rows':[],
    }
    for (month, kind), (on_time, late, unknown) in zip(product(record['periods'], record['strata']), cells):
        record['rows'].append(dict(zip(FIELDS, (
            'control-' + month[0] + kind[0].upper(), month, kind, on_time + late + unknown,
            on_time, late, unknown,
        ))))
    return record


class LindenControls(unittest.TestCase):
    def test_all_two_request_strata_and_their_permitted_completions(self):
        # Each of four cells has two requests. Six possible triples per cell.
        # Compare direct enumeration of every integer-valued completion with the estimator bounds.
        small = [(a, 2-a-u, u) for a in range(3) for u in range(3-a)]
        for cells in product(small, repeat=4):
            outcomes = []
            for assigned in product(*(range(u+1) for _, _, u in cells)):
                ar, ac, mr, mc = [a+k for (a, _, _), k in zip(cells, assigned)]
                outcomes.append(30*(mr-ar) + 20*(mc-ac))
            observed = assess(fixture(cells))
            bounds = observed['fixed_mix_change_pp']
            self.assertEqual((Fraction(bounds['lower']),Fraction(bounds['upper'])),
                             (min(outcomes),max(outcomes)))
            expected = ('SUPPORTED_IN_SCOPE' if min(outcomes)>=5 else 'REFUTED_IN_SCOPE'
                        if max(outcomes)<5 else 'NOT_IDENTIFIED_IN_SCOPE')
            self.assertEqual(observed['finding'], expected)
            for endpoint, change in [('lower',min(outcomes)),('upper',max(outcomes))]:
                assignments = observed['endpoint_witnesses'][endpoint]['unknown_requests_completed_as_on_time']
                resolved = [a + assignments['control-'+key] for (a,_,_),key in zip(cells, ('AR','AC','MR','MC'))]
                ar,ac,mr,mc = resolved
                self.assertEqual(30*(mr-ar) + 20*(mc-ac),change)

    def test_unequal_strata_with_unknown_outcomes_in_both_months(self):
        # April has 3 routine and 10 complex requests; May has 12 and 5.
        cells = [(2, 0, 1), (2, 6, 2), (9, 2, 1), (1, 3, 1)]
        result = assess(fixture(cells))
        pooled, fixed = [], []
        for a, b, c, d in product(range(2), range(3), range(2), range(2)):
            ar, ac, mr, mc = 2+a, 2+b, 9+c, 1+d
            pooled.append(100 * (Fraction(mr+mc, 17) - Fraction(ar+ac, 13)))
            fixed.append(60 * (Fraction(mr, 12) - Fraction(ar, 3))
                         + 40 * (Fraction(mc, 5) - Fraction(ac, 10)))
        for name, changes in [('pooled_change_pp', pooled), ('fixed_mix_change_pp', fixed)]:
            self.assertEqual(result[name], {'lower': str(min(changes)), 'upper': str(max(changes))})
        self.assertGreater(min(pooled), 0)
        self.assertLess(min(fixed), 0)
        self.assertGreater(max(fixed), 5)
        self.assertEqual(result['finding'], 'NOT_IDENTIFIED_IN_SCOPE')

    def test_pooling_reverses_the_comparison(self):
        res = assess(fixture([(90,10,0),(10,10,0),(19,1,0),(60,40,0)]))
        self.assertEqual(Fraction(res['pooled_change_pp']['lower']), Fraction(-35,2))
        self.assertEqual(res['fixed_mix_change_pp'], {'lower':'7','upper':'7'})

    def test_missingness_and_tipping_count(self):
        for k in range(16):
            result = assess(fixture([(90,10,0),(10,10,0),(19,1,0),(45+k,55-k,0)]))
            self.assertEqual(result['finding']=='SUPPORTED_IN_SCOPE', k>=10)
        rec = fixture([(90,10,0),(10,10,0),(19,1,0),(45,40,15)])
        res = assess(rec)
        self.assertEqual(res['fixed_mix_change_pp'],{'lower':'1','upper':'7'})
        self.assertEqual(res['months']['May']['eligible_requests'],120)
        self.assertEqual(res['finding'],'NOT_IDENTIFIED_IN_SCOPE')
        self.assertIsNone(res['publication_authorization'])
        self.assertIsNone(res['operational_action'])

    def test_compare_before_rounding_and_include_equality(self):
        for n in (54999,55000,55001):
            row = (n,100000-n,0)
            res = assess(fixture([(50000,50000,0)]*2+[row,row]))
            self.assertEqual(res['finding']=='SUPPORTED_IN_SCOPE',n>=55000)

    def test_reject_malformed_or_rescoped_records(self):
        def source():return fixture([(1,1,0)]*4)
        changes = [
            lambda r:r['rows'].pop(),
            lambda r:r['rows'].__setitem__(1, r['rows'][0].copy()),
            lambda r:r['rows'][0].update(eligible=0,on_time=0,late=0),
            lambda r:r['rows'][0].update(on_time=-1),
            lambda r:r['rows'][0].update(eligible=3),
            lambda r:r['rows'][0].update(eligible=2.0),
            lambda r:r['rows'][0].update(unknown=False),
            lambda r:r['rows'][0].update(row_id='control-MC'),
            lambda r:r.update(weights_percent={'routine':50,'complex':50}),
            lambda r:r['weight_record'].update(adopted='2026-05-30'),
            lambda r:r.update(threshold_pp=4),
            lambda r:r.update(cutoff='2026-06-06T00:00:00Z')]
        for change in changes:
            record=source()
            change(record)
            with self.assertRaises(ValueError):assess(record)
        reverse=source()
        reverse['rows'].reverse()
        self.assertEqual(assess(reverse),assess(source()))

    def test_disagreeing_csv_and_json(self):
        record=fixture([(1,1,0)]*4)
        with tempfile.TemporaryDirectory() as folder:
            root=Path(folder)
            source=root/'record.json'
            source.write_text(json.dumps(record),encoding='utf8')
            self.assertFalse(assess_file(source)['csv_compared'])
            with (root/'counts.csv').open('w',encoding='utf8',newline='') as f:
                writer=csv.DictWriter(f,fieldnames=FIELDS)
                writer.writeheader()
                writer.writerows(record['rows'])
            self.assertTrue(assess_file(source)['csv_compared'])
            record['rows'][0].update(on_time=0,late=2)
            source.write_text(json.dumps(record),encoding='utf8')
            with self.assertRaises(ValueError):assess_file(source)


if __name__=='__main__':
    unittest.main()
