import { blank, type Art, type Book, type Layer } from './model';

const art = {
  peaks: {
    w: 96, h: 86,
    polygon: '0,86 0,57 22,30 31,39 51,0 72,34 80,27 96,53 96,86',
    fill: '#3f7194',
    details: '<path fill="#315975" d="M51 0 72 34 80 27 96 53V86H63L71 68 53 50Z"/><path fill="#f4eee0" d="M34 34 51 0 67 26 58 20 58 33 50 22 42 36 44 24ZM12 42 22 30 31 39 27 37 23 44 21 38ZM73 34 80 27 87 38 81 35 79 40Z"/><path fill="#3c667d" d="M0 72 22 65 39 73 63 60 96 72V86H0Z"/><path fill="#487986" d="M0 83 28 74 48 82 75 72 96 78V86H0Z"/>',
  },
  cabin: {
    w: 58, h: 62,
    polygon: '2,62 2,31 0,32 0,27 29,3 39,11 39,2 47,0 47,18 58,27 58,32 55,31 55,62',
    fill: '#aa5138',
    details: '<path fill="#833d2f" d="M39 2 47 0V20L39 14Z"/><path fill="none" stroke="#d99065" stroke-width="1" d="m39 5 8-2m-8 6 8-2m-8 6 8-2M3 40h51M3 47h51M3 54h51M3 59h51"/><path fill="#8b4132" d="M0 27 29 3l29 24v5L29 11 0 32Z"/><path fill="none" stroke="#f3cd9a" stroke-width="1.1" d="M.5 29 29 5l28.5 24M5 30 29 11l24 19ZM16 21l13 9 14-10M29 12v18"/><path fill="#f8cc69" stroke="#f2ba65" stroke-width=".6" d="M8 38h11v12H8zm31 0h11v12H39z"/><path stroke="#934c39" stroke-width="1.05" d="M13.5 38v12m31-12v12M8 44h11m20 0h11"/><path d="M23 62V39h13v23" fill="#804634" stroke="#f3cd9a" stroke-width="1"/><circle cx="32.7" cy="51" r="1" fill="#f2c370"/>',
  },
  pine: {
    w: 40, h: 45,
    polygon: '15,45 15,40 0,40 9,31 4,31 13,21 8,21 20,0 32,21 27,21 36,31 31,31 40,40 25,40 25,45',
    fill: '#3e694d',
    details: '<path fill="#32523e" d="M20 0 32 21h-5l9 10h-5l9 9H25v5h-5Z"/><path fill="none" stroke="#e1d3aa" stroke-width=".8" stroke-linecap="round" d="M20 11v32m-5-24 5-5 5 5m-10 8 5-5 6 5m-13 8 7-5 8 5"/><path fill="none" stroke="#9db48b" stroke-width=".45" d="M10 33 14 31m-4 6 4-2m14-2 4 3"/>',
  },
  sun: {
    w: 25, h: 25, polygon: '', fill: '#edb955', details: '<circle cx="12.5" cy="12.5" r="12.2" fill="#edb955"/>',
  },
} as const;

export type SampleKind = keyof typeof art;
export const sampleKind = (id: string): SampleKind | undefined => {
  const kind = id.slice(7);
  return id.startsWith('sample:') && Object.hasOwn(art, kind) ? kind as SampleKind : undefined;
};

export function sampleImage(kind: SampleKind) {
  const { w, h, polygon, fill, details } = art[kind];
  const base = polygon ? `<polygon points="${polygon}" fill="${fill}"/>` : '';
  return { w, h, url: 'data:image/svg+xml;base64,' + btoa(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${base}${details}</svg>`) };
}

export function sample(title: string, names: Record<SampleKind, string>): Book {
  const layers: Layer[] = [];
  const add = (kind: SampleKind, x: number, depth: number, supportHeight?: number) => {
    const { w, h, polygon } = art[kind];
    const image: Art = { id: 'sample:' + kind, name: names[kind], w, h };
    const outline = polygon ? polygon.split(' ').map((p) => {
      const [a, b] = p.split(',').map(Number);
      return { x: a / w, y: 1 - b / h };
    }) : undefined;
    layers.push({ id: kind, art: image, x, depth, w, h, outline, lift: 0, surface: kind === 'sun' ? 'back' : 'stand', supportHeight });
  };
  add('sun', 128, 80);
  add('peaks', 8, 15, 32);
  add('cabin', 82, 38, 24);
  add('pine', 134, 62, 14);
  return { ...blank(title), layers };
}

export function sampleVSlot(title: string, names: Record<SampleKind, string>): Book {
  const make = (kind: SampleKind, opts: Partial<Layer> & { x: number; depth: number; w: number; h: number }): Layer => {
    const { w: aw, h: ah, polygon } = art[kind];
    const image: Art = { id: 'sample:' + kind, name: names[kind], w: aw, h: ah };
    const outline = polygon ? polygon.split(' ').map((p) => {
      const [a, b] = p.split(',').map(Number);
      return { x: a / aw, y: 1 - b / ah };
    }) : undefined;
    return {
      id: kind,
      art: image,
      outline,
      lift: 0,
      surface: 'vslot',
      alpha: 45,
      beta: 90,
      dir: 1,
      mount: 'slot',
      ...opts,
    };
  };
  return {
    ...blank(title, 'vslot'),
    layers: [
      make('sun', { surface: 'back', x: 118, depth: 78, w: 25, h: 25, alpha: undefined, beta: undefined, dir: undefined, mount: undefined }),
      make('peaks', { x: 122, depth: 0, w: 80, h: 60, alpha: 50, beta: 90, dir: 1, mount: 'slot' }),
      make('cabin', { x: 68, depth: 0, w: 50, h: 48, alpha: 42, beta: 90, dir: 1, mount: 'slot' }),
    ],
  };
}
