"""Print the text (and optionally tables) of a PDF, page by page, to help transcribe allocation data."""
import sys

import pdfplumber

path = sys.argv[1]
mode = sys.argv[2] if len(sys.argv) > 2 else "text"
pages = sys.argv[3] if len(sys.argv) > 3 else None

with pdfplumber.open(path) as pdf:
    if pages:
        first, _, last = pages.partition("-")
        selected = range(int(first) - 1, int(last or first))
    else:
        selected = range(len(pdf.pages))
    for index in selected:
        page = pdf.pages[index]
        print(f"===== page {index + 1}")
        if mode == "tables":
            for table in page.extract_tables():
                for row in table:
                    print(" | ".join("" if cell is None else " ".join(str(cell).split()) for cell in row))
                print("-----")
        else:
            print(page.extract_text(layout=False))
