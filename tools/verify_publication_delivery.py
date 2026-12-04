"""Compare the public PDF library with its register and both source repositories."""
from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
from html.parser import HTMLParser
from html import escape
import json
from pathlib import Path
from tempfile import TemporaryFile
from zipfile import ZipFile
import re
import subprocess
from urllib.request import Request, urlopen

from verify_printed_discovery import check_record, check_sitemap, current_codes
from verify_publication_study import verify_study
from verify_reading_copies import verify_readers
from pdf_contents import check_pdf_contents, pdfium_lock
from verify_overview_links import verify_overview_links
from verify_north_quay import verify_north_quay

ROOT = Path(__file__).resolve().parents[1]
PORTAL = "https://kirtusj.github.io"
REPOS = ("scarlett", "acr-protocol")

def request(url):
    return urlopen(Request(url, headers={"User-Agent": "ACR-publication-verifier", "Accept-Encoding": "identity"}), timeout=90)

def remote_digest(url, inspect_tags=False, contents=None):
    result = sha256()
    structure = bytearray()
    with request(url) as response:
        header = response.read(8)
        if header != b"%PDF-1.7":
            raise ValueError(f"Unexpected PDF header at {url}")
        result.update(header)
        if inspect_tags:
            structure.extend(header)
        for chunk in iter(lambda: response.read(1024 * 1024), b""):
            result.update(chunk)
            if inspect_tags:
                structure.extend(chunk)
    if inspect_tags:
        if re.search(r"/publications/(?:acr|scarlett/brand)/[^/]+\.pdf$",url):
            from verify_overview_cover import verify_overview_cover
            verify_overview_links(bytes(structure))
            with pdfium_lock:
                verify_overview_cover(bytes(structure), "/publications/acr/" in url)
        if "/publications/scarlett/brand/" in url:
            from verify_officers import verify_officers
            verify_officers(bytes(structure), url.rsplit("/", 1)[1])
        check = subprocess.run(["pdfinfo", "-struct", "-"], input=structure, capture_output=True, timeout=60)
        if check.returncode or check.stderr.strip() or b"Document" not in check.stdout:
            raise ValueError(f"Could not read the tagged structure at {url}: {check.stderr.decode(errors='replace')}")
        directory = url.rsplit("/", 1)[0] + "/"
        expected = PORTAL + "/scarlett/records/acr/" if directory == PORTAL + "/scarlett/publications/acr/" else directory
        links = subprocess.run(["pdfinfo", "-f", "1", "-l", "1", "-url", "-"], input=structure,
                               capture_output=True, timeout=60, check=True)
        cover_targets = [line.split()[-1] for line in links.stdout.decode("utf-8").splitlines()
                         if line.split()[:2] == ["1", "Annotation"]]
        if cover_targets.count(expected) != 1:
            raise ValueError(f"Expected one cover link to {expected} in {url}")
    if contents is not None:
        check_pdf_contents(bytes(structure), contents)
    return result.hexdigest()

def verify_case_material(records, expected_paths):
    if len(records) != len(expected_paths) or {row["path"] for row in records} != expected_paths:
        raise ValueError("The list of West Hall materials differs from the public catalogue.")
    for row in records:
        relative = row["path"].removeprefix("/scarlett/")
        local = (ROOT / relative).read_bytes()
        with request(PORTAL + row["path"]) as response:
            published = response.read()
        if published != local or len(local) != row["bytes"] or sha256(local).hexdigest() != row["sha256"]:
            raise ValueError(f"Publication delivery differs for {relative}")
        print(f"Verified case material {relative}", flush=True)


class PageLinks(HTMLParser):
    def __init__(self):
        super().__init__()
        self.destinations = []

    def handle_starttag(self, tag, attributes):
        if tag == "a":
            href = dict(attributes).get("href") or ""
            if "#page=" in href:
                self.destinations.append(href)


def verify_directory(archive, entry, pages):
    directory = PageLinks()
    directory.feed(archive.read(entry["offline_index"]).decode("utf-8"))
    directory.close()
    found = set()
    for destination in directory.destinations:
        name, _, page = destination.partition("#page=")
        if name not in pages or not page.isascii() or not page.isdigit() or not 1 <= int(page) <= pages[name]:
            raise ValueError(f"Invalid offline PDF page destination {destination!r}")
        found.add(name)
    if found != set(pages) or len(directory.destinations) != entry["reference_links"]:
        raise ValueError("The offline directory and published collection inventory differ.")


