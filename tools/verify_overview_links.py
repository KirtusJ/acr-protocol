"""Check the page, structure tag and parent-tree association of each overview link."""
from io import BytesIO

from pypdf import PdfReader


def parent_entries(tree):
    numbers = tree.get("/Nums", [])
    if len(numbers) % 2:
        raise ValueError("Unpaired PDF parent-tree entry")
    yield from zip(numbers[::2], numbers[1::2])
    for child in tree.get("/Kids", []):
        yield from parent_entries(child.get_object())


def tagged_links(child, enclosing_link=None, page=None):
    node = child.get_object()
    if isinstance(node, list):
        for item in node:
            yield from tagged_links(item, enclosing_link, page)
    elif isinstance(node, dict):
        if "/Pg" in node:
            page = node.raw_get("/Pg")
        if node.get("/S") == "/Link":
            enclosing_link = node.indirect_reference
        if node.get("/Type") == "/OBJR" and node["/Obj"].get("/Subtype") == "/Link":
            if enclosing_link is None or page is None:
                raise ValueError("A PDF link object lacks its enclosing Link tag or page")
            yield node.raw_get("/Obj"), (enclosing_link, page)
        if "/K" in node:
            yield from tagged_links(node["/K"], enclosing_link, page)


def check_overview_links(reader):
    tree = reader.root_object["/StructTreeRoot"]
    parents = {}
    for key, value in parent_entries(tree["/ParentTree"]):
        if key in parents:
            raise ValueError("Duplicate PDF parent-tree key")
        parents[key] = value

    associations = {}
    for ref, association in tagged_links(tree):
        if ref in associations:
            raise ValueError("Multiple structure references for one PDF link annotation")
        associations[ref] = association

    count = 0
    used_keys = set()
    for number, page in enumerate(reader.pages, 1):
        for ref in page.get("/Annots", []):
            annotation = ref.get_object()
            if annotation.get("/Subtype") != "/Link":
                continue
            if page.get("/Tabs") != "/S":
                raise ValueError(f"Overview page {number} does not use structure tab order")
            key = annotation.get("/StructParent")
            if key is None or key in used_keys or key not in parents:
                raise ValueError(f"Missing or reused structure parent for a link on page {number}")
            if associations.pop(ref, None) != (parents[key], page.indirect_reference):
                raise ValueError(f"PDF link and tagged structure disagree on page {number}")
            used_keys.add(key)
            count += 1
    if associations or not count:
        raise ValueError("The PDF structure contains unmatched link references or no links")
    return count


def verify_overview_links(data):
    return check_overview_links(PdfReader(BytesIO(data), strict=True))
