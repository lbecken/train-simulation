import copy
import datetime
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).parents[1]))
from validate import problems  # noqa: E402

PACK = {"services": 1000, "patterns": 100, "stations": 100, "paths": 100, "exactSeconds": 5}
NEW = {"start": "2026-12-13", "days": 364, "packs": {"main": PACK, "bus": dict(PACK)}}
GOOD = {m: {"matched": 99.9, "detour": 0} for m in ("train", "tram", "bus", "boat", "funicular", "cable")}
TODAY = datetime.date(2027, 1, 12)
SIZES = {"main.sns": 5_000_000}


def test_good_data_passes():
    assert problems(NEW, NEW, GOOD, TODAY, SIZES) == []
    assert problems(NEW, None, GOOD, TODAY, SIZES) == []


def test_bad_data_is_rejected():
    fewer = copy.deepcopy(NEW)
    fewer["packs"]["bus"]["services"] = 500
    assert "bus: services fell" in problems(fewer, NEW, GOOD, TODAY, SIZES)[0]
    assert problems(NEW, NEW, GOOD | {"train": {"matched": 90, "detour": 0}}, TODAY, SIZES)
    assert problems(NEW, NEW, GOOD, datetime.date(2028, 1, 1), SIZES)
    assert problems(NEW, NEW, GOOD, TODAY, {"main.sns": 12})
