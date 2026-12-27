// The pages of the guide in four languages. Numbers come in from the timetable, see facts.ts.
import type { Language } from '../i18n'

export const PAGES = ['use', 'kinds', 'why', 'pulse', 'hubs', 'stagger', 'meets', 'waiting', 'ontime', 'clock', 'einstein', 'alps', 'numbers'] as const
export type PageId = (typeof PAGES)[number]
/** Topics of the three groups in the list. */
export const GROUPED: PageId[][] = [['use', 'kinds'], ['why', 'pulse', 'hubs', 'stagger', 'meets', 'waiting', 'ontime'], ['clock', 'einstein', 'alps', 'numbers']]

/** The Italian article before a date: il 26 gennaio, but l’8 marzo. */
const il = (date: string, usual: string, short: string) => (/^(8|11)\b/.test(date) ? short : usual) + date

const en = {
  title: 'Guide', lead: 'How the Swiss network works, shown on the running timetable.', groups: ['First steps', 'How the timetable works', 'Good to know'],
  all: 'All topics', close: 'Close the guide', next: 'Next', sources: 'Sources', counted: (date: string) => `Counted from the timetable of ${date}`, noData: 'No trains found for this day', atMinute: (m: string) => `Minute ${m}`,
  names: {
    use: ['Using the simulator', 'Map, time and 3D'], kinds: ['Which train is which', 'IC, IR, RE, S and R'],
    why: ['Why it works so well', 'Eight reasons at a glance'], pulse: ['The heartbeat', 'Why everyone changes trains on the hour'], hubs: ['As fast as necessary', 'Why Zürich to Bern takes 56 minutes'], stagger: ['One after another', 'Staggered departures'], meets: ['Trains that always meet', 'The same places, every hour'], waiting: ['The bus is waiting', 'Trains, buses and boats as one network'], ontime: ['“Always” on time', 'What is behind the reputation'],
    clock: ['The clock that waits', 'A round in 58.5 seconds'], einstein: ['Einstein and the clocks', 'Bern, 1905'], alps: ['Under the Alps', 'Two ways through the Gotthard'], numbers: ['One day in numbers', 'Counted for the day on the clock'],
  } as Record<PageId, [string, string]>,
  use: {
    lead: 'Everything on the screen belongs to the moment on the clock.',
    items: [
      ['Stations', 'Click a station, or search for it, to open its board. Each row of the board opens that train.'],
      ['Vehicles', 'Click any train, bus, tram or boat to see its journey and speed. “Follow” keeps it in the middle.'],
      ['Time', 'Drag along the curve at the bottom to change the time, or click the date to change the day. Time can run 10 or 60 times faster. “Now” returns to Swiss time.'],
      ['3D view', 'The 3D button opens the place you are looking at, with real terrain and vehicles to scale. Drag to move, drag with the right button to turn, scroll to get closer.'],
      ['At the front', '“Ride at the front” in the panel of a vehicle shows the line ahead, with speed, slope and height. Drag to look around. “Esc” leads outside again.'],
      ['Kinds of transport', 'The list under the clock counts the vehicles on the way right now. Each kind can be switched off.'],
      ['Keys', '“/” goes to the search, “Esc” closes a panel.'],
    ],
    show: 'Ride at the front from Lucerne to Interlaken',
    note: 'The simulator runs the official timetable for 2027. It does not show live positions or delays, and where a train is between two stops is calculated.',
  },
  kinds: {
    lead: 'The letters say how often a train stops. On the map, each kind has its own colour.',
    rows: ['InterCity and EuroCity link the large cities and stop in few places. TGV, ICE, Railjet and Nightjet count here too.', 'InterRegio trains cover long distances with more stops. The panorama trains (PE) share this colour.', 'RegioExpress trains leave out the small stations.', 'S-Bahn lines form the network around a city and stop almost everywhere.', 'Regio trains stop everywhere, many of them on narrow-gauge mountain railways.'],
    today: 'services', more: 'On a board, the last column is the track. Letters after the number, as in 12 A–C, are the sectors of the platform where a short train stops.', show: 'Open the board of Bern',
  },
  why: {
    lead: 'Eight things work together. This is the first one: the trains leave at the same minutes, all day long.', picture: (place: string) => `All trains leaving ${place}: one row per hour, one dot per train`, far: 'long distance', near: 'regional',
    goes: (line: string, to: string) => `${line} to ${to}`, probe: (m: string, trains: string, hours: number, of: number) => `Minute ${m}: ${trains}, ${hours === of ? 'every hour' : `in ${hours} of ${of} hours`}`,
    reasons: (x: { again: string; stations: string; steady: string; km: string; single: string }): [string, string, PageId?][] => [
      ['Every hour is the same', `Know the minute once, and it holds all day. Between 7:00 and 18:00, ${x.again} of all train departures are repeated exactly one hour later: same line, same next stop. At ${x.steady} of ${x.stations} railway stations, a train leaves in every single hour from 6:00 to 20:00.`],
      ['Everyone meets at the same time', 'At the large stations, trains from all directions arrive shortly before the hour or the half hour and leave shortly after. Changing takes a few minutes, wherever you are going.', 'pulse'],
      ['The departures are staggered', 'Trains that meet cannot all leave at once. They follow one another minute by minute, and on the same line the fast train goes before the slow one. Planners even count the 12 seconds a driver needs to react to the green signal.', 'stagger'],
      ['Trains pass each other at fixed places', `${x.single} of SBB’s ${x.km} kilometres of line have only one track. As the timetable repeats, trains in opposite directions always meet at the same places, so a second track is needed only there.`, 'meets'],
      ['Buses, trams and boats belong to it', 'They leave when the train has arrived, and one ticket is enough for the whole trip. Small places are part of it: in the federal rules on public transport, a settlement counts from 100 residents.', 'waiting'],
      ['The timetable comes first', 'Switzerland first decides which connections it wants. Then it builds the track that is missing for them, as fast as necessary and no faster.', 'hubs'],
      ['Delays are kept from spreading', 'The timetable has reserves. In 2024, 98.7% of connections were kept, but trains do not always wait: one late train should not delay the others. A train from Germany that is 15 minutes late or more can end in Basel, and an SBB train goes on in its place.', 'ontime'],
      ['The money is there for the long run', 'Since 2016, a federal fund has paid for the railway lines, with no end date. It receives a little over six billion francs a year. Upkeep comes first, new lines second.'],
    ],
    show: (place: string) => `Open the board of ${place}`,
  },
  pulse: {
    lead: 'Shortly before the hour, trains arrive from every direction. Shortly after, they all leave again.', arrive: 'arrive', leave: 'leave',
    probe: (m: string, a: number, l: number) => `Minute ${m}: ${a} arrive, ${l} leave`, picture: 'Long-distance trains between 7:00 and 19:00 by minute of the hour',
    body: (x: { station: string; before: number; arrivals: number; after: number; departures: number }) => [
      `In ${x.station}, ${x.before} of ${x.arrivals} long-distance trains arrive in the ten minutes before the hour or half hour, and ${x.after} of ${x.departures} leave in the ten minutes after. In between, everyone changes trains, and one short wait is enough for every direction.`,
      'Railway planners call such a station a node. Because the nodes beat together, a connection that works at one of them works at the next one too.',
      'The whole country has run like this since 23 May 1982: the same minutes, every hour, all day.'],
    show: (place: string, time: string) => `Watch ${place} from ${time}`,
  },
  hubs: {
    lead: 'A train only has to be fast enough to catch the next meeting of trains.', picture: 'Quickest direct train between 7:00 and 19:00, in minutes', within: 'up to an hour', beyond: 'longer', probe: (a: string, b: string, m: string) => `${a} to ${b}: ${m} minutes`,
    body: (x: { zb: string; bb: string; zs: string }) => [
      `Zürich to Bern takes ${x.zb} minutes, Bern to Basel ${x.bb} and Basel to Zürich ${x.zs}. Just under an hour means arriving shortly before the next hour, in time for every connection. With ten minutes more, all of them would be gone.`,
      'So Switzerland built what the timetable needed. The new line between Mattstetten and Rothrist opened in December 2004 and brought Zürich to Bern below the hour. The principle of the programme, Rail 2000: as fast as necessary, not as fast as possible.'],
    show: 'Watch one hour across the country',
  },
  stagger: {
    lead: 'Trains that meet cannot all leave at once. They leave one after another, and only those with separate ways go together.', picture: 'Long-distance trains at the platform. Each bar ends when the train leaves', probe: (line: string, to: string, track: string, dep: string) => `${line} to ${to}, track ${track}, leaves at ${dep}`,
    body: (x: { station: string; trains: number }) => [`Between 8:00 and 8:15, ${x.trains} long-distance trains leave ${x.station}. Outside the station they have to share a few tracks, so each one waits until the way ahead is clear. A fast train goes before a stopping train on the same line. Otherwise it would be stuck behind it.`],
    seconds: 'The printed minute is not the whole truth', secondsPicture: 'Planned departures by second of the minute',
    secondsBody: (x: { share: string; count: string; peak: string }) => `Planners work with seconds. In the ${x.count} departures that SBB publishes this precisely, ${x.share}% are planned a little after the full minute, most often ${x.peak} seconds after it. The simulator uses these times.`,
    probeSecond: (sec: string, n: string) => `${sec} seconds after the minute: ${n} departures`, show: 'Watch Zürich HB from 07:59',
  },
  meets: {
    lead: 'On the line from Lucerne to Interlaken, trains in opposite directions pass each other at the same places every hour.', picture: 'Each stroke is a through train: time to the right, distance downwards', down: 'to Interlaken', up: 'to Lucerne', probe: (time: string, near: string) => `${time}: two trains pass each other near ${near}`,
    body: ['A steep stroke is a fast train, a flat step is a stop. Where two strokes cross, two trains pass each other.', 'Most of this line has a single track, so trains can only pass where there are two. The timetable repeats every hour in both directions, and so do the crossings.', 'This picture is called a graphic timetable. Planners draw it first and then see where a second track is needed.'],
    show: (time: string) => `Watch them pass at ${time}`,
  },
  waiting: {
    lead: 'The train arrives, and a few minutes later the buses leave, often for several valleys at once.', leaves: 'Buses, boats and trams leave', arrives: 'Trains arrive', picture: 'One dot is one departure or arrival', nothing: 'nothing', probe: (time: string, list: string) => `${time}: ${list}`,
    body: (x: { place: string; good: number; all: number }) => [
      `In ${x.place}, ${x.good} of ${x.all} buses between 7:00 and 19:00 leave 3 to 10 minutes after a train has arrived.`,
      'Trains, buses, trams and boats are planned as one network, and one ticket is enough for the whole trip, even with several companies.'],
    show: (place: string, time: string) => `Watch ${place} from ${time}`,
  },
  ontime: {
    lead: 'In the simulator, always: it runs the timetable. In reality, almost.', swiss: 'SBB, all passenger trains, less than 3 minutes late', german: 'Deutsche Bahn, long distance, less than 6 minutes late', picture: 'Of 100 trains in 2025, one dot each', on: 'on time', late: 'late',
    body: ['In 2025, 94.1% of SBB passenger trains reached their destination on time, more than in any year before. The best day in SBB’s history was 28 December 2025, with 98.6%.', 'The comparison is not exact: the German figure covers long-distance trains only, but it also allows six minutes instead of three.', 'With nodes, punctuality matters twice. A late train makes people miss their connections. That is why the timetable contains reserves, and why it was redrawn for western Switzerland at the end of 2024.'],
    show: 'See where every train should be right now',
  },
  clock: {
    lead: 'The second hand of a Swiss station clock is a little too fast. At the top, it stops and waits.', going: 'on its way', waits: 'waiting for the signal', picture: 'The principle, not the clock itself',
    body: ['The red second hand needs about 58.5 seconds for one round. Then it stands still until the master clock sends its signal for the full minute. The minute hand jumps, and the second hand sets off again.', 'All clocks change the minute at the same moment, although no second hand has to be exact.', 'The engineer Hans Hilfiker designed the clock for SBB in 1944. The red hand, shaped like the signal of the train dispatcher, followed in 1953.'],
  },
  einstein: {
    lead: 'While Bern set its clocks by electric signal, a patent examiner in the same city asked what “at the same time” means.',
    years: [['1890', 'Bern connects its public clocks so that they show the same time.'], ['1902', 'Albert Einstein starts work at the patent office, in the telegraph building on the corner of Speichergasse and Genfergasse, close to the station.'], ['1903', 'He moves to Kramgasse 49 in the old town, today the Einstein House, and lives there until 1905.'], ['1905', 'He publishes special relativity. It explains time with clocks that are set by light signals, and with a train that arrives at 7 o’clock.'], ['1909', 'He leaves the patent office for the university.']],
    body: ['Did the clocks give him the idea? Applications for clocks linked by electric signals passed through the patent office in his years there, but which of them he examined is not known. The historian Peter Galison considers the influence likely. Others point out that it is not proven.'],
    show: 'See the old town in 3D',
  },
  alps: {
    lead: 'The old line climbs to 1,151 metres. The base tunnel stays below 550.', picture: 'Erstfeld to Biasca, height above sea level', mountain: 'Mountain line, 1882', base: 'Base tunnel, 2016', probe: (km: string, m: string) => `Mountain line at km ${km}: ${m} m`, scheme: 'Base tunnel simplified',
    body: (x: { base: number; mountain: number; date: string }) => ['The mountain line gains height in loops inside the rock and crosses the Alps in a tunnel of 15 kilometres. Since December 2016, most fast trains have run far below it, through the longest railway tunnel in the world: 57 kilometres. Its highest point, 549 metres, is about as high as Bern.', `On ${x.date}, ${x.base} passenger trains take the base tunnel and ${x.mountain} go over the mountain.`, 'When the base tunnel is maintained, the old line takes over. From 11 to 22 January 2027, most long-distance trains go over the mountain and need about an hour more. Set the clock to one of these days to see it.'],
    show: (time: string) => `Follow a train under the Alps at ${time}`,
  },
  numbers: {
    lead: (date: string) => `Everything that runs on ${date}.`, services: 'Services', km: 'Kilometres', modes: ['Trains', 'Trams and metro', 'Buses', 'Boats', 'Funiculars', 'Cable cars'], total: 'Together',
    body: (x: { km: string; times: string; from: string; to: string; line: string; hours: string; stops: number }) => [`Together they cover ${x.km} kilometres. That is ${x.times} times round the Earth, in one day.`, `The longest ride of a single train is the ${x.line} from ${x.from} to ${x.to}: ${x.hours} hours and ${x.stops} stops. Trains from abroad count from the border.`],
    show: 'Show the longest ride', waiting: 'Buses are still loading',
  },
}
export type GuideTexts = typeof en

