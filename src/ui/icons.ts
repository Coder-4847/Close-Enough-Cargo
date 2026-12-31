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
};
export const cargoIcon = (kind: CargoKind): string => svg(CARGO_ICON[kind], 'goods');