def source_snapshot(report):
    collections = report["document_library"]["complete_collections"]
    reference = collections["colour"]["method_sources"]
    if reference != collections["bas-relief"]["method_sources"]:
        raise ValueError("The two collections identify different method sources.")
    commit = reference["source_commit"]
    if not re.fullmatch("[0-9a-f]{40}", commit):
        raise ValueError("The source snapshot must identify a complete Git commit.")
    descriptor_name = "RELEASE/Core_Descriptor.json"
    notice_name = "NOTICE.md"
    names = {descriptor_name, notice_name, "MODULES/01_Core/SOURCE/Specification.md"}
    names.update("SUPPLEMENTS/Core_Conditional/" + name + ".md"
                 for name in ("Command_Interface", "Methods_Catalog", "Record_Contracts"))
    if set(reference["files"]) != names:
        raise ValueError("The expected Core source set and collection inventory differ.")
    files = {}
    for name in sorted(names):
        url = f"https://raw.githubusercontent.com/KirtusJ/acr-protocol/{commit}/method/{name}"
        with request(url) as response:
            files[name] = response.read()
        if sha256(files[name]).hexdigest() != reference["files"][name]:
            raise ValueError(f"The pinned repository and declared digest differ for {name}")
    descriptor = json.loads(files[descriptor_name])
    method_texts = names - {descriptor_name, notice_name}
    if descriptor["component_id"] != "acr.core" or descriptor["files"] != {
        name: reference["files"][name] for name in method_texts
    }:
        raise ValueError("The Core descriptor differs from its declared texts.")
    return files


CORE_SECTIONS = ("1.1", "2.1", "2.2")
CORE_PATH = "MODULES/01_Core/SOURCE/Specification.md"


class ClauseReader(HTMLParser):
    def __init__(self):
        super().__init__()
        self.clauses = {}
        self.links = []
        self.current = None
        self.capture = None
        self.words = []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "a":
            self.links.append(attrs.get("href", ""))
        if tag == "h3" and attrs.get("id", "").startswith("core-"):
            self.current = attrs["id"]
            if self.current in self.clauses:
                raise ValueError(f"Duplicate clause destination {self.current}")
            self.clauses[self.current] = []
            self.capture = tag
            self.words = []
        elif tag == "p" and "data-source-paragraph" in attrs:
            if self.current is None:
                raise ValueError("Source paragraph outside its clause")
            self.capture = tag
            self.words = []

    def handle_data(self, data):
        if self.capture:
            self.words.append(data)

    def handle_endtag(self, tag):
        if self.capture == tag:
            self.clauses[self.current].append("".join(self.words))
            self.capture = None
        if tag == "section":
            self.current = None


def verify_clauses(markup, sources, commit):
    notice = escape(sources["NOTICE.md"].decode("utf-8"), quote=False)
    if len(re.findall(r'<pre\b[^>]*\bid="core-source-notice"[^>]*>' + re.escape(notice) + r'</pre>', markup)) != 1:
        raise ValueError("The clause reader must carry the complete source notice.")
    reader = ClauseReader()
    reader.feed(markup)
    reader.close()
    lines = sources[CORE_PATH].decode("utf-8").splitlines()
    expected_keys = {"core-" + number.replace(".", "-") for number in CORE_SECTIONS}
    if reader.clauses.keys() != expected_keys:
        raise ValueError("The Core clause directory has missing or unexpected passages.")
    for number in CORE_SECTIONS:
        key = "core-" + number.replace(".", "-")
        start, = [i for i, line in enumerate(lines) if line.startswith("### " + number + " ")]
        end = next(i for i in range(start + 1, len(lines)) if lines[i].startswith("#"))
        while not lines[end - 1].strip():
            end -= 1
        expected = [lines[start][4:]]
        paragraphs = "\n".join(lines[start+1:end]).strip().split("\n\n")
        expected.extend(p.replace("**", "").replace(chr(96), "") for p in paragraphs)
        if reader.clauses[key] != expected:
            raise ValueError(f"Heading or paragraph differs from the Core source in {number}")
        anchor = f"https://github.com/KirtusJ/acr-protocol/blob/{commit}/method/{CORE_PATH}?plain=1#L{start+1}-L{end}"
        if anchor not in reader.links or "#" + key not in reader.links:
            raise ValueError(f"Missing source citation or section navigation for {number}")



