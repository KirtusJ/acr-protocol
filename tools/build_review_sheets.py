"""Build the answer-free West Hall evidence sheets from the original reviewer packets."""
import argparse
import csv
from hashlib import sha256
from html import escape
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CASES = ("WH-01", "WH-02", "WH-03")

def exhibit(text, heading):
    block = text.split(heading + "\n", 1)[1].split("\n\n", 1)[0]
    headers, *rows = csv.reader(block.splitlines())
    if not rows or any(len(row) != len(headers) for row in rows):
        raise ValueError(f"Malformed exhibit: {heading}")
    head = "".join(f'<th scope="col">{escape(cell)}</th>' for cell in headers)
    body = []
    for row in rows:
        cells = "".join(f"<td>{escape(cell)}</td>" for cell in row[1:])
        body.append(f'<tr><th scope="row">{escape(row[0])}</th>{cells}</tr>')
    return f'<table><caption>{escape(heading)}</caption><thead><tr>{head}</tr></thead><tbody>{"".join(body)}</tbody></table>'

def render(case, data):
    text = data.decode("utf-8").replace("\r\n", "\n")
    commission = text.split("\nCommission\n", 1)[1].split("\n\n", 1)[0]
    limits = text.split("\nEvidence available to this reviewer\n", 1)[1].split("\n\n", 1)[0]
    date = text.split("Evidence cutoff ", 1)[1].split("\n", 1)[0]
    claim = commission.split("“", 1)[1].split("”", 1)[0]
    conditions = commission.split("” ", 1)[1]
    slug = case.lower()
    return f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>{case} evidence sheet · West Hall catalogue proof</title>
<meta name="description" content="Commission and source registers for West Hall reviewer packet {case}.">
<link rel="stylesheet" href="../../desk.css"></head><body class="sheet">
<a class="skip" href="#commission">Skip to the commission</a>
<header class="mast"><div class="wrap mastrow"><a class="deskmark" href="../../"><b>ACR</b><span>Review desk</span></a><span>Reviewer packet</span></div></header>
<main id="commission" class="sheet-main" tabindex="-1"><p class="eyebrow">West Hall catalogue · {case}</p><h1>Evidence for the catalogue proof</h1>
<p class="sheet-meta">Fictional exercise · ACR Protocol v1.0.0 · Evidence cutoff {escape(date)}</p>
<h2>The claim under review</h2><p class="sheet-claim">{escape(claim)}</p><p>{escape(conditions)}</p>
<h2>Scope of the supplied records</h2><p>{escape(limits)}</p>
{exhibit(text, "Placement map PM-2")}
{exhibit(text, "Check register IR-7")}
<h2>Recording your assessment</h2><p>Identify the placement and cite the check rows that bear on the claim. Explain the finding, its limits and who holds release authority. The original text packet specifies the seven fields for a written response.</p>
<p class="sheet-links"><a href="../../packets/{slug}.txt">Original reviewer packet</a><a href="../../?case={case}">Open the guided assessment</a></p>
<footer><p>Case record · <a href="https://kirtusj.github.io/acr-protocol/cases/{slug}/">kirtusj.github.io/acr-protocol/cases/{slug}/</a></p><p>{case} · Source packet SHA-256</p><code>{sha256(data).hexdigest()}</code></footer></main></body></html>
"""

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Verify that the deposited sheets match the packets.")
    args = parser.parse_args()
    for case in CASES:
        slug = case.lower()
        data = (ROOT / "publications/acr/evaluation/west-hall" / f"{slug}.txt").read_bytes()
        output = ROOT / "docs/cases" / slug / "index.html"
        contents = render(case, data).encode("utf-8")
        if args.check:
            if output.read_bytes() != contents:
                raise SystemExit(f"{case} evidence sheet differs from its packet.")
        else:
            output.parent.mkdir(parents=True, exist_ok=True)
            output.write_bytes(contents)
if __name__ == "__main__":
    main()
