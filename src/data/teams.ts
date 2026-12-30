export interface Team {
  id: string;
  name: string;
  shortName: string;
  code: string;
  base: string;
  chassis: string;
  powerUnit: string;
  principal: string;
  /** Main broadcast colour. */
  color: string;
  /** Secondary broadcast colour. */
  color2: string;
  accent: string;
  textOnColor: string;
  /** Base lap-time delta versus the fastest 2026 package (seconds). */
  paceDelta: number;
  livery: {
    primary: string;
    secondary: string;
    accent: string;
    dark: string;
    pattern: 'silver' | 'rosso' | 'papaya' | 'bull' | 'toro' | 'racing' | 'alpine' | 'haas' | 'audi' | 'williams' | 'cadillac'
      | 'stripe' | 'split' | 'chevron' | 'solar';
  };
}

export interface Driver {
  id: string;
  name: string;
  firstName: string;
  lastName: string;
  code: string;
  number: number;
  country: string;
  flag: string;
  teamId: string;
  rating: number;
  /** Intra-team pace delta versus the team leader (seconds per lap). */
  delta: number;
  helmet: [string, string, string];
}

export const TEAMS: Team[] = [
  {
    id: 'mercedes', name: 'Mercedes-AMG Petronas', shortName: 'Mercedes', code: 'MER',
    base: 'Brackley, United Kingdom', chassis: 'W17', powerUnit: 'Mercedes', principal: 'Toto Wolff',
    color: '#00D2BE', color2: '#0B0E11', accent: '#C9CED3', textOnColor: '#04110F', paceDelta: 0.0,
    livery: { primary: '#0B0E11', secondary: '#00D2BE', accent: '#C9CED3', dark: '#050709', pattern: 'silver' },
  },
  {
    id: 'ferrari', name: 'Scuderia Ferrari', shortName: 'Ferrari', code: 'FER',
    base: 'Maranello, Italy', chassis: 'SF-26', powerUnit: 'Ferrari', principal: 'Frédéric Vasseur',
    color: '#E8002D', color2: '#FFF4E6', accent: '#FFE600', textOnColor: '#FFFFFF', paceDelta: 0.14,
    livery: { primary: '#E10600', secondary: '#FFF4E6', accent: '#131313', dark: '#8F0300', pattern: 'rosso' },
  },
  {
    id: 'redbull', name: 'Oracle Red Bull Racing', shortName: 'Red Bull', code: 'RBR',
    base: 'Milton Keynes, United Kingdom', chassis: 'RB22', powerUnit: 'Red Bull Ford', principal: 'Laurent Mekies',
    color: '#2C5BD6', color2: '#E21D2C', accent: '#FFD400', textOnColor: '#FFFFFF', paceDelta: 0.22,
    livery: { primary: '#1D3E9E', secondary: '#E21D2C', accent: '#FFD400', dark: '#0B153C', pattern: 'bull' },
  },
  {
    id: 'mclaren', name: 'McLaren Racing', shortName: 'McLaren', code: 'MCL',
    base: 'Woking, United Kingdom', chassis: 'MCL40', powerUnit: 'Mercedes', principal: 'Andrea Stella',
    color: '#FF8000', color2: '#111317', accent: '#47C7FC', textOnColor: '#15110A', paceDelta: 0.24,
    livery: { primary: '#FF8000', secondary: '#111317', accent: '#47C7FC', dark: '#101216', pattern: 'papaya' },
  },
  {
    id: 'racingbulls', name: 'Visa Cash App Racing Bulls', shortName: 'Racing Bulls', code: 'VRB',
    base: 'Faenza, Italy', chassis: 'VCARB03', powerUnit: 'Red Bull Ford', principal: 'Alan Permane',
    color: '#E9EDF3', color2: '#E10600', accent: '#1B2D68', textOnColor: '#101216', paceDelta: 0.48,
    livery: { primary: '#F4F6F9', secondary: '#E10600', accent: '#1B2D68', dark: '#11141B', pattern: 'toro' },
  },
  {
    id: 'alpine', name: 'BWT Alpine F1 Team', shortName: 'Alpine', code: 'ALP',
    base: 'Enstone, United Kingdom', chassis: 'A526', powerUnit: 'Mercedes', principal: 'Flavio Briatore',
    color: '#0093CC', color2: '#FF87BC', accent: '#FFFFFF', textOnColor: '#FFFFFF', paceDelta: 0.60,
    livery: { primary: '#0B5BC4', secondary: '#FF87BC', accent: '#35B6FF', dark: '#082763', pattern: 'alpine' },
  },
  {
    id: 'haas', name: 'MoneyGram Haas F1 Team', shortName: 'Haas', code: 'HAA',
    base: 'Kannapolis, United States', chassis: 'VF-26', powerUnit: 'Ferrari', principal: 'Ayao Komatsu',
    color: '#F2F2F2', color2: '#E6002D', accent: '#16181D', textOnColor: '#111317', paceDelta: 0.66,
    livery: { primary: '#F3F4F6', secondary: '#E6002D', accent: '#16181D', dark: '#111317', pattern: 'haas' },
  },
  {
    id: 'audi', name: 'Audi F1 Team', shortName: 'Audi', code: 'AUD',
    base: 'Hinwil, Switzerland', chassis: 'R26', powerUnit: 'Audi', principal: 'Jonathan Wheatley',
    color: '#B7BCC3', color2: '#F50537', accent: '#0E1014', textOnColor: '#0B0D10', paceDelta: 0.70,
    livery: { primary: '#B9BEC5', secondary: '#F50537', accent: '#0D0F12', dark: '#0B0D10', pattern: 'audi' },
  },
  {
    id: 'williams', name: 'Atlassian Williams Racing', shortName: 'Williams', code: 'WIL',
    base: 'Grove, United Kingdom', chassis: 'FW48', powerUnit: 'Mercedes', principal: 'James Vowles',
    color: '#1868DB', color2: '#47C7FC', accent: '#FFFFFF', textOnColor: '#FFFFFF', paceDelta: 0.74,
    livery: { primary: '#0B4FC4', secondary: '#47C7FC', accent: '#F4F6FA', dark: '#071D4C', pattern: 'williams' },
  },
  {
    id: 'astonmartin', name: 'Aston Martin Aramco', shortName: 'Aston Martin', code: 'AMR',
    base: 'Silverstone, United Kingdom', chassis: 'AMR26', powerUnit: 'Honda', principal: 'Adrian Newey',
    color: '#00A37A', color2: '#CEDC00', accent: '#CEDC00', textOnColor: '#FFFFFF', paceDelta: 0.82,
    livery: { primary: '#006B5F', secondary: '#CEDC00', accent: '#0B3B35', dark: '#04221E', pattern: 'racing' },
  },
  {
    id: 'cadillac', name: 'Cadillac Formula 1 Team', shortName: 'Cadillac', code: 'CAD',
    base: 'Silverstone / Indianapolis', chassis: 'MAC-26', powerUnit: 'Ferrari', principal: 'Graeme Lowdon',
    color: '#D9DDE3', color2: '#C8102E', accent: '#1F3A93', textOnColor: '#0E1014', paceDelta: 0.90,
    livery: { primary: '#101318', secondary: '#E8EAEE', accent: '#C8102E', dark: '#050608', pattern: 'cadillac' },
  },
];

