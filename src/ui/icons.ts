import type { CargoKind } from '../config/cargo';

const svg = (body: string, cls = ''): string => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;

export const STAR = svg('<path d="M12 2.6l2.9 6 6.5.9-4.7 4.6 1.1 6.5L12 17.5l-5.8 3.1 1.1-6.5L2.6 9.5l6.5-.9z"/>', 'star');
export const line = (d: string): string => svg(`<path d="${d}"/>`);

/** Small stencil drawings of the goods, like stamps on a consignment note. */
const CARGO_ICON: Record<CargoKind, string> = {
  crate: '<path d="M3 4h18v17H3zm2.4 2.4v2.2l13.2 10h.1v-2.2L5.6 6.4zM8.6 6.4l10.1 7.7V6.4zM5.4 11.2v7.4h9.8z" fill-rule="evenodd"/>',
  barrel: '<path d="M6 3h12c1.6 3 2 6 2 9s-.4 6-2 9H6c-1.6-3-2-6-2-9s.4-6 2-9zm-.2 4.200h12.400l-.4-1.700H6.200zm0 11.300h12.400l.4-1.700H5.400z" fill-rule="evenodd"/>',
  sofa: '<path d="M5 6h14a2 2 0 0 1 2 2v1.200a2.6 2.6 0 0 0-3.5 2.400V13h-11v-1.400A2.6 2.6 0 0 0 3 9.200V8a2 2 0 0 1 2-2zM1.5 11.800a1.7 1.7 0 0 1 3.4 0v2.700h14.200v-2.700a1.7 1.7 0 0 1 3.4 0V18h-2v2h-2v-2h-13v2h-2v-2h-2z"/>',
  watermelon: '<path d="M2 9h20a10 10 0 0 1-20 0zm5 2.200a1 1 0 1 0 .1 0zm5 2a1 1 0 1 0 .1 0zm5-2a1 1 0 1 0 .1 0z" fill-rule="evenodd"/>',
  tyres: '<path d="M4 3h16v5.500H4zM4 9.400h16v5.400H4zM4 15.700h16v5.300H4z"/><path d="M8 3.900v3.700M12 3.900v3.700M16 3.900v3.700M8 10.300V14M12 10.300V14M16 10.300V14M8 16.600v3.600M12 16.600v3.600M16 16.600v3.6" stroke="var(--paper)" stroke-width="1.1"/>',
  fridge: '<path d="M6 2h12v20H6zm1.6 7h8.800V7.700H7.600zM8.2 4v2.500h1.300V4zm0 7v4.500h1.300V11z" fill-rule="evenodd"/>',
  vase: '<path d="M8.5 2h7l-1 3.500c2.9 1.5 4.2 4 4.2 6.7 0 4-2.2 7-3.7 9.800H9c-1.5-2.8-3.7-5.8-3.7-9.8 0-2.7 1.3-5.2 4.2-6.700z"/>',
  piano: '<path d="M3 3h18v18h-2.500v-4h-13v4H3zm1.8 7.500v3.300h14.400v-3.300h-1.900v2h-1.100v-2h-1.800v2h-1.100v-2h-2.600v2H9.600v-2H7.800v2H6.700v-2z" fill-rule="evenodd"/>',
  log: '<path d="M7 3.500h11.500a4 4 0 0 1 0 8H7a4 4 0 0 1 0-8zm0 1.500a2.5 2.5 0 1 0 0 5 2.500 2.500 0 0 0 0-5zM5 12.500h11.500a4 4 0 0 1 0 8H5a4 4 0 0 1 0-8zM5 14a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5z" fill-rule="evenodd"/>',
  pipe: '<path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 4.200a5.800 5.800 0 1 1 0 11.600 5.800 5.800 0 0 1 0-11.600z" fill-rule="evenodd"/>',
  car: '<path d="M1.500 12.500c0-1 .7-1.700 1.700-1.800l2.300-.3 2.300-4C8.200 5.700 9 5.300 9.800 5.300h4.400c.9 0 1.700.4 2.200 1.100l2.700 4 1.900.4c.9.2 1.500.9 1.500 1.800V16h-2a3 3 0 0 1-5.900 0H9.400a3 3 0 0 1-5.900 0h-2zM9.600 7l-1.900 3.300h3.700V7zm3.300 0v3.300h4L14.700 7zM6.500 14a1.500 1.500 0 1 0 0 3 1.500 1.500 0 0 0 0-3zm11 0a1.500 1.500 0 1 0 0 3 1.500 1.500 0 0 0 0-3z" fill-rule="evenodd"/>',
  statue: '<path d="M9.500 1h5v2.600h1.200v1.200h-1.400a2.400 2.400 0 0 1-.7 2.300c1.400.4 2.300 1.100 2.500 2.200l2.700-2.600 1.200 1.200-3.700 3.900-.7 2.700h-.9l-.4 4H18V23H6v-4.500h3.700l-.4-4h-.9l-1-4.200c-.2-1.700.9-2.800 3-3.200a2.400 2.400 0 0 1-.7-2.300H8.300V3.600h1.200z"/>',
  drum: '<path d="M3 3h4.500v2.500h9V3H21v18h-4.500v-2.500h-9V21H3zm4.500 4.200v1.600h9V7.200zm0 3.200V12h9v-1.600zm0 3.200v1.600h9v-1.600z" fill-rule="evenodd"/>',
  container: '<path d="M1.500 5h21v14h-21zM4 7.500v9h1.500v-9zm3.200 0v9h1.500v-9zm3.300 0v9H12v-9zm3.200 0v9h1.500v-9zm3.300 0v9h1.500v-9z" fill-rule="evenodd"/>',
  girder: '<path d="M1 6h22v3.200H19v5.600h4V18H1v-3.200h4V9.200H1zm6.500 3.200v5.600H11V9.200zm5.500 0v5.600h3.500V9.200z" fill-rule="evenodd"/>',
  boat: '<path d="M1 11h22c-.8 4.500-3.500 7.500-7 7.500H8C4.500 18.500 1.800 15.500 1 11zm4.500 2.200l.8 1.300h11.400l.8-1.300zM7 4.500l1.200-.8 5.300 6.300h-2z" fill-rule="evenodd"/>',
};
export const cargoIcon = (kind: CargoKind): string => svg(CARGO_ICON[kind], 'goods');