const de: GuideTexts = {
  title: 'Guide', lead: 'So funktioniert das Schweizer Netz, gezeigt am laufenden Fahrplan.', groups: ['Erste Schritte', 'So funktioniert der Fahrplan', 'Wissenswertes'],
  all: 'Alle Themen', close: 'Guide schliessen', next: 'Weiter', sources: 'Quellen', counted: (date) => `Gezählt im Fahrplan vom ${date}`, noData: 'Für diesen Tag wurden keine Züge gefunden', atMinute: (m) => `Minute ${m}`,
  names: {
    use: ['Den Simulator bedienen', 'Karte, Zeit und 3D'], kinds: ['Welcher Zug ist das?', 'IC, IR, RE, S und R'],
    why: ['Warum es so gut funktioniert', 'Acht Gründe auf einen Blick'], pulse: ['Der Herzschlag', 'Warum alle zur vollen Stunde umsteigen'], hubs: ['So schnell wie nötig', 'Warum Zürich–Bern 56 Minuten dauert'], stagger: ['Einer nach dem anderen', 'Gestaffelte Abfahrten'], meets: ['Züge, die sich immer treffen', 'Jede Stunde am gleichen Ort'], waiting: ['Der Bus wartet schon', 'Zug, Bus und Schiff als ein Netz'], ontime: ['«Immer» pünktlich', 'Was hinter dem Ruf steckt'],
    clock: ['Die Uhr, die wartet', 'Eine Runde in 58,5 Sekunden'], einstein: ['Einstein und die Uhren', 'Bern, 1905'], alps: ['Unter den Alpen', 'Zwei Wege durch den Gotthard'], numbers: ['Ein Tag in Zahlen', 'Gezählt für den Tag auf der Uhr'],
  },
  use: {
    lead: 'Alles auf dem Bildschirm gehört zum Moment auf der Uhr.',
    items: [
      ['Bahnhöfe', 'Einen Bahnhof anklicken oder suchen, um seine Anzeigetafel zu öffnen. Jede Zeile der Tafel öffnet den Zug dazu.'],
      ['Fahrzeuge', 'Zug, Bus, Tram oder Schiff anklicken, um Fahrt und Tempo zu sehen. «Folgen» hält das Fahrzeug in der Mitte.'],
      ['Zeit', 'Entlang der Kurve unten ziehen, um die Zeit zu ändern, oder das Datum anklicken für einen anderen Tag. Die Zeit kann 10- oder 60-mal schneller laufen. «Jetzt» führt zurück zur Schweizer Zeit.'],
      ['3D-Ansicht', 'Die 3D-Taste öffnet den Ort in der Kartenmitte, mit echtem Gelände und massstäblichen Fahrzeugen. Ziehen verschiebt, Ziehen mit der rechten Taste dreht, Scrollen bringt näher.'],
      ['Ganz vorne', '«Vorne mitfahren» im Fenster eines Fahrzeugs zeigt die Strecke voraus, mit Tempo, Neigung und Höhe. Ziehen, um sich umzusehen. «Esc» führt wieder nach draussen.'],
      ['Verkehrsmittel', 'Die Liste unter der Uhr zählt die Fahrzeuge, die gerade unterwegs sind. Jede Art lässt sich ausschalten.'],
      ['Tasten', '«/» springt zur Suche, «Esc» schliesst ein Fenster.'],
    ],
    show: 'Vorne mitfahren von Luzern nach Interlaken',
    note: 'Der Simulator fährt den offiziellen Fahrplan 2027. Er zeigt keine Live-Positionen und keine Verspätungen. Wo ein Zug zwischen zwei Halten ist, wird berechnet.',
  },
  kinds: {
    lead: 'Die Buchstaben sagen, wie oft ein Zug hält. Auf der Karte hat jede Art ihre eigene Farbe.',
    rows: ['InterCity und EuroCity verbinden die grossen Städte und halten selten. Auch TGV, ICE, Railjet und Nightjet zählen dazu.', 'InterRegio fahren weite Strecken mit mehr Halten. Die Panoramazüge (PE) haben die gleiche Farbe.', 'RegioExpress lassen die kleinen Bahnhöfe aus.', 'S-Bahnen bilden das Netz rund um eine Stadt und halten fast überall.', 'Regio halten überall, viele davon auf schmalspurigen Bergbahnen.'],
    today: 'Fahrten', more: 'Auf der Anzeigetafel steht rechts das Gleis. Buchstaben nach der Zahl, etwa 12 A–C, sind die Sektoren des Perrons, in denen ein kurzer Zug hält.', show: 'Anzeigetafel von Bern öffnen',
  },
  why: {
    lead: 'Acht Dinge greifen ineinander. Das erste zeigt dieses Bild: Die Züge fahren den ganzen Tag zur gleichen Minute.', picture: (place) => `Alle Züge ab ${place}: eine Zeile pro Stunde, ein Punkt pro Zug`, far: 'Fernverkehr', near: 'Regionalverkehr',
    goes: (line, to) => `${line} nach ${to}`, probe: (m, trains, hours, of) => `Minute ${m}: ${trains}, ${hours === of ? 'jede Stunde' : `in ${hours} von ${of} Stunden`}`,
    reasons: (x) => [
      ['Jede Stunde ist gleich', `Wer die Minute einmal kennt, kennt sie für den ganzen Tag. Zwischen 7 und 18 Uhr wiederholen sich ${x.again} aller Zugabfahrten genau eine Stunde später: gleiche Linie, gleicher nächster Halt. An ${x.steady} von ${x.stations} Bahnhöfen fährt von 6 bis 20 Uhr in jeder einzelnen Stunde ein Zug.`],
      ['Alle treffen sich gleichzeitig', 'In den grossen Bahnhöfen kommen die Züge aus allen Richtungen kurz vor der vollen oder halben Stunde an und fahren kurz danach weiter. Das Umsteigen dauert wenige Minuten, egal wohin die Reise geht.', 'pulse'],
      ['Die Abfahrten sind gestaffelt', 'Züge, die sich treffen, können nicht alle zugleich abfahren. Sie folgen einander im Minutenabstand, der schnelle vor dem langsamen. Geplant werden sogar die 12 Sekunden, bis das Lokpersonal auf das grüne Signal reagiert.', 'stagger'],
      ['Züge kreuzen sich an festen Orten', `${x.single} der ${x.km} Streckenkilometer der SBB haben nur ein Gleis. Weil sich der Fahrplan wiederholt, treffen sich Züge in Gegenrichtung immer am gleichen Ort. Nur dort braucht es ein zweites Gleis.`, 'meets'],
      ['Bus, Tram und Schiff gehören dazu', 'Sie fahren ab, wenn der Zug angekommen ist, und ein Billett genügt für die ganze Reise. Auch kleine Orte sind dabei: In den Regeln des Bundes für den öffentlichen Verkehr zählt eine Siedlung ab 100 Bewohnern als Ortschaft.', 'waiting'],
      ['Zuerst kommt der Fahrplan', 'Die Schweiz legt zuerst fest, welche Verbindungen sie will. Dann baut sie die Gleise, die dafür fehlen: so schnell wie nötig, nicht schneller.', 'hubs'],
      ['Verspätungen sollen sich nicht ausbreiten', 'Der Fahrplan enthält Reserven. 2024 klappten 98,7 % der Anschlüsse. Trotzdem warten Züge nicht immer, denn ein verspäteter Zug soll nicht alle anderen aufhalten. Ein Zug aus Deutschland, der 15 Minuten oder mehr verspätet ist, kann in Basel enden, und ein Zug der SBB fährt an seiner Stelle weiter.', 'ontime'],
      ['Das Geld ist langfristig gesichert', 'Seit 2016 bezahlt ein Fonds des Bundes die Bahnstrecken, ohne Enddatum. Gut sechs Milliarden Franken fliessen pro Jahr hinein. Zuerst kommt der Unterhalt, dann der Ausbau.'],
    ],
    show: (place) => `Anzeigetafel von ${place} öffnen`,
  },
  pulse: {
    lead: 'Kurz vor der vollen Stunde kommen die Züge aus allen Richtungen an. Kurz danach fahren alle wieder ab.', arrive: 'kommen an', leave: 'fahren ab',
    probe: (m, a, l) => `Minute ${m}: ${a} kommen an, ${l} fahren ab`, picture: 'Fernverkehrszüge zwischen 7 und 19 Uhr nach Minute der Stunde',
    body: (x) => [
      `In ${x.station} kommen ${x.before} von ${x.arrivals} Fernverkehrszügen in den zehn Minuten vor der vollen oder halben Stunde an, und ${x.after} von ${x.departures} fahren in den zehn Minuten danach ab. Dazwischen steigen alle um, und einmal kurz warten genügt für jede Richtung.`,
      'In der Fahrplanung heisst ein solcher Bahnhof Knoten. Weil die Knoten im gleichen Takt schlagen, passt ein Anschluss, der am einen funktioniert, auch am nächsten.',
      'So fährt das ganze Land seit dem 23. Mai 1982: jede Stunde zur gleichen Minute, den ganzen Tag.'],
    show: (place, time) => `${place} ab ${time} beobachten`,
  },
  hubs: {
    lead: 'Ein Zug muss nur so schnell sein, dass er das nächste Treffen der Züge erreicht.', picture: 'Schnellster direkter Zug zwischen 7 und 19 Uhr, in Minuten', within: 'bis eine Stunde', beyond: 'länger', probe: (a, b, m) => `${a}–${b}: ${m} Minuten`,
    body: (x) => [
      `Zürich–Bern dauert ${x.zb} Minuten, Bern–Basel ${x.bb} und Basel–Zürich ${x.zs}. Knapp unter einer Stunde heisst: Ankunft kurz vor der nächsten vollen Stunde, rechtzeitig für alle Anschlüsse. Mit zehn Minuten mehr wären sie alle weg.`,
      'Also baute die Schweiz, was der Fahrplan brauchte. Die Neubaustrecke zwischen Mattstetten und Rothrist ging im Dezember 2004 in Betrieb und brachte Zürich–Bern unter eine Stunde. Der Grundsatz des Programms Bahn 2000: so schnell wie nötig, nicht so schnell wie möglich.'],
    show: 'Eine Stunde im ganzen Land beobachten',
  },
  stagger: {
    lead: 'Züge, die sich treffen, können nicht alle zugleich abfahren. Sie fahren nacheinander, und nur wer getrennte Wege hat, fährt zusammen.', picture: 'Fernverkehrszüge am Perron. Jeder Balken endet mit der Abfahrt', probe: (line, to, track, dep) => `${line} nach ${to}, Gleis ${track}, Abfahrt ${dep}`,
    body: (x) => [`Zwischen 8:00 und 8:15 verlassen ${x.trains} Fernverkehrszüge ${x.station}. Vor dem Bahnhof teilen sie sich wenige Gleise. Deshalb wartet jeder, bis der Weg frei ist. Ein schneller Zug fährt vor dem Zug, der auf der gleichen Strecke überall hält. Sonst bliebe er dahinter stecken.`],
    seconds: 'Die gedruckte Minute ist nicht die ganze Wahrheit', secondsPicture: 'Geplante Abfahrten nach Sekunde der Minute',
    secondsBody: (x) => `Geplant wird in Sekunden. Von den ${x.count} Abfahrten, die die SBB so genau veröffentlicht, liegen ${x.share} % etwas nach der vollen Minute, am häufigsten ${x.peak} Sekunden danach. Der Simulator verwendet diese Zeiten.`,
    probeSecond: (sec, n) => `${sec} Sekunden nach der vollen Minute: ${n} Abfahrten`, show: 'Zürich HB ab 07:59 beobachten',
  },
  meets: {
    lead: 'Auf der Strecke Luzern–Interlaken begegnen sich die Züge beider Richtungen jede Stunde an den gleichen Orten.', picture: 'Jeder Strich ist ein durchgehender Zug: Zeit nach rechts, Weg nach unten', down: 'nach Interlaken', up: 'nach Luzern', probe: (time, near) => `${time}: Zwei Züge begegnen sich bei ${near}`,
    body: ['Ein steiler Strich ist ein schneller Zug, eine flache Stufe ein Halt. Wo sich zwei Striche kreuzen, begegnen sich zwei Züge.', 'Die Strecke ist zum grössten Teil einspurig. Züge können sich also nur dort begegnen, wo es zwei Gleise gibt. Der Fahrplan wiederholt sich jede Stunde in beiden Richtungen, und mit ihm die Kreuzungen.', 'Dieses Bild heisst grafischer Fahrplan. Zuerst wird es gezeichnet, dann zeigt sich, wo ein zweites Gleis nötig ist.'],
    show: (time) => `Begegnung um ${time} beobachten`,
  },
  waiting: {
    lead: 'Der Zug kommt an, und wenige Minuten später fahren die Busse ab, oft in mehrere Täler zugleich.', leaves: 'Busse, Schiffe und Trams fahren ab', arrives: 'Züge kommen an', picture: 'Ein Punkt ist eine Abfahrt oder Ankunft', nothing: 'nichts', probe: (time, list) => `${time}: ${list}`,
    body: (x) => [
      `In ${x.place} fahren ${x.good} von ${x.all} Bussen zwischen 7 und 19 Uhr 3 bis 10 Minuten nach der Ankunft eines Zuges ab.`,
      'Zug, Bus, Tram und Schiff werden als ein Netz geplant, und ein Billett genügt für die ganze Reise, auch mit mehreren Unternehmen.'],
    show: (place, time) => `${place} ab ${time} beobachten`,
  },
  ontime: {
    lead: 'Im Simulator immer: Er fährt den Fahrplan. In Wirklichkeit fast immer.', swiss: 'SBB, alle Personenzüge, weniger als 3 Minuten verspätet', german: 'Deutsche Bahn, Fernverkehr, weniger als 6 Minuten verspätet', picture: 'Von 100 Zügen im Jahr 2025, je ein Punkt', on: 'pünktlich', late: 'verspätet',
    body: ['2025 erreichten 94,1 % der Personenzüge der SBB ihr Ziel pünktlich, mehr als in jedem Jahr zuvor. Der beste Tag in der Geschichte der SBB war der 28. Dezember 2025 mit 98,6 %.', 'Der Vergleich ist nicht exakt: Die deutsche Zahl gilt nur für den Fernverkehr, erlaubt dafür aber sechs statt drei Minuten.', 'Mit Knoten zählt Pünktlichkeit doppelt: Wegen eines verspäteten Zuges verpassen Reisende ihre Anschlüsse. Darum enthält der Fahrplan Reserven, und darum wurde er für die Westschweiz Ende 2024 neu gemacht.'],
    show: 'Sehen, wo jetzt jeder Zug sein sollte',
  },
  clock: {
    lead: 'Der Sekundenzeiger der Schweizer Bahnhofsuhr geht etwas zu schnell. Oben bleibt er stehen und wartet.', going: 'unterwegs', waits: 'wartet auf das Signal', picture: 'Das Prinzip, nicht die Uhr selbst',
    body: ['Der rote Sekundenzeiger braucht rund 58,5 Sekunden für eine Runde. Dann steht er still, bis die Hauptuhr das Signal zur vollen Minute gibt. Der Minutenzeiger springt, und der Sekundenzeiger läuft wieder los.', 'So wechseln alle Uhren im gleichen Moment die Minute, obwohl kein Sekundenzeiger genau gehen muss.', 'Der Ingenieur Hans Hilfiker entwarf die Uhr 1944 für die SBB. Der rote Zeiger in der Form einer Abfahrtskelle kam 1953 dazu.'],
  },
  einstein: {
    lead: 'Während Bern seine Uhren mit elektrischen Signalen stellte, fragte ein Patentprüfer in derselben Stadt, was «gleichzeitig» bedeutet.',
    years: [['1890', 'Bern verbindet seine öffentlichen Uhren, damit sie die gleiche Zeit zeigen.'], ['1902', 'Albert Einstein beginnt im Patentamt, im Telegrafengebäude an der Ecke Speichergasse und Genfergasse, nahe beim Bahnhof.'], ['1903', 'Er zieht an die Kramgasse 49 in der Altstadt, heute das Einstein-Haus, und wohnt dort bis 1905.'], ['1905', 'Er veröffentlicht die spezielle Relativitätstheorie. Sie erklärt die Zeit mit Uhren, die durch Lichtsignale gestellt werden, und mit einem Zug, der um 7 Uhr ankommt.'], ['1909', 'Er verlässt das Patentamt und geht an die Universität.']],
    body: ['Kam die Idee von den Uhren? In seinen Jahren im Patentamt gingen dort Gesuche für elektrisch verbundene Uhren ein, doch welche davon er prüfte, ist nicht bekannt. Der Historiker Peter Galison hält den Einfluss für wahrscheinlich. Andere weisen darauf hin, dass er nicht bewiesen ist.'],
    show: 'Die Altstadt in 3D ansehen',
  },
  alps: {
    lead: 'Die alte Strecke steigt auf 1151 Meter. Der Basistunnel bleibt unter 550.', picture: 'Erstfeld–Biasca, Höhe über Meer', mountain: 'Bergstrecke, 1882', base: 'Basistunnel, 2016', probe: (km, m) => `Bergstrecke bei km ${km}: ${m} m`, scheme: 'Basistunnel vereinfacht',
    body: (x) => ['Die Bergstrecke gewinnt in Kehrtunneln im Fels an Höhe und quert die Alpen in einem 15 Kilometer langen Tunnel. Seit Dezember 2016 fahren die meisten schnellen Züge weit darunter, im längsten Eisenbahntunnel der Welt: 57 Kilometer. Sein höchster Punkt liegt mit 549 Metern etwa so hoch wie Bern.', `Am ${x.date} nehmen ${x.base} Personenzüge den Basistunnel, ${x.mountain} fahren über den Berg.`, 'Wenn der Basistunnel unterhalten wird, springt die alte Strecke ein. Vom 11. bis 22. Januar 2027 fahren die meisten Fernverkehrszüge über den Berg und brauchen rund eine Stunde länger. Wer die Uhr auf einen dieser Tage stellt, sieht es.'],
    show: (time) => `Um ${time} mit einem Zug unter die Alpen`,
  },
  numbers: {
    lead: (date) => `Alles, was am ${date} fährt.`, services: 'Fahrten', km: 'Kilometer', modes: ['Züge', 'Tram und Metro', 'Busse', 'Schiffe', 'Standseilbahnen', 'Luftseilbahnen'], total: 'Zusammen',
    body: (x) => [`Zusammen legen sie ${x.km} Kilometer zurück. Das ist ${x.times}-mal um die Erde, an einem Tag.`, `Die längste Fahrt eines einzelnen Zuges macht der ${x.line} von ${x.from} nach ${x.to}: ${x.hours} Stunden und ${x.stops} Halte. Züge aus dem Ausland zählen ab der Grenze.`],
    show: 'Die längste Fahrt zeigen', waiting: 'Busse werden noch geladen',
  },
}

