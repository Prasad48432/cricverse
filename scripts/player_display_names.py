"""Use longer observed names for the same Cricsheet ID, or a supplied Register CSV."""

import argparse
import csv
import json
import re
from collections import Counter, defaultdict
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen


def wikidata_names(register: Path, observed_ids, limit: int) -> dict[str, str]:
    import polars as pl

    people = pl.read_parquet(register, columns=["identifier", "key_cricinfo"])
    keys = {row["identifier"]: str(int(row["key_cricinfo"])) for row in people.iter_rows(named=True)
            if row["identifier"] in observed_ids and row["key_cricinfo"] is not None}
    external_ids = list(dict.fromkeys(keys[ident] for ident, _ in observed_ids.most_common() if ident in keys))[:limit]
    values = " ".join(json.dumps(key) for key in external_ids)
    query = ("SELECT ?id ?name WHERE { VALUES ?id { " + values + " } "
             "?person wdt:P2697 ?id; rdfs:label ?name. FILTER(LANG(?name) = 'en') }")
    request = Request("https://query.wikidata.org/sparql?" + urlencode({"query": query, "format": "json"}),
                      headers={"User-Agent": "CRICVERSE-display-name-import/1.0 (Cricsheet ID crosswalk)"})
    with urlopen(request, timeout=32) as response:
        data = json.load(response)
    matched = defaultdict(set)
    for row in data["results"]["bindings"]:
        matched[row["id"]["value"]].add(row["name"]["value"])
    labels = {key: row.pop() for key, row in matched.items() if len(row) == 1}
    return {ident: labels[key] for ident, key in keys.items() if key in labels}


def build(catalog_dir: Path, register: Path | None, crosswalk: Path | None, limit: int) -> dict[str, str]:
    names = defaultdict(set)
    appearances = Counter()
    for path in (catalog_dir / (format_name + ".json") for format_name in ("ipl", "odi", "test", "t20i")):
        if not path.is_file():
            continue
        catalog = json.loads(path.read_text(encoding="utf-8"))
        for profile in catalog.get("profiles", []):
            names[profile["player_id"]].add(profile["name"])
            appearances[profile["player_id"]] += profile["matches"]
    if register:
        with register.open(encoding="utf-8-sig", newline="") as file:
            for person in csv.DictReader(file):
                if person["identifier"] in names:
                    names[person["identifier"]].add(person["name"])
    resolved = wikidata_names(crosswalk, appearances, limit) if crosswalk else {}
    for ident, observed in names.items():
        expanded = {name for name in observed if re.match(r"[^\W\d_]{3,}\s+\S", name) and not name.split()[0].isupper()}
        if len(expanded) == 1 and len(observed) > 1:
            resolved.setdefault(ident, expanded.pop())
    return resolved


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--catalog-dir", type=Path, default=Path("data"))
    parser.add_argument("--register", type=Path)
    parser.add_argument("--crosswalk", type=Path, help="Register Parquet with identifier and key_cricinfo")
    parser.add_argument("--limit", type=int, default=120, help="Maximum CricketInfo IDs to query in one request")
    parser.add_argument("--out", type=Path, default=Path("apps/mobile/assets/player-names.json"))
    args = parser.parse_args()
    result = build(args.catalog_dir, args.register, args.crosswalk, args.limit)
    args.out.write_text(json.dumps(result, sort_keys=True, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"{len(result)} verified display names")