def verify_source_files(archive, sources):
    sums = []
    for name, expected in sources.items():
        if archive.read("acr-method/" + name) != expected:
            raise ValueError(f"Source bytes differ for {name}")
        sums.append(f"{sha256(expected).hexdigest()}  {name}")
    listed = archive.read("acr-method/SHA256SUMS").decode("utf-8").splitlines()
    if sorted(listed) != sorted(sums):
        raise ValueError("The source checksum inventory differs from the source files.")



def verified_permissions(collections):
    expected = {
        "Personal-source-licence.txt": ("scarlett", "distributions/personal/LICENSE"),
        "Public-library-terms.txt": ("scarlett", "legal/TERMS.md"),
        "Independent-ACR-permission.txt": ("acr-protocol", "LICENSE.md"),
    }
    records = collections["colour"]["permissions"]
    if records != collections["bas-relief"]["permissions"] or set(records) != set(expected):
        raise ValueError("The collections must identify the same three written permissions.")
    files = {}
    for name, (owner, path) in expected.items():
        record = records[name]
        commit = record["commit"]
        if (record["repository"], record["path"]) != (owner, path) or not re.fullmatch("[0-9a-f]{40}", commit):
            raise ValueError(f"Unexpected permission source for {name}")
        with request(f"https://raw.githubusercontent.com/KirtusJ/{owner}/{commit}/{path}") as response:
            data = response.read()
        if sha256(data).hexdigest() != record["sha256"]:
            raise ValueError(f"Permission differs from the pinned source: {name}")
        files["permissions/" + name] = data
    return files


def verify_collections(report):
    permissions = verified_permissions(report["document_library"]["complete_collections"])
    sources = source_snapshot(report)
    commit = report["document_library"]["complete_collections"]["colour"]["method_sources"]["source_commit"]
    with request(PORTAL + "/scarlett/publications/acr/core-clauses/") as response:
        verify_clauses(response.read().decode("utf-8"), sources, commit)
    for treatment, entry in report["document_library"]["complete_collections"].items():
        url = entry["url"]
        name = treatment + "-collection.zip"
        if url != PORTAL + "/scarlett/publications/documents/collections/" + name:
            raise ValueError(f"Unexpected collection URL {url}")
        expected = {row["name"]: row["sha256"] for row in report["reading_copies"]
                    if (row["treatment"] == "Bas-relief") == (treatment == "bas-relief")}
        with TemporaryFile() as local, request(url) as response:
            fingerprint = sha256()
            for block in iter(lambda: response.read(1024 * 1024), b""):
                local.write(block)
                fingerprint.update(block)
            if local.tell() != entry["bytes"] or fingerprint.hexdigest() != entry["sha256"]:
                raise ValueError(f"ZIP contents differ for {name}")
            with request(url + ".sha256") as checksum:
                if checksum.read() != f"{fingerprint.hexdigest()}  {name}\n".encode():
                    raise ValueError(f"ZIP checksum differs for {name}")
            with ZipFile(local) as archive:
                pages = {row["name"]: row["pages"] for row in report["reading_copies"] if row["name"] in expected}
                verify_directory(archive, entry, pages)
                check_extracted_lookup(archive.read(entry["offline_index"]).decode("utf-8"), expected)
                members = archive.namelist()
                source_members = {"acr-method/" + n for n in sources} | {"acr-method/SHA256SUMS"}
                expected_members = set(expected) | {"SHA256SUMS", entry["offline_index"]} | source_members | set(permissions)
                if set(members) != expected_members or len(members) != len(expected_members):
                    raise ValueError(f"Unexpected collection members in {name}")
                index = archive.read(entry["offline_index"]).decode("utf-8")
                for path, original in permissions.items():
                    if archive.read(path) != original or f'href="{path}"' not in index:
                        raise ValueError(f"Missing or incorrect offline permission in {name}: {path}")
                verify_source_files(archive, sources)
                verify_clauses(archive.read(entry["offline_index"]).decode("utf-8"), sources, commit)
                listed = archive.read("SHA256SUMS").decode("utf-8").splitlines()
                if sorted(listed) != sorted(f"{h}  {n}" for n, h in expected.items()):
                    raise ValueError(f"PDF checksum inventory differs for {name}")
                for filename, digest in expected.items():
                    if sha256(archive.read(filename)).hexdigest() != digest:
                        raise ValueError(f"PDF contents differ in {name} for {filename}")
                if archive.testzip() is not None:
                    raise ValueError(f"Damaged archive member in {name}")
        print(f"Verified {name} and {len(expected)} extracted PDF digests.", flush=True)



