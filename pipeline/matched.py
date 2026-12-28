"""Load the matcher output and judge its quality."""
import sys

import numpy as np

from timetable import MODES, connect


def load_paths(work):
    buf = np.fromfile(f"{work}/matched.paths", dtype=np.uint8)
    n, pos = int(buf[:4].view(np.uint32)[0]), 4
    head = np.zeros(n, [("mode", "u1"), ("straight", "u1"), ("len", "f4"), ("tmin", "f4"), ("start", "i8"), ("n", "i4")])
    raw = buf.tobytes()
    info = np.dtype([("mode", "u1"), ("straight", "u1"), ("z", "<u2"), ("len", "<f4"), ("tmin", "<f4"), ("n", "<u4")])
    xy, frac, total = [], [], 0
    for i in range(n):
        h = np.frombuffer(raw, info, 1, pos)[0]
        k = int(h["n"])
        head[i] = (h["mode"], h["straight"], h["len"], h["tmin"], total, k)
        xy.append(np.frombuffer(raw, "<i4", 2 * k, pos + 16).reshape(-1, 2))
        frac.append(np.frombuffer(raw, "<u2", k, pos + 16 + 8 * k))
        pos += 16 + 10 * k
        total += k
    return head, np.concatenate(xy), np.concatenate(frac)


def load_tails(work, paths):
    """-> the track beyond stopping points, and for every path the tail before its start and after its end"""
    raw = np.fromfile(f"{work}/matched.tails", dtype=np.int32)
    tails, at = [], 1
    for _ in range(raw[0]):
        k = int(raw[at])
        tails.append(raw[at + 1:at + 1 + 2 * k].reshape(-1, 2))
        at += 1 + 2 * k
    ends = raw[at:].reshape(-1, 2)
    assert len(ends) == paths
    return tails, ends


def load_parts(work):
    """-> for every path the blocks of track it runs over: first entry, block * 2 + direction, and the end of each in metres"""
    raw = np.fromfile(f"{work}/matched.parts", dtype=np.int32)
    start, at, keep = [0], 0, np.zeros(len(raw), bool)
    while at < len(raw):
        k = int(raw[at])
        keep[at + 1:at + 1 + 2 * k:2] = True
        start.append(start[-1] + k)
        at += 1 + 2 * k
    first = np.flatnonzero(keep)
    return np.array(start), raw[first], raw.view(np.float32)[first + 1]


def report(work):
    con = connect(work, read_only=True)
    head, xy, _ = load_paths(work)
    hops = np.fromfile(f"{work}/matched.patterns", dtype=np.int32)
    pats = con.sql("""select p.id, p.mode, p.stops, count(*) runs, any_value(r.times) times
        from pattern p join run r on r.mode = p.mode and r.stops = p.stops and r.way = p.way group by all order by p.id""").fetchall()
    stop = con.sql("select id, name, swiss from stop order by id").fetchall()
    rows, at = [], 0
    for _, mode, stops, runs, times in pats:
        s, t = [int(x) for x in stops.split(",")], [int(x) for x in times.split(",")]
        for k in range(len(s) - 1):
            rows.append((mode, s[k], s[k + 1], hops[at], runs, (t[2 * k + 2] - t[2 * k + 1]) * 60, stop[s[k]][2] and stop[s[k + 1]][2]))
            at += 1
    assert at == len(hops)
    a = np.array(rows, dtype=np.int64)
    result = {}
    for m, name in enumerate(MODES):
        q = a[(a[:, 0] == m) & (a[:, 6] == 1)]
        w, path = q[:, 4].astype(float), q[:, 3]
        ok = path >= 0
        h = head[np.where(ok, path, 0)]
        first, last = xy[h["start"]], xy[h["start"] + h["n"] - 1]
        crow = np.hypot((first[:, 0] - last[:, 0]) * .0762, (first[:, 1] - last[:, 1]) * .1113)
        straight = ok & (h["straight"] == 1)
        detour = ok & (h["len"] > 3 * crow + 1500)
        late = ok & (h["tmin"] > q[:, 5] * 1.35 + 60)
        pct = lambda x: round(100 * float((w * x).sum() / w.sum()), 2)
        result[name] = {"hops": len(q), "matched": pct(ok & ~straight), "straight": pct(straight), "none": pct(~ok), "detour": pct(detour), "too_slow": pct(late)}
        print(f"{name:10s}", result[name])
        for label, bad in (("none/straight", ~ok | straight), ("detour", detour), ("too slow", late)):
            if m in (4, 5) and label == "none/straight":
                continue
            worst = np.argsort(-(w * bad))[:4]
            print("     ", label, [(stop[q[i, 1]][1], stop[q[i, 2]][1], int(w[i]), round(float(h["len"][i]) / 1000, 1), round(float(crow[i]) / 1000, 1)) for i in worst if bad[i]])
    return result


if __name__ == "__main__":
    report(sys.argv[1])
