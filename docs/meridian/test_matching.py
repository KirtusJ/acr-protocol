"""Exercise the reproduction checker using only the Python standard library."""
from itertools import product
import unittest

from check_matching import check, read_table


def record(matrix, reviewers=None):
    if reviewers is None:
        reviewers = len(matrix[0]) if matrix else 0
    return {
        "case": "control",
        "papers": [f"P{i}" for i in range(len(matrix))],
        "reviewers": [f"R{i}" for i in range(reviewers)],
        "matrix": matrix,
    }


class MatchingControls(unittest.TestCase):
    def test_all_small_complete_tables(self):
        for nr, nc in ((0, 0), (0, 2), (2, 0), (2, 1), (2, 3), (3, 3)):
            for cells in product(("eligible", "excluded"), repeat=nr * nc):
                matrix = [list(cells[r*nc:(r+1)*nc]) for r in range(nr)]
                result = check(record(matrix, nc))
                self.assertEqual(result["all_pending_excluded"], result["all_pending_eligible"])

    def test_all_small_partial_tables_against_each_completion(self):
        # Explicitly enumerate all permitted completions as an independent test
        # of the rule that the two extreme completions determine the outcome.
        for cells in product(("eligible", "excluded", "pending"), repeat=4):
            partial = record([list(cells[:2]), list(cells[2:])])
            pending = [i for i, cell in enumerate(cells) if cell == "pending"]
            can_assign = set()
            for values in product(("eligible", "excluded"), repeat=len(pending)):
                filled = list(cells)
                for i, value in zip(pending, values):
                    filled[i] = value
                # In a two-by-two table there are exactly two possible assignments.
                can_assign.add((filled[0] == filled[3] == "eligible")
                               or (filled[1] == filled[2] == "eligible"))
            expected = {
                frozenset({True}): "SUPPORTED_IN_SCOPE",
                frozenset({False}): "REFUTED_IN_SCOPE",
                frozenset({True, False}): "NOT_IDENTIFIED_IN_SCOPE",
            }
            self.assertEqual(check(partial)["finding"], expected[frozenset(can_assign)])

    def test_empty_assignment_and_capacity(self):
        self.assertEqual(check(record([]))["all_pending_excluded"]["distinct_full_assignments"], 1)
        two_papers_one_reviewer = record([["eligible"], ["eligible"]])
        self.assertEqual(check(two_papers_one_reviewer)["finding"], "REFUTED_IN_SCOPE")

    def test_ambiguous_labels_or_cells(self):
        original = record([["eligible", "excluded"]])
        for change in ({"reviewers": ["R0", "R0"]}, {"papers": [""]},
                       {"matrix": [["eligible"]]}, {"matrix": [["eligible", "unknown"]]}):
            with self.assertRaises(ValueError):
                read_table(dict(original, **change))


if __name__ == "__main__":
    unittest.main()
