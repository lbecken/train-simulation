#!/usr/bin/env bash
# Rebuilds the timetable data of the web app from the official sources and publishes it to
# web/public/data only if it passes validate.py.
#
# usage: pipeline/build.sh [WORK_DIR]     downloads already present in WORK_DIR/source are reused
# needs: python packages from requirements.txt, g++, osmium-tool, libosmium2-dev, libprotozero-dev, zlib1g-dev
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
work=${1:-$here/../build}
data=$here/../web/public/data
year=${TIMETABLE_YEAR:-2027}
python=${PYTHON:-python3}
mkdir -p "$work/source/gtfs" "$work/out"
work=$(cd "$work" && pwd)
src=$work/source

get() { # file url
  [ -s "$src/$1" ] && return
  curl -fsSL --retry 4 --retry-all-errors --connect-timeout 30 -o "$src/$1.part" "$2"
  mv "$src/$1.part" "$src/$1"
}

timetable() {
  get gtfs.zip "https://data.opentransportdata.swiss/dataset/timetable-$year-gtfs2020/permalink"
  unzip -qo "$src/gtfs.zip" -d "$src/gtfs"
  "$python" "$here/timetable.py" "$src/gtfs" "$work"
}

network() {
  get ch.osm.pbf https://planet.osm.ch/switzerland-padded.osm.pbf
  local roads=motorway,motorway_link,trunk,trunk_link,primary,primary_link,secondary,secondary_link,tertiary,tertiary_link,unclassified,residential,living_street,service,busway,bus_guideway,pedestrian,track,road,construction
  osmium tags-filter --no-progress -O -o "$work/network.osm.pbf" "$src/ch.osm.pbf" \
    w/railway=rail,narrow_gauge,light_rail,tram,subway,funicular "w/highway=$roads" w/route=ferry n/railway=stop n/public_transport=stop_position &
  local filter=$!
  osmium getid --no-progress -O -r "$src/ch.osm.pbf" r51701 r1155955 -o "$work/border.osm.pbf"
  "$python" "$here/border.py" "$work/border.osm.pbf" "$work/out/border.json"
  wait $filter
}

formations() {
  local sbb=https://data.sbb.ch/api/explore/v2.1/catalog/datasets
  # rows of the coming timetable carry no period yet
  get formations.csv "$sbb/jahresformation/exports/csv?where=beginnfahrplanperiode%20is%20null&delimiter=%3B"
  get codes.csv "$sbb/dienststellen-gemass-opentransportdataswiss/exports/csv?delimiter=%3B&where=abbreviation%20is%20not%20null&select=number,abbreviation,designationofficial"
}

compile() { g++ -O2 -std=c++17 -o "$work/matcher" "$here/matcher.cpp" -lz -lpthread; }

jobs=()
for step in timetable network formations compile; do $step & jobs+=($!); done
for job in "${jobs[@]}"; do wait "$job"; done

(cd "$work" && ./matcher network.osm.pbf stops.tsv patterns.tsv matched)
"$python" "$here/pack.py" "$work" "$work/out" "$src/formations.csv" "$src/codes.csv"
"$python" "$here/validate.py" "$work" "$work/out" "$data"
mkdir -p "$data"
cp "$work"/out/{main.sns,bus.sns,lines.sns,border.json,info.json} "$data/"
echo "data published to web/public/data"
