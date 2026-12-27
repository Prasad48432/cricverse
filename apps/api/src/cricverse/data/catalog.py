import json
from hashlib import sha256
from pathlib import Path
from tempfile import NamedTemporaryFile

from .normalize import normalize
from .profiles import STAT_VERSION, build_profiles
from .source import ATTRIBUTION, SOURCE_ROOT, SOURCES, read_matches
from .source import sha256 as archive_sha256


def encode(value: dict) -> bytes:
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"), allow_nan=False).encode()


def build_catalog(archive: Path, format_name: str, expected_hash: str | None = None, source_url: str | None = None) -> dict:
    digest = archive_sha256(archive)
    if expected_hash is not None and digest != expected_hash.lower():
        raise ValueError(f"Archive SHA-256 mismatch: got {digest}")
    observations = normalize(read_matches(archive, format_name), format_name)
    payload = {
        "stat_version": STAT_VERSION,
        "format": format_name,
        "source": {
            **ATTRIBUTION,
            "upstream_archive_url": SOURCE_ROOT + SOURCES[format_name],
            "archive_url": source_url or SOURCE_ROOT + SOURCES[format_name],
            "archive_sha256": digest,
        },
        **build_profiles(*observations, format_name=format_name),
    }
    return {"version": sha256(encode(payload)).hexdigest(), **payload}


def write_catalog(path: Path, catalog: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = None
    try:
        with NamedTemporaryFile(dir=path.parent, delete=False) as pending:
            temporary = Path(pending.name)
            pending.write(encode(catalog))
            pending.write(b"\n")
        temporary.replace(path)
    finally:
        if temporary is not None:
            temporary.unlink(missing_ok=True)


def load_catalog(path: Path) -> dict:
    with path.open(encoding="utf-8") as file:
        catalog = json.load(file)
    version = catalog.pop("version")
    if version != sha256(encode(catalog)).hexdigest():
        raise ValueError("Catalog content does not match its version hash")
    return {"version": version, **catalog}
