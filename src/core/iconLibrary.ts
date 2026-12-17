import { BRAND_ICONS, BRAND_NAMES, type BrandName } from './brandIcons';

/** Simple outline icons for diagrams, drawn on a 24×24 grid with the element's stroke colour. */
const OUTLINE_NAMES = ['database', 'cloud', 'user', 'server', 'laptop', 'phone', 'gear', 'lock', 'document', 'chip', 'globe', 'mail'] as const;
export type OutlineName = (typeof OUTLINE_NAMES)[number];
export type IconName = OutlineName | BrandName;

export interface IconArt {
  label: string;
  /** SVG path data on a 24×24 grid. */
  paths: string[];
  /** Brand logos are solid shapes (filled with the stroke colour); the others are outlines. */
  filled?: boolean;
}

const OUTLINES: Record<OutlineName, IconArt> = {
  database: { label: 'Banco de dados', paths: ['M4 5c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3Z', 'M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5', 'M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3'] },
  cloud: { label: 'Nuvem', paths: ['M6.5 19a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 17.5 9a4.5 4.5 0 0 1 0 10Z'] },
  user: { label: 'Pessoa', paths: ['M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z', 'M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7'] },
  server: { label: 'Servidor', paths: ['M4.5 3h15A1.5 1.5 0 0 1 21 4.5v4A1.5 1.5 0 0 1 19.5 10h-15A1.5 1.5 0 0 1 3 8.5v-4A1.5 1.5 0 0 1 4.5 3Z', 'M4.5 14h15a1.5 1.5 0 0 1 1.5 1.5v4a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 19.5v-4A1.5 1.5 0 0 1 4.5 14Z', 'M7 6.5h.01', 'M7 17.5h.01'] },
  laptop: { label: 'Computador', paths: ['M5.5 5h13A1.5 1.5 0 0 1 20 6.5V16H4V6.5A1.5 1.5 0 0 1 5.5 5Z', 'M2 20h20'] },
  phone: { label: 'Celular', paths: ['M9 2h6a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2Z', 'M11 18h2'] },
  gear: { label: 'Engrenagem', paths: ['M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7Z', 'M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9 7 7M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1'] },
  lock: { label: 'Cadeado', paths: ['M7 11h10a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2Z', 'M8 11V7a4 4 0 0 1 8 0v4'] },
  document: { label: 'Documento', paths: ['M6 2h8l5 5v15H6Z', 'M14 2v5h5', 'M9 13h6M9 17h6'] },
  chip: { label: 'Chip', paths: ['M7 6h10a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1Z', 'M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4'] },
  globe: { label: 'Globo', paths: ['M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Z', 'M2 12h20', 'M12 2c3 3 4 6.5 4 10s-1 7-4 10c-3-3-4-6.5-4-10s1-7 4-10Z'] },
  mail: { label: 'E-mail', paths: ['M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z', 'm3 7 9 6 9-6'] },
};

export const ICONS: Record<IconName, IconArt> = {
  ...OUTLINES,
  ...(Object.fromEntries(BRAND_NAMES.map((n) => [n, { label: BRAND_ICONS[n].label, paths: [BRAND_ICONS[n].path], filled: true }])) as Record<BrandName, IconArt>),
};

/** Plain icons first, then the brand logos. */
export const ICON_NAMES: readonly IconName[] = [...OUTLINE_NAMES, ...BRAND_NAMES];
export const BRAND_SET: ReadonlySet<string> = new Set(BRAND_NAMES);

export const isIconName = (v: unknown): v is IconName => typeof v === 'string' && (ICON_NAMES as readonly string[]).includes(v);
