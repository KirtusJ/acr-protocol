"""Validate the metadata readers encounter when locating a printed overview."""
from html.parser import HTMLParser
from xml.etree import ElementTree


class RecordHead(HTMLParser):
    def __init__(self):
        super().__init__()
        self.in_title = False
        self.title = []
        self.canonical = []
        self.descriptions = []
        self.current_links = []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "title":
            self.in_title = True
        elif tag == "link" and "canonical" in attrs.get("rel", "").split():
            self.canonical.append(attrs.get("href"))
        elif tag == "meta" and attrs.get("name") == "description":
            self.descriptions.append(attrs.get("content", ""))
        elif tag == "a" and attrs.get("id") == "current-reading-copy":
            self.current_links.append(attrs.get("href"))

    def handle_endtag(self, tag):
        if tag == "title":
            self.in_title = False

    def handle_data(self, data):
        if self.in_title:
            self.title.append(data)


def current_codes(entries, registered):
    result = {}
    for code, entry in entries.items():
        if registered[entry["sha256"]]["current"]:
            key = (entry["title"], entry["treatment"])
            if key in result:
                raise ValueError(f"Two current copies for {key}")
            result[key] = code
    return result


def check_record(code, entry, current_code, origin, markup):
    page = RecordHead()
    page.feed(markup)
    state = "Current" if code == current_code else "Archived"
    address = f"{origin}/scarlett/p/{code}/"
    identity = (code, state, entry["title"], entry["treatment"])
    if not all(word in "".join(page.title) for word in identity) or page.canonical != [address]:
        raise ValueError(f"Printed record {code} lacks an identifying title or stable canonical address")
    if len(page.descriptions) != 1 or not all(word in page.descriptions[0] for word in (code, state)):
        raise ValueError(f"Printed record {code} lacks a copy-specific description")
    expected = [] if code == current_code else [f"/scarlett/p/{current_code}/"]
    if page.current_links != expected:
        raise ValueError(f"Printed record {code} has an incorrect current-copy destination")


def check_sitemap(xml, origin, codes):
    tree = ElementTree.fromstring(xml)
    urls = [item.text for item in tree.findall("{*}url/{*}loc")]
    base = origin + "/scarlett/"
    required = {base + path for path in ("p/", "publications/scarlett/brand/", "publications/acr/", "scarlett/publications/")}
    printed = {base + "p/" + code + "/" for code in codes}
    if (len(urls) != len(set(urls)) or base + "publications/" in urls or not required.issubset(urls)
            or {u for u in urls if u.startswith(base + "p/") and u != base + "p/"} != printed):
        raise ValueError("Sitemap does not identify the current printed records and canonical publication pages")
