# Swiss public transport simulation: plan

A web app that shows every train, bus, tram, boat and cable car in Switzerland moving on real
tracks, roads and lakes, driven by the official 2027 timetable and the current Swiss time.
Pick a region or a station, watch it in 3D, and read its departure board.

Status: phase 1, the living map of the whole country, is built. Next is the 3D view.

![Every train in Switzerland, computed from the 2027 timetable](images/feasibility-2027-01-12.png)

*Computed from the real 2027 timetable on real track geometry. The trains that reverse in Bern
are drawn too far into the station throat; see "Train reverses here" below.*

## The idea in one paragraph

A professional simulator of the whole Swiss network. It opens on a relief map of Switzerland
with everything moving. Select a region or a station and it opens in 3D, with real terrain,
buildings, tunnels and trains to scale. Click a station for its board, click a train to follow
it or ride along. A model-railway view, where the selected region stands on a table as a
diorama, is one of the camera modes.

## Design standard

![Design study of the main screen](images/design-study-main-screen.png)

*Design study with real data: every position, time, platform and coach comes from the 2027
timetable and formation plan for 12 January 2027, 10:28:20.*

The app should look and behave like a tool a control centre could use.

- **Swiss cartography.** Official relief as the base, restrained and clear, with lakes for
  orientation. Vehicles are the only strong colour on the map.
- **Swiss typography.** One typeface (Inter), a strict grid, aligned figures, hairlines instead
  of boxes and shadows.
- **Colour has one meaning.** It marks the service category. Red also marks the selection and
  the current time.
- **Light by day, dark by night.** The map follows the real sun over Switzerland.
- **True to scale.** Real train lengths, real track positions, correct coach order where it is
  published. Nothing is invented to fill a gap; missing data is shown as missing.
- **Honest numbers.** Calculated values, such as speed between stops, are labelled.
- **Smooth.** Target 60 frames per second on an ordinary laptop, tested at every phase.
- **For everyone.** Keyboard control, readable contrast, colour never the only signal.

## Decisions taken

| Topic | Decision |
|---|---|
| Data source | Official 2027 timetable, no live API and no API key |
| Time | Follows the current Swiss time; can also jump to any date and speed up |
| Vehicles | Trains, buses, trams, boats, funiculars, cable cars |
| Area | The whole country from the start. The 3D view begins with Bern and then grows to all of Switzerland |
| Languages | English, German, French, Italian |
| Devices | Large screens first, phones supported |
| Name | "Swiss Network Simulator" for now |
| Storage | Two compact files for the whole year, served with the site |
| Hosting | Static website, no server |
| Repo | Commits go directly to `main` |
| Guide | A built-in section explaining the Swiss system on the live map |

## What was measured

All numbers come from the timetable published on 19 December 2026.

| Question | Result |
|---|---|
| How many trains? | 15,584 on Tuesday 12 January 2027 |
| How many vehicles at once? (summer weekday peaks) | 752 trains, 4,442 buses, 396 trams, 73 boats |
| Do services follow real routes? | Trains 99.6%, trams 99.9%, buses 98.0%, boats 100%, weighted by services. Cable cars are straight lines |
| Are the boards right? | 120 of 123 departures match an independent public board, all on the same platform |
| How big is the full year? | 4.9 MB for trains, trams, boats and cable cars, 9.7 MB for buses (loaded afterwards), 0.5 MB for the network lines |
| Do we know which train type runs? | Yes for 98% of SBB trains, from SBB's published annual formation plan |
| Do trains share a track head-on? | Yes at first: 399 pairs on double track in one hour. A keep-left rule cut it to 78 |
| Does 3D terrain work in a browser? | Yes, swisstopo terrain and buildings load without a key. Frame rate is not measured yet |

## How it works

```
 Weekly job (GitHub Actions)                      In the browser
 timetable + tracks + formations                  clock (Europe/Zurich)
   -> check -> match to tracks and roads    ->      -> which services run now
   -> resolve track conflicts                       -> position and speed of each vehicle
   -> pack into compact files                       -> 2D map, 3D view, boards
```

- **Refresh.** The timetable is republished on Mondays and Thursdays, and its terms ask
  publishers to keep up. The job rebuilds and redeploys the site. If a check fails, the last
  good version stays online. Refreshed files are deployed, not committed, so the repo stays small.
- **Movement.** Each vehicle accelerates, cruises and brakes between its stops, within the line
  speed. The timetable has no passing times for stations without a stop, so positions between
  stops are calculated and the app says so.
- **Seconds.** SBB's formation plan contains planned times in 6-second steps. Trains use them
  where they exist, so departures are staggered as planned instead of all at :00.
- **Train reverses here.** Some trains change direction in stations such as Bern. This is
  modelled, but for now such a train, or one that starts or ends its journey, stands with its
  front at the stopping point instead of centred on the platform. The data build will add the
  piece of track beyond the stopping point.
