"""Check the published training fixtures against the Core and Cryptography case design."""
from hashlib import sha256
import json
from pathlib import Path
from zipfile import ZipFile
from build_north_quay_worksheets import generate

# The three issued exercises stipulate custody; a digest cannot establish it.
CUSTODY = {
    "DR-17": (
        "Publisher deposit register",
        "The commission admits this extract from the publisher’s register, supplied by the "
        "records custodian responsible for deposit NQ-17.",
    ),
    "NOTE-17": (
        "Note enclosed with the file",
        "The sender supplied this value with the enclosure. The publisher’s register is "
        "unavailable to this reviewer, and the sender’s authority to speak for the publisher "
        "has not been established.",
    ),
}


def verify_north_quay(root):
    generate(check=True)
    control = bytes.fromhex("61 62 63")
    reference = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
    if sha256(control).hexdigest() != reference:
        raise ValueError("The SHA-256 known-answer control failed.")
    for code, payload, record, agrees in (
        ("nq-01", control, "DR-17", True),
        ("nq-02", control + bytes([10]), "DR-17", False),
        ("nq-03", control, "NOTE-17", True),
    ):
        folder = root / code
        actual = (folder / "received-copy.bin").read_bytes()
        ref = json.loads((folder / "reference.json").read_bytes())
        if actual != payload or ref["record_id"] != record or ref["algorithm"] != "SHA-256":
            raise ValueError(f"{code}: enclosure or reference identity differs.")
        if ref["expected_sha256"] != reference or (sha256(actual).hexdigest() == reference) != agrees:
            raise ValueError(f"{code}: digest comparison differs from the known control.")
        if ref["deposit"] != "NQ-17" or ref["evidence_cutoff"] != "2026-12-03T09:00:00Z":
            raise ValueError(f"{code}: deposit or cutoff differs.")
        source, custody = CUSTODY[record]
        if (ref.get("source"), ref.get("provenance")) != (source, custody):
            raise ValueError(f"{code}: reference custody differs from the issued case.")
        prefix = "reference.json is the comparison record for this packet. "
        brief = (folder / "packet.txt").read_text(encoding="utf-8")
        if [line for line in brief.splitlines() if line.startswith(prefix)] != [prefix + custody]:
            raise ValueError(f"{code}: reviewer brief disagrees with the stipulated custody.")
        with ZipFile(folder / "reviewer-packet.zip") as archive:
            names = ["packet.txt", "received-copy.bin", "reference.json", "worksheet.html"]
            if sorted(archive.namelist()) != names:
                raise ValueError(f"{code}: reviewer archive has unexpected contents.")
            for name in names:
                if archive.read(name) != (folder / name).read_bytes():
                    raise ValueError(f"{code}: packaged {name} differs.")
    print("Verified the three North Quay enclosures, reference records and reviewer packets.", flush=True)

if __name__ == "__main__":
    verify_north_quay(Path(__file__).resolve().parents[1] / "docs/north-quay")
