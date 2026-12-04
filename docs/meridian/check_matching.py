"""Reproduce a small, finite reviewer-assignment claim from its JSON record.

Glossary
    A completion resolves all pending eligibility entries. A matching gives
    every paper a different eligible reviewer. A shortage is a set of papers
    whose combined list of eligible reviewers is shorter than the paper list.

Each reviewer has capacity for one paper in the same window. Pending entries
may be resolved independently. The checker tests the two extreme completions.
Adding eligible pairs preserves any previously feasible assignment. Thus the
extremes settle whether all completions agree, even when more than one cell
is pending. An application with linked constraints needs a different model.
"""

import argparse
from hashlib import sha256
from itertools import combinations, permutations
import json
from pathlib import Path


def read_table(record):
    """Validate both axes and the declared status of every possible pair."""
    if not isinstance(record, dict):
        raise ValueError("Expected an object containing the case and its matrix.")
    case = record.get("case")
    if not isinstance(case, str) or not case.strip():
        raise ValueError("A case identifier is required.")
    for axis in ("papers", "reviewers"):
        names = record.get(axis)
        if not isinstance(names, list) or any(
            not isinstance(name, str) or not name.strip() for name in names
        ):
            raise ValueError(f"{axis} must be a list of names.")
        if len(set(names)) != len(names):
            raise ValueError(f"Each name on the {axis} axis must be distinct.")
        if len(names) > 8:
            raise ValueError("This exhaustive demonstration accepts up to eight names per axis.")
    papers, reviewers = record["papers"], record["reviewers"]
    matrix = record.get("matrix")
    if not isinstance(matrix, list) or len(matrix) != len(papers):
        raise ValueError("The matrix must have exactly one row per paper.")
    for row in matrix:
        if not isinstance(row, list) or len(row) != len(reviewers):
            raise ValueError("Each matrix row must have exactly one entry per reviewer.")
        if any(cell not in ("eligible", "excluded", "pending") for cell in row):
            raise ValueError("Each cell must declare eligible, excluded or pending.")
    return papers, reviewers, matrix


def inspect_completion(papers, reviewers, matrix, admitted):
    # Direct search tries distinct reviewers in paper order. It never reuses a reviewer.
    count = 0
    witness = None
    for choices in permutations(range(len(reviewers)), len(papers)):
        if all(matrix[i][j] in admitted for i, j in enumerate(choices)):
            count += 1
            if witness is None:
                witness = {paper: reviewers[j] for paper, j in zip(papers, choices)}

    # Separate subset search examines the union of the rows in each paper group.
    # The empty group passes by definition. Retain the first, smallest shortage.
    shortage = None
    failed_groups = 0
    for size in range(1, len(papers) + 1):
        for group in combinations(range(len(papers)), size):
            reachable = [
                name for j, name in enumerate(reviewers)
                if any(matrix[i][j] in admitted for i in group)
            ]
            if len(reachable) < size:
                failed_groups += 1
                if shortage is None:
                    shortage = {
                        "papers": [papers[i] for i in group],
                        "reachable_reviewers": reachable,
                    }
    if (count > 0) != (failed_groups == 0):
        raise RuntimeError("Assignment enumeration and the Hall test disagree.")
    return {
        "distinct_full_assignments": count,
        "example_assignment": witness,
        "nonempty_groups_checked": 2 ** len(papers) - 1,
        "groups_with_a_shortage": failed_groups,
        "smallest_shortage": shortage,
    }


def check(record):
    papers, reviewers, matrix = read_table(record)
    known = inspect_completion(papers, reviewers, matrix, {"eligible"})
    possible = inspect_completion(papers, reviewers, matrix, {"eligible", "pending"})
    if known["distinct_full_assignments"]:
        finding = "SUPPORTED_IN_SCOPE"
    elif possible["distinct_full_assignments"] == 0:
        finding = "REFUTED_IN_SCOPE"
    else:
        finding = "NOT_IDENTIFIED_IN_SCOPE"
    return {
        "case": record["case"],
        "claim": "There is a simultaneous assignment giving every paper a distinct eligible reviewer in this window.",
        "all_pending_excluded": known,
        "all_pending_eligible": possible,
        "finding": finding,
        "appointment_decision": None,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("records", nargs="+", type=Path, help="Path to a Meridian case record in JSON")
    args = parser.parse_args()
    results = []
    for path in args.records:
        try:
            data = path.read_bytes()
            result = check(json.loads(data))
        except (OSError, ValueError) as exc:
            parser.exit(1, f"{path}: {exc}\n")
        result["input_sha256"] = sha256(data).hexdigest()
        results.append(result)
    print(json.dumps(results, ensure_ascii=True, indent=2))


if __name__ == "__main__":
    main()
