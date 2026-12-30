export type TrackTheme = 'park' | 'desert' | 'street' | 'marina' | 'forest' | 'airfield' | 'mountain' | 'dunes' | 'urban';

export interface TrackDef {
  id: string;
  round: number;
  gpName: string;
  shortName: string;
  circuitName: string;
  city: string;
  country: string;
  countryCode: string;
  flag: string;
  /** Official circuit length in metres. */
  length: number;
  /** Scheduled grand prix distance in laps. */
  laps: number;
  corners: number;
  lapRecord: { time: string; driver: string; year: number } | null;
  sprint: boolean;
  night: boolean;
  theme: TrackTheme;
  /** Half of the racing surface width, in metres. */
  halfWidth: number;
  /** Run-off / service area between the white line and the barrier, in metres. */
  runoff: number;
  abrasion: number;
  date: string;
  blurb: string;
  /** What lies beyond the kerb: asphalt, gravel or a mix that follows the corners. */
  runoffStyle?: 'asphalt' | 'gravel' | 'mixed';
  /** Private maps made in Map Builder. */
  isCustom?: boolean;
  customGeometry?: [number, number][];
  customUpdatedAt?: number;
}

/**
 * The 24-round calendar as announced by the FIA and Formula 1 for 2026.
 * (In the real season the April Bahrain and Saudi Arabian rounds were cancelled;
 * Bahrain was later run at Sepang and Jeddah was not replaced.)
 */
