"""Cross-check Meridian assignment multiplicities and the witnesses supplied with them."""
from collections import Counter
from itertools import product
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'docs/meridian'))
from check_matching import check


def assignment_count(matrix, reviewers, admitted):
    # After each reviewer, count assignments by the set of papers already covered.
    ways = Counter({frozenset(): 1})
    for column in range(reviewers):
        following = ways.copy()  # This reviewer may remain unassigned.
        for covered, multiplicity in ways.items():
            for paper, row in enumerate(matrix):
                if paper not in covered and row[column] in admitted:
                    following[covered | {paper}] += multiplicity
        ways = following
    return ways[frozenset(range(len(matrix)))]


class AssignmentCounts(unittest.TestCase):
    def check_table(self, matrix, width):
        papers = [f'Paper {i}' for i in range(len(matrix))]
        reviewers = [f'Reviewer {j}' for j in range(width)]
        record = dict(case='constructed', papers=papers, reviewers=reviewers, matrix=matrix)
        result = check(record)
        for key, admitted in [('all_pending_excluded', {'eligible'}),
                              ('all_pending_eligible', {'eligible', 'pending'})]:
            expected = assignment_count(matrix, width, admitted)
            completion = result[key]
            self.assertEqual(completion['distinct_full_assignments'], expected, (matrix, key))
            witness = completion['example_assignment']
            if expected:
                self.assertEqual(set(witness), set(papers))
                self.assertEqual(len(set(witness.values())), len(papers))
                for i, paper in enumerate(papers):
                    self.assertIn(matrix[i][reviewers.index(witness[paper])], admitted)
                self.assertIsNone(completion['smallest_shortage'])
            else:
                self.assertIsNone(witness)
                shortage = completion['smallest_shortage']
                group = shortage['papers']
                self.assertEqual(len(set(group)), len(group))
                reachable = [r for j, r in enumerate(reviewers)
                             if any(matrix[papers.index(p)][j] in admitted for p in group)]
                self.assertEqual(shortage['reachable_reviewers'], reachable)
                self.assertLess(len(reachable), len(group))

    def test_all_small_eligibility_tables(self):
        for height, width in ((2, 3), (3, 2), (3, 3)):
            for entries in product(('eligible', 'excluded', 'pending'), repeat=height * width):
                matrix = [entries[i * width:(i + 1) * width] for i in range(height)]
                self.check_table([list(row) for row in matrix], width)

    def test_empty_and_full_capacity(self):
        self.check_table([], 3)
        self.check_table([[]], 0)
        self.check_table([['pending'] * 8 for _ in range(8)], 8)
