# Swiss Network Simulator

Every train, tram, bus, boat and cable car in Switzerland, moving on its real route by the official
2027 timetable and the current Swiss time.

![The whole country on a working morning](docs/images/living-map-day.jpg)

- **The whole network at once:** around 4,500 vehicles on a weekday morning.
- **Boards:** departures, arrivals and local transport for every stop, with platforms.
- **Any vehicle:** route, stops, calculated speed and, for SBB trains, the planned formation.
- **Time control:** live Swiss time, any day of the timetable, 1×, 10× or 60×.
- **Day and night** follow the sun. English, German, French and Italian.

The simulation shows the plan, not live positions or delays. Positions between two stops are calculated.
What comes next is in [the plan](docs/PLAN.md).

![Trains standing in Bern, coach by coach](docs/images/living-map-bern.jpg)

## Run it

Needs Node.js 22 or newer.

```bash
cd web && npm ci && npm run dev
```

The timetable data is in the repository, so nothing else is needed. A link can open a moment and a
station: `?at=2027-01-12T10:28&station=8507000`.

| Folder | Content |
|---|---|
| `web/` | The app: TypeScript, Preact, MapLibre GL JS. `npm test` checks the engine against the real timetable |
| `web/public/data/` | The packed timetable year |
| `pipeline/` | Builds the data from the official sources with `pipeline/build.sh` (Linux, requirements listed in the file) |

`.github/workflows/publish.yml` rebuilds the data twice a week, checks it and publishes the site. It needs
GitHub Pages switched on once: Settings, Pages, Source, GitHub Actions.

## Data and credits

Timetable: [opentransportdata.swiss](https://opentransportdata.swiss). Train formations and planned seconds:
[data.sbb.ch](https://data.sbb.ch). Base map: © [swisstopo](https://www.swisstopo.admin.ch). Tracks, roads and
lake routes: © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright); the route data derived
from them (`lines.sns`, `border.json` and the paths in `main.sns` and `bus.sns`) is available under the
[ODbL](https://opendatacommons.org/licenses/odbl/).

Unofficial project, not affiliated with SBB CFF FFS or any other transport company.
