"""Pack the matched timetable into the compact files the browser loads.

usage: pack.py WORK_DIR OUT_DIR FORMATIONS_CSV STATION_CODES_CSV

File layout: "SNS1", uint32 header length, JSON header, then the arrays, all gzipped as one stream.
Arrays marked "delta" hold differences; "shuffle" groups equal bytes together. Both only help gzip.
"""
import csv
import datetime
import gzip
import json
import pathlib
import sys
import time
from concurrent.futures import ProcessPoolExecutor

import numpy as np

import formations
from matched import load_parts, load_paths, load_tails
from timetable import connect

PACKS = {"main": (0, 1, 3, 4, 5), "bus": (2,)}


FAST = ('IC', 'EC', 'ICE', 'TGV', 'RJX', 'RJ', 'NJ', 'EN', 'IR', 'PE')
RANK = [1, 0.05, 1, 0.1, 0.05, 0.005]  # by mode: train, tram, bus, boat, funicular, cable car

def write(path, meta, arrays):
    header, blobs, offset = {"meta": meta, "arrays": {}}, [], 0
    for name, (values, enc) in arrays.items():
        a = np.asarray(values)
        kind = {"int32": "i4", "uint32": "u4", "uint16": "u2", "uint8": "u1"}[a.dtype.name]
        if "delta" in enc:
            a = np.diff(a.astype(np.int64), prepend=0).astype(a.dtype)
        raw = a.astype(a.dtype.newbyteorder("<")).tobytes()
        if "shuffle" in enc and a.dtype.itemsize > 1:
            raw = np.frombuffer(raw, np.uint8).reshape(-1, a.dtype.itemsize).T.tobytes()
        header["arrays"][name] = {"type": kind, "offset": offset, "count": len(a), "enc": enc}
        blobs.append(raw + b"\0" * (-len(raw) % 4))
        offset += len(blobs[-1])
    head = json.dumps(header, ensure_ascii=False, separators=(",", ":")).encode()
    head += b" " * (-len(head) % 4)
    data = gzip.compress(b"SNS1" + np.uint32(len(head)).tobytes() + head + b"".join(blobs), 9, mtime=0)
    pathlib.Path(path).write_bytes(data)
    return len(data)


class Index(dict):
    def of(self, value):
        return self.setdefault(value, len(self))


def calendar(con):
    first, last = con.sql("select feed_start_date, feed_end_date from feed").fetchall()[0]
    day = lambda s: datetime.date(int(s[:4]), int(s[4:6]), int(s[6:]))
    start, days = day(first), (day(last) - day(first)).days + 1
    bits = {}
    for row in con.sql("select service_id, monday, tuesday, wednesday, thursday, friday, saturday, sunday, start_date, end_date from cal").fetchall():
        a = np.zeros(days, np.uint8)
        lo, hi = max(0, (day(row[8]) - start).days), min(days, (day(row[9]) - start).days + 1)
        for d in range(lo, hi):
            a[d] = row[1 + (start.weekday() + d) % 7] == "1"
        bits[row[0]] = a
    for service, date, kind in con.sql("select service_id, date, exception_type from cal_date").fetchall():
        d = (day(date) - start).days
        if 0 <= d < days:
            bits.setdefault(service, np.zeros(days, np.uint8))[d] = kind == "1"
    return start, days, bits


def lines(work, out):
    """The network itself: every line used by at least one service, with a bit per vehicle type."""
    raw = np.fromfile(f"{work}/matched.lines", dtype=np.int32)
    kind, start, pts, at = [], [0], [], 0
    while at < len(raw):
        n = int(raw[at]) >> 8
        kind.append(int(raw[at]) & 255)
        pts.append(raw[at + 1:at + 1 + 2 * n].reshape(-1, 2))
        start.append(start[-1] + n)
        at += 1 + 2 * n
    pts = np.concatenate(pts)
    size = write(f"{out}/lines.sns", {}, {
        "kind": (np.array(kind, np.uint8), ""), "start": (np.array(start, np.int32), "delta shuffle"),
        "lon": (pts[:, 0].astype(np.int32), "delta shuffle"), "lat": (pts[:, 1].astype(np.int32), "delta shuffle")})
    return {"lines": len(kind), "vertices": len(pts), "bytes": size}


