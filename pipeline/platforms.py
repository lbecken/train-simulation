"""Finds the exact place where trains stand: the middle of the platform edge, or of the sectors named.

usage: platforms.py WORK_DIR EDGES_CSV SECTORS_CSV STATION_CODES_CSV

Reads WORK_DIR/stops.tsv and writes WORK_DIR/places.tsv with one line per stop: "lon lat" for every
track the stop may mean (two for "41/42"). Where data.sbb.ch does not know the platform the line is "?" if
the timetable's own position can be trusted, because it differs from platform to platform, else empty.
"""
import collections
import csv
import re
import sys

import numpy as np
from pyproj import Transformer


def rows(path):
    with open(path, encoding="utf-8-sig") as f:
        yield from csv.DictReader(f, delimiter=";")


def track_of(platform):
    """"13D-F" -> (["13"], "DEF"); "41/42" -> (["41", "42"], "")"""
    m = re.fullmatch(r"(\d+(?:/\d+)*)([A-Z](?:-?[A-Z])*)?", platform)
    if not m:
        return [], ""
    letters = m[2] or ""
    if span := re.fullmatch(r"([A-Z])-([A-Z])", letters):
        letters = "".join(chr(c) for c in range(ord(span[1]), ord(span[2]) + 1))
    return m[1].split("/"), letters.replace("-", "")


def middle(edges, near=None):
    """The point halfway along the longest edge of a track, or the edge point closest to a position."""
    if near is not None:
        p = np.concatenate(list(edges.values()))
        d = np.hypot(*(p - near).T)
        return p[d.argmin()] if d.min() < 40 else None
    p = max(edges.values(), key=lambda q: np.hypot(*(q.max(0) - q.min(0))))
    axis = np.linalg.svd(p - p.mean(0), full_matrices=False)[2][0]
    s = (p - p.mean(0)) @ axis
    return p[np.abs(s - (s.min() + s.max()) / 2).argmin()]


def main(work, edges_csv, sectors_csv, codes_csv):
    swiss, back = Transformer.from_crs(4326, 2056, always_xy=True), Transformer.from_crs(2056, 4326, always_xy=True)
    number = {r["abbreviation"]: r["number"] for r in rows(codes_csv)}
    edges = collections.defaultdict(lambda: collections.defaultdict(list))
    for r in rows(edges_csv):
        if r["bps_abk"] in number and r["e"] and r["n"]:
            edges[number[r["bps_abk"]], r["kundengleisnr"]][r["haltekante_fid"]].append((float(r["e"]), float(r["n"])))
    edges = {k: {f: np.array(p) for f, p in v.items()} for k, v in edges.items()}
    signs = collections.defaultdict(list)
    for r in rows(sectors_csv):
        if r["geopos"]:
            lat, lon = (float(x) for x in r["geopos"].split(","))
            for letter in {r["sektor_vorderseite"], r["sektor_ruckseiter"]}:
                signs[r["bpuic"], r["kundengleisnummer"].split(".")[0], letter].append(swiss.transform(lon, lat))
    found = collections.Counter()
    with open(f"{work}/stops.tsv") as f:
        stops = [(line.rstrip("\n").split("\t") + ["", ""])[:4] for line in f]
    station = collections.defaultdict(dict)
    for lon, lat, uic, platform in stops:
        if uic and (tracks := track_of(platform)[0]):
            station[uic][tracks[0]] = (float(lon) * 76200, float(lat) * 111300)
    with open(f"{work}/places.tsv", "w") as out:
        for _, _, uic, platform in stops:
            places = []
            tracks, letters = track_of(platform)
            for track in tracks:
                edge = edges.get((uic, track))
                if not edge:
                    continue
                at = [np.mean(signs[uic, track, c], axis=0) for c in letters if signs.get((uic, track, c))]
                point = middle(edge, np.mean(at, axis=0)) if at else None
                found["sector" if point is not None else "platform"] += 1
                places.append(back.transform(*(point if point is not None else middle(edge))))
            others = [p for t, p in station[uic].items() if t != tracks[0]] if tracks else []
            if not places and others and min(np.hypot(*np.subtract(station[uic][tracks[0]], p)) for p in others) > 2.5:
                found["timetable"] += 1
                out.write("?\n")
                continue
            out.write("\t".join(f"{lon:.7f} {lat:.7f}" for lon, lat in places) + "\n")
    print("stopping places", dict(found))


if __name__ == "__main__":
    main(*sys.argv[1:5])
