import { signal } from '@preact/signals'

export const LANGUAGES = ['en', 'de', 'fr', 'it'] as const
export type Language = (typeof LANGUAGES)[number]

const en = {
  title: 'Swiss Network Simulator', unofficial: 'Unofficial project, not affiliated with SBB CFF FFS or any other transport company.',
  loading: 'Loading the 2027 timetable', failed: 'The timetable could not be loaded. Check your connection and reload the page.',
  trains: 'Trains', trams: 'Trams and metro', buses: 'Buses', boats: 'Boats', cables: 'Cable cars, funiculars',
  groups: ['Long distance', 'InterRegio', 'RegioExpress', 'S-Bahn', 'Regional', 'Tram, metro', 'Bus', 'Boat', 'Cable car, funicular'],
  search: 'Search for a station', noResults: 'No station found', busiest: 'Busiest stations', hint: 'Select a station for its board, or a vehicle on the map to see its journey.',
  departures: 'Departures', arrivals: 'Arrivals', local: 'Bus, tram, boat', track: 'track', from: 'from', noBoard: 'Nothing in the next 12 hours', busLoading: 'Loading buses',
  ride: 'Ride at the front', outsideView: 'Outside view', lookAhead: 'Look ahead', sea: 'm above sea level', slope: 'slope', lookAround: 'Drag to look around', tooFast: 'Too fast for this view',
  now: 'Now', pause: 'Pause', play: 'Play', speed: 'Speed', date: 'Date', time: 'Time of day', liveTime: 'Swiss time now', close: 'Close', back: 'Back', follow: 'Follow', following: 'Following', three: '3D view', flat: 'Back to the map', threeLoading: 'Loading the landscape …', threeFailed: 'The 3D view cannot be opened on this device.', zoomIn: 'Zoom in', zoomOut: 'Zoom out', whole: 'Whole country',
  theme: 'Light or dark', themes: { auto: 'Follows the sun', light: 'Light', dark: 'Dark' }, language: 'Language', layers: 'Vehicles',
  kmh: 'km/h, calculated', nextStop: 'next stop', atStop: 'at', arrived: 'arrived at', starts: 'starts from', toGo: 'km to next stop', service: 'No.', planned: 'Usual planned formation', typical: 'Formation not published',
  coaches: { L: 'locomotive', '1': 'first class', '2': 'second class', X: 'first and second class', R: 'restaurant', F: 'family coach', S: 'sleeping car', C: 'couchette', M: 'class of each car not published' } as Record<string, string>,
  guide: 'Guide', guideHint: 'The heartbeat of the timetable, trains that always meet, buses that wait, and more.', backToGuide: 'Back to the guide',
  outside: 'This date is outside the timetable, so the nearest day is shown.', offMap: 'Currently outside the mapped area',
}
export type Texts = typeof en