class PrintedStatus(HTMLParser):
    """Read the visible heading and links inside the printed record's status section."""
    def __init__(self):
        super().__init__()
        self.sections = []
        self.depth = 0
        self.in_heading = False
        self.heading = []
        self.links = []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "section" and (self.depth or attrs.get("id") == "publication-status"):
            if self.depth == 0:
                self.sections.append((attrs.get("data-sha256"), attrs.get("data-status")))
            self.depth += 1
        if self.depth and tag == "h2":
            self.in_heading = True
        if self.depth and tag == "a":
            self.links.append(attrs.get("href"))

    def handle_endtag(self, tag):
        if tag == "section" and self.depth:
            self.depth -= 1
        if tag == "h2":
            self.in_heading = False

    def handle_data(self, text):
        if self.in_heading:
            self.heading.append(text)


def check_printed_status(markup, row, notices):
    status = PrintedStatus()
    status.feed(markup)
    status.close()
    state = "current" if row["current"] else "archived"
    expected_links = ["/scarlett/corrections/#" + notice for notice in notices]
    if not row["current"]:
        deposit = row["record"].split("#")[0] + "#file-" + row["sha256"]
        expected_links.insert(0, deposit)
    if (status.sections != [(row["sha256"], state)]
            or "".join(status.heading).strip() != state.capitalize() + " reading copy"
            or status.links != expected_links):
        raise ValueError(f"Printed status or notices differ for {row['sha256']}")


class PrintedSections(HTMLParser):
    """Collect the named section links shown beside a particular deposited PDF."""
    def __init__(self, pdf):
        super().__init__()
        self.pdf = pdf
        self.depth = 0
        self.sections = 0
        self.anchor = None
        self.words = []
        self.entries = []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "section" and (self.depth or attrs.get("id") == "sections"):
            if not self.depth:
                self.sections += 1
            self.depth += 1
        if self.depth and tag == "a":
            self.anchor = attrs
            self.words = []

    def handle_data(self, text):
        if self.anchor is not None:
            self.words.append(text)

    def handle_endtag(self, tag):
        if tag == "section" and self.depth:
            self.depth -= 1
        if tag == "a" and self.anchor is not None:
            label, separator, number = "".join(self.words).rpartition(" · Page ")
            if (not separator or not re.fullmatch(r"[1-9][0-9]*", number)
                    or self.anchor.get("href") != f"{self.pdf}#page={number}"):
                raise ValueError(f"Section link differs from the deposited PDF or labelled page: {label}")
            self.entries.append({"title": label, "page": int(number), "anchor": self.anchor["data-destination"]})
            self.anchor = None


class PrintedPageData(HTMLParser):
    """Read only the JSON inventory used by the printed-page form."""

    def __init__(self, markup, coverage):
        super().__init__()
        self.capture = False
        self.blocks = []
        self.feed(markup)
        self.close()
        if len(self.blocks) != 1:
            raise ValueError("Expected one printed-page lookup inventory.")
        payload = json.loads(self.blocks[0])
        if payload["coverage"] != coverage:
            raise ValueError("Printed-page lookup declares the wrong coverage.")
        self.copies = payload["copies"]

    def handle_starttag(self, tag, attrs):
        if tag == "script" and dict(attrs).get("id") == "printed-page-data":
            self.capture = True
            self.blocks.append("")

    def handle_data(self, text):
        if self.capture:
            self.blocks[-1] += text

    def handle_endtag(self, tag):
        if tag == "script":
            self.capture = False


