"""Read SBB's published annual formation plan (data.sbb.ch, dataset "jahresformation").

Hauled trains are published coach by coach and are decoded as such. Multiple units are published
as a type only; for those we know length and number of cars, and leave the class of each car open.
"""
import collections
import csv
import datetime
import re

# type prefix -> (display name, cars, total length in metres). Sources: see docs/PLAN.md
UNITS = [
    ("RABe511", "RABe 511", 6, 150.0), ("RABe512", "RABe 512", 6, 151.9), ("RABe514", "RABe 514", 4, 100.0),
    ("DPZ", "DPZ Re 450", 4, 99.0), ("RABe520", "RABe 520", 4, 74.3), ("RABe521", "RABe 521", 4, 74.3),
    ("RABe522", "RABe 522", 4, 74.3), ("RABe523", "RABe 523", 4, 74.3), ("RABe524-L", "RABe 524", 6, 106.0),
    ("RABe524", "RABe 524", 4, 74.3), ("RABe501", "RABe 501 Giruno", 11, 202.0), ("RABe502_IR-L", "RABe 502", 8, 200.6),
    ("RABe502", "RABe 502", 4, 101.0), ("RABDe502", "RABDe 502", 8, 200.6), ("RABe503", "RABe 503", 7, 187.4),
    ("ETR610", "ETR 610", 7, 187.4), ("ICN", "RABDe 500 ICN", 7, 188.8), ("THURBO: RABe526", "RABe 526", 4, 74.0),
    ("SOB: Traverso", "RABe 526 Traverso", 8, 150.0), ("Z31500", "Z 31500", 4, 72.0), ("ICE4: 13", "ICE 4", 13, 374.0),
    ("ICE3", "ICE 3", 8, 200.0), ("TGV-2N2", "TGV 2N2", 10, 200.0), ("TGV-POS", "TGV POS", 10, 200.0),
    ("RBDe", "RBDe 560 Domino", 3, 75.0),
]
LOCO = re.compile(r"^(Re|BR|Tf|Ee|Ae)\d")


def decode(raw):
    """-> (name, length in metres, coaches or None). A coach is (kind, double deck).

    kinds: L locomotive, 1, 2, X first and second, R restaurant, F family, S sleeper, C couchette, M unspecified car
    """
    for prefix, name, cars, length in UNITS:
        if raw.startswith(prefix):
            if prefix == "ICN":
                return name, length, [("2", 0), ("2", 0), ("R", 0), ("1", 0), ("1", 0), ("2", 0), ("2", 0)]
            return name, length, [("M", int(prefix[:7] in ("RABe511", "RABe512", "RABe514", "RABe502", "RABDe50", "DPZ", "TGV-2N2")))] * cars
    if corail := re.search(r"Corail.*\((\d+)\)", raw):
        return "Corail", round(int(corail[1]) * 26.4, 1), [("M", 0)] * int(corail[1])
    text = re.sub(r"^(SNCF|ÖBB|SZ|HZ|CD|MAV): ?", "", raw)
    text = re.sub(r"\b(\d?(?:AS|AD|A|B))2E", r"\1(2E)", text)  # "B2E" means "B(2E)"
    text = re.sub(r"\(([^()]*?) (?=[^()]*(?:\(|$))", r"(\1) ", text)  # a bracket that was never closed
    if re.match(r"(ATER|X\d|TER )", text):
        return None
    coaches, name = [], ""
    for count, kind, options, rest in re.findall(r"(\d?) ?([A-Z][A-Za-z]*\d*(?:/\d)?)((?:\([^)]*\))*)(Fam)?", re.sub(r"(?<=\w)/(?=\d?[A-Z])", " ", text)):
        deck = int("2E" in options)
        if LOCO.match(kind):
            name = name or re.sub(r"(\D+)(\d+)", r"\1 \2", kind)
            what = "L"
        elif "Fam" in rest or "Fam" in options:
            what = "F"
        elif kind.startswith(("WR", "BR", "R", "Ar")):
            what = "R"
        elif kind.startswith("WL"):
            what = "S"
        elif kind.startswith("Bc"):
            what = "C"
        elif kind.startswith("AB"):
            what = "X"
        elif kind.startswith("A"):
            what = "1"
        elif kind.startswith("B"):
            what = "2"
        else:
            continue
        coaches += [(what, deck)] * int(count or 1)
    if not any(k != "L" for k, _ in coaches):
        return None
    return name, round(sum(18.5 if k == "L" else 26.8 if d else 26.4 for k, d in coaches), 1), coaches


def clock(text):
    m = re.search(r"(\d+):(\d+):(\d+)$", text or "")
    return int(m[1]) * 3600 + int(m[2]) * 60 + int(m[3]) if m else None


def read(path):
    """-> {train number: raw formation}, [(train number, station code, seconds of day, is departure)]"""
    votes, times = collections.defaultdict(collections.Counter), collections.defaultdict(collections.Counter)
    with open(path, encoding="utf-8-sig") as f:
        for r in csv.DictReader(f, delimiter=";"):
            if not r["zug"] or decode(r["block_bezeichnung"]) is None:
                continue
            number, days = int(float(r["zug"])), len(r["bitmap"]) - r["bitmap"].count("_")
            start, end = clock(r["von"]), clock(r["bis"])
            if start is None or end is None:
                continue
            votes[number][r["block_bezeichnung"]] += days * max(60, (end - start) % 86400)
            times[number, r["bhf_von"], True][start] += days
            times[number, r["bhf_bis"], False][end] += days
    best = {n: c.most_common(1)[0][0] for n, c in votes.items()}
    return best, [(n, s, c.most_common(1)[0][0], dep) for (n, s, dep), c in times.items()]


if __name__ == "__main__":
    import sys
    trains, times = read(sys.argv[1])
    print(len(trains), "trains,", len(times), "second-exact times,", datetime.date.today())
    for raw in sorted(set(trains.values())):
        print(raw, "->", decode(raw)[0], decode(raw)[1], "".join(k + "'" * d for k, d in decode(raw)[2]))
