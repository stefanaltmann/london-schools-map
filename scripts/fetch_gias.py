"""Download the 'open state-funded schools' extract from Get Information About Schools.

GIAS has no stable direct link: the Downloads page posts a form, the server
collates a zip, and a status page links to it once ready.
"""
import io
import re
import sys
import time
import zipfile
from pathlib import Path

import requests

BASE = "https://get-information-schools.service.gov.uk"
TARGET_TAG = sys.argv[2] if len(sys.argv) > 2 else "all.edubase.data"
OUT_DIR = Path(sys.argv[1] if len(sys.argv) > 1 else "data/raw")


def hidden_inputs(form_html):
    return dict(re.findall(r'<input[^>]*name="([^"]+)"[^>]*type="hidden"[^>]*value="([^"]*)"', form_html)) | dict(
        re.findall(r'<input[^>]*type="hidden"[^>]*name="([^"]+)"[^>]*value="([^"]*)"', form_html)
    )


def main():
    session = requests.Session()
    session.headers["User-Agent"] = "Mozilla/5.0 (school-map data fetch)"
    page = session.get(f"{BASE}/Downloads", timeout=60).text

    form_start = page.find('action="/Downloads/Collate"')
    form_html = page[form_start : page.find("</form>", form_start)]
    fields = hidden_inputs(form_html)

    index = next(
        k.split("[")[1].split("]")[0]
        for k, v in fields.items()
        if k.endswith(".Tag") and v == TARGET_TAG
    )
    payload = dict(fields)
    payload[f"Downloads[{index}].Selected"] = "true"

    response = session.post(f"{BASE}/Downloads/Collate", data=payload, timeout=120)
    status_url = response.url
    print("collate ->", status_url, response.status_code)

    for _ in range(60):
        if 'action="/Downloads/Download/Extract"' in response.text:
            break
        time.sleep(5)
        response = session.get(status_url, timeout=60)
    else:
        sys.exit("GIAS download never became ready; check " + status_url)

    extract_start = response.text.find('action="/Downloads/Download/Extract"')
    extract_form = response.text[extract_start : response.text.find("</form>", extract_start)]
    print("downloading extract")
    blob = session.post(f"{BASE}/Downloads/Download/Extract", data=hidden_inputs(extract_form), timeout=300).content
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    if blob[:2] == b"PK":
        with zipfile.ZipFile(io.BytesIO(blob)) as archive:
            for name in archive.namelist():
                target = OUT_DIR / Path(name).name
                target.write_bytes(archive.read(name))
                print("wrote", target)
    else:
        target = OUT_DIR / "gias_state_funded.csv"
        target.write_bytes(blob)
        print("wrote", target)


if __name__ == "__main__":
    main()