def check_lookup_copy(copy, code, entry, pdf, record, current):
    metadata = (entry["title"], entry["treatment"], pdf, record, current)
    if (copy["title"], copy["treatment"], copy["pdf"], copy["record"], copy["current"]) != metadata:
        raise ValueError(f"Printed-page lookup identifies a different copy for {code}.")
    headings = copy["headings"]
    if len(headings) != entry["pages"] or headings[:2] != ["Cover and publication record", "Table of contents"]:
        raise ValueError(f"Incomplete page directory for {code}.")


def check_extracted_lookup(markup, expected):
    copies = PrintedPageData(markup, "offline").copies
    entries = json.loads((ROOT / "publications/printed-references.json").read_text(encoding="utf-8"))
    files = {digest: name for name, digest in expected.items()}
    codes = {code for code, entry in entries.items() if entry["sha256"] in files}
    if len(codes) != 2 or codes != set(copies):
        raise ValueError("Offline lookup must resolve exactly the supplied ACR and Scarlett overviews.")
    for code in codes:
        entry = entries[code]
        record = f"{PORTAL}/scarlett/p/{code}/#publication-status"
        check_lookup_copy(copies[code], code, entry, files[entry["sha256"]], record, True)


def verify_printed_references(register):
    entries = json.loads((ROOT / "publications/printed-references.json").read_text(encoding="utf-8"))
    with request(PORTAL + "/scarlett/p/index.json") as response:
        if json.load(response) != entries:
            raise ValueError("The online printed directory differs from the deposited catalogue.")
    with request(PORTAL + "/scarlett/p/") as response:
        lookup = PrintedPageData(response.read().decode("utf-8"), "all").copies
    if set(lookup) != set(entries):
        raise ValueError("Printed-page search is missing a code or includes an unregistered copy.")
    registered = {row["sha256"]: row for group in register.values() if isinstance(group, list) for row in group}
    current = current_codes(entries, registered)
    with request(PORTAL + "/scarlett/sitemap.xml") as response:
        check_sitemap(response.read(), PORTAL, current.values())
    for code, entry in entries.items():
        address = f"kirtusj.github.io/scarlett/p/{code}/"
        if not re.fullmatch("[0-9]{6}", code) or entry["pdf"] != f"/scarlett/p/{code}/reading-copy.pdf":
            raise ValueError(f"Invalid printed reference {code}")
        digest = entry["sha256"]
        with request("https://" + address) as response:
            markup = response.read().decode("utf-8")
            check_record(code, entry, current[entry["title"], entry["treatment"]], PORTAL, markup)
            check_printed_status(markup, registered[digest],
                                 register["noticeIndex"]["byDigest"][digest])
        with request(PORTAL + entry["pdf"]) as response:
            data = response.read()
        digest = sha256(data).hexdigest()
        if digest != entry["sha256"] or digest not in registered:
            raise ValueError(f"Unregistered file at printed reference {code}")
        sections = PrintedSections(entry["pdf"])
        sections.feed(markup)
        sections.close()
        if sections.sections != 1:
            raise ValueError(f"Expected one section directory for {code}")
        copy = lookup[code]
        check_lookup_copy(copy, code, entry, entry["pdf"], f"/scarlett/p/{code}/#publication-status",
                          registered[digest]["current"])
        for section in sections.entries:
            page = section["page"]
            if page > 2 and copy["headings"][page - 1] != section["title"]:
                raise ValueError(f"Lookup heading disagrees with page {page} of {code}.")
        check_pdf_contents(data, sections.entries)
        result = subprocess.run(["pdftotext", "-", "-"], input=data, capture_output=True, check=True)
        pages = result.stdout.decode("utf-8").rstrip("\r\n\f").split("\f")
        if len(pages) != entry["pages"] or any(address not in "".join(page.split()) for page in pages):
            raise ValueError(f"Page count or printed address differs for {code}")
    print(f"Verified every page in {len(entries)} printed references.", flush=True)


def verify_overview_pack(report):
    collections = report["document_library"]["overview_collections"]
    if set(collections) != {"colour", "bas-relief"}:
        raise ValueError("Both overview treatments must have their own collection.")
    for treatment, overview in collections.items():
        verify_treatment_pack(report, treatment, overview)


