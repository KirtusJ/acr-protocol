"""Check printed contents against the PDF's link annotations and destination pages."""
from contextlib import closing
from io import BytesIO
from threading import Lock
import unicodedata

import pypdfium2 as pdfium
from pypdf import PdfReader

# PDFium calls from the concurrent delivery checker must run serially in this process.
pdfium_lock = Lock()


def compact(text):
    return "".join(unicodedata.normalize("NFKC", text).replace("\u00ad", "").split()).casefold()


def check_pdf_contents(data, entries):
    if not entries:
        raise ValueError("The contents inventory is empty.")
    reader = PdfReader(BytesIO(data), strict=True)
    annotations = [ref.get_object() for ref in reader.pages[1].get("/Annots", [])]
    links = [annotation for annotation in annotations if "/Dest" in annotation
             or annotation.get("/A", {}).get("/S") == "/GoTo"]
    if len(links) != len(entries):
        raise ValueError("Number of internal links on page two differs from the contents inventory.")
    destinations = reader.named_destinations
    with pdfium_lock, pdfium.PdfDocument(data) as pdf, closing(pdf[1]) as contents_page, closing(contents_page.get_textpage()) as text:
        target_text = {}
        for link, entry in zip(links, entries):
            key = link.get("/Dest") or link["/A"]["/D"]
            page = entry["page"]
            if key != "/" + entry["anchor"] or key not in destinations:
                raise ValueError(f"Incorrect link destination for {entry['title']}")
            if reader.get_destination_page_number(destinations[key]) + 1 != page:
                raise ValueError(f"Incorrect destination page for {entry['title']}")
            if "/StructParent" not in link or link.get("/Subtype") != "/Link":
                raise ValueError(f"Missing tagged link for {entry['title']}")
            label = compact(text.get_text_bounded(*map(float, link["/Rect"])))
            title = compact(entry["title"])
            if label not in (str(page) + title, title + str(page), title + "page" + str(page)):
                raise ValueError(f"The title or number printed inside the link differs for {entry['title']}")
            if page not in target_text:
                with closing(pdf[page - 1]) as target, closing(target.get_textpage()) as target_page:
                    target_text[page] = compact(target_page.get_text_bounded())
            if compact(entry.get("page_heading", entry["title"])) not in target_text[page]:
                raise ValueError(f"Destination page {page} does not contain the expected heading for {entry['title']}")