export const TRACKS: TrackDef[] = [
  {
    id: 'australia', round: 1, gpName: 'Australian Grand Prix', shortName: 'Australia', circuitName: 'Albert Park Circuit',
    city: 'Melbourne', country: 'Australia', countryCode: 'AUS', flag: '🇦🇺', length: 5278, laps: 58, corners: 14,
    lapRecord: { time: '1:19.813', driver: 'Charles Leclerc', year: 2024 }, sprint: false, night: false, theme: 'park',
    halfWidth: 7.0, runoff: 3.8, abrasion: 1.03, date: '6–8 MAR', blurb: 'Fast, flowing parkland opener around Albert Park Lake.',
  },
  {
    id: 'china', round: 2, gpName: 'Chinese Grand Prix', shortName: 'China', circuitName: 'Shanghai International Circuit',
    city: 'Shanghai', country: 'China', countryCode: 'CHN', flag: '🇨🇳', length: 5451, laps: 56, corners: 16,
    lapRecord: { time: '1:32.238', driver: 'Michael Schumacher', year: 2004 }, sprint: true, night: false, theme: 'park',
    halfWidth: 7.0, runoff: 5.0, abrasion: 1.08, date: '13–15 MAR', blurb: 'The snaking back straight and the tightening spiral at Turn 1.',
  },
  {
    id: 'japan', round: 3, gpName: 'Japanese Grand Prix', shortName: 'Japan', circuitName: 'Suzuka International Racing Course',
    city: 'Suzuka', country: 'Japan', countryCode: 'JPN', flag: '🇯🇵', length: 5807, laps: 53, corners: 18,
    lapRecord: { time: '1:30.983', driver: 'Lewis Hamilton', year: 2019 }, sprint: false, night: false, theme: 'forest',
    halfWidth: 6.8, runoff: 4.6, abrasion: 1.10, date: '27–29 MAR', blurb: 'The Esses, the crossover and 130R — a drivers’ favourite.',
  },
  {
    id: 'bahrain', round: 4, gpName: 'Bahrain Grand Prix', shortName: 'Bahrain', circuitName: 'Bahrain International Circuit',
    city: 'Sakhir', country: 'Bahrain', countryCode: 'BHR', flag: '🇧🇭', length: 5412, laps: 57, corners: 15,
    lapRecord: { time: '1:31.447', driver: 'Pedro de la Rosa', year: 2005 }, sprint: false, night: true, theme: 'desert',
    halfWidth: 7.0, runoff: 5.2, abrasion: 1.12, date: '10–12 APR', blurb: 'Desert floodlights, long straights and heavy braking.',
  },
  {
    id: 'saudi', round: 5, gpName: 'Saudi Arabian Grand Prix', shortName: 'Saudi Arabia', circuitName: 'Jeddah Corniche Circuit',
    city: 'Jeddah', country: 'Saudi Arabia', countryCode: 'KSA', flag: '🇸🇦', length: 6175, laps: 50, corners: 27,
    lapRecord: { time: '1:30.734', driver: 'Lewis Hamilton', year: 2021 }, sprint: false, night: true, theme: 'marina',
    halfWidth: 6.5, runoff: 2.2, runoffStyle: 'asphalt', abrasion: 0.95, date: '17–19 APR', blurb: 'The fastest street circuit in the world, flat-out by the Red Sea.',
  },
  {
    id: 'miami', round: 6, gpName: 'Miami Grand Prix', shortName: 'Miami', circuitName: 'Miami International Autodrome',
    city: 'Miami Gardens', country: 'United States', countryCode: 'USA', flag: '🇺🇸', length: 5412, laps: 57, corners: 19,
    lapRecord: { time: '1:29.708', driver: 'Max Verstappen', year: 2023 }, sprint: true, night: false, theme: 'marina',
    halfWidth: 7.0, runoff: 3.4, runoffStyle: 'mixed', abrasion: 1.02, date: '1–3 MAY', blurb: 'A high-speed blast around the Hard Rock Stadium campus.',
  },
  {
    id: 'canada', round: 7, gpName: 'Canadian Grand Prix', shortName: 'Canada', circuitName: 'Circuit Gilles-Villeneuve',
    city: 'Montréal', country: 'Canada', countryCode: 'CAN', flag: '🇨🇦', length: 4361, laps: 70, corners: 14,
    lapRecord: { time: '1:13.078', driver: 'Valtteri Bottas', year: 2019 }, sprint: true, night: false, theme: 'park',
    halfWidth: 6.8, runoff: 3.4, abrasion: 0.95, date: '22–24 MAY', blurb: 'Stop-start island circuit where the walls are always close.',
  },
  {
    id: 'monaco', round: 8, gpName: 'Monaco Grand Prix', shortName: 'Monaco', circuitName: 'Circuit de Monaco',
    city: 'Monte Carlo', country: 'Monaco', countryCode: 'MON', flag: '🇲🇨', length: 3337, laps: 78, corners: 19,
    lapRecord: { time: '1:12.909', driver: 'Lewis Hamilton', year: 2021 }, sprint: false, night: false, theme: 'marina',
    halfWidth: 5.6, runoff: 1.8, runoffStyle: 'asphalt', abrasion: 0.85, date: '5–7 JUN', blurb: 'The crown jewel: no margin for error in Monte Carlo.',
  },
  {
    id: 'barcelona', round: 9, gpName: 'Barcelona-Catalunya Grand Prix', shortName: 'Barcelona', circuitName: 'Circuit de Barcelona-Catalunya',
    city: 'Montmeló', country: 'Spain', countryCode: 'ESP', flag: '🇪🇸', length: 4655, laps: 66, corners: 14,
    lapRecord: { time: '1:16.330', driver: 'Max Verstappen', year: 2023 }, sprint: false, night: false, theme: 'park',
    halfWidth: 6.8, runoff: 4.6, abrasion: 1.08, date: '12–14 JUN', blurb: 'The aerodynamic reference track, with a long final sector.',
  },
  {
    id: 'austria', round: 10, gpName: 'Austrian Grand Prix', shortName: 'Austria', circuitName: 'Red Bull Ring',
    city: 'Spielberg', country: 'Austria', countryCode: 'AUT', flag: '🇦🇹', length: 4318, laps: 71, corners: 10,
    lapRecord: { time: '1:05.619', driver: 'Carlos Sainz', year: 2020 }, sprint: false, night: false, theme: 'mountain',
    halfWidth: 6.4, runoff: 4.4, abrasion: 1.02, date: '26–28 JUN', blurb: 'Short, steep and spectacular in the Styrian Alps.',
  },
  {
    id: 'britain', round: 11, gpName: 'British Grand Prix', shortName: 'Great Britain', circuitName: 'Silverstone Circuit',
    city: 'Silverstone', country: 'United Kingdom', countryCode: 'GBR', flag: '🇬🇧', length: 5891, laps: 52, corners: 18,
    lapRecord: { time: '1:27.097', driver: 'Max Verstappen', year: 2020 }, sprint: true, night: false, theme: 'airfield',
    halfWidth: 7.3, runoff: 5.2, abrasion: 1.12, date: '3–5 JUL', blurb: 'Maggotts, Becketts and Chapel — high-speed history on an old airfield.',
  },
  {
    id: 'belgium', round: 12, gpName: 'Belgian Grand Prix', shortName: 'Belgium', circuitName: 'Circuit de Spa-Francorchamps',
    city: 'Stavelot', country: 'Belgium', countryCode: 'BEL', flag: '🇧🇪', length: 7004, laps: 44, corners: 19,
    lapRecord: { time: '1:44.701', driver: 'Lewis Hamilton', year: 2020 }, sprint: false, night: false, theme: 'forest',
    halfWidth: 7.5, runoff: 5.6, abrasion: 1.06, date: '17–19 JUL', blurb: 'Eau Rouge, Raidillon and the longest lap on the calendar.',
  },
  {
    id: 'hungary', round: 13, gpName: 'Hungarian Grand Prix', shortName: 'Hungary', circuitName: 'Hungaroring',
    city: 'Budapest', country: 'Hungary', countryCode: 'HUN', flag: '🇭🇺', length: 4381, laps: 70, corners: 14,
    lapRecord: { time: '1:16.627', driver: 'Lewis Hamilton', year: 2020 }, sprint: false, night: false, theme: 'park',
    halfWidth: 6.3, runoff: 4.0, abrasion: 1.0, date: '24–26 JUL', blurb: 'A tight, twisty amphitheatre just outside Budapest.',
  },
  {
    id: 'netherlands', round: 14, gpName: 'Dutch Grand Prix', shortName: 'Netherlands', circuitName: 'Circuit Zandvoort',
    city: 'Zandvoort', country: 'Netherlands', countryCode: 'NED', flag: '🇳🇱', length: 4259, laps: 72, corners: 14,
    lapRecord: { time: '1:11.097', driver: 'Lewis Hamilton', year: 2021 }, sprint: true, night: false, theme: 'dunes',
    halfWidth: 6.4, runoff: 3.4, abrasion: 1.04, date: '21–23 AUG', blurb: 'Banked corners and blind crests in the coastal dunes.',
  },
  {
    id: 'italy', round: 15, gpName: 'Italian Grand Prix', shortName: 'Italy', circuitName: 'Autodromo Nazionale Monza',
    city: 'Monza', country: 'Italy', countryCode: 'ITA', flag: '🇮🇹', length: 5793, laps: 53, corners: 11,
    lapRecord: { time: '1:21.046', driver: 'Rubens Barrichello', year: 2004 }, sprint: false, night: false, theme: 'park',
    halfWidth: 6.8, runoff: 4.8, abrasion: 0.90, date: '4–6 SEP', blurb: 'The Temple of Speed. Flat-out, slipstreaming and late braking.',
  },
  {
    id: 'madrid', round: 16, gpName: 'Spanish Grand Prix', shortName: 'Madrid', circuitName: 'Circuito de Madring',
    city: 'Madrid', country: 'Spain', countryCode: 'ESP', flag: '🇪🇸', length: 5474, laps: 57, corners: 22,
    lapRecord: null, sprint: false, night: false, theme: 'urban',
    halfWidth: 6.5, runoff: 2.6, runoffStyle: 'asphalt', abrasion: 1.02, date: '11–13 SEP', blurb: 'A brand-new test around the IFEMA exhibition centre and Valdebebas.',
  },
  {
    id: 'azerbaijan', round: 17, gpName: 'Azerbaijan Grand Prix', shortName: 'Azerbaijan', circuitName: 'Baku City Circuit',
    city: 'Baku', country: 'Azerbaijan', countryCode: 'AZE', flag: '🇦🇿', length: 6003, laps: 51, corners: 20,
    lapRecord: { time: '1:43.009', driver: 'Charles Leclerc', year: 2019 }, sprint: false, night: false, theme: 'street',
    halfWidth: 6.7, runoff: 2.4, runoffStyle: 'asphalt', abrasion: 0.88, date: '25–27 SEP', blurb: 'Castle walls, a 2.2 km flat-out run and the tightest turns in F1.',
  },
  {
    id: 'singapore', round: 18, gpName: 'Singapore Grand Prix', shortName: 'Singapore', circuitName: 'Marina Bay Street Circuit',
    city: 'Singapore', country: 'Singapore', countryCode: 'SGP', flag: '🇸🇬', length: 4928, laps: 62, corners: 19,
    lapRecord: { time: '1:35.867', driver: 'Lewis Hamilton', year: 2023 }, sprint: true, night: true, theme: 'marina',
    halfWidth: 6.4, runoff: 2.3, runoffStyle: 'asphalt', abrasion: 1.0, date: '9–11 OCT', blurb: 'A humid, floodlit street fight beneath the Marina Bay skyline.',
  },
  {
    id: 'austin', round: 19, gpName: 'United States Grand Prix', shortName: 'United States', circuitName: 'Circuit of the Americas',
    city: 'Austin', country: 'United States', countryCode: 'USA', flag: '🇺🇸', length: 5514, laps: 56, corners: 20,
    lapRecord: { time: '1:36.169', driver: 'Charles Leclerc', year: 2019 }, sprint: false, night: false, theme: 'desert',
    halfWidth: 7.4, runoff: 5.0, abrasion: 1.08, date: '23–25 OCT', blurb: 'The steep climb to Turn 1 and the Esses of the Texas Hill Country.',
  },
  {
    id: 'mexico', round: 20, gpName: 'Mexico City Grand Prix', shortName: 'Mexico', circuitName: 'Autódromo Hermanos Rodríguez',
    city: 'Mexico City', country: 'Mexico', countryCode: 'MEX', flag: '🇲🇽', length: 4304, laps: 71, corners: 17,
    lapRecord: { time: '1:17.774', driver: 'Valtteri Bottas', year: 2021 }, sprint: false, night: false, theme: 'park',
    halfWidth: 7.0, runoff: 4.0, abrasion: 0.95, date: '30 OCT–1 NOV', blurb: 'Thin air, a huge run to Turn 1 and the roaring Foro Sol stadium.',
  },
  {
    id: 'brazil', round: 21, gpName: 'São Paulo Grand Prix', shortName: 'Brazil', circuitName: 'Autódromo José Carlos Pace — Interlagos',
    city: 'São Paulo', country: 'Brazil', countryCode: 'BRA', flag: '🇧🇷', length: 4309, laps: 71, corners: 15,
    lapRecord: { time: '1:10.540', driver: 'Valtteri Bottas', year: 2018 }, sprint: false, night: false, theme: 'park',
    halfWidth: 6.8, runoff: 3.6, abrasion: 1.0, date: '6–8 NOV', blurb: 'An anticlockwise rollercoaster with the famous Senna S.',
  },
  {
    id: 'lasvegas', round: 22, gpName: 'Las Vegas Grand Prix', shortName: 'Las Vegas', circuitName: 'Las Vegas Strip Circuit',
    city: 'Las Vegas', country: 'United States', countryCode: 'USA', flag: '🇺🇸', length: 6201, laps: 50, corners: 17,
    lapRecord: { time: '1:35.490', driver: 'Oscar Piastri', year: 2023 }, sprint: false, night: true, theme: 'street',
    halfWidth: 6.9, runoff: 2.6, runoffStyle: 'asphalt', abrasion: 0.90, date: '19–21 NOV', blurb: 'Neon, a 1.9 km Strip straight and cold desert air at midnight.',
  },
  {
    id: 'qatar', round: 23, gpName: 'Qatar Grand Prix', shortName: 'Qatar', circuitName: 'Lusail International Circuit',
    city: 'Lusail', country: 'Qatar', countryCode: 'QAT', flag: '🇶🇦', length: 5380, laps: 57, corners: 16,
    lapRecord: { time: '1:24.319', driver: 'Max Verstappen', year: 2023 }, sprint: false, night: true, theme: 'desert',
    halfWidth: 6.9, runoff: 4.6, abrasion: 1.12, date: '27–29 NOV', blurb: 'A flowing, fast sweep under the Lusail floodlights.',
  },
  {
    id: 'abudhabi', round: 24, gpName: 'Abu Dhabi Grand Prix', shortName: 'Abu Dhabi', circuitName: 'Yas Marina Circuit',
    city: 'Abu Dhabi', country: 'United Arab Emirates', countryCode: 'UAE', flag: '🇦🇪', length: 5281, laps: 58, corners: 16,
    lapRecord: { time: '1:25.637', driver: 'Max Verstappen', year: 2021 }, sprint: false, night: true, theme: 'marina',
    halfWidth: 6.9, runoff: 3.8, abrasion: 0.98, date: '4–6 DEC', blurb: 'The season finale, under the lights at Yas Marina.',
  },
];

export const TRACK_MAP: Record<string, TrackDef> = Object.fromEntries(TRACKS.map((t) => [t.id, t]));
export const TRACK_IDS: string[] = TRACKS.map((t) => t.id);

export function getTrack(id: string): TrackDef {
  return TRACK_MAP[id] ?? TRACKS[0];
}

export function formatLapRecord(rec: TrackDef['lapRecord']): string {
  if (!rec) return 'Debut 2026';
  return `${rec.time} · ${rec.driver.split(' ').slice(-1)[0]} ’${String(rec.year).slice(2)}`;
}

export function trackDistanceLabel(def: TrackDef, laps: number): string {
  return `${laps} ${laps === 1 ? 'LAP' : 'LAPS'} · ${((def.length * laps) / 1000).toFixed(2)} KM`;
}