const fr: GuideTexts = {
  title: 'Guide', lead: 'Comment fonctionne le réseau suisse, montré sur l’horaire en marche.', groups: ['Premiers pas', 'Comment fonctionne l’horaire', 'Bon à savoir'],
  all: 'Tous les thèmes', close: 'Fermer le guide', next: 'Suivant', sources: 'Sources ', counted: (date) => `Compté dans l’horaire du ${date}`, noData: 'Aucun train trouvé pour ce jour', atMinute: (m) => `Minute ${m}`,
  names: {
    use: ['Utiliser le simulateur', 'Carte, temps et 3D'], kinds: ['Quel train est-ce ?', 'IC, IR, RE, S et R'],
    why: ['Pourquoi ça marche si bien', 'Huit raisons en bref'], pulse: ['Le battement de cœur', 'Pourquoi tout le monde change à l’heure pile'], hubs: ['Aussi vite que nécessaire', 'Pourquoi Zurich–Berne dure 56 minutes'], stagger: ['L’un après l’autre', 'Les départs échelonnés'], meets: ['Les trains qui se croisent toujours', 'Aux mêmes endroits, chaque heure'], waiting: ['Le bus attend déjà', 'Trains, bus et bateaux en un seul réseau'], ontime: ['« Toujours » à l’heure', 'Ce qu’il y a derrière la réputation'],
    clock: ['L’horloge qui attend', 'Un tour en 58,5 secondes'], einstein: ['Einstein et les horloges', 'Berne, 1905'], alps: ['Sous les Alpes', 'Deux chemins à travers le Gothard'], numbers: ['Une journée en chiffres', 'Comptée pour le jour affiché'],
  },
  use: {
    lead: 'Tout ce qui est à l’écran correspond au moment de l’horloge.',
    items: [
      ['Gares', 'Cliquez sur une gare, ou cherchez-la, pour ouvrir son tableau. Chaque ligne du tableau ouvre le train correspondant.'],
      ['Véhicules', 'Cliquez sur un train, un bus, un tram ou un bateau pour voir son trajet et sa vitesse. « Suivre » le garde au centre.'],
      ['Temps', 'Glissez le long de la courbe en bas pour changer l’heure, ou cliquez sur la date pour changer de jour. Le temps peut passer 10 ou 60 fois plus vite. « Maintenant » revient à l’heure suisse.'],
      ['Vue 3D', 'Le bouton 3D ouvre l’endroit au centre de la carte, avec le vrai relief et des véhicules à l’échelle. Glissez pour vous déplacer, glissez avec le bouton droit pour tourner, faites défiler pour vous approcher.'],
      ['À l’avant', '« Voyager à l’avant », dans le panneau d’un véhicule, montre la ligne devant lui, avec la vitesse, la déclivité et l’altitude. Glissez pour regarder autour. « Esc » ramène à l’extérieur.'],
      ['Moyens de transport', 'La liste sous l’horloge compte les véhicules en route en ce moment. Chaque catégorie peut être masquée.'],
      ['Touches', '« / » va à la recherche, « Esc » ferme un panneau.'],
    ],
    show: 'Voyager à l’avant de Lucerne à Interlaken',
    note: 'Le simulateur suit l’horaire officiel 2027. Il ne montre ni positions en direct ni retards, et la position d’un train entre deux arrêts est calculée.',
  },
  kinds: {
    lead: 'Les lettres disent combien de fois un train s’arrête. Sur la carte, chaque catégorie a sa couleur.',
    rows: ['InterCity et EuroCity relient les grandes villes et s’arrêtent peu. TGV, ICE, Railjet et Nightjet en font aussi partie.', 'Les InterRegio parcourent de longues distances avec plus d’arrêts. Les trains panoramiques (PE) ont la même couleur.', 'Les RegioExpress sautent les petites gares.', 'Les S-Bahn et RER forment le réseau autour d’une ville et s’arrêtent presque partout.', 'Les Regio s’arrêtent partout, souvent sur des lignes de montagne à voie étroite.'],
    today: 'courses', more: 'Sur un tableau, la voie est indiquée à droite. Les lettres après le chiffre, comme 12 A–C, sont les secteurs du quai où s’arrête un train court.', show: 'Ouvrir le tableau de Berne',
  },
  why: {
    lead: 'Huit éléments fonctionnent ensemble. Cette image montre le premier : les trains partent aux mêmes minutes, toute la journée.', picture: (place) => `Tous les trains au départ de ${place} : une ligne par heure, un point par train`, far: 'grandes lignes', near: 'trafic régional',
    goes: (line, to) => `${line} pour ${to}`, probe: (m, trains, hours, of) => `Minute ${m} : ${trains}, ${hours === of ? 'chaque heure' : `dans ${hours} heures sur ${of}`}`,
    reasons: (x) => [
      ['Toutes les heures se ressemblent', `Il suffit de connaître la minute une fois, elle vaut toute la journée. Entre 7 h et 18 h, ${x.again} des départs de trains se répètent exactement une heure plus tard : même ligne, même arrêt suivant. Dans ${x.steady} gares sur ${x.stations}, un train part à chaque heure de 6 h à 20 h.`],
      ['Tout le monde se retrouve en même temps', 'Dans les grandes gares, les trains de toutes les directions arrivent peu avant l’heure ou la demi-heure et repartent peu après. Changer de train prend quelques minutes, quelle que soit la destination.', 'pulse'],
      ['Les départs sont échelonnés', 'Des trains qui se retrouvent ne peuvent pas tous partir à la fois. Ils se suivent minute après minute, le rapide avant le lent. On compte même les 12 secondes qu’il faut au mécanicien pour réagir au signal vert.', 'stagger'],
      ['Les trains se croisent à des endroits fixes', `Sur les ${x.km} kilomètres de lignes des CFF, ${x.single} n’ont qu’une voie. Comme l’horaire se répète, les trains de sens opposé se croisent toujours aux mêmes endroits. C’est seulement là qu’il faut une deuxième voie.`, 'meets'],
      ['Bus, trams et bateaux en font partie', 'Ils partent quand le train est arrivé, et un seul billet suffit pour tout le voyage. Les petits lieux comptent aussi : dans les règles fédérales sur les transports publics, une localité existe dès 100 habitants.', 'waiting'],
      ['L’horaire vient en premier', 'La Suisse décide d’abord des correspondances qu’elle veut. Ensuite, elle construit les voies qui manquent, aussi vite que nécessaire et pas plus.', 'hubs'],
      ['On évite que les retards se propagent', 'L’horaire contient des réserves. En 2024, 98,7 % des correspondances ont été assurées, mais les trains n’attendent pas toujours : un train en retard ne doit pas retarder les autres. Un train venant d’Allemagne avec 15 minutes de retard ou plus peut s’arrêter à Bâle, et un train des CFF continue à sa place.', 'ontime'],
      ['L’argent est assuré à long terme', 'Depuis 2016, un fonds fédéral paie les lignes ferroviaires, sans date de fin. Il reçoit un peu plus de six milliards de francs par an. L’entretien passe avant les nouvelles lignes.'],
    ],
    show: (place) => `Ouvrir le tableau de ${place}`,
  },
  pulse: {
    lead: 'Peu avant l’heure pile, les trains arrivent de toutes les directions. Peu après, tous repartent.', arrive: 'arrivent', leave: 'partent',
    probe: (m, a, l) => `Minute ${m} : ${a} arrivent, ${l} partent`, picture: 'Trains grandes lignes entre 7 h et 19 h selon la minute',
    body: (x) => [
      `À ${x.station}, ${x.before} trains grandes lignes sur ${x.arrivals} arrivent dans les dix minutes avant l’heure ou la demi-heure, et ${x.after} sur ${x.departures} partent dans les dix minutes qui suivent. Entre-temps, tout le monde change de train, et une courte attente suffit pour toutes les directions.`,
      'Les planificateurs appellent une telle gare un nœud. Comme les nœuds battent ensemble, une correspondance qui fonctionne dans l’un fonctionne aussi dans le suivant.',
      'Tout le pays roule ainsi depuis le 23 mai 1982 : aux mêmes minutes, chaque heure, toute la journée.'],
    show: (place, time) => `Observer ${place} dès ${time}`,
  },
  hubs: {
    lead: 'Un train doit seulement être assez rapide pour atteindre le prochain rendez-vous des trains.', picture: 'Train direct le plus rapide entre 7 h et 19 h, en minutes', within: 'jusqu’à une heure', beyond: 'plus long', probe: (a, b, m) => `${a}–${b} : ${m} minutes`,
    body: (x) => [
      `Zurich–Berne dure ${x.zb} minutes, Berne–Bâle ${x.bb} et Bâle–Zurich ${x.zs}. Un peu moins d’une heure, c’est arriver juste avant l’heure suivante, à temps pour toutes les correspondances. Avec dix minutes de plus, elles seraient toutes parties.`,
      'La Suisse a donc construit ce dont l’horaire avait besoin. La nouvelle ligne entre Mattstetten et Rothrist a ouvert en décembre 2004 et a fait passer Zurich–Berne sous l’heure. Le principe du programme Rail 2000 : aussi vite que nécessaire, pas aussi vite que possible.'],
    show: 'Observer une heure dans tout le pays',
  },
  stagger: {
    lead: 'Des trains qui se rejoignent ne peuvent pas tous repartir en même temps. Ils partent l’un après l’autre, et seuls ceux dont les voies sont séparées partent ensemble.', picture: 'Trains grandes lignes à quai. Chaque barre se termine au départ', probe: (line, to, track, dep) => `${line} pour ${to}, voie ${track}, départ ${dep}`,
    body: (x) => [`Entre 8 h 00 et 8 h 15, ${x.trains} trains grandes lignes quittent ${x.station}. À la sortie de la gare, ils se partagent quelques voies. Chacun attend donc que la voie soit libre. Un train rapide part avant celui qui s’arrête partout sur la même ligne. Sinon, il resterait bloqué derrière.`],
    seconds: 'La minute imprimée n’est pas toute la vérité', secondsPicture: 'Départs prévus selon la seconde de la minute',
    secondsBody: (x) => `Les planificateurs comptent en secondes. Sur les ${x.count} départs que les CFF publient avec cette précision, ${x.share} % sont prévus un peu après la minute pleine, le plus souvent de ${x.peak} secondes. Le simulateur utilise ces temps.`,
    probeSecond: (sec, n) => `${sec} secondes après la minute : ${n} départs`, show: 'Observer Zürich HB dès 07:59',
  },
  meets: {
    lead: 'Sur la ligne de Lucerne à Interlaken, les trains des deux sens se croisent chaque heure aux mêmes endroits.', picture: 'Chaque trait est un train direct : le temps vers la droite, la distance vers le bas', down: 'vers Interlaken', up: 'vers Lucerne', probe: (time, near) => `${time} : deux trains se croisent près de ${near}`,
    body: ['Un trait raide est un train rapide, une marche plate est un arrêt. Là où deux traits se coupent, deux trains se croisent.', 'La ligne est en grande partie à voie unique. Les trains ne peuvent donc se croiser que là où il y en a deux. L’horaire se répète chaque heure dans les deux sens, et les croisements aussi.', 'Cette image s’appelle un horaire graphique. On la dessine d’abord, puis on voit où une deuxième voie est nécessaire.'],
    show: (time) => `Observer le croisement de ${time}`,
  },
  waiting: {
    lead: 'Le train arrive et, quelques minutes plus tard, les bus partent, souvent vers plusieurs vallées à la fois.', leaves: 'Bus, bateaux et trams partent', arrives: 'Les trains arrivent', picture: 'Un point est un départ ou une arrivée', nothing: 'rien', probe: (time, list) => `${time} : ${list}`,
    body: (x) => [
      `À ${x.place}, ${x.good} bus sur ${x.all} entre 7 h et 19 h partent 3 à 10 minutes après l’arrivée d’un train.`,
      'Trains, bus, trams et bateaux sont planifiés comme un seul réseau, et un seul billet suffit pour tout le voyage, même avec plusieurs entreprises.'],
    show: (place, time) => `Observer ${place} dès ${time}`,
  },
  ontime: {
    lead: 'Dans le simulateur, toujours : il suit l’horaire. En réalité, presque.', swiss: 'CFF, tous les trains voyageurs, moins de 3 minutes de retard', german: 'Deutsche Bahn, grandes lignes, moins de 6 minutes de retard', picture: 'Sur 100 trains en 2025, un point chacun', on: 'à l’heure', late: 'en retard',
    body: ['En 2025, 94,1 % des trains voyageurs des CFF ont atteint leur destination à l’heure, plus que toutes les années précédentes. Le meilleur jour de l’histoire des CFF a été le 28 décembre 2025, avec 98,6 %.', 'La comparaison n’est pas exacte : le chiffre allemand ne concerne que les grandes lignes, mais il admet six minutes au lieu de trois.', 'Avec des nœuds, la ponctualité compte double. Un train en retard fait manquer des correspondances. C’est pourquoi l’horaire contient des réserves, et pourquoi il a été refait pour la Suisse romande fin 2024.'],
    show: 'Voir où chaque train devrait être maintenant',
  },
  clock: {
    lead: 'L’aiguille des secondes d’une horloge de gare suisse va un peu trop vite. En haut, elle s’arrête et attend.', going: 'en route', waits: 'attend le signal', picture: 'Le principe, pas l’horloge elle-même',
    body: ['L’aiguille rouge fait le tour en 58,5 secondes environ. Puis elle s’immobilise jusqu’à ce que l’horloge mère donne le signal de la minute pleine. L’aiguille des minutes saute, et celle des secondes repart.', 'Toutes les horloges changent ainsi de minute au même instant, sans qu’aucune aiguille des secondes doive être exacte.', 'L’ingénieur Hans Hilfiker a dessiné l’horloge pour les CFF en 1944. L’aiguille rouge, en forme de palette de départ, a suivi en 1953.'],
  },
  einstein: {
    lead: 'Pendant que Berne réglait ses horloges par signal électrique, un expert en brevets de la même ville se demandait ce que veut dire « en même temps ».',
    years: [['1890', 'Berne relie ses horloges publiques pour qu’elles indiquent la même heure.'], ['1902', 'Albert Einstein commence au bureau des brevets, dans le bâtiment du télégraphe à l’angle de la Speichergasse et de la Genfergasse, près de la gare.'], ['1903', 'Il s’installe à la Kramgasse 49 dans la vieille ville, aujourd’hui la Maison d’Einstein, et y habite jusqu’en 1905.'], ['1905', 'Il publie la relativité restreinte. Elle explique le temps avec des horloges réglées par des signaux lumineux, et avec un train qui arrive à 7 heures.'], ['1909', 'Il quitte le bureau des brevets pour l’université.']],
    body: ['Les horloges lui ont-elles donné l’idée ? Des demandes de brevets pour des horloges reliées par signaux électriques sont passées par ce bureau pendant ces années, mais on ne sait pas lesquelles il a examinées. L’historien Peter Galison juge l’influence probable. D’autres rappellent qu’elle n’est pas prouvée.'],
    show: 'Voir la vieille ville en 3D',
  },
  alps: {
    lead: 'L’ancienne ligne monte à 1151 mètres. Le tunnel de base reste sous 550.', picture: 'D’Erstfeld à Biasca, altitude', mountain: 'Ligne de montagne, 1882', base: 'Tunnel de base, 2016', probe: (km, m) => `Ligne de montagne au km ${km} : ${m} m`, scheme: 'Tunnel de base simplifié',
    body: (x) => ['La ligne de montagne gagne de l’altitude par des boucles dans la roche et traverse les Alpes dans un tunnel de 15 kilomètres. Depuis décembre 2016, la plupart des trains rapides passent loin en dessous, dans le plus long tunnel ferroviaire du monde : 57 kilomètres. Son point le plus haut, à 549 mètres, est à peu près à l’altitude de Berne.', `Le ${x.date}, ${x.base} trains voyageurs empruntent le tunnel de base et ${x.mountain} passent par la montagne.`, 'Pendant l’entretien du tunnel de base, l’ancienne ligne prend le relais. Du 11 au 22 janvier 2027, la plupart des trains grandes lignes passent par la montagne et mettent environ une heure de plus. Réglez l’horloge sur l’un de ces jours pour le voir.'],
    show: (time) => `Suivre un train sous les Alpes à ${time}`,
  },
  numbers: {
    lead: (date) => `Tout ce qui roule le ${date}.`, services: 'Courses', km: 'Kilomètres', modes: ['Trains', 'Trams et métro', 'Bus', 'Bateaux', 'Funiculaires', 'Téléphériques'], total: 'Ensemble',
    body: (x) => [`Ensemble, ils parcourent ${x.km} kilomètres. C’est ${x.times} fois le tour de la Terre, en un jour.`, `Le plus long trajet d’un seul train est celui du ${x.line} de ${x.from} à ${x.to} : ${x.hours} heures et ${x.stops} arrêts. Les trains de l’étranger comptent depuis la frontière.`],
    show: 'Montrer le plus long trajet', waiting: 'Les bus sont en cours de chargement',
  },
}