def verify_treatment_pack(report, treatment, overview):
    libraries = ("/scarlett/publications/acr/", "/scarlett/publications/scarlett/brand/")
    expected = {row["name"]: row["sha256"] for row in report["reading_copies"]
                if row["path"].rsplit("/", 1)[0] + "/" in libraries}
    expected = {name: checksum for name, checksum in expected.items()
                if ("bas-relief" in name) == (treatment == "bas-relief")}
    if len(expected) != 2 or overview["pdfs"] != expected:
        raise ValueError("Overview bundle disagrees with its two registered reading copies.")
    with request(PORTAL + overview["path"]) as response, TemporaryFile() as saved:
        digest = sha256()
        for block in iter(lambda: response.read(1024 * 1024), b""):
            saved.write(block)
            digest.update(block)
        if saved.tell() != overview["bytes"] or digest.hexdigest() != overview["sha256"]:
            raise ValueError("Overview bundle size or digest differs.")
        with ZipFile(saved) as archive:
            extra = overview["case_study_files"]
            folder = "Case study files/"
            if set(extra) != {folder + f for f in ("index.html", "nq-01-reviewer.zip", "nq-02-reviewer.zip", "nq-03-reviewer.zip", "alder-span-workbench.zip", "meridian-workbench.zip", "fenwick-workbench.zip", "North Quay briefing.html", "linden-workbench.zip", "relay-workbench.zip")}:
                raise ValueError("The case study directory is incomplete.")
            for name, checksum in extra.items():
                if sha256(archive.read(name)).hexdigest() != checksum:
                    raise ValueError(f"The archived case material differs: {name}")
                if name.endswith("relay-workbench.zip") and archive.read(name) != (ROOT / "docs/relay/relay-workbench.zip").read_bytes():
                    raise ValueError("Offline Core workbench differs from its deposit.")
                if name.endswith("linden-workbench.zip") and archive.read(name) != (ROOT / "docs/linden/linden-workbench.zip").read_bytes():
                    raise ValueError("Offline Statistics workbench differs from its deposit.")
                if name.endswith("fenwick-workbench.zip") and archive.read(name) != (ROOT / "docs/fenwick/fenwick-workbench.zip").read_bytes():
                    raise ValueError("Offline QA workbench differs from its deposit.")
                if name.endswith("meridian-workbench.zip") and archive.read(name) != (ROOT / "docs/meridian/meridian-workbench.zip").read_bytes():
                    raise ValueError("Offline mathematics workbench differs from its deposit.")
                if name.endswith("alder-span-workbench.zip") and archive.read(name) != (ROOT / "docs/alder-span/alder-span-workbench.zip").read_bytes():
                    raise ValueError("Offline engineering workbench differs from its deposit.")
                if name.endswith("-reviewer.zip"):
                    case = name.rsplit("/", 1)[1][:5]
                    if archive.read(name) != (ROOT / "docs/north-quay" / case / "reviewer-packet.zip").read_bytes():
                        raise ValueError(f"The case packet differs from the version served at the desk: {case}")
            guide = overview["entry_guide"]
            if guide["file"] != "Start here.html" or sha256(archive.read(guide["file"])).hexdigest() != guide["sha256"]:
                raise ValueError("The collection entry guide differs.")
            from verify_printed_copy_index import verify_printed_copy_index
            index = overview["printed_copy_index"]
            verify_printed_copy_index(archive, index, expected)
            check_extracted_lookup(archive.read(index["file"]).decode("utf-8"), expected)
            if sorted(archive.namelist()) != sorted([*expected, *extra, guide["file"], index["file"], "Publication records.txt", "SHA256SUMS", "West Hall worked case.html"]):
                raise ValueError("Overview bundle has unexpected contents.")
            case = archive.read("West Hall worked case.html")
            if sha256(case).hexdigest() != overview["worked_case"]["sha256"]:
                raise ValueError("The offline worked case differs from the deposited record.")
            for name, checksum in expected.items():
                if sha256(archive.read(name)).hexdigest() != checksum:
                    raise ValueError(f"Overview copy differs: {name}")


