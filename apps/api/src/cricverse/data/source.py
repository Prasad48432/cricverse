import hashlib
import json
from pathlib import Path
from tempfile import NamedTemporaryFile
from urllib.request import Request, urlopen
from zipfile import ZipFile, is_zipfile

SOURCES = {
    "ipl": "ipl_json.zip",
    "test": "tests_json.zip",
    "odi": "odis_json.zip",
    "t20i": "t20s_json.zip",
}
SOURCE_ROOT = "https://cricsheet.org/downloads/"
ATTRIBUTION = {
    "name": "Cricsheet",
    "url": "https://cricsheet.org/",
    "license": "ODC-BY-1.0",
    "license_url": "https://opendatacommons.org/licenses/by/1-0/",
}
EXPECTED_TYPES = {"ipl": {"T20"}, "t20i": {"IT20", "T20"}, "odi": {"ODI"}, "test": {"Test"}}


def sha256(path: Path) -> str:
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def acquire(format_name: str, cache: Path, refresh: bool = False) -> Path:
    from shutil import copyfileobj

    cache.mkdir(parents=True, exist_ok=True)
    name = SOURCES[format_name]
    path = cache / name
    if not refresh and path.exists() and is_zipfile(path):
        return path
    temporary = None
    try:
        with NamedTemporaryFile(dir=cache, delete=False) as pending:
            temporary = Path(pending.name)
            request = Request(SOURCE_ROOT + name, headers={"User-Agent": "CRICVERSE data pipeline"})
            with urlopen(request, timeout=60) as response:
                copyfileobj(response, pending)
        if not is_zipfile(temporary):
            raise ValueError(f"{SOURCE_ROOT}{name} returned a non-ZIP response. Supply a verified --archive.")
        temporary.replace(path)
        return path
    finally:
        if temporary is not None:
            temporary.unlink(missing_ok=True)


def read_matches(path: Path, format_name: str):
    seen = set()
    with ZipFile(path) as source:
        for member in sorted(source.namelist()):
            if not member.endswith(".json"):
                continue
            match_id = Path(member).stem
            if not match_id.isdecimal() or match_id in seen:
                raise ValueError(f"Invalid or duplicate Cricsheet match ID: {member}")
            seen.add(match_id)
            match = json.loads(source.read(member))
            info = match["info"]
            if match["meta"]["data_version"].split(".")[0] != "1":
                raise ValueError(f"Unsupported Cricsheet data version in match {match_id}")
            if info["match_type"] not in EXPECTED_TYPES[format_name]:
                raise ValueError(f"Match {match_id} does not belong to {format_name}")
            event = info.get("event", {}).get("name", "")
            if format_name == "ipl" and event != "Indian Premier League":
                raise ValueError(f"Match {match_id} does not belong to the IPL")
            if format_name == "t20i" and info.get("team_type") != "international":
                raise ValueError(f"Match {match_id} does not belong to T20I")
            yield match_id, match
    if not seen:
        raise ValueError("The archive has no Cricsheet match JSON")
