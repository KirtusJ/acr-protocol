"""Check the officers' portrait and attribution in the distributed Brand covers."""
from hashlib import sha256
from io import BytesIO

from pypdf import PdfReader


# SHA-256 of the approved portrait pixels in row-major 8-bit RGB.
PORTRAITS = {
    "colour.pdf": (1321, 1191, "62cefdef87e405c897e0d6a7d076219568f4dac7750013f76371c075ccdfc19e"),
    "bas-relief.pdf": (1322, 1190, "930591a85771de5e8bc265e31c4f64be71c48b93fbfdbc662773dcbeb0bb6e32"),
}


def verify_officers(data, filename):
    page = PdfReader(BytesIO(data)).pages[0]
    images = page["/Resources"]["/XObject"]
    painted = [operands[0] for operands, operator in page.get_contents().operations if operator == b"Do"]
    width, height, rgb = PORTRAITS[filename]
    for name in painted:
        image = images[name].get_object()
        if image.get("/Subtype") != "/Image":
            continue
        if (image.get("/Width"), image.get("/Height")) == (width, height) and sha256(image.get_data()).hexdigest() == rgb:
            break
    else:
        raise ValueError("The Brand cover does not paint the approved joint portrait in " + filename)
    text = " ".join(page.extract_text().split())
    if "Scarlett, President, and Rodrick, Vice President" not in text:
        raise ValueError("The officers' cover attribution is missing from " + filename)
