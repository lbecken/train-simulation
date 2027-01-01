"""A made-up timetable of four stations: the same train once by the new line and once, an hour slower, by the old one."""
import csv
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.parent))
from timetable import build  # noqa: E402

STOPS = [("8505004", "Arth-Goldau", 47.049, 8.549), ("8505112", "Altdorf UR", 46.876, 8.631), ("8505213", "Bellinzona", 46.196, 9.029), ("8505300", "Lugano", 46.005, 8.947)]
TIMES = {"fast": ["10:00", "10:20", "11:00", "11:14"], "slow": ["10:00", "10:20", "11:44", "11:58"]}
DAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]
STOPPING = {"bus": ["10:00", "10:20", "12:44", "12:58"]}


def table(folder, name, head, rows):
    with open(folder / f"{name}.txt", "w", newline="") as f:
        csv.writer(f).writerows([head, *rows])


def test_slow_trains_take_the_old_line(tmp_path):
    gtfs, work = tmp_path / "gtfs", tmp_path / "work"
    gtfs.mkdir(), work.mkdir()
    table(gtfs, "feed_info", ["feed_version", "feed_start_date"], [["1", "20261213"]])
    table(gtfs, "agency", ["agency_id", "agency_name"], [["11", "Railway"]])
    table(gtfs, "routes", ["route_id", "agency_id", "route_short_name", "route_desc", "route_type"], [["r", "11", "IC2", "IC", "102"], ["b", "11", "1", "B", "700"]])
    table(gtfs, "stops", ["stop_id", "stop_name", "stop_lat", "stop_lon", "platform_code", "didok"], [[u, n, la, lo, "", u] for u, n, la, lo in STOPS])
    trips = {**TIMES, **STOPPING}
    table(gtfs, "trips", ["route_id", "service_id", "trip_id", "trip_short_name", "trip_headsign"], [["b" if t in STOPPING else "r", "s", t, "1", "Lugano"] for t in trips])
    table(gtfs, "stop_times", ["trip_id", "arrival_time", "departure_time", "stop_id", "stop_sequence", "pickup_type", "drop_off_type"],
          [[t, f"{at}:00", f"{at}:00", STOPS[i][0], i + 1, "0", "0"] for t, times in trips.items() for i, at in enumerate(times)])
    table(gtfs, "calendar", ["service_id", *DAYS, "start_date", "end_date"], [["s", *"1100000", "20261213", "20271211"]])
    table(gtfs, "calendar_dates", ["service_id", "date", "exception_type"], [["s", "20270112", "2"], ["s", "20270318", "1"]])
    con = build(gtfs, work)
    assert dict(con.sql("select trip_id, way from run").fetchall()) == {"fast": "", "slow": "010", "bus": ""}
    # the same stops, but two patterns, so that each can have its own route
    assert [line.split("\t")[2] for line in (work / "patterns.tsv").read_text().splitlines() if line.startswith("0")] == ["", "010"]
    # sample days: not on Tuesday 12 January, cancelled that day; on Thursday 18 March, added; never at weekends; no buses
    assert (work / "trains.tsv").read_text().splitlines() == ["1\t0\t200\t600,600,620,620,660,660,674,674", "1\t1\t200\t600,600,620,620,704,704,718,718"]
