"""Packs what the 3D view needs beyond the timetable: tracks and platforms with heights, and the height of every route.

usage: scenery.py WORK_DIR OUT_DIR

  OUT_DIR/tracks.bin    tracks and platforms, one gzip block per tile of 0.05 x 0.04 degrees
  OUT_DIR/tracks.json   where each tile starts, so the app can fetch only what is near
  OUT_DIR/relief.sns    height profile of every path in main.sns

A block holds little-endian arrays: lines, points, platforms, corners (4 int32); then per line its points and
kind | service << 3 | wire << 4 | used << 5 (int32 each) and gauge in mm (int32); per point x, y in 1e-7 degrees
from the south-west corner and z in cm, -1 where unknown (int32, differences), structure (uint8); per platform
its number of corners (int32); per corner x, y, z like the points.
"""
import collections
import gzip
import json
import math
import sys

import numpy as np

import pack

KX, KY = math.cos(math.radians(46.8)) * 111320, 111320
WIDE, HIGH = 0.05, 0.04
POINT = np.dtype([("x", "<f8"), ("y", "<f8"), ("z", "<f4"), ("kind", "<i4")])


def split(p, tile):
    """Cuts a line where it changes tile, halfway between two points, so that curves stay smooth across the cut."""
    cut = np.flatnonzero(np.any(tile[1:] != tile[:-1], axis=1)) + 1
    half = p[cut - 1].copy()
    for name in ("x", "y", "z"):
        half[name] = (p[name][cut - 1] + p[name][cut]) / 2
    for i, (a, b) in enumerate(zip([0, *cut], [*cut, len(p)])):
        yield tuple(tile[a]), np.concatenate([half[i - 1:i] if i else p[:0], p[a:b], half[i:i + 1]])


def tile_of(lon, lat):
    return np.column_stack([np.floor(lon / WIDE), np.floor(lat / HIGH)]).astype(int)


def shuffled(a):
    return np.frombuffer(np.asarray(a, "<i4").tobytes(), np.uint8).reshape(-1, 4).T.tobytes()


def differences(a):
    return shuffled(np.diff(np.asarray(a, np.int64), prepend=0))


def corners(tile, x, y, z):
    east, north = np.round((x / KX - tile[0] * WIDE) * 1e7), np.round((y / KY - tile[1] * HIGH) * 1e7)
    return differences(east) + differences(north) + differences(np.where(np.isnan(z), -1, np.round(np.nan_to_num(z) * 100)))


def tracks(work, out):
    raw, at = open(f"{work}/matched.tracks", "rb").read(), 0
    tiles = collections.defaultdict(lambda: ([], []))
    length = 0
    while at < len(raw):
        n, what, gauge = np.frombuffer(raw, "<u4", 3, at).tolist()
        p = np.frombuffer(raw, POINT, n, at + 12)
        at += 12 + n * POINT.itemsize
        length += np.hypot(np.diff(p["x"]), np.diff(p["y"])).sum()
        flags = what & 7 | (what >> 8 & 1) << 3 | (what >> 16 & 1) << 4 | (what >> 24 & 1) << 5
        for tile, part in split(p, tile_of(p["x"] / KX, p["y"] / KY)):
            if len(part) > 1:
                tiles[tile][0].append((flags, gauge, part))
    raw, at, platforms = open(f"{work}/platforms.bin", "rb").read(), 0, 0
    while at < len(raw):
        n = int(np.frombuffer(raw, "<i4", 1, at)[0])
        p = np.frombuffer(raw, "<f8", 3 * n, at + 4).reshape(-1, 3)
        at += 4 + 24 * n
        tiles[tuple(tile_of(p[:1, 0] / KX, p[:1, 1] / KY)[0])][1].append(p)
        platforms += 1
    index, offset, points = {}, 0, 0
    with open(f"{out}/tracks.bin", "wb") as f:
        for tile, (lines, areas) in sorted(tiles.items()):
            p = np.concatenate([x[2] for x in lines]) if lines else np.zeros(0, POINT)
            q = np.concatenate(areas) if areas else np.zeros((0, 3))
            data = np.array([len(lines), len(p), len(areas), len(q)], "<i4").tobytes()
            data += shuffled([len(x[2]) for x in lines]) + shuffled([x[0] for x in lines]) + shuffled([x[1] for x in lines])
            data += corners(tile, p["x"], p["y"], p["z"]) + p["kind"].astype(np.uint8).tobytes()
            data += shuffled([len(a) for a in areas]) + corners(tile, q[:, 0], q[:, 1], q[:, 2])
            block = gzip.compress(data, 9, mtime=0)
            f.write(block)
            index[f"{tile[0]},{tile[1]}"] = [offset, len(block)]
            offset += len(block)
            points += len(p)
    with open(f"{out}/tracks.json", "w") as f:
        json.dump({"wide": WIDE, "high": HIGH, "tiles": index}, f, separators=(",", ":"))
    print("tracks", {"km": round(length / 1000), "points": points, "platforms": platforms, "tiles": len(index), "bytes": offset}, flush=True)


def relief(work, out):
    """Heights for the paths of main.sns, in the same order: how far along (of 65535), height in cm, structure."""
    raw = np.fromfile(f"{work}/matched.heights", np.int32)
    chosen = np.load(f"{work}/main.paths.npy")  # numbers of the paths, then of the tails, as packed
    start, at = [], 0
    while at < len(raw):
        start.append(at)
        at += 1 + 3 * int(raw[at])
    first, share, height, kind = [0], [], [], []
    for i in chosen:
        a = start[i]
        k = raw[a + 1:a + 1 + 3 * int(raw[a])].reshape(-1, 3)
        share.append(np.round(k[:, 0] / max(1, k[-1, 0] if len(k) else 1) * 65535))
        height.append(np.where(k[:, 1] == np.iinfo(np.int32).min, -1, k[:, 1]))
        kind.append(k[:, 2])
        first.append(first[-1] + len(k))
    size = pack.write(f"{out}/relief.sns", {"paths": len(chosen)}, {
        "first": (np.array(first, np.int32), "delta shuffle"), "share": (np.concatenate(share).astype(np.uint16), "delta shuffle"),
        "height": (np.concatenate(height).astype(np.int32), "delta shuffle"), "kind": (np.concatenate(kind).astype(np.uint8), "")})
    print("relief", {"paths": len(chosen), "points": first[-1], "bytes": size}, flush=True)


if __name__ == "__main__":
    tracks(*sys.argv[1:3])
    relief(*sys.argv[1:3])
