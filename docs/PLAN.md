# Swiss public transport simulation: plan

A web app that shows every train, bus, tram, boat and cable car in Switzerland moving on real
tracks, roads and lakes, driven by the official 2027 timetable and the current Swiss time.
Pick a region or a station, watch it in 3D, and read its departure board.

Status: the living map (phase 1), the 3D view of the whole country (phase 2), the models of real vehicles
(phase 3), the guide and the ride at the front of every vehicle are built. Next are the diorama mode and sound.

![Every train in Switzerland, computed from the 2027 timetable](images/feasibility-2027-01-12.png)

*Computed from the real 2027 timetable on real track geometry. This first picture still
showed trains that reverse in Bern too far into the station throat.*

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
| Area | The whole country from the start. The 3D view works everywhere too |
| Languages | English, German, French, Italian |
| Devices | Large screens first, phones supported |
| Name | "Swiss Network Simulator" for now |
| Storage | A few compact files for the whole year, served with the site |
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
| How big is the full year? | 6.3 MB for trains, trams, boats and cable cars, 9.8 MB for buses (loaded afterwards), 0.5 MB for the network lines. For 3D: 0.9 MB of heights, 2.7 MB of tracks of which only the parts in view are loaded |
| Do we know which train type runs? | Yes for 98% of SBB trains, from SBB's published annual formation plan |
| Do trains share a track? | In the hour from 7 to 8, 181 pairs do for a moment, down from 434 before meetings were settled and 815 before trains stood at their exact platforms. 17 of them are opposing trains that both move, down from 188; most others run the same way, stand coupled, or stand one behind the other at a platform |
| Do trains stand on the rails in 3D? | Yes: 95 of 100 cars within 3 cm of the drawn rail |
| Is the 3D view fast enough? | Script work is about 4 ms per picture, and Zürich, the heaviest place, has about 3.8 million triangles. The frame rate on a real graphics card is not measured yet |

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
  speed and the speed its curves allow. With time to spare it keeps to a lower top speed. Where whole
  minutes are too tight, the stretch is spread evenly, and a train is rather a little late than too fast. The timetable has no passing times for stations without a stop, so positions between
  stops are calculated and the app says so.
- **Seconds.** SBB's formation plan contains planned times in 6-second steps. Trains use them
  where they exist, so departures are staggered as planned instead of all at :00.
- **Exact platforms.** Trains stop centred at their platform, from surveyed platform edges and sector
  signs. A train that ends its journey stays and leaves again as the next service where the track,
  the operator and the times allow it.
- **Single track.** Opposing trains must meet where there are two tracks. The timetable is built that way, but the
  data has whole minutes, no passing times, and no tracks for many stations. Two steps settle the meetings:
  1. *Which track* (`pipeline/meets.hpp`, in the build). The trains of four sample days are run over their routes, each
     with its usual length. Where two of them would need the same single track, a route moves to the other track of a
     loop or station, if that makes all meetings together better. Published platforms stay, unless the timetable puts
     two opposing trains on one. Trains keep left, except on the lines that keep right (RBS, AVA, Forchbahn, TPC and
     German tracks). Where no survey gives the place of a platform, the number on the track in the map does, and
     trains there stand clear of the switches.
  2. *Which second* (`web/src/meets.ts`, in the app, once per day, in about half a second). For each meeting that is
     left, one train goes first. The other leaves a little later, or slows down on the way and reaches the second track
     just in time; the first may leave earlier within its minute or make use of its spare time. No train leaves before
     its time. Where nothing else helps, one leaves up to a minute after the printed minute: about 150 of 150,000 stops.

  Of about 2,700 meetings on single track on 12 January 2027, 104 cannot be settled, down from 870 before the last
  round. Over eight hours of that day, seen from the positions of the cars alone, 68 pairs of opposing trains drive
  through each other while both move (259 before), 126 while one stands (284 before). What is left:
  - *The timetable and the mapped tracks contradict each other.* Trains meet where neither OpenStreetMap nor the survey
    of swisstopo has a second track: Dallenwil to Hergiswil, Nyon to Trélex, Saanenmöser to Zweisimmen, La Cibourg to
    Les Bois, the Centovalli.
  - *Two trains at one platform* in the timetable, such as Spiez 2 and 2A-D or Kerzers 4. They stand one behind the other
    in reality, but too close in the simulation. The same is true of "41/42" and "43/44" in Zürich HB.
  - *Trains that run the same way* are not kept apart yet: 257 pairs overlap while both move, mostly where a fast train
    follows another one without a stop between them.

  `web/tools/conflicts.ts` counts all of this, and a unit test stops the publication if the number rises.
- **Diversions.** The timetable gives stops and times, not the route. A long non-stop ride planned far too slowly for a
  new high-speed line is sent over the old one. This matters from 11 to 22 January 2027, when the Gotthard
  Base Tunnel is maintained and most long-distance trains cross the mountain.
- **Heights.** Every track has its surveyed height, checked for impossible slopes. In 3D the vehicles
  are set onto exactly the rails that are drawn.

### Geography

All of these are free, and the web layers load in a browser without a key.

| What | Source | Note |
|---|---|---|
| Track routes, platforms, line speeds | OpenStreetMap | Used for the routing test; 92% of main track has a speed limit |
| Track heights, bridges, tunnels | swisstopo swissTLM3D | Every single track in 3D; on the surface it matches the terrain closely |
| Exact platform edges | data.sbb.ch | Platform numbers for 978 stations |
| Terrain, buildings | swisstopo 3D tiles | Buildings have no textures, but include station halls and platform roofs |
| Aerial photo, relief, base map | swisstopo | Free within a fair-use limit |
| Boat routes | OpenStreetMap | The official data has only short ferries, no lake cruises |