- **Single track.** Opposing trains must meet in a passing loop. **Not built yet:** in a one-hour
  sample of the first study, 118 pairs of trains still met head-on between loops. A build step will
  assign the loops and report what it could not resolve.

### Geography

All of these are free, and the web layers load in a browser without a key.

| What | Source | Note |
|---|---|---|
| Track routes, platforms, line speeds | OpenStreetMap | Used for the routing test; 92% of main track has a speed limit |
| Track heights, bridges, tunnels | swisstopo swissTLM3D | Every single track in 3D; on the surface it matches the terrain closely |
| Exact platform edges | data.sbb.ch | Platform numbers for 978 stations |
| Terrain, buildings, trees | swisstopo 3D tiles | Buildings have no textures, but include station halls and platform roofs |
| Aerial photo, relief, base map | swisstopo | Free within a fair-use limit |
| Boat routes | OpenStreetMap | The official data has only short ferries, no lake cruises |

- **Long tunnels need hand-made height profiles.** The official data draws them as straight
  lines. In the Gotthard Base Tunnel it is up to about 140 m too low, because the real tunnel
  climbs to a high point inside the mountain.
- **Buildings are heavy.** The area within 500 m of Zürich HB is about 4 MB plus a 12.5 MB
  index. The build step cuts its own tiles along the railway lines.

### Technology

| Part | Choice | Why |
|---|---|---|
| National map | MapLibre GL JS | Fast 2D map, good for selecting a region |
| 3D view | three.js (WebGL) with `3d-tiles-renderer` | Tested here with swisstopo 3D data |
| Movement | Web Worker in TypeScript | Keeps the picture smooth |
| Data build | Python and DuckDB | Reads the 1.8 GB timetable in seconds |
| Matching to tracks and roads | Own C++ program with libosmium | Every route of every mode in about 40 seconds, including speed limits and keeping left |
| Vehicles | About 15 parametric train types drawn in code | Few usable free models exist |

## The guide

Every page has a "show me" button that moves the map, clock and speed to a real example.

| Page | Shown with |
|---|---|
| The heartbeat (Taktfahrplan) | Bern, 07:00 to 19:00: 48 long-distance arrivals in the five minutes before the hour and one departure, then 61 departures in the five minutes after |
| Staggered departures | Trains are planned to leave a few seconds after the printed minute, most often 36 or 12 |
| "Always" on time? | Here, yes: it runs the timetable. In reality 94.1% of SBB trains in 2025, counting less than 3 minutes late as on time |
| Trains that always meet | Both directions of a line cross at the same places every hour |
| The bus is waiting | At quiet stations 50% of buses leave 3 to 8 minutes after a train, against about 22% by chance |
| The clock that pauses | The second hand runs round in 58.5 seconds, then waits for the minute signal |
| Einstein in Bern | Clock synchronisation and the patent office: what is documented and what is legend |
| Also | Reading a board, train categories, keeping left, tunnels, Bahn 2000 |

Each fact is linked to its source.

## Phases

Each phase ends with something you can open and use.

1. **Living map (built).** Data build, national 2D map with all vehicles, time control, station boards.
2. **3D view.** First passing loops on single track and centred trains at platforms. Then select a region; terrain, buildings, tracks, tunnels and trains to scale.
3. **Real trains.** The common Swiss train types in their colours, correct length per service;
   platforms, bridges, overhead line. Later a historical set from the 1960s, such as the Crocodile
   and the Ae 6/6.
4. **Depth.** Guide, day and night, ride-along camera, diorama mode, sound.
5. **Finish.** Phones, accessibility, all languages, offline use.

## Risks

| Risk | Plan |
|---|---|
| Trains meeting head-on on one track | Loop assignment in the build; count failures and fail the check if they rise |
| 0.2% of hops take an absurd detour because of a gap in the map | Detect by length and speed; correct in a small override file |
| 2% of bus hops have no route, mostly abroad | Those buses are left out between the two stops, not drawn on an invented line |
| 3D speed on ordinary laptops and phones is unknown, and building data is heavy | Pre-cut tiles; measure on real devices at the start of phase 2 |
| Tunnels: terrain has no holes, and official heights inside long tunnels are wrong | Cut-away edges and an x-ray view; height profiles entered by hand for the long base tunnels |
| Formation data covers SBB only | Default train type per line for the other operators |
| Broken or late timetable export | Validate, keep the last good version |

## Legal

- **Name:** neutral, without SBB, CFF or FFS. A visible "unofficial" notice.
- **Not used:** the SBB logo, font, icons, station clock design and station chime. SBB's own
  pages contradict each other on the clock, so we draw our own.
- **Credits shown in the app:** opentransportdata.swiss, data.sbb.ch, © swisstopo,
  © OpenStreetMap contributors. Track data derived from OpenStreetMap stays under its licence (ODbL).
- This is a summary of published terms, not legal advice.
