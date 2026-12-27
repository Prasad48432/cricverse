"""Reproduce the limited Cricsheet mirror snapshots used for local drafting."""

import argparse
import json
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import urlopen
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

REPOSITORY = "jeyasuryaur/cricket-data-by-cricsheet"
REVISION = "1b3853e3373ea1f2fc9b6d9791475eac38fafdd1"
HOST = "https://huggingface.co"
FOLDERS = {"test": "tests_json", "odi": "odis_json", "t20i": "t20s_json"}


def fetch(url):
    for attempt in range(5):
        try:
            with urlopen(url, timeout=30) as response:
                return response.read(), response.headers.get("Link", "")
        except (URLError, TimeoutError) as exc:
            if attempt == 4 or isinstance(exc, HTTPError) and exc.code in (403, 404):
                raise
            time.sleep(2 ** attempt)


def build(format_name, limit, destination):
    folder = FOLDERS[format_name]
    root = f"{HOST}/datasets/{REPOSITORY}/resolve/{REVISION}"
    url = f"{HOST}/api/datasets/{REPOSITORY}/tree/{REVISION}/{folder}?limit=1000"
    paths = []
    while url:
        body, links = fetch(url)
        paths.extend(row["path"] for row in json.loads(body) if row["path"].endswith(".json"))
        url = next((part.split(">")[0].strip()[1:] for part in links.split(",") if 'rel="next"' in part), "")
    paths.sort(key=lambda path: int(Path(path).stem))
    count = min(limit, len(paths))
    if not count:
        raise ValueError(f"No match JSON files in {folder}")
    selected = [paths[i * len(paths) // count] for i in range(count)]
    destination.mkdir(parents=True, exist_ok=True)
    target = destination / (format_name + "-mirror.zip")
    temporary = target.with_suffix(".tmp")
    print(f"{format_name}: fetching {count} of {len(paths)} published match files", flush=True)
    try:
        notice = fetch(f"{root}/{folder}/README.txt")[0]
        notice_name = "README.txt"
    except HTTPError as exc:
        if exc.code != 404:
            raise
        notice = fetch(f"{root}/README.md")[0]
        notice_name = "README.md"
    with ThreadPoolExecutor(max_workers=8) as pool, ZipFile(temporary, "w") as archive:
        def file(path):
            return fetch(f"{root}/{path}")[0]
        for path, data in zip(selected, pool.map(file, selected), strict=True):
            archive.writestr(ZipInfo(Path(path).name), data, compress_type=ZIP_DEFLATED, compresslevel=6)
        archive.writestr(ZipInfo(notice_name), notice, compress_type=ZIP_DEFLATED, compresslevel=6)
    temporary.replace(target)
    print(target, flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("format", choices=FOLDERS)
    parser.add_argument("--limit", type=int, default=160)
    parser.add_argument("--destination", type=Path, default=Path("data/cache"))
    args = parser.parse_args()
    build(args.format, args.limit, args.destination)