export const DRIVERS: Driver[] = [
  // Mercedes
  { id: 'antonelli', name: 'Kimi Antonelli', firstName: 'Kimi', lastName: 'Antonelli', code: 'ANT', number: 12, country: 'Italy', flag: '🇮🇹', teamId: 'mercedes', rating: 96, delta: -0.02, helmet: ['#00D2BE', '#E10600', '#F5F7FA'] },
  { id: 'russell', name: 'George Russell', firstName: 'George', lastName: 'Russell', code: 'RUS', number: 63, country: 'United Kingdom', flag: '🇬🇧', teamId: 'mercedes', rating: 94, delta: 0.02, helmet: ['#0B0E11', '#00D2BE', '#F5F7FA'] },
  // Ferrari
  { id: 'leclerc', name: 'Charles Leclerc', firstName: 'Charles', lastName: 'Leclerc', code: 'LEC', number: 16, country: 'Monaco', flag: '🇲🇨', teamId: 'ferrari', rating: 94, delta: -0.01, helmet: ['#E10600', '#FFFFFF', '#111111'] },
  { id: 'hamilton', name: 'Lewis Hamilton', firstName: 'Lewis', lastName: 'Hamilton', code: 'HAM', number: 44, country: 'United Kingdom', flag: '🇬🇧', teamId: 'ferrari', rating: 93, delta: 0.02, helmet: ['#FFE600', '#E10600', '#111111'] },
  // Red Bull
  { id: 'verstappen', name: 'Max Verstappen', firstName: 'Max', lastName: 'Verstappen', code: 'VER', number: 3, country: 'Netherlands', flag: '🇳🇱', teamId: 'redbull', rating: 97, delta: -0.05, helmet: ['#1D3E9E', '#E21D2C', '#F5F7FA'] },
  { id: 'hadjar', name: 'Isack Hadjar', firstName: 'Isack', lastName: 'Hadjar', code: 'HAD', number: 6, country: 'France', flag: '🇫🇷', teamId: 'redbull', rating: 86, delta: 0.12, helmet: ['#F5F7FA', '#1D3E9E', '#FFD400'] },
  // McLaren
  { id: 'norris', name: 'Lando Norris', firstName: 'Lando', lastName: 'Norris', code: 'NOR', number: 1, country: 'United Kingdom', flag: '🇬🇧', teamId: 'mclaren', rating: 94, delta: -0.01, helmet: ['#FF8000', '#111317', '#FFE600'] },
  { id: 'piastri', name: 'Oscar Piastri', firstName: 'Oscar', lastName: 'Piastri', code: 'PIA', number: 81, country: 'Australia', flag: '🇦🇺', teamId: 'mclaren', rating: 92, delta: 0.05, helmet: ['#111317', '#FF8000', '#47C7FC'] },
  // Racing Bulls
  { id: 'lawson', name: 'Liam Lawson', firstName: 'Liam', lastName: 'Lawson', code: 'LAW', number: 30, country: 'New Zealand', flag: '🇳🇿', teamId: 'racingbulls', rating: 81, delta: -0.01, helmet: ['#F5F7FA', '#E10600', '#1B2D68'] },
  { id: 'lindblad', name: 'Arvid Lindblad', firstName: 'Arvid', lastName: 'Lindblad', code: 'LIN', number: 41, country: 'United Kingdom', flag: '🇬🇧', teamId: 'racingbulls', rating: 79, delta: 0.05, helmet: ['#1B2D68', '#F5F7FA', '#E10600'] },
  // Alpine
  { id: 'gasly', name: 'Pierre Gasly', firstName: 'Pierre', lastName: 'Gasly', code: 'GAS', number: 10, country: 'France', flag: '🇫🇷', teamId: 'alpine', rating: 85, delta: -0.02, helmet: ['#0B5BC4', '#FF87BC', '#FFFFFF'] },
  { id: 'colapinto', name: 'Franco Colapinto', firstName: 'Franco', lastName: 'Colapinto', code: 'COL', number: 43, country: 'Argentina', flag: '🇦🇷', teamId: 'alpine', rating: 82, delta: 0.06, helmet: ['#35B6FF', '#FFFFFF', '#FF87BC'] },
  // Haas
  { id: 'bearman', name: 'Oliver Bearman', firstName: 'Oliver', lastName: 'Bearman', code: 'BEA', number: 87, country: 'United Kingdom', flag: '🇬🇧', teamId: 'haas', rating: 84, delta: -0.02, helmet: ['#F5F7FA', '#E6002D', '#111317'] },
  { id: 'ocon', name: 'Esteban Ocon', firstName: 'Esteban', lastName: 'Ocon', code: 'OCO', number: 31, country: 'France', flag: '🇫🇷', teamId: 'haas', rating: 82, delta: 0.03, helmet: ['#111317', '#E6002D', '#F5F7FA'] },
  // Audi
  { id: 'hulkenberg', name: 'Nico Hülkenberg', firstName: 'Nico', lastName: 'Hülkenberg', code: 'HUL', number: 27, country: 'Germany', flag: '🇩🇪', teamId: 'audi', rating: 84, delta: -0.01, helmet: ['#B9BEC5', '#F50537', '#0D0F12'] },
  { id: 'bortoleto', name: 'Gabriel Bortoleto', firstName: 'Gabriel', lastName: 'Bortoleto', code: 'BOR', number: 5, country: 'Brazil', flag: '🇧🇷', teamId: 'audi', rating: 82, delta: 0.03, helmet: ['#FFE600', '#0B8A3E', '#F5F7FA'] },
  // Williams
  { id: 'sainz', name: 'Carlos Sainz', firstName: 'Carlos', lastName: 'Sainz', code: 'SAI', number: 55, country: 'Spain', flag: '🇪🇸', teamId: 'williams', rating: 86, delta: -0.02, helmet: ['#E10600', '#FFD400', '#0B4FC4'] },
  { id: 'albon', name: 'Alex Albon', firstName: 'Alex', lastName: 'Albon', code: 'ALB', number: 23, country: 'Thailand', flag: '🇹🇭', teamId: 'williams', rating: 84, delta: 0.02, helmet: ['#F5F7FA', '#0B4FC4', '#E10600'] },
  // Aston Martin
  { id: 'alonso', name: 'Fernando Alonso', firstName: 'Fernando', lastName: 'Alonso', code: 'ALO', number: 14, country: 'Spain', flag: '🇪🇸', teamId: 'astonmartin', rating: 89, delta: -0.04, helmet: ['#0B5BD3', '#FFE600', '#006B5F'] },
  { id: 'stroll', name: 'Lance Stroll', firstName: 'Lance', lastName: 'Stroll', code: 'STR', number: 18, country: 'Canada', flag: '🇨🇦', teamId: 'astonmartin', rating: 81, delta: 0.08, helmet: ['#101214', '#CEDC00', '#006B5F'] },
  // Cadillac
  { id: 'perez', name: 'Sergio Pérez', firstName: 'Sergio', lastName: 'Pérez', code: 'PER', number: 11, country: 'Mexico', flag: '🇲🇽', teamId: 'cadillac', rating: 83, delta: -0.02, helmet: ['#F5F7FA', '#C8102E', '#101318'] },
  { id: 'bottas', name: 'Valtteri Bottas', firstName: 'Valtteri', lastName: 'Bottas', code: 'BOT', number: 77, country: 'Finland', flag: '🇫🇮', teamId: 'cadillac', rating: 82, delta: 0.03, helmet: ['#101318', '#1F3A93', '#D9DDE3'] },
];

