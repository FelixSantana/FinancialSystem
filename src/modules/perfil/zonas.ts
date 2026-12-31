export const NOMBRES_ZONA = {
  'America/Santo_Domingo': 'Santo Domingo', 'America/Puerto_Rico': 'Puerto Rico', 'America/New_York': 'Nueva York y Miami', 'America/Chicago': 'Chicago', 'America/Denver': 'Denver', 'America/Los_Angeles': 'Los Ángeles',
  'America/Panama': 'Panamá', 'America/Bogota': 'Bogotá y Lima', 'America/Mexico_City': 'Ciudad de México', 'America/Caracas': 'Caracas', 'America/Santiago': 'Santiago de Chile', 'America/Argentina/Buenos_Aires': 'Buenos Aires', 'Europe/Madrid': 'Madrid', 'Atlantic/Canary': 'Canarias',
} as const
export type Zona = keyof typeof NOMBRES_ZONA
export const ZONAS = Object.keys(NOMBRES_ZONA) as [Zona, ...Zona[]]
