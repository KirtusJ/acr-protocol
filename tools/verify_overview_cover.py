"""Read the visible overview label from a grayscale rendering of its cover."""
import pypdfium2 as pdfium

def verify_overview_cover(data, acr):
    label = 'Protocol overview' if acr else 'Brand overview'
    with pdfium.PdfDocument(data) as document:
        page = document[0]
        width, height = page.get_size()
        text = page.get_textpage()
        heading = ' '.join(text.get_text_bounded(0, height*.75, width, height).split())
        if label not in heading or (acr and 'ACR Protocol v1.0.0' not in heading):
            raise ValueError(f'The cover heading does not identify the {label}')
        start, length = text.search(label).get_next()
        bitmap = page.render(scale=1, grayscale=True)
        if bitmap.n_channels != 1:
            raise ValueError('Expected a grayscale cover proof')
        pixels = bytes(bitmap.buffer)
        position = bitmap.get_posconv(page)
        for i in range(start, start+length):
            if text.get_text_range(i,1).isspace():
                continue
            left,bottom,right,top = text.get_charbox(i)
            x0,y0 = position.to_bitmap(left,top)
            x1,y1 = position.to_bitmap(right,bottom)
            x0,x1 = max(0,x0-1), min(bitmap.width,x1+1)
            y0,y1 = max(0,y0-1), min(bitmap.height,y1+1)
            if not any(value<128 for y in range(y0,y1) for value in pixels[y*bitmap.stride+x0:y*bitmap.stride+x1]):
                raise ValueError(f'Missing dark print in the cover label {label}')