const de: Texts = {
  title: 'Swiss Network Simulator', unofficial: 'Inoffizielles Projekt, ohne Verbindung zu SBB CFF FFS oder anderen Transportunternehmen.',
  loading: 'Fahrplan 2027 wird geladen', failed: 'Der Fahrplan konnte nicht geladen werden. Verbindung prüfen und Seite neu laden.',
  trains: 'Züge', trams: 'Tram und Metro', buses: 'Busse', boats: 'Schiffe', cables: 'Seil- und Standseilbahnen',
  groups: ['Fernverkehr', 'InterRegio', 'RegioExpress', 'S-Bahn', 'Regionalverkehr', 'Tram, Metro', 'Bus', 'Schiff', 'Seil-, Standseilbahn'],
  search: 'Bahnhof oder Haltestelle suchen', noResults: 'Keine Haltestelle gefunden', busiest: 'Grösste Bahnhöfe', hint: 'Bahnhof wählen für die Anzeigetafel, oder ein Fahrzeug auf der Karte für seine Fahrt.',
  departures: 'Abfahrt', arrivals: 'Ankunft', local: 'Bus, Tram, Schiff', track: 'Gleis', from: 'von', noBoard: 'Nichts in den nächsten 12 Stunden', busLoading: 'Busse werden geladen',
  ride: 'Vorne mitfahren', outsideView: 'Aussenansicht', lookAhead: 'Blick nach vorn', sea: 'm ü. M.', slope: 'Neigung', lookAround: 'Ziehen, um sich umzusehen', tooFast: 'Zu schnell für diese Ansicht',
  now: 'Jetzt', pause: 'Pause', play: 'Start', speed: 'Tempo', date: 'Datum', time: 'Tageszeit', liveTime: 'Aktuelle Schweizer Zeit', close: 'Schliessen', back: 'Zurück', follow: 'Folgen', following: 'Folgt', three: '3D-Ansicht', flat: 'Zurück zur Karte', threeLoading: 'Landschaft wird geladen …', threeFailed: 'Die 3D-Ansicht kann auf diesem Gerät nicht geöffnet werden.', zoomIn: 'Vergrössern', zoomOut: 'Verkleinern', whole: 'Ganze Schweiz',
  theme: 'Hell oder dunkel', themes: { auto: 'Nach Sonnenstand', light: 'Hell', dark: 'Dunkel' }, language: 'Sprache', layers: 'Fahrzeuge',
  kmh: 'km/h, berechnet', nextStop: 'nächster Halt', atStop: 'in', arrived: 'angekommen in', starts: 'ab', toGo: 'km bis zum nächsten Halt', service: 'Nr.', planned: 'Übliche geplante Formation', typical: 'Formation nicht veröffentlicht',
  coaches: { L: 'Lokomotive', '1': '1. Klasse', '2': '2. Klasse', X: '1. und 2. Klasse', R: 'Restaurant', F: 'Familienwagen', S: 'Schlafwagen', C: 'Liegewagen', M: 'Klasse der Wagen nicht veröffentlicht' },
  guide: 'Guide', guideHint: 'Der Herzschlag des Fahrplans, Züge, die sich immer treffen, Busse, die warten, und mehr.', backToGuide: 'Zurück zum Guide',
  outside: 'Dieses Datum liegt ausserhalb des Fahrplans. Gezeigt wird der nächstgelegene Tag.', offMap: 'Zurzeit ausserhalb der Karte',
}

const fr: Texts = {
  title: 'Swiss Network Simulator', unofficial: 'Projet non officiel, sans lien avec SBB CFF FFS ni aucune autre entreprise de transport.',
  loading: 'Chargement de l’horaire 2027', failed: 'L’horaire n’a pas pu être chargé. Vérifiez la connexion et rechargez la page.',
  trains: 'Trains', trams: 'Trams et métro', buses: 'Bus', boats: 'Bateaux', cables: 'Téléphériques, funiculaires',
  groups: ['Grandes lignes', 'InterRegio', 'RegioExpress', 'S-Bahn / RER', 'Trafic régional', 'Tram, métro', 'Bus', 'Bateau', 'Téléphérique, funiculaire'],
  search: 'Chercher une gare ou un arrêt', noResults: 'Aucun arrêt trouvé', busiest: 'Gares principales', hint: 'Choisissez une gare pour son tableau, ou un véhicule sur la carte pour son trajet.',
  departures: 'Départs', arrivals: 'Arrivées', local: 'Bus, tram, bateau', track: 'voie', from: 'de', noBoard: 'Rien dans les 12 prochaines heures', busLoading: 'Chargement des bus',
  ride: "Voyager à l'avant", outsideView: 'Vue extérieure', lookAhead: 'Regarder devant', sea: 'm d’altitude', slope: 'déclivité', lookAround: 'Glisser pour regarder autour', tooFast: 'Trop rapide pour cette vue',
  now: 'Maintenant', pause: 'Pause', play: 'Lecture', speed: 'Vitesse', date: 'Date', time: 'Heure', liveTime: 'Heure suisse actuelle', close: 'Fermer', back: 'Retour', follow: 'Suivre', following: 'Suivi', three: 'Vue 3D', flat: 'Retour à la carte', threeLoading: 'Chargement du paysage …', threeFailed: 'La vue 3D ne peut pas s’ouvrir sur cet appareil.', zoomIn: 'Agrandir', zoomOut: 'Réduire', whole: 'Toute la Suisse',
  theme: 'Clair ou sombre', themes: { auto: 'Selon le soleil', light: 'Clair', dark: 'Sombre' }, language: 'Langue', layers: 'Véhicules',
  kmh: 'km/h, calculé', nextStop: 'prochain arrêt', atStop: 'à', arrived: 'arrivé à', starts: 'au départ de', toGo: 'km jusqu’au prochain arrêt', service: 'N°', planned: 'Composition habituelle prévue', typical: 'Composition non publiée',
  coaches: { L: 'locomotive', '1': '1re classe', '2': '2e classe', X: '1re et 2e classe', R: 'restaurant', F: 'voiture familles', S: 'voiture-lits', C: 'voiture-couchettes', M: 'classe des voitures non publiée' },
  guide: 'Guide', guideHint: 'Le battement de cœur de l’horaire, les trains qui se croisent toujours, les bus qui attendent, et plus.', backToGuide: 'Retour au guide',
  outside: 'Cette date est hors de l’horaire. Le jour le plus proche est affiché.', offMap: 'Actuellement hors de la carte',
}

