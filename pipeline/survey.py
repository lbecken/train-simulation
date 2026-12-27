"""Surveyed heights of tracks and the outlines of platforms, from the swisstopo landscape model swissTLM3D.

usage: survey.py SOURCE_DIR WORK_DIR

Reads only the parts it needs from the 3.6 GB archive on the server and writes
  WORK_DIR/survey.bin      track segments: x0 y0 z0 x1 y1 z1 (float64), structure (int32), kind of railway (int32)
  WORK_DIR/platforms.bin   platform outlines: number of points (int32), then x y z (float64) per point
with x and y as degrees times KX and KY, the plane the matcher works in, and z in metres above sea level.
"""
import io
import math
import pathlib
import struct
import sys
import time
import urllib.request
import zipfile

import numpy as np
from pyproj import Transformer

RELEASE = "2026-02"
ARCHIVE = f"https://data.geo.admin.ch/ch.swisstopo.swisstlm3d/swisstlm3d_{RELEASE}/swisstlm3d_{RELEASE}_2056_5728.shp.zip"
WANTED = ("TLM_EISENBAHN", "TLM_VERKEHRSBAUTE_PLY")
KX, KY = math.cos(math.radians(46.8)) * 111320, 111320
GROUND, BRIDGE, TUNNEL, GALLERY = range(4)
STRUCTURE = {"Bruecke": BRIDGE, "Gedeckte Bruecke": BRIDGE, "Tunnel": TUNNEL, "Galerie": GALLERY}
RAILWAY = {"Bahn": 0, "Tram": 1, "Metro": 2}
FUNICULAR, RACK = 3, 4


class Remote(io.RawIOBase):
    """A file on a web server, read in blocks."""

    def __init__(self, url, block=8 << 20):
        self.url, self.block, self.at, self.kept = url, block, 0, (-1, b"")
        with urllib.request.urlopen(urllib.request.Request(url, method="HEAD"), timeout=60) as r:
            self.size = int(r.headers["Content-Length"])

    def readable(self):
        return True

    def seekable(self):
        return True

    def tell(self):
        return self.at

    def seek(self, offset, whence=0):
        self.at = offset + (0, self.at, self.size)[whence]
        return self.at

    def readinto(self, buffer):
        if self.at >= self.size:
            return 0
        k = self.at // self.block
        if k != self.kept[0]:
            span = f"bytes={k * self.block}-{min((k + 1) * self.block, self.size) - 1}"
            for attempt in range(5):
                try:
                    with urllib.request.urlopen(urllib.request.Request(self.url, headers={"Range": span}), timeout=60) as r:
                        self.kept = (k, r.read())
                    break
                except OSError:
                    if attempt == 4:
                        raise
                    time.sleep(2 ** attempt)
        start = self.at - k * self.block
        part = self.kept[1][start:start + len(buffer)]
        buffer[:len(part)] = part
        self.at += len(part)
        return len(part)


def fetch(folder):
    missing = [(name, kind) for name in WANTED for kind in ("shp", "dbf") if not (folder / f"{name}.{kind}").exists()]
    if not missing:
        return
    folder.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(io.BufferedReader(Remote(ARCHIVE), 1 << 20)) as archive:
        for name, kind in missing:
            entry = next(i for i in archive.infolist() if i.filename.endswith(f"{name}.{kind}"))
            part = folder / f"{name}.{kind}.part"
            with archive.open(entry) as source, open(part, "wb") as out:
                while data := source.read(1 << 22):
                    out.write(data)
            part.rename(folder / f"{name}.{kind}")


def table(path, wanted):
    """Columns of a dBASE file as lists of text."""
    raw = path.read_bytes()
    count, head, width = struct.unpack("<IHH", raw[4:12])
    columns, at, offset = {}, 32, 1
    while raw[at] != 13:
        name, size = raw[at:at + 11].split(b"\0")[0].decode(), raw[at + 16]
        if name in wanted:
            columns[name] = [raw[head + i * width + offset:head + i * width + offset + size].decode("utf-8", "replace").strip() for i in range(count)]
        offset += size
        at += 32
    return columns


def shapes(path):
    """The parts of every line or polygon with heights, as (n, 3) arrays."""
    raw, at = path.read_bytes(), 100
    while at < len(raw):
        size = 2 * struct.unpack(">I", raw[at + 4:at + 8])[0]
        kind = struct.unpack("<i", raw[at + 8:at + 12])[0]
        parts = []
        if kind in (13, 15):
            n_parts, n = struct.unpack("<2i", raw[at + 44:at + 52])
            starts = [*struct.unpack(f"<{n_parts}i", raw[at + 52:at + 52 + 4 * n_parts]), n]
            p = at + 52 + 4 * n_parts
            xy, z = np.frombuffer(raw, "<f8", 2 * n, p).reshape(-1, 2), np.frombuffer(raw, "<f8", n, p + 16 * n + 16)
            parts = [np.column_stack([xy[a:b], z[a:b]]) for a, b in zip(starts, starts[1:])]
        yield parts
        at += 8 + size


def main(source, work):
    folder = pathlib.Path(source, "tlm")
    fetch(folder)
    to_degrees = Transformer.from_crs(2056, 4326, always_xy=True)

    def plane(points):
        lon, lat = to_degrees.transform(points[:, 0], points[:, 1])
        return np.column_stack([lon * KX, lat * KY, points[:, 2]])

    rails = table(folder / "TLM_EISENBAHN.dbf", ("KUNSTBAUTE", "VERKEHRSMI", "STANDSEILB", "ZAHNRADBAH"))
    lines, structure, railway = [], [], []
    for i, parts in enumerate(shapes(folder / "TLM_EISENBAHN.shp")):
        for part in parts:
            lines.append(part)
            structure.append(STRUCTURE.get(rails["KUNSTBAUTE"][i], GROUND))
            railway.append(FUNICULAR if rails["STANDSEILB"][i] == "Wahr" else RACK if rails["ZAHNRADBAH"][i] == "Wahr" else RAILWAY.get(rails["VERKEHRSMI"][i], 0))
    size = np.array([len(x) for x in lines])
    points = plane(np.concatenate(lines))
    first = np.ones(len(points), bool)
    first[np.cumsum(size) - 1] = False
    a = np.flatnonzero(first)
    out = np.zeros(len(a), [("p", "<f8", 6), ("structure", "<i4"), ("railway", "<i4")])
    out["p"] = np.column_stack([points[a], points[a + 1]])
    out["structure"], out["railway"] = np.repeat(structure, size - 1), np.repeat(railway, size - 1)
    out.tofile(f"{work}/survey.bin")

    kinds = table(folder / "TLM_VERKEHRSBAUTE_PLY.dbf", ("OBJEKTART",))["OBJEKTART"]
    count = 0
    with open(f"{work}/platforms.bin", "wb") as f:
        for kind, parts in zip(kinds, shapes(folder / "TLM_VERKEHRSBAUTE_PLY.shp")):
            if kind == "Perron" and parts:
                outline = plane(parts[0][:-1])
                f.write(np.int32(len(outline)).tobytes() + outline.astype("<f8").tobytes())
                count += 1
    print("surveyed track segments", len(out), "platforms", count)


if __name__ == "__main__":
    main(*sys.argv[1:3])
