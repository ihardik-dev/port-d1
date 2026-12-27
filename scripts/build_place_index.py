"""Build the finder index from a Delhi NCR OpenStreetMap Overpass export.

Query:
[out:json][timeout:45];
nwr["name"][~"^(amenity|shop|tourism|leisure|historic|place)$"~"."](28.25,76.7,28.95,77.65);
out center;

Usage: python scripts/build_place_index.py path/to/overpass.json
"""
import argparse
import json
from pathlib import Path


def build_index(export):
    places = set()
    for element in export["elements"]:
        tags = element["tags"]
        name = tags.get("name:en", tags["name"]).strip()
        if not name:
            continue
        coords = element.get("center", element)
        aliases = {tags["name"], tags.get("alt_name"), tags.get("name:hi")}
        wikipedia = tags.get("wikipedia", "")
        if wikipedia.startswith("en:"):
            aliases.add(wikipedia[3:])
        alias = ";".join(sorted(value for value in aliases if value and value != name))
        area = tags.get("addr:suburb") or tags.get("addr:city") or tags.get("addr:place") or ""
        places.add((name, round(coords["lat"], 5), round(coords["lon"], 5), area, alias))
    return sorted(places)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("export", type=Path)
    source = json.loads(parser.parse_args().export.read_text(encoding="utf-8"))
    if source.get("remark") or not source["elements"]:
        parser.error("The Overpass export is incomplete or empty.")
    output = Path(__file__).resolve().parents[1] / "frontend/public/delhi-ncr-places.json"
    output.write_text(
        json.dumps(build_index(source), ensure_ascii=False, separators=(",", ":")) + "\n",
        encoding="utf-8",
    )
