"""Decides whether freshly built data may replace the published data.

usage: validate.py WORK_DIR NEW_DIR PUBLISHED_DIR
"""
import datetime
import json
import pathlib
import sys

from matched import report

# share of services, in percent, that must follow a real track, road or lake route
MATCHED = {"train": 99, "tram": 99, "bus": 97, "boat": 99, "funicular": 99}
# no count may shrink by more than this from one publication to the next
SHRINK = 0.85


def problems(new, old, quality, today, sizes):
    found = []
    start = datetime.date.fromisoformat(new["start"])
    end = start + datetime.timedelta(days=new["days"] - 1)
    if new["days"] < 300:
        found.append(f"only {new['days']} days in the timetable")
    if end < today:
        found.append(f"the timetable ended on {end}")
    for mode, least in MATCHED.items():
        if quality[mode]["matched"] < least:
            found.append(f"{mode}: only {quality[mode]['matched']} % of services follow a real route, expected {least} %")
        if quality[mode]["detour"] > 1:
            found.append(f"{mode}: {quality[mode]['detour']} % of services take a detour")
    if not new["packs"]["main"]["exactSeconds"]:
        found.append("no planned seconds from SBB's formation data")
    for pack, values in new["packs"].items():
        for key in ("services", "patterns", "stations", "paths"):
            before = old["packs"][pack][key] if old else 0
            if values[key] < before * SHRINK:
                found.append(f"{pack}: {key} fell from {before} to {values[key]}")
    for name, size in sizes.items():
        if not 20_000 < size < 25_000_000:
            found.append(f"{name} has an unusual size of {size} bytes")
    return found


if __name__ == "__main__":
    work, fresh, published = sys.argv[1], pathlib.Path(sys.argv[2]), pathlib.Path(sys.argv[3])
    new = json.loads((fresh / "info.json").read_text())
    old = json.loads((published / "info.json").read_text()) if (published / "info.json").exists() else None
    quality = report(work)
    sizes = {n: (fresh / n).stat().st_size for n in ("main.sns", "bus.sns", "lines.sns", "relief.sns", "tracks.bin", "tracks.json", "border.json")}
    found = problems(new, old, quality, datetime.date.today(), sizes)
    for f in found:
        print("REJECTED:", f)
    if found:
        sys.exit(1)
    (fresh / "info.json").write_text(json.dumps(new | {"quality": quality}, indent=1) + "\n")
    print("validated: timetable version", new["version"])