- **Long tunnels need hand-made height profiles.** The official data draws them as straight
  lines. In the Gotthard Base Tunnel it is up to about 140 m too low, because the real tunnel
  climbs to a high point inside the mountain.
- **Buildings are heavy.** A view of Zürich loads about 25 MB. Phones and slow devices load only the
  nearer ones. Cutting our own smaller tiles stays an option.

### Technology

| Part | Choice | Why |
|---|---|---|
| National map | MapLibre GL JS | Fast 2D map, good for selecting a region |
| 3D view | three.js (WebGL) with `3d-tiles-renderer` | Tested here with swisstopo 3D data |
| Movement | Web Worker in TypeScript | Keeps the picture smooth |
| Data build | Python and DuckDB | Reads the 1.8 GB timetable in seconds |
| Matching to tracks and roads | Own C++ program with libosmium | Every route of every mode in about 40 seconds, including speed limits and keeping left |
| Vehicles | About 40 train types drawn in code from their measurements (`stock.ts`, `build.ts`) | Few usable free models exist; no downloads, sharp at any distance |

## The guide

Built: thirteen pages in four languages, opened from the start panel, the book button or a link such as `?guide=pulse`.
The diagrams are counted from the timetable of the day named below them, and most pages have a button that sets
clock, speed and map to a real example. The tests check the claims against the timetable.

| Page | Shown with |
|---|---|
| Using the simulator, Which train is which | Map, time and 3D; IC, IR, RE, S and R with their colours and the number of services |
| Why it works so well | Eight reasons, each leading to its page. The picture shows every train of a day leaving Thun, Wil, Yverdon or Bellinzona: one row per hour, so what repeats becomes a column. 92% of all train departures between 7:00 and 18:00 are repeated exactly one hour later, and 93% of the stations have a train in every hour from 6:00 to 20:00 |
| The heartbeat | Arrivals and departures round the clock face for Bern, Zürich, Basel, Olten, Winterthur and St. Gallen |
| As fast as necessary | Quickest direct trains between the hubs: Zürich to Bern in 56 minutes, just under the hour |
| One after another (staggered departures) | Trains at the platforms of Zürich HB from 7:50 to 8:15, and the planned second of 6,642 departures |
| Trains that always meet | The graphic timetable between Lucerne and Interlaken |
| The bus is waiting | Trains and buses in Ilanz, Brienz, Affoltern am Albis and Frick |
| "Always" on time | Here, yes: it runs the timetable. In reality 94.1% of SBB trains in 2025, counting less than 3 minutes late as on time |
| The clock that waits | The second hand runs round in 58.5 seconds, then waits for the minute signal. Our own drawing, not the station clock |
| Einstein and the clocks | What is documented and what is not proven |
| Under the Alps | Heights of the mountain line and the base tunnel, and the trains on each |
| One day in numbers | Services and kilometres of the day on the clock, and the longest ride |

Facts from outside the timetable are linked to their source on the page.

## Phases

Each phase ends with something you can open and use.

1. **Living map (built).** Data build, national 2D map with all vehicles, time control, station boards.
2. **3D view (built).** Trains centred at platforms; terrain, buildings, tracks, bridges, platforms, overhead line and all vehicles to scale, everywhere in the country, by day and night.
3. **Real vehicles (built).** Today's train types, trams, buses, boats, funiculars and cable cars recognisable by their
   shape, in the 3D view only. Trees and signals are left out on purpose: the simulator
   is about times, routes and the map. Still open: tram wires and station furniture.
4. **Depth.** Guide (built), ride at the front of every vehicle (built), diorama mode, sound.
5. **Finish.** Phones, accessibility, all languages, offline use.

## Risks

| Risk | Plan |
|---|---|
| Trains meeting head-on on one track | Built: tracks are assigned in the build, seconds in the app, and a test fails if the number of head-on meetings rises |
| 0.2% of hops take an absurd detour because of a gap in the map | Detect by length and speed; correct in a small override file |
| 2% of bus hops have no route, mostly abroad | Those buses are left out between the two stops, not drawn on an invented line |
| 3D speed on ordinary laptops and phones is unknown, and building data is heavy | The picture gets simpler by itself when it is slow; measure on real devices |
| Tunnels: terrain has no holes, and official heights inside long tunnels are wrong | Trains in tunnels shine through the ground; height profiles entered by hand for the long base tunnels |
| Formation data covers SBB only | The usual train type per line for the other operators, in `stock.ts` |
| Some train shapes and colours are from general knowledge | FLIRT, KISS, MIKA, Giruno, Capricorn and the Berner Oberland train follow the maker's data sheets; correct the others when better drawings are found. The small narrow-gauge railways share one common body in their own colours |
| Broken or late timetable export | Validate, keep the last good version |

## Legal

- **Name:** neutral, without SBB, CFF or FFS. A visible "unofficial" notice.
- **Not used:** the SBB logo, font, icons, station clock design and station chime. SBB's own
  pages contradict each other on the clock, so we draw our own.
- **Credits shown in the app:** opentransportdata.swiss, data.sbb.ch, © swisstopo,
  © OpenStreetMap contributors, © Mapterhorn in 3D. Track data derived from OpenStreetMap stays under its licence (ODbL).
- This is a summary of published terms, not legal advice.
