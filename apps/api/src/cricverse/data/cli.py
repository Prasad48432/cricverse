import argparse
import os
from pathlib import Path
from urllib.error import URLError
from zipfile import BadZipFile

from .catalog import build_catalog, load_catalog, write_catalog
from .publish import publish
from .source import SOURCES, acquire


def main() -> None:
    parser = argparse.ArgumentParser(description="Build and publish historical cricket profiles.")
    commands = parser.add_subparsers(dest="command", required=True)
    build = commands.add_parser("build", help="Build one catalog from a Cricsheet match archive.")
    build.add_argument("--format", choices=SOURCES, default="ipl")
    build.add_argument("--cache", type=Path, default=Path("data/cache"))
    build.add_argument("--archive", type=Path)
    build.add_argument("--archive-url", help="Provenance URL for a supplied local archive.")
    build.add_argument("--sha256", help="Expected source archive SHA-256.")
    build.add_argument("--refresh", action="store_true")
    build.add_argument("--out", type=Path, required=True)
    upload = commands.add_parser("publish", help="Publish a verified catalog into PostgreSQL.")
    upload.add_argument("--catalog", type=Path, required=True)
    args = parser.parse_args()
    try:
        if args.command == "build":
            if args.archive is None and args.archive_url:
                parser.error("--archive-url requires --archive")
            archive = args.archive or acquire(args.format, args.cache, args.refresh)
            catalog = build_catalog(archive, args.format, args.sha256, args.archive_url)
            write_catalog(args.out, catalog)
            print(f"{catalog['version']}  {args.out}")
            print(f"{sum(row['matches'] for row in catalog['coverage'])} matches, "
                  f"{len(catalog['profiles'])} profiles, {len(catalog['primes'])} primes, "
                  f"{len(catalog['pools'])} pools")
        else:
            database_url = os.getenv("DATABASE_URL")
            if not database_url:
                parser.error("Set DATABASE_URL before publishing")
            catalog = load_catalog(args.catalog)
            print("Published" if publish(catalog, database_url) else "Already published", catalog["version"])
    except (OSError, ValueError, BadZipFile, URLError) as exc:
        parser.exit(1, f"{exc}\n")


if __name__ == "__main__":
    main()