def pack(work, out, formation_csv, codes_csv, pack_name):
    con = connect(work, read_only=True)
    start, days, bits = calendar(con)
    version = con.sql("select feed_version from feed").fetchall()[0][0]
    head, xy, frac = load_paths(work)
    hops = np.fromfile(f"{work}/matched.patterns", dtype=np.int32)
    stops = con.sql("select id, name, lat, lon, platform, uic from stop order by id").fetchall()
    patterns = con.sql("select id, mode, stops from pattern order by id").fetchall()
    hop_start = np.cumsum([0] + [p[2].count(",") for p in patterns])
    formation, seconds = formations.read(formation_csv)
    with open(codes_csv, encoding="utf-8-sig") as f:
        codes = {r["abbreviation"]: r["number"] for r in csv.DictReader(f, delimiter=";")}
    modes = PACKS[pack_name]
    keep = [p for p in patterns if p[1] in modes]
    new_pattern = {p[0]: i for i, p in enumerate(keep)}
    used = np.unique(np.concatenate([np.array(p[2].split(","), int) for p in keep]))
    new_stop = {int(s): i for i, s in enumerate(used)}
    text = Index()
    text.of("")

    # stations: all platforms that share an official number, or a name where there is none
    groups = {}
    for s in used:
        _, name, lat, lon, _, uic = stops[s]
        groups.setdefault(uic or name, []).append((name, lat, lon, uic))
    station_no = {k: i for i, k in enumerate(groups)}
    st_name = [text.of(min((n for n, *_ in g), key=len)) for g in groups.values()]
    st_lat = [round(np.mean([x[1] for x in g]) * 1e6) for g in groups.values()]
    st_lon = [round(np.mean([x[2] for x in g]) * 1e6) for g in groups.values()]
    st_uic = [int(g[0][3] or 0) for g in groups.values()]

    # paths, with absurd detours (gaps in the map) replaced by a direct line
    pat_stop, pat_hop, pat_start = [], [], [0]
    for p in keep:
        s = [new_stop[int(x)] for x in p[2].split(",")]
        pat_stop += s
        pat_hop += hops[hop_start[p[0]]:hop_start[p[0] + 1]].tolist() + [-1]
        pat_start.append(len(pat_stop))
    pat_hop = np.array(pat_hop)
    ids = np.unique(pat_hop[pat_hop >= 0])
    pat_hop = np.where(pat_hop >= 0, np.searchsorted(ids, np.maximum(pat_hop, 0)), -1)
    p_start, p_xy, p_frac, p_len, p_base, repaired = [0], [], [], [], [], 0
    for i in ids:
        h = head[i]
        a, b = int(h["start"]), int(h["start"] + h["n"])
        pts, fr, length = xy[a:b], frac[a:b], float(h["len"])
        crow = float(np.hypot((pts[0, 0] - pts[-1, 0]) * .0762, (pts[0, 1] - pts[-1, 1]) * .1113))
        if length > 6 * crow + 3000:
            pts, fr, length, repaired = pts[[0, -1]], np.array([0, 65535]), crow, repaired + 1
        p_xy.append(pts)
        p_frac.append(np.asarray(fr))
        p_len.append(round(length))
        p_base.append(min(65535, int(np.ceil(h["tmin"] * min(1, length / max(1, float(h["len"])))))))
        p_start.append(p_start[-1] + len(pts))
    # the track beyond the ends of a path is stored as further paths without times
    tails, ends = load_tails(work, len(head))
    ends = ends[ids]
    wanted = np.unique(ends[ends >= 0])
    for i in wanted:
        p_xy.append(tails[i])
        p_frac.append(np.zeros(len(tails[i]), np.uint16))
        p_len.append(0)
        p_base.append(0)
        p_start.append(p_start[-1] + len(tails[i]))
    ends = np.where(ends >= 0, np.searchsorted(wanted, np.maximum(ends, 0)) + len(ids), -1)
    np.save(f"{work}/{pack_name}.paths.npy", np.concatenate([ids, wanted + len(head)]))  # for scenery.py
    p_xy, p_frac = np.concatenate(p_xy), np.concatenate(p_frac)

    # blocks of track that trains use in both directions, so that the app can let them pass each other where there are
    # two tracks: block * 2 + direction, counted from 2, or 0 for all other track, and where each ends, as a share
    b_start, b_key, b_end = [0], [], []
    if pack_name == "main":
        first, key, end = load_parts(work)
        both = np.intersect1d(key[key % 2 == 0] // 2, key[key % 2 == 1] // 2)
        key = np.where(np.isin(key // 2, both), (np.searchsorted(both, key // 2) + 1) * 2 + key % 2, 0)
        for i in ids:
            k, e = key[first[i]:first[i + 1]], end[first[i]:first[i + 1]]
            last = np.flatnonzero(np.diff(k, append=-1))  # neighbouring pieces of other track are one
            b_key += k[last].tolist()
            b_end += np.rint(e[last] / max(1, e[-1]) * 65535).astype(int).tolist() if len(e) else []
            b_start.append(len(b_key))

    # how important each station is, so the map can label the important ones first: calls per day,
    # with fast trains counting more and local transport less (some cable cars run every few seconds)
    weight = {s: int(b.sum()) for s, b in bits.items()}
    visits = np.zeros(len(groups))
    per_pattern = np.zeros(len(keep))
    for pid, service, n in con.sql(f"select p.id, r.service_id, sum(case when r.cat in {FAST} then 5 else 1 end) from run r join pattern p on p.mode = r.mode and p.stops = r.stops and p.way = r.way where r.mode in {tuple(modes) + (99,)} group by all").fetchall():
        per_pattern[new_pattern[pid]] += float(n) * weight.get(service, 0)
    station_of = np.array([station_no[stops[s][5] or stops[s][1]] for s in used])
    for i in range(len(keep)):
        np.add.at(visits, station_of[pat_stop[pat_start[i]:pat_start[i + 1]]], per_pattern[i] / days * RANK[keep[i][1]])

    # services
    runs = con.sql(f"""select r.service_id, r.number, r.headsign, r.line, r.cat, r.operator, r.t0, r.times, r.flags, p.id
        from run r join pattern p on p.mode = r.mode and p.stops = r.stops and p.way = r.way where r.mode in {tuple(modes) + (99,)}
        order by p.id, r.t0, r.number, r.service_id""").fetchall()
    times, flags, labels, services, forms = Index(), Index(), Index(), Index(), Index()
    flags.of("")
    forms.of("")
    cols = {k: np.empty(len(runs), np.int32) for k in ("pattern", "time", "t0", "service", "label", "number", "flag", "formation")}
    for i, (service, number, headsign, line, cat, operator, t0, tm, fl, pid) in enumerate(runs):
        v = [int(x) for x in tm.split(",")]
        rel = tuple(b - a for a, b in zip([t0] + v, v))
        num = int(number) if number.isdigit() and len(number) < 10 else 0
        raw = formation.get(num, "") if operator.startswith("Schweizerische Bundesbahnen") else ""
        for k, x in (("pattern", new_pattern[pid]), ("time", times.of(rel)), ("t0", t0), ("service", services.of(service)), ("number", num),
                     ("label", labels.of((text.of(line or cat), text.of(cat), text.of(headsign), text.of(operator)))),
                     ("flag", flags.of(fl if fl.strip("0") else "")), ("formation", forms.of(raw))):
            cols[k][i] = x
    time_start = np.cumsum([0] + [len(t) for t in times])
    label = np.array(list(labels), np.int32).reshape(-1, 4)
    decoded = [formations.decode(f) if f else None for f in forms]
    sec = []
    if pack_name == "main":
        for num, code, s, departure in seconds:
            key = codes.get(code)
            if key in station_no:
                sec.append((num, station_no[key], s, int(departure)))
    sec = np.array(sorted(sec), np.int32).reshape(-1, 4)

    meta = {
        "version": version, "start": start.isoformat(), "days": days, "modes": list(modes), "strings": list(text),
        "flags": list(flags),
        "formations": [None if d is None else {"name": d[0], "length": d[1], "cars": "".join(k + "'" * x for k, x in d[2])} for d in decoded],
    }
    i32, u16, u8 = (lambda a: np.asarray(a, np.int32)), (lambda a: np.asarray(a, np.uint16)), (lambda a: np.asarray(a, np.uint8))
    arrays = {
        "stationName": (i32(st_name), "shuffle"), "stationLat": (i32(st_lat), "delta shuffle"), "stationLon": (i32(st_lon), "delta shuffle"),
        "stationUic": (i32(st_uic), "delta shuffle"), "stationVisits": (i32(np.ceil(visits)), "shuffle"),
        "stopStation": (i32([station_no[stops[s][5] or stops[s][1]] for s in used]), "delta shuffle"),
        "stopPlatform": (i32([text[stops[s][4]] if stops[s][4] in text else 0 for s in used]), "shuffle"),
        "patternMode": (u8([p[1] for p in keep]), ""), "patternStart": (i32(pat_start), "delta shuffle"),
        "patternStop": (i32(pat_stop), "delta shuffle"), "patternPath": (i32(pat_hop), "delta shuffle"),
        "pathBefore": (i32(ends[:, 0]), "shuffle"), "pathAfter": (i32(ends[:, 1]), "shuffle"),
        "pathStart": (i32(p_start), "delta shuffle"), "pathLength": (i32(p_len), "shuffle"), "pathBase": (u16(p_base), "shuffle"),
        "pathLon": (i32(p_xy[:, 0]), "delta shuffle"), "pathLat": (i32(p_xy[:, 1]), "delta shuffle"), "pathTime": (u16(p_frac), "delta shuffle"),
        "blockStart": (i32(b_start), "delta shuffle"), "blockKey": (i32(b_key), "delta shuffle"), "blockEnd": (u16(b_end), "shuffle"),
        "timeStart": (i32(time_start), "delta shuffle"), "timeValue": (u16([x for t in times for x in t]), "shuffle"),
        "label": (i32(label.T.ravel()), "shuffle"),
        "service": (np.packbits(np.array([bits.get(s, np.zeros(days, np.uint8)) for s in services]), axis=1, bitorder="little").ravel(), ""),
        "secNumber": (i32(sec[:, 0]), "delta shuffle"), "secStation": (i32(sec[:, 1]), "shuffle"),
        "secTime": (i32(sec[:, 2]), "shuffle"), "secDeparture": (u8(sec[:, 3]), ""),
        **{f"trip{k.capitalize()}": (v, "delta shuffle" if k in ("pattern", "t0") else "shuffle") for k, v in cols.items()},
    }
    # platform names were not all known when the text table was started
    plat = [text.of(stops[s][4]) for s in used]
    arrays["stopPlatform"] = (i32(plat), "shuffle")
    meta["strings"] = list(text)
    pathlib.Path(out).mkdir(parents=True, exist_ok=True)
    size = write(f"{out}/{pack_name}.sns", meta, arrays)
    summary = {"services": len(runs), "patterns": len(keep), "stations": len(groups), "stops": len(used), "paths": len(ids),
                          "vertices": len(p_xy), "repaired": repaired, "exactSeconds": len(sec), "bytes": size}
    print(pack_name, summary, flush=True)
    return {"version": version, "start": start.isoformat(), "days": days, "summary": summary}


if __name__ == "__main__":
    begin = time.time()
    pathlib.Path(sys.argv[2]).mkdir(parents=True, exist_ok=True)
    with ProcessPoolExecutor() as pool:
        network = pool.submit(lines, *sys.argv[1:3])
        jobs = {name: pool.submit(pack, *sys.argv[1:5], name) for name in PACKS}
        done = {name: job.result() for name, job in jobs.items()}
    first = done["main"]
    info = {k: first[k] for k in ("version", "start", "days")} | {"packs": {n: d["summary"] for n, d in done.items()}, "network": network.result()}
    pathlib.Path(sys.argv[2], "info.json").write_text(json.dumps(info, indent=1) + "\n")
    print("network", info["network"])
    print(f"packed in {time.time() - begin:.1f} s")