export const TEAM_MAP: Record<string, Team> = Object.fromEntries(TEAMS.map((t) => [t.id, t]));
export const DRIVER_MAP: Record<string, Driver> = Object.fromEntries(DRIVERS.map((d) => [d.id, d]));
export const DRIVERS_BY_TEAM: Record<string, Driver[]> = Object.fromEntries(
  TEAMS.map((t) => [t.id, DRIVERS.filter((d) => d.teamId === t.id)]),
);

export function driverTeam(driver: Driver): Team {
  return TEAM_MAP[driver.teamId];
}

export function driverPaceDelta(driver: Driver): number {
  return TEAM_MAP[driver.teamId].paceDelta + driver.delta;
}

/** Team strength factor (1.00 = fastest package) used by the physics. */
export function teamPaceFactor(teamId: string, paceDeltaOverride?: number): number {
  const delta = paceDeltaOverride ?? TEAM_MAP[teamId]?.paceDelta ?? 0.42;
  return 1 - delta * 0.011;
}

/** Driver skill factor: a small edge for the highest-rated drivers, applied to all cars alike. */
export function driverPaceFactor(driver: Driver): number {
  // The rating edge plus a very small per-number edge gives every driver a unique pace factor.
  const numberEdge = 1 + ((Math.abs(Math.trunc(driver.number)) % 97) - 48) * 0.00002;
  return (1 - driver.delta * 0.011) * (1 + (driver.rating - 88) * 0.0006) * numberEdge;
}

export function teamDrivers(teamId: string): Driver[] {
  return DRIVERS_BY_TEAM[teamId] ?? [];
}