const it: GuideTexts = {
  title: 'Guida', lead: 'Come funziona la rete svizzera, mostrato sull’orario in corso.', groups: ['Primi passi', 'Come funziona l’orario', 'Da sapere'],
  all: 'Tutti i temi', close: 'Chiudere la guida', next: 'Avanti', sources: 'Fonti', counted: (date) => `Contato nell’orario ${il(date, 'del ', 'dell’')}`, noData: 'Nessun treno trovato per questo giorno', atMinute: (m) => `Minuto ${m}`,
  names: {
    use: ['Usare il simulatore', 'Mappa, tempo e 3D'], kinds: ['Che treno è?', 'IC, IR, RE, S e R'],
    why: ['Perché funziona così bene', 'Otto ragioni in breve'], pulse: ['Il battito del cuore', 'Perché tutti cambiano treno all’ora esatta'], hubs: ['Veloce quanto serve', 'Perché Zurigo–Berna dura 56 minuti'], stagger: ['Uno dopo l’altro', 'Partenze scaglionate'], meets: ['Treni che si incontrano sempre', 'Negli stessi luoghi, ogni ora'], waiting: ['L’autobus aspetta già', 'Treni, autobus e battelli in un’unica rete'], ontime: ['«Sempre» puntuali', 'Che cosa c’è dietro la fama'],
    clock: ['L’orologio che aspetta', 'Un giro in 58,5 secondi'], einstein: ['Einstein e gli orologi', 'Berna, 1905'], alps: ['Sotto le Alpi', 'Due vie attraverso il San Gottardo'], numbers: ['Un giorno in cifre', 'Contato per il giorno mostrato'],
  },
  use: {
    lead: 'Tutto ciò che è sullo schermo corrisponde al momento dell’orologio.',
    items: [
      ['Stazioni', 'Cliccare su una stazione, o cercarla, per aprire il suo tabellone. Ogni riga del tabellone apre il treno corrispondente.'],
      ['Veicoli', 'Cliccare su un treno, autobus, tram o battello per vederne il viaggio e la velocità. «Seguire» lo tiene al centro.'],
      ['Tempo', 'Trascinare lungo la curva in basso per cambiare l’ora, o cliccare sulla data per cambiare giorno. Il tempo può scorrere 10 o 60 volte più veloce. «Adesso» riporta all’ora svizzera.'],
      ['Vista 3D', 'Il pulsante 3D apre il luogo al centro della mappa, con il rilievo reale e i veicoli in scala. Trascinare per spostarsi, trascinare con il tasto destro per girare, scorrere per avvicinarsi.'],
      ['Davanti', '«Viaggiare davanti», nel pannello di un veicolo, mostra la linea che ha davanti, con velocità, pendenza e altitudine. Trascinare per guardarsi intorno. «Esc» riporta all’esterno.'],
      ['Mezzi di trasporto', 'L’elenco sotto l’orologio conta i veicoli in viaggio in questo momento. Ogni tipo si può nascondere.'],
      ['Tasti', '«/» porta alla ricerca, «Esc» chiude un pannello.'],
    ],
    show: 'Viaggiare davanti da Lucerna a Interlaken',
    note: 'Il simulatore segue l’orario ufficiale 2027. Non mostra posizioni in tempo reale né ritardi, e la posizione di un treno tra due fermate è calcolata.',
  },
  kinds: {
    lead: 'Le lettere dicono quante volte un treno si ferma. Sulla mappa ogni tipo ha il suo colore.',
    rows: ['InterCity ed EuroCity collegano le grandi città e fermano poco. Anche TGV, ICE, Railjet e Nightjet contano qui.', 'Gli InterRegio percorrono lunghe distanze con più fermate. I treni panoramici (PE) hanno lo stesso colore.', 'I RegioExpress saltano le stazioni piccole.', 'Le linee S-Bahn formano la rete attorno a una città e fermano quasi ovunque.', 'I Regio fermano ovunque, molti su ferrovie di montagna a scartamento ridotto.'],
    today: 'corse', more: 'Sul tabellone il binario è indicato a destra. Le lettere dopo il numero, come 12 A–C, sono i settori del marciapiede dove si ferma un treno corto.', show: 'Aprire il tabellone di Berna',
  },
  why: {
    lead: 'Otto elementi lavorano insieme. Questa immagine mostra il primo: i treni partono agli stessi minuti, tutto il giorno.', picture: (place) => `Tutti i treni in partenza da ${place}: una riga per ora, un punto per treno`, far: 'lunga percorrenza', near: 'traffico regionale',
    goes: (line, to) => `${line} per ${to}`, probe: (m, trains, hours, of) => `Minuto ${m}: ${trains}, ${hours === of ? 'ogni ora' : `in ${hours} ore su ${of}`}`,
    reasons: (x) => [
      ['Ogni ora è uguale', `Basta conoscere il minuto una volta, e vale tutto il giorno. Tra le 7 e le 18, il ${x.again} delle partenze dei treni si ripete esattamente un’ora dopo: stessa linea, stessa fermata successiva. In ${x.steady} stazioni su ${x.stations} parte un treno in ogni singola ora dalle 6 alle 20.`],
      ['Tutti si incontrano nello stesso momento', 'Nelle grandi stazioni i treni da tutte le direzioni arrivano poco prima dell’ora o della mezz’ora e ripartono poco dopo. Cambiare treno richiede pochi minuti, qualunque sia la destinazione.', 'pulse'],
      ['Le partenze sono scaglionate', 'I treni che si incontrano non possono partire tutti insieme. Si seguono minuto dopo minuto, il veloce prima del lento. Si contano perfino i 12 secondi che servono al macchinista per reagire al segnale verde.', 'stagger'],
      ['I treni si incrociano in luoghi fissi', `Dei ${x.km} chilometri di linee delle FFS, ${x.single} hanno un solo binario. Poiché l’orario si ripete, i treni in direzioni opposte si incontrano sempre negli stessi luoghi. Solo lì serve un secondo binario.`, 'meets'],
      ['Autobus, tram e battelli ne fanno parte', 'Partono quando il treno è arrivato, e un solo biglietto basta per tutto il viaggio. Contano anche i luoghi piccoli: nelle regole federali sui trasporti pubblici una località è tale da 100 abitanti.', 'waiting'],
      ['Prima viene l’orario', 'La Svizzera decide prima quali coincidenze vuole. Poi costruisce i binari che mancano: veloce quanto serve, non di più.', 'hubs'],
      ['Si evita che i ritardi si propaghino', 'L’orario contiene riserve. Nel 2024 è riuscito il 98,7 % delle coincidenze, ma i treni non aspettano sempre: un treno in ritardo non deve rallentare gli altri. Un treno dalla Germania con 15 minuti di ritardo o più può terminare a Basilea, e un treno delle FFS prosegue al suo posto.', 'ontime'],
      ['Il denaro è assicurato a lungo termine', 'Dal 2016 un fondo federale paga le linee ferroviarie, senza data di scadenza. Riceve poco più di sei miliardi di franchi all’anno. Prima viene la manutenzione, poi le nuove linee.'],
    ],
    show: (place) => `Aprire il tabellone di ${place}`,
  },
  pulse: {
    lead: 'Poco prima dell’ora esatta i treni arrivano da ogni direzione. Poco dopo ripartono tutti.', arrive: 'arrivano', leave: 'partono',
    probe: (m, a, l) => `Minuto ${m}: ${a} arrivano, ${l} partono`, picture: 'Treni a lunga percorrenza tra le 7 e le 19 per minuto dell’ora',
    body: (x) => [
      `A ${x.station}, ${x.before} treni a lunga percorrenza su ${x.arrivals} arrivano nei dieci minuti prima dell’ora o della mezz’ora, e ${x.after} su ${x.departures} partono nei dieci minuti dopo. Nel frattempo tutti cambiano treno, e una breve attesa basta per ogni direzione.`,
      'Chi pianifica l’orario chiama una stazione così un nodo. Poiché i nodi battono insieme, una coincidenza che funziona in uno funziona anche nel successivo.',
      'Tutto il Paese viaggia così dal 23 maggio 1982: agli stessi minuti, ogni ora, tutto il giorno.'],
    show: (place, time) => `Osservare ${place} dalle ${time}`,
  },
  hubs: {
    lead: 'Un treno deve solo essere abbastanza veloce da raggiungere il prossimo incontro dei treni.', picture: 'Treno diretto più veloce tra le 7 e le 19, in minuti', within: 'fino a un’ora', beyond: 'più lungo', probe: (a, b, m) => `${a}–${b}: ${m} minuti`,
    body: (x) => [
      `Zurigo–Berna dura ${x.zb} minuti, Berna–Basilea ${x.bb} e Basilea–Zurigo ${x.zs}. Poco meno di un’ora significa arrivare appena prima dell’ora successiva, in tempo per ogni coincidenza. Con dieci minuti in più sarebbero tutte perse.`,
      'Così la Svizzera ha costruito ciò che serviva all’orario. La nuova linea tra Mattstetten e Rothrist è stata aperta nel dicembre 2004 e ha portato Zurigo–Berna sotto l’ora. Il principio del programma Ferrovia 2000: veloce quanto serve, non quanto si può.'],
    show: 'Osservare un’ora in tutto il Paese',
  },
  stagger: {
    lead: 'I treni che si incontrano non possono ripartire tutti insieme. Partono uno dopo l’altro, e solo chi ha vie separate parte insieme.', picture: 'Treni a lunga percorrenza al marciapiede. Ogni barra finisce alla partenza', probe: (line, to, track, dep) => `${line} per ${to}, binario ${track}, parte alle ${dep}`,
    body: (x) => [`Tra le 8:00 e le 8:15, ${x.trains} treni a lunga percorrenza lasciano ${x.station}. Fuori dalla stazione condividono pochi binari, perciò ognuno aspetta che la via sia libera. Un treno veloce parte prima di quello che ferma ovunque sulla stessa linea. Altrimenti resterebbe bloccato dietro.`],
    seconds: 'Il minuto stampato non è tutta la verità', secondsPicture: 'Partenze previste per secondo del minuto',
    secondsBody: (x) => `Si pianifica al secondo. Delle ${x.count} partenze che le FFS pubblicano con questa precisione, il ${x.share} % è previsto poco dopo il minuto intero, il più delle volte di ${x.peak} secondi. Il simulatore usa questi tempi.`,
    probeSecond: (sec, n) => `${sec} secondi dopo il minuto: ${n} partenze`, show: 'Osservare Zürich HB dalle 07:59',
  },
  meets: {
    lead: 'Sulla linea da Lucerna a Interlaken i treni delle due direzioni si incrociano ogni ora negli stessi luoghi.', picture: 'Ogni tratto è un treno diretto: il tempo verso destra, la distanza verso il basso', down: 'verso Interlaken', up: 'verso Lucerna', probe: (time, near) => `${time}: due treni si incrociano presso ${near}`,
    body: ['Un tratto ripido è un treno veloce, un gradino piatto è una fermata. Dove due tratti si intersecano, due treni si incrociano.', 'La linea è in gran parte a binario unico, quindi i treni possono incrociarsi solo dove i binari sono due. L’orario si ripete ogni ora nelle due direzioni, e con esso gli incroci.', 'Questa immagine si chiama orario grafico. Prima la si disegna, poi si vede dove serve un secondo binario.'],
    show: (time) => `Osservare l’incrocio delle ${time}`,
  },
  waiting: {
    lead: 'Il treno arriva e pochi minuti dopo partono gli autobus, spesso verso più valli insieme.', leaves: 'Partono autobus, battelli e tram', arrives: 'Arrivano i treni', picture: 'Un punto è una partenza o un arrivo', nothing: 'nulla', probe: (time, list) => `${time}: ${list}`,
    body: (x) => [
      `A ${x.place}, ${x.good} autobus su ${x.all} tra le 7 e le 19 partono da 3 a 10 minuti dopo l’arrivo di un treno.`,
      'Treni, autobus, tram e battelli sono pianificati come un’unica rete, e un solo biglietto basta per tutto il viaggio, anche con più imprese.'],
    show: (place, time) => `Osservare ${place} dalle ${time}`,
  },
  ontime: {
    lead: 'Nel simulatore sempre: segue l’orario. Nella realtà quasi.', swiss: 'FFS, tutti i treni viaggiatori, meno di 3 minuti di ritardo', german: 'Deutsche Bahn, lunga percorrenza, meno di 6 minuti di ritardo', picture: 'Su 100 treni nel 2025, un punto ciascuno', on: 'puntuali', late: 'in ritardo',
    body: ['Nel 2025 il 94,1 % dei treni viaggiatori delle FFS è arrivato a destinazione puntuale, più che in ogni anno precedente. Il giorno migliore nella storia delle FFS è stato il 28 dicembre 2025, con il 98,6 %.', 'Il confronto non è esatto: la cifra tedesca riguarda solo la lunga percorrenza, ma ammette sei minuti invece di tre.', 'Con i nodi la puntualità conta doppio. Un treno in ritardo fa perdere le coincidenze. Per questo l’orario contiene riserve, e per questo è stato rifatto per la Svizzera romanda alla fine del 2024.'],
    show: 'Vedere dove dovrebbe essere ora ogni treno',
  },
  clock: {
    lead: 'La lancetta dei secondi di un orologio di stazione svizzero va un po’ troppo veloce. In alto si ferma e aspetta.', going: 'in viaggio', waits: 'aspetta il segnale', picture: 'Il principio, non l’orologio stesso',
    body: ['La lancetta rossa compie un giro in circa 58,5 secondi. Poi resta ferma finché l’orologio principale dà il segnale del minuto intero. La lancetta dei minuti scatta e quella dei secondi riparte.', 'Così tutti gli orologi cambiano minuto nello stesso istante, senza che nessuna lancetta dei secondi debba essere esatta.', 'L’ingegnere Hans Hilfiker disegnò l’orologio per le FFS nel 1944. La lancetta rossa, a forma di paletta di partenza, arrivò nel 1953.'],
  },
  einstein: {
    lead: 'Mentre Berna regolava i suoi orologi con segnali elettrici, un esaminatore di brevetti della stessa città si chiedeva che cosa significhi «nello stesso momento».',
    years: [['1890', 'Berna collega i suoi orologi pubblici, perché mostrino la stessa ora.'], ['1902', 'Albert Einstein inizia all’ufficio brevetti, nell’edificio del telegrafo all’angolo tra Speichergasse e Genfergasse, vicino alla stazione.'], ['1903', 'Si trasferisce alla Kramgasse 49 nella città vecchia, oggi Casa di Einstein, e vi abita fino al 1905.'], ['1905', 'Pubblica la relatività ristretta. Spiega il tempo con orologi regolati da segnali luminosi, e con un treno che arriva alle 7.'], ['1909', 'Lascia l’ufficio brevetti per l’università.']],
    body: ['Sono stati gli orologi a dargli l’idea? In quegli anni passarono dall’ufficio brevetti domande per orologi collegati da segnali elettrici, ma non si sa quali esaminò lui. Lo storico Peter Galison ritiene probabile l’influenza. Altri ricordano che non è dimostrata.'],
    show: 'Vedere la città vecchia in 3D',
  },
  alps: {
    lead: 'La vecchia linea sale a 1151 metri. La galleria di base resta sotto i 550.', picture: 'Da Erstfeld a Biasca, altitudine', mountain: 'Linea di montagna, 1882', base: 'Galleria di base, 2016', probe: (km, m) => `Linea di montagna al km ${km}: ${m} m`, scheme: 'Galleria di base semplificata',
    body: (x) => ['La linea di montagna sale con gallerie elicoidali nella roccia e attraversa le Alpi in una galleria di 15 chilometri. Dal dicembre 2016 la maggior parte dei treni veloci passa molto più in basso, nella galleria ferroviaria più lunga del mondo: 57 chilometri. Il suo punto più alto, a 549 metri, è circa all’altezza di Berna.', `${il(x.date, 'Il ', 'L’')} ${x.base} treni viaggiatori usano la galleria di base e ${x.mountain} passano dalla montagna.`, 'Quando la galleria di base è in manutenzione, subentra la vecchia linea. Dall’11 al 22 gennaio 2027 la maggior parte dei treni a lunga percorrenza passa dalla montagna e impiega circa un’ora in più. Basta regolare l’orologio su uno di questi giorni per vederlo.'],
    show: (time) => `Seguire un treno sotto le Alpi alle ${time}`,
  },
  numbers: {
    lead: (date) => `Tutto ciò che viaggia ${il(date, 'il ', 'l’')}.`, services: 'Corse', km: 'Chilometri', modes: ['Treni', 'Tram e metropolitana', 'Autobus', 'Battelli', 'Funicolari', 'Funivie'], total: 'Insieme',
    body: (x) => [`Insieme percorrono ${x.km} chilometri. Sono ${x.times} giri della Terra, in un giorno.`, `Il viaggio più lungo di un singolo treno è quello del ${x.line} da ${x.from} a ${x.to}: ${x.hours} ore e ${x.stops} fermate. I treni dall’estero contano dal confine.`],
    show: 'Mostrare il viaggio più lungo', waiting: 'Gli autobus si stanno ancora caricando',
  },
}