def verify_review_desk():
    """Confirm both public desks serve the deposited application and source packets."""
    source = ROOT / "docs"
    case_root = ROOT / "publications/acr/evaluation/west-hall"
    for name in ("wh-01.txt", "wh-02.txt", "wh-03.txt"):
        if (source / "packets" / name).read_bytes() != (case_root / name).read_bytes():
            raise ValueError(f"Review desk packet differs from the source: {name}")
    for asset in sorted(source.rglob("*")):
        if asset.is_file() and not asset.name.startswith("."):
            name = asset.relative_to(source).as_posix()
            for base in (PORTAL + "/acr-protocol/", PORTAL + "/scarlett/review-desk/"):
                with request(base + name) as response:
                    if response.read() != asset.read_bytes():
                        raise ValueError(f"Public review desk differs at {base}{name}")
    print("Verified both public review desks and the three original practice packets.", flush=True)


def main():
    report = json.loads((ROOT / "publications/verification.json").read_text(encoding="utf-8"))
    records = report["reading_copies"]
    contents = json.loads((ROOT / "publications/document-contents.json").read_text(encoding="utf-8"))
    with request(PORTAL + "/scarlett/publications/document-contents.json") as response:
        if json.load(response) != contents:
            raise ValueError("Published contents inventory differs from the deposited catalogue.")
    directories = {r["path"].removeprefix("/scarlett/").rsplit("/", 1)[0] + "/" for r in records}
    if set(contents) != directories:
        raise ValueError("Contents inventory and current publication directories differ.")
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

    verify_readers(report, registered, refs, request, PORTAL)
    verify_study(report, request, PORTAL)

    def verify(row):
        path = row["path"]
        if not re.fullmatch(r"/scarlett/publications/(?:scarlett|acr)/(?:[a-z-]+/)*[a-z-]+\.pdf", path):
            raise ValueError(f"Unexpected publication path {path!r}")
        relative = path.removeprefix("/scarlett/")
        repo = "acr-protocol" if relative.startswith("publications/acr/") else "scarlett"
        raw = f"https://raw.githubusercontent.com/KirtusJ/{repo}/{refs[repo]}/{relative}"
        directory = relative.rsplit("/", 1)[0] + "/"
        repository_hash = remote_digest(raw)
        portal_hash = remote_digest(PORTAL + path, inspect_tags=True, contents=contents[directory])
        if repository_hash != row["sha256"] or portal_hash != row["sha256"]:
            raise ValueError(f"Repository or portal bytes differ for {path}")
        return path

    with ThreadPoolExecutor(max_workers=4) as pool:
        for path in pool.map(verify, records):
            print(f"Verified {path}", flush=True)
    print(f"Verified {len(records)} PDFs against the public register and both repository snapshots. Poppler read each published tag tree.")

    subprocess.run(["python3", str(ROOT / "tools/build_review_sheets.py"), "--check"], check=True)
    from verify_alder_span import verify as verify_alder_span
    verify_alder_span(ROOT / "docs/alder-span")
    from verify_meridian import verify as verify_meridian
    verify_meridian(ROOT / "docs/meridian")
    subprocess.run(["python3", "-B", str(ROOT / "docs/meridian/test_matching.py")], check=True)
    subprocess.run(["python3", "-B", str(ROOT / "docs/fenwick/test_fenwick.py")], check=True)
    from verify_fenwick_delivery import verify
    verify(ROOT / "docs/fenwick")
    from verify_linden_delivery import verify as verify_linden
    verify_linden(ROOT / "docs/linden")
    subprocess.run(["python3", "-B", str(ROOT / "docs/linden/test_linden.py")], check=True)
    subprocess.run(["node", str(ROOT / "docs/relay/check-delivery.cjs")], check=True)
    verify_overview_pack(report)
    verify_north_quay(ROOT / "docs/north-quay")
    verify_review_desk()
    verify_printed_references(register)
    verify_collections(report)
    checks = report["current_release_checks"]
    case_dir = "/scarlett/publications/acr/evidence/"
    exercise_dir = "/scarlett/publications/acr/evaluation/west-hall/"
    verify_case_material(checks["west_hall_exhibits"]["downloads"],
                         {case_dir + name for name in ("pm-2-placements.csv", "ir-7-checks.csv")})
    verify_case_material(checks["west_hall_exercise"]["downloads"],
                         {exercise_dir + name for name in ("index.html", "worksheet.html", "wh-01.txt", "wh-02.txt", "wh-03.txt", "wh-03-worked-assessment.json")})


if __name__ == "__main__":
    main()
