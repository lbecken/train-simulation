"""Read the official GTFS timetable and list the stops and route patterns to be matched.

usage: timetable.py GTFS_DIR WORK_DIR
"""
import datetime
import sys
import time

import duckdb

MODES = ["train", "tram", "bus", "boat", "funicular", "cable"]
# GTFS extended route types, https://developers.google.com/transit/gtfs/reference/extended-route-types
MODE_SQL = """case
  when rt between 100 and 199 or rt = 2 then 0
  when rt between 400 and 499 or rt between 900 and 999 or rt in (0, 1) then 1
  when rt between 1000 and 1099 or rt = 4 then 3
  when rt between 1400 and 1499 or rt = 7 then 4
  when rt between 1300 and 1399 or rt in (5, 6) then 5
  else 2 end"""
# A non-stop ride of at least so many km as the crow flies that is planned slower than this, in km/h, does not use a
# new high-speed line, even if one leads there: while the Gotthard Base Tunnel is closed for maintenance, trains take
# the mountain line and need an hour more.
FAR, SLOW = 40, 75
# Days whose trains decide which track each route takes where trains meet: days after the start of the timetable, moved on
# to the next Tuesday, Thursday, Saturday and Sunday. They lie in different seasons, so that works on one line do not count for all.
SAMPLES = [(28, 1), (95, 3), (180, 5), (270, 6)]
# Usual lengths of trains in metres, as in the app. Long-distance trains, which are not listed, have 200.
LENGTH = {"IR": 180, "PE": 180, "RE": 100, "TER": 100, "S": 75, "SN": 75, "R": 50, "CC": 50, "RB": 50, "AG": 50}


def connect(work, read_only=False):
    con = duckdb.connect(f"{work}/timetable.duckdb", read_only=read_only)
    con.execute("set preserve_insertion_order = false")
    return con


def build(gtfs, work):
    con = connect(work)

    def csv(name):
        return f"read_csv('{gtfs}/{name}.txt', header=true, all_varchar=true, quote='\"', delim=',')"

    def minutes(col):
        return f"(split_part({col}, ':', 1)::int * 60 + split_part({col}, ':', 2)::int)"

    con.execute(f"create or replace table feed as select * from {csv('feed_info')} f")
    con.execute(f"""create or replace table route as
        select r.route_id, r.route_short_name line, r.route_desc cat, a.agency_name operator, {MODE_SQL} as mode
        from (select *, route_type::int rt from {csv('routes')} x) r
        left join (select * from {csv('agency')} y) a using (agency_id)""")
    con.execute(f"""create or replace table stop_raw as
        select stop_id, stop_name as name, stop_lat::double lat, stop_lon::double lon, coalesce(platform_code, '') platform,
               regexp_extract(coalesce(nullif(didok, ''), stop_id), '^(85\\d{{5}})', 1) uic,
               regexp_matches(coalesce(nullif(didok, ''), stop_id), '^85\\d{{5}}') or stop_id like 'ch:1:%' swiss
        from {csv('stops')} s""")
    con.execute(f"""create or replace table visit as
        select trip_id, stop_sequence::int seq, {minutes('arrival_time')} arr, {minutes('departure_time')} dep, stop_id,
               coalesce(pickup_type, '0') = '1' no_board, coalesce(drop_off_type, '0') = '1' no_alight
        from {csv('stop_times')} v""")
    con.execute("""create or replace table stop as
        select (row_number() over (order by uic, name, platform, stop_id) - 1)::int id, * from stop_raw
        where stop_id in (select distinct stop_id from visit)""")
    con.execute(f"""create or replace table trip as
        select t.trip_id, t.service_id, coalesce(t.trip_short_name, '') number, coalesce(t.trip_headsign, '') headsign,
               r.line, r.cat, r.operator, r.mode
        from (select * from {csv('trips')} z) t join route r using (route_id)""")
    # one digit per hop, 1 where the old line has to be taken, empty where no hop of a trip needs it
    con.execute(f"""create or replace table way as
        with hop as (
          select trip_id, seq, lead(arr) over w - dep ride,
                 sqrt(pow((lead(lat) over w - lat) * 111.3, 2) + pow((lead(lon) over w - lon) * 76.2, 2)) km
          from visit join stop using (stop_id) join trip using (trip_id) where mode = 0
          window w as (partition by trip_id order by seq))
        select trip_id, string_agg(case when km >= {FAR} and km * 60 < {SLOW} * ride then '1' else '0' end, '' order by seq) way
        from hop where km is not null group by trip_id having contains(way, '1')""")
    con.execute("""create or replace table run as
        with g as (
          select trip_id, min(dep) t0, count(*) n, count(*) filter (swiss) sw,
                 string_agg(id::varchar, ',' order by seq) stops,
                 string_agg(arr::varchar || ',' || dep::varchar, ',' order by seq) times,
                 string_agg(case when no_board and no_alight then '3' when no_board then '1' when no_alight then '2' else '0' end, '' order by seq) flags
          from visit join stop using (stop_id) group by trip_id)
        select t.*, g.* exclude (trip_id, sw), coalesce(way, '') way
        from g join trip t using (trip_id) left join way using (trip_id) where sw >= 2 and n >= 2""")
    con.execute("drop table visit")
    con.execute("""create or replace table pattern as
        select (row_number() over (order by mode, stops, way) - 1)::int id, mode, stops, way from (select distinct mode, stops, way from run)""")
    con.execute(f"create or replace table cal as select * from {csv('calendar')} c where service_id in (select service_id from run)")
    con.execute(f"create or replace table cal_date as select * from {csv('calendar_dates')} c where service_id in (select service_id from run)")
    con.execute(f"""copy (select lon, lat, uic, platform from stop order by id)
        to '{work}/stops.tsv' (header false, delimiter '\t', quote '')""")
    con.execute(f"""copy (select mode, stops, way from pattern order by id)
        to '{work}/patterns.tsv' (header false, delimiter '\t', quote '')""")
    trains(con, work)
    return con


def trains(con, work):
    """Writes trains.tsv: sample day, pattern, usual length in metres and the minutes of arrival and departure at every stop, for every train."""
    first = datetime.datetime.strptime(con.sql("select min(feed_start_date) from feed").fetchall()[0][0], "%Y%m%d")
    with open(f"{work}/trains.tsv", "w") as out:
        for n, (after, weekday) in enumerate(SAMPLES):
            day = first + datetime.timedelta(after)
            day += datetime.timedelta((weekday - day.weekday()) % 7)
            key, name = day.strftime("%Y%m%d"), day.strftime("%A").lower()
            rows = con.execute(f"""
                with service as (
                  (select service_id from cal where {name} = '1' and start_date <= $1 and end_date >= $1
                   union select service_id from cal_date where date = $1 and exception_type = '1')
                  except select service_id from cal_date where date = $1 and exception_type = '2')
                select p.id, r.cat, r.times from run r join service using (service_id)
                join pattern p on p.mode = r.mode and p.stops = r.stops and p.way = r.way
                where r.mode = 0 order by p.id, r.t0, r.times, r.cat""", [key]).fetchall()
            out.writelines(f"{n}\t{pattern}\t{LENGTH.get(cat, 200)}\t{times}\n" for pattern, cat, times in rows)


if __name__ == "__main__":
    start = time.time()
    con = build(sys.argv[1], sys.argv[2])
    for mode, runs, patterns in con.sql("select mode, count(*), count(distinct stops) from run group by 1 order by 1").fetchall():
        print(f"{MODES[mode]:10s} {runs:8d} services {patterns:6d} patterns")
    print(f"timetable read in {time.time() - start:.1f} s")
