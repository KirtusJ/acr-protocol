"""Verify the local overview index against the PDFs supplied in the same collection."""
from hashlib import sha256
from html.parser import HTMLParser
from io import BytesIO
import json
import re

from unicodedata import normalize
from pypdf import PdfReader


class IndexParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.metadata = []
        self.reading_data = False
        self.section = None
        self.links = {}

    def handle_starttag(self, tag, attrs):
        fields = dict(attrs)
        if tag == "script":
            self.reading_data = fields.get("id") == "copy-data"
        if tag == "section":
            self.section = fields.get("id")
            if self.section in self.links:
                raise ValueError("Duplicate copy section")
            self.links[self.section] = []
        if tag == "a" and self.section and "#page=" in fields.get("href", ""):
            self.links[self.section].append(fields["href"])

    def handle_endtag(self, tag):
        if tag == "section":
            self.section = None
        if tag == "script":
            self.reading_data = False

    def handle_data(self, text):
        if self.reading_data:
            self.metadata.append(text)


def normalized(text):
    return re.sub("[^a-z0-9]", "", normalize("NFKC", text).lower())


def verify_printed_copy_index(archive, index, expected):
    data = archive.read(index["file"])
    if sha256(data).hexdigest() != index["sha256"]:
        raise ValueError("The printed overview index differs from the deposit.")
    parser = IndexParser()
    parser.feed(data.decode("utf-8"))
    records = json.loads("".join(parser.metadata))
    if len(records) != len(expected) or {r["file"] for r in records} != set(expected):
        raise ValueError("The index does not cover the expected overview files.")
    if len(parser.links) != len(records):
        raise ValueError("The index does not supply one section per overview.")
    for record in records:
        name, code = record["file"], record["code"]
        content = archive.read(name)
        if not re.fullmatch(r"[0-9]{6}", code):
            raise ValueError(f"Invalid printed code for {name}")
        if len(content) != record["bytes"] or sha256(content).hexdigest() != record["sha256"] or expected[name] != record["sha256"]:
            raise ValueError(f"The file identification differs for {name}")
        pages = PdfReader(BytesIO(content)).pages
        destinations = [f"{name}#page={i}" for i in range(1, len(pages) + 1)]
        headings = record["local_pages"]
        if parser.links.get("copy-" + code) != destinations or len(headings) != len(pages):
            raise ValueError(f"The page destinations differ for {name}")
        for number, (page, heading) in enumerate(zip(pages, headings), 1):
            text = page.extract_text()
            if f"kirtusj.github.io/scarlett/p/{code}/" not in "".join(text.split()):
                raise ValueError(f"The printed code differs on page {number} of {name}")
            if number > 2 and normalized(heading) not in normalized(text):
                raise ValueError(f"The section heading differs on page {number} of {name}")