export const GUIDE: Record<Language, GuideTexts> = { en, de, fr, it }

/** Where the facts that are not in the timetable come from. */
export const SOURCES: Partial<Record<PageId, [string, string][]>> = {
  why: [['SBB: network', 'https://reporting.sbb.ch/en/infrastructures'], ['Swissinfo: planning', 'https://www.swissinfo.ch/eng/democracy/the-swiss-timetable-is-due-to-meticulous-planning/34102496'], ['The Local: connections', 'https://www.thelocal.ch/20250210/what-is-the-secret-behind-the-famous-punctuality-of-swiss-trains'], ['SRF: waiting', 'https://www.srf.ch/news/schweiz/sbb-die-puenktlichste-bahn-europas'], ['t-online: Basel', 'https://www.t-online.de/mobilitaet/aktuelles/id_100221356/deutsche-bahn-verspaetungen-in-der-schweiz-sorgen-fuer-aerger.html'], ['Federal Office of Transport: rail fund', 'https://www.bav.admin.ch/dam/de/sd-web/tlkcmJtKrVZO/faktenblatt-bif-d.pdf'], ['Passenger transport ordinance, Art. 5', 'https://res.cloudinary.com/adminch/image/private/s--8afGErnz--/v1730778302/Bundespublikationen/745-11d.pdf']],
  pulse: [['Swiss Federal Council, 19 March 1982', 'https://entscheidsuche.ch/docs/CH_VB/CH_VB_001_81-536_1982-03-19.pdf']],
  hubs: [['Wikipedia: Rail 2000', 'https://en.wikipedia.org/wiki/Rail_2000'], ['Swissinfo', 'https://www.swissinfo.ch/eng/archive-banking-fintech/railway-revolution/4663002']],
  stagger: [['SBB Open Data', 'https://data.sbb.ch']],
  waiting: [['ch.ch', 'https://www.ch.ch/en/vehicles-and-traffic/public-transport']],
  ontime: [['Swissinfo', 'https://www.swissinfo.ch/eng/swiss-politics/swiss-federal-railways-reports-record-punctuality-in-2025/90842888'], ['Deutsche Bahn', 'https://www.deutschebahn.com/resource/blob/13792052/bdef59b876537ee9fb47f0e2c59f9270/DB-Presseinformation-Bilanz-2025-data.pdf'], ['SRF', 'https://www.srf.ch/news/schweiz/sbb-die-puenktlichste-bahn-europas']],
  clock: [['Wikipedia: Swiss railway clock', 'https://en.wikipedia.org/wiki/Swiss_railway_clock']],
  einstein: [['IGE/IPI', 'https://www.ige.ch/en/about-us/the-history-of-the-ipi/einstein/einstein-in-bern'], ['Physics Today', 'https://physicstoday.aip.org/reviews/einsteins-clocks-poincares-maps-empires-of-time'], ['Physics World', 'https://physicsworld.com/a/railways-and-the-roots-of-relativity/']],
  alps: [['SBB', 'https://news.sbb.ch/de/01a2843b-f149-799c-98e1-4538a516cff3/gotthard-basistunnel-langintervalle-fuer-den-unterhalt'], ['Wikipedia: Gotthard Base Tunnel', 'https://en.wikipedia.org/wiki/Gotthard_Base_Tunnel'], ['Wikipedia: Gotthard Tunnel', 'https://en.wikipedia.org/wiki/Gotthard_Tunnel']],
}
