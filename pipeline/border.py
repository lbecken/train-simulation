"""Outline of Switzerland and Liechtenstein, used to let the neighbouring countries step back on the map.

usage: border.py BORDER.osm.pbf OUT.json    (osmium getid -r ch.osm.pbf r51701 r1155955 -o BORDER.osm.pbf)
"""
import json
import sys

import numpy as np
import osmium


def simplify(p, tolerance):
    """Douglas-Peucker in metres."""
    xy = p * [111320 * np.cos(np.radians(46.8)), 111320]
    keep, stack = np.zeros(len(p), bool), [(0, len(p) - 1)]
    keep[[0, -1]] = True
    while stack:
        a, b = stack.pop()
        if b - a < 2:
            continue
        d, q = xy[b] - xy[a], xy[a + 1:b] - xy[a]
        n = np.hypot(*d)
        off = np.abs(d[0] * q[:, 1] - d[1] * q[:, 0]) / n if n > 1 else np.hypot(q[:, 0], q[:, 1])
        i = int(off.argmax())
        if off[i] > tolerance:
            keep[a + 1 + i] = True
            stack += [(a, a + 1 + i), (a + 1 + i, b)]
    return p[keep]


def main(source, out):
    nodes, ways, uses = {}, {}, {}
    for o in osmium.FileProcessor(source):
        if o.is_node():
            nodes[o.id] = (o.location.lon, o.location.lat)
        elif o.is_way():
            ways[o.id] = [n.ref for n in o.nodes]
        elif o.is_relation() and o.id in (51701, 1155955):
            for m in o.members:
                if m.type == "w" and m.role in ("outer", ""):
                    uses[m.ref] = uses.get(m.ref, 0) + 1
    # a border used by both countries lies between them and is left out
    parts, rings = [ways[w] for w, n in uses.items() if n == 1 and w in ways], []
    while parts:
        ring = parts.pop()
        while ring[0] != ring[-1]:
            i = next((i for i, p in enumerate(parts) if ring[-1] in (p[0], p[-1])), None)
            if i is None:
                break
            p = parts.pop(i)
            ring = ring + (p if p[0] == ring[-1] else p[::-1])[1:]
        rings.append(ring)
    ring = max(rings, key=len)
    if ring[0] != ring[-1]:
        sys.exit("the border is not closed")
    p = np.array([nodes[n] for n in ring])
    half = len(p) // 2
    p = np.vstack([simplify(p[:half + 1], 60), simplify(p[half:], 60)[1:]])
    json.dump([[round(x, 4), round(y, 4)] for x, y in p.tolist()], open(out, "w"), separators=(",", ":"))
    print("border", len(ring), "->", len(p), "points")


main(*sys.argv[1:3])
