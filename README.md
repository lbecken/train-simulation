# Swiss Network Simulator

Every train, tram, bus, boat and cable car in Switzerland, moving on its real route by the official
2027 timetable and the current Swiss time.

![The whole country on a working morning](docs/images/living-map-day.jpg)

- **The whole network at once:** around 4,500 vehicles on a weekday morning.
- **3D anywhere in the country:** real terrain, aerial photo and buildings, surveyed tracks with bridges and
  overhead line, every vehicle to scale. Click a train and the camera goes along.
- **Real trains in 3D:** some 40 types, from the Giruno to the Capricorn, with their own length, doors, windows,
  bogies and fronts.
- **Trams, buses and boats in 3D** as well: the trams of each city, post buses and trolleybuses, paddle steamers and
  car ferries, funiculars and cable cars. On the map everything stays a simple coloured shape.
- **Ride at the front** of any vehicle: the line ahead with its bridges and lit tunnels, speed, slope, height above
  sea level and the next stop. Drag to look around.
- **Boards:** departures, arrivals and local transport for every stop, with platforms.
- **Any vehicle:** route, stops, calculated speed and, for SBB trains, the planned formation.
- **Guide:** eight reasons why the system works so well, each with an example from the timetable: trains that leave at
  the same minutes all day, staggered departures, trains that always meet at the same place, buses that wait for the
  train. Also the station clock, Einstein in Bern, the Gotthard and a day in numbers.
- **Time control:** live Swiss time, any day of the timetable, 1×, 10× or 60×.
- **Day and night** follow the sun. English, German, French and Italian.

The simulation shows the plan, not live positions or delays. Positions between two stops are calculated.
What comes next is in [the plan](docs/PLAN.md).

![A panorama train of the Rhaetian Railway leaving St. Moritz](docs/images/view-3d-trains.jpg)

![Trams at Bellevue in Zürich](docs/images/view-3d-trams.jpg)

![A paddle steamer on Lake Geneva](docs/images/view-3d-steamer.jpg)

![Following an InterRegio out of Bern](docs/images/view-3d-bern.jpg)

![Zürich HB on a winter evening](docs/images/view-3d-zurich-night.jpg)

![Luzern: station, buses and lake](docs/images/view-3d-luzern.jpg)

![The guide: the heartbeat of the timetable in Bern](docs/images/guide.jpg)

![The map close up: trains in Bern, coach by coach](docs/images/living-map-bern.jpg)

## Run it

Needs Node.js 22 or newer.

```bash
cd web && npm ci && npm run dev
```

The timetable data is in the repository, so nothing else is needed. A link can open a moment, a
station and the 3D view: `?at=2027-01-12T10:28&station=8507000&view=3d`.
`?at=2027-01-12T10:31&train=865&view=cab` rides at the front of a train by its number. With
`&look=7.4335,46.9478,110,60,72` it also sets the camera: longitude, latitude, distance in metres, direction
and tilt in degrees. `?guide=why` opens a page of the guide.

The 3D view loads terrain, photo and buildings from swisstopo while you look around, about 20 to 30 MB for a
big city. Slow devices get a simpler picture by themselves; `&quality=low` starts without shadows.

| Folder | Content |
|---|---|
| `web/` | The app: TypeScript, Preact, MapLibre GL JS, three.js. `npm test` checks the engine and the 3D scene against the real timetable |
| `web/public/data/` | The packed timetable year |
| `pipeline/` | Builds the data from the official sources with `pipeline/build.sh` (Linux, requirements listed in the file) |

`.github/workflows/publish.yml` rebuilds the data twice a week, checks it and publishes the site. It needs
GitHub Pages switched on once: Settings, Pages, Source, GitHub Actions.

## Data and credits

Timetable: [opentransportdata.swiss](https://opentransportdata.swiss). Train formations and planned seconds:
[data.sbb.ch](https://data.sbb.ch). Base map, terrain, aerial photo, buildings and surveyed
track heights: © [swisstopo](https://www.swisstopo.admin.ch). Elevation tiles: © [Mapterhorn](https://mapterhorn.com/attribution). Tracks, roads and
lake routes: © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright); the route data derived
from them (`lines.sns`, `border.json`, `tracks.bin`, `relief.sns` and the paths in `main.sns` and `bus.sns`) is available under the
[ODbL](https://opendatacommons.org/licenses/odbl/).

Unofficial project, not affiliated with SBB CFF FFS or any other transport company.