const it: Texts = {
  title: 'Swiss Network Simulator', unofficial: 'Progetto non ufficiale, senza legami con SBB CFF FFS o altre imprese di trasporto.',
  loading: 'Caricamento dell’orario 2027', failed: 'Impossibile caricare l’orario. Controllare la connessione e ricaricare la pagina.',
  trains: 'Treni', trams: 'Tram e metropolitana', buses: 'Autobus', boats: 'Battelli', cables: 'Funivie, funicolari',
  groups: ['Lunga percorrenza', 'InterRegio', 'RegioExpress', 'S-Bahn', 'Traffico regionale', 'Tram, metropolitana', 'Autobus', 'Battello', 'Funivia, funicolare'],
  search: 'Cercare una stazione o fermata', noResults: 'Nessuna fermata trovata', busiest: 'Stazioni principali', hint: 'Scegliere una stazione per il tabellone, o un veicolo sulla carta per il suo viaggio.',
  departures: 'Partenze', arrivals: 'Arrivi', local: 'Bus, tram, battello', track: 'binario', from: 'da', noBoard: 'Nulla nelle prossime 12 ore', busLoading: 'Caricamento degli autobus',
  ride: 'Viaggiare davanti', outsideView: 'Vista esterna', lookAhead: 'Guardare avanti', sea: 'm s.l.m.', slope: 'pendenza', lookAround: 'Trascina per guardarti intorno', tooFast: 'Troppo veloce per questa vista',
  now: 'Adesso', pause: 'Pausa', play: 'Avvia', speed: 'Velocità', date: 'Data', time: 'Ora', liveTime: 'Ora svizzera attuale', close: 'Chiudere', back: 'Indietro', follow: 'Seguire', following: 'Seguito', three: 'Vista 3D', flat: 'Torna alla mappa', threeLoading: 'Caricamento del paesaggio …', threeFailed: 'La vista 3D non può essere aperta su questo dispositivo.', zoomIn: 'Ingrandire', zoomOut: 'Ridurre', whole: 'Tutta la Svizzera',
  theme: 'Chiaro o scuro', themes: { auto: 'Secondo il sole', light: 'Chiaro', dark: 'Scuro' }, language: 'Lingua', layers: 'Veicoli',
  kmh: 'km/h, calcolati', nextStop: 'prossima fermata', atStop: 'a', arrived: 'arrivato a', starts: 'in partenza da', toGo: 'km alla prossima fermata', service: 'N.', planned: 'Composizione abituale prevista', typical: 'Composizione non pubblicata',
  coaches: { L: 'locomotiva', '1': '1a classe', '2': '2a classe', X: '1a e 2a classe', R: 'ristorante', F: 'carrozza famiglia', S: 'vagone letto', C: 'carrozza cuccette', M: 'classe delle carrozze non pubblicata' },
  guide: 'Guida', guideHint: 'Il battito dell’orario, treni che si incontrano sempre, autobus che aspettano, e altro.', backToGuide: 'Torna alla guida',
  outside: 'Questa data è fuori dall’orario. Viene mostrato il giorno più vicino.', offMap: 'Attualmente fuori dalla carta',
}

export const TEXTS: Record<Language, Texts> = { en, de, fr, it }
const stored = typeof localStorage === 'undefined' ? null : localStorage.getItem('language')
const guess = typeof navigator === 'undefined' ? [] : [stored, ...navigator.languages].map((l) => l?.slice(0, 2))
export const language = signal<Language>((guess.find((l) => LANGUAGES.includes(l as Language)) as Language) ?? 'en')
export const t = () => TEXTS[language.value]
/** Swiss conventions in every language, e.g. 24-hour clock and apostrophes in numbers. */
export const locale = () => `${language.value}-CH`
export function setLanguage(l: Language) { language.value = l; localStorage.setItem('language', l); document.documentElement.lang = l }
