"""Read all boot receipts, source assignments and raw serial captures beside this file."""
import argparse
from datetime import datetime
from hashlib import sha256
from pathlib import Path
import json
import re

TREE = [
    ("root-01", "Root", None), ("a-01", "A", "Root"),
    ("a1-01", "A1", "A"), ("a2-01", "A2", "A"),
    ("b-01", "B", "Root"), ("b1-01", "B1", "B"),
    ("b2-01", "B2", "B"), ("b2-02", "B2", "B"),
]
KERNEL = "52f8ab52fbb216fc765c845988a827635b3a1e351de36345b2e39ef0df485550"
ACR = "649211ff2d765e06b5d5eb31dc80af6f97aedea242f2dcb5b77b3fa270ef34d6"
CORE = "beb437aea72b8021c57e7072ab9da3a028a634145ba5c72164fc2359a0aa3558"

def require(condition, reason):
    if not condition:
        raise ValueError(reason)

def digest(path):
    return sha256(path.read_bytes()).hexdigest()

def verify(folder):
    index = json.loads((folder / "index.json").read_bytes())
    attempts = index["attempts"]
    require(len(attempts) == len(TREE), "Incomplete attempt register")
    previous = None
    identities = set()
    for summary, (attempt, node, parent) in zip(attempts, TREE):
        status = "failed" if attempt == "b2-01" else "ready"
        require([summary[k] for k in ("id", "node", "parent", "status")] == [attempt, node, parent, status], attempt + " assignment")
        receipt = folder / (attempt + ".json")
        require(summary["receipt"] == receipt.name and digest(receipt) == summary["receipt_sha256"], attempt + " receipt bytes")
        rec = json.loads(receipt.read_bytes())
        require(all(rec[k] == summary[k] for k in ("id", "node", "parent", "status")), attempt + " identity")
        serial_name = "logs/" + attempt + ".txt"
        serial_file = folder / serial_name
        require(rec["serial"] == summary["serial"] == serial_name and rec["serial_sha256"] == summary["serial_sha256"] == digest(serial_file), attempt + " serial bytes")
        comm = folder / "commissions" / (attempt + ".txt")
        require(rec["commission"] == "commissions/" + comm.name and rec["commission_sha256"] == digest(comm), attempt + " commission bytes")
        expected_parent = parent.lower() + "-01.json" if parent else "commission.json"
        require(rec["parent_file"] == expected_parent and digest(folder / expected_parent) == rec["parent_sha256"], attempt + " parent receipt")
        expected_comm = f"case=relay-newswire\nnode={node}\nparent={parent or 'principal'}\nattempt={attempt}\nparent_sha256={rec['parent_sha256']}\nprincipal=human\nautopilot=off\nmodules=Scarlett-Core\nmethod=acr.core-1.0\nauthority=observe-and-report\nproduction_write=none\nend=confirmed\n"
        require(comm.read_bytes() == expected_comm.encode("ascii"), attempt + " scope")
        phases = [datetime.fromisoformat(rec[k]) for k in ("started_utc", "vm_end_utc", "closed_utc")]
        require(phases == sorted(phases) and (previous is None or previous < phases[0]), attempt + " clock order")
        previous = phases[-1]
        identities.add((rec["started_utc"], rec["disk_sha256"], rec["qemu_pid"]))
        require(rec["qemu_process_closed"] and rec["uefi"] and rec["long_mode"], attempt + " VM execution")
        serial = serial_file.read_bytes().decode("ascii", errors="replace")
        require("UEFI QEMU" in serial and "long mode true" in serial and "PCP OS kernel 0.3.1 | x86_64" in serial, attempt + " firmware or architecture")
        require(rec["kernel_checks_passed"] == len(re.findall(r"(?m)^  pass ", serial)) and rec["kernel_checks_failed"] == re.findall(r"(?m)^  FAIL ([^\r\n]+)", serial), attempt + " self-test count")
        expected_inputs = {"commission.txt": digest(comm), "parent.json": rec["parent_sha256"], "acr-core.md": ACR, "scarlett-core.md": CORE}
        require({key: value["sha256"] for key, value in rec["inputs"].items()} == expected_inputs, attempt + " packaged inputs")
        require(rec["measured_kernel"] == KERNEL and rec["accepted_onboarding"] == rec["work_admitted"] == (status == "ready"), attempt + " admission")
        require(rec["predecessor_attempt"] == ("b2-01" if attempt == "b2-02" else None), attempt + " retry linkage")
        declared = "0"*64 if status == "failed" else KERNEL
        require(rec["loader_expected"] == declared and "command line: image=" + declared in serial, attempt + " loader expectation")
        if status == "failed":
            require(KERNEL + " (measured; NOT the value the loader named, which is " + declared + ")" in serial, attempt + " failed measurement")
            require("it is in SAFE and starts no program" in serial and "RELAY READY" not in serial, attempt + " admission on failure")
            require(rec["kernel_checks_failed"] == ["the running image measures as the value the loader named"], attempt + " failure reason")
        else:
            require(KERNEL + " (measured; equal to the value the loader named)" in serial and not rec["kernel_checks_failed"], attempt + " measured boot")
            require(rec["desktop_1920x1080"] and "desktop: 1920x1080" in serial, attempt + " display")
            require(rec["guest_input_sha256"] == expected_inputs == dict(re.findall(r"RELAY INPUT ([\w.-]+) \d+ ([a-f0-9]{64})", serial)), attempt + " guest input measurements")
            ready = f"RELAY READY node={node} parent={parent or 'principal'} attempt={attempt} principal=human autopilot=off scope=Scarlett-Core production_write=none"
            require(rec["guest_readback"] == ready and serial.count(ready) == 1, attempt + " guest read-back")
    require(len(identities) == 8, "Repeated boot identity")
    return {"attempts": 8, "ready_nodes": 7, "failed_boot": "b2-01", "retry": "b2-02", "status": "verified"}

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", nargs="?", type=Path, default=Path(__file__).resolve().parent)
    try:
        print(json.dumps(verify(parser.parse_args().folder), indent=2))
    except (ValueError, OSError, KeyError, TypeError) as exc:
        parser.exit(1, "Verification failed: " + str(exc) + "\n")
