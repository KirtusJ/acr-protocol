"""Compare the public PDF library with its register and both source repositories."""
from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
import json
from pathlib import Path
import re
import subprocess
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
PORTAL = "https://kirtusj.github.io"
REPOS = ("scarlett", "acr-protocol")

def request(url):
    return urlopen(Request(url, headers={"User-Agent": "ACR-publication-verifier", "Accept-Encoding": "identity"}), timeout=90)

def remote_digest(url):
    result = sha256()
    with request(url) as response:
        if response.read(5) != b"%PDF-":
            raise ValueError(f"Expected a PDF at {url}")
        result.update(b"%PDF-")
        for chunk in iter(lambda: response.read(1024 * 1024), b""):
            result.update(chunk)
    return result.hexdigest()

def main():
    report = json.loads((ROOT / "publications/verification.json").read_text(encoding="utf-8"))
    records = report["reading_copies"]
    refs = {}
    for repo in REPOS:
        address = f"https://github.com/KirtusJ/{repo}.git"
        output = subprocess.check_output(["git", "ls-remote", "--exit-code", address, "refs/heads/main"], text=True)
        refs[repo] = output.split()[0]
        print(f"{repo} main {refs[repo]}", flush=True)
    with request(PORTAL + "/scarlett/verify/register.json") as response:
        register = json.load(response)
    registered = {r["pdf"]: r["sha256"] for group in ("files", "companions", "coreTiers", "brandGuides") for r in register[group] if r["current"]}
    expected = {r["path"]: r["sha256"] for r in records}
    if len(records) != len(expected) or expected != registered:
        raise ValueError("The publication manifest and the deployed current register differ.")

    def verify(row):
        path = row["path"]
        if not re.fullmatch(r"/scarlett/publications/(?:scarlett|acr)/(?:[a-z-]+/)*[a-z-]+\.pdf", path):
            raise ValueError(f"Unexpected publication path {path!r}")
        relative = path.removeprefix("/scarlett/")
        repo = "acr-protocol" if relative.startswith("publications/acr/") else "scarlett"
        raw = f"https://raw.githubusercontent.com/KirtusJ/{repo}/{refs[repo]}/{relative}"
        if remote_digest(raw) != row["sha256"] or remote_digest(PORTAL + path) != row["sha256"]:
            raise ValueError(f"Repository or portal bytes differ for {path}")
        return path

    with ThreadPoolExecutor(max_workers=4) as pool:
        for path in pool.map(verify, records):
            print(f"Verified {path}", flush=True)
    print(f"Verified {len(records)} PDFs against the public register and both repository snapshots.")

    exhibits = report["current_release_checks"]["west_hall_exhibits"]["downloads"]
    case_dir = "/scarlett/publications/acr/evidence/"
    paths = {case_dir + name for name in ("pm-2-placements.csv", "ir-7-checks.csv")}
    if len(exhibits) != len(paths) or {row["path"] for row in exhibits} != paths:
        raise ValueError("The West Hall exhibit list differs from the published pair.")
    for row in exhibits:
        relative = row["path"].removeprefix("/scarlett/")
        local = (ROOT / relative).read_bytes()
        with request(PORTAL + row["path"]) as response:
            published = response.read()
        if published != local or len(local) != row["bytes"] or sha256(local).hexdigest() != row["sha256"]:
            raise ValueError(f"Publication delivery differs for {relative}")
        print(f"Verified case exhibit {relative}", flush=True)


if __name__ == "__main__":
    main()
