import { AWARDS } from '../company/awards';
import { levelOf, type Company } from '../company/company';
import { DRIVERS, hireState, MAX_HOURS, wages } from '../company/crew';
import { PAINTS, styleState, TRINKETS, worn, type StyleItem } from '../company/style';
import { money, tab } from './companyScreens';
import { STAR } from './icons';

export type Desk = 'crew' | 'style' | 'awards';
export const DESKS: readonly Desk[] = ['crew', 'style', 'awards'];

export function deskTabs(c: Company, chosen: Desk): string {
  const notes: Record<Desk, readonly [string, string]> = {
    crew: ['Drivers', `${c.crew.length} of ${DRIVERS.length} hired`],
    style: ['Paint and parts', 'Looks only'],
    awards: ['Awards', `${c.awards.length} of ${AWARDS.length}`],
  };
  return DESKS.map((d) => tab('openDesk', d, notes[d][0], notes[d][1], d === chosen, false)).join('');
}

function crewList(c: Company): string {
  const level = levelOf(c.stars);
  const rows = DRIVERS.map((d) => {
    const state = hireState(c, d.id);
    const label = state === 'hired' ? 'Hired' : state === 'locked' ? `Level ${d.level}` : money(d.hire);
    const off = state === 'ready' ? '' : ' aria-disabled="true"';
    return `<button class="hand ${state}" data-do="hire" data-arg="${d.id}"${off}><span><b>${d.name}</b><small>${d.about}</small></span><span class="deal"><b>${label}</b><small>${money(d.wage)} an hour</small></span></button>`;
  }).join('');
  const sum = wages(c);
  return `<p class="fine">${sum ? `Bringing in ${money(sum)} an hour, for up to ${MAX_HOURS} hours while you're away.` : level < 2 ? 'Drivers earn a little while you are away. The first one applies at level 2.' : `Drivers earn a little while you're away, for up to ${MAX_HOURS} hours. Driving yourself pays far better.`}</p>${rows}`;
}

function swatches(c: Company, kind: 'paint' | 'trinket', items: readonly StyleItem[]): string {
  return `<div class="swatches">${items.map((i) => {
    const state = styleState(c, i);
    const on = worn(c, kind) === i.id;
    const label = on ? 'On now' : state === 'owned' ? 'Yours' : state === 'locked' ? `${i.awards} awards` : money(i.price);
    const colours = 'colours' in i ? (i.colours ?? ['#b32a1e', '#efe2c4']) : null;
    const chip = colours ? `<i class="chip${i.id === 'factory' ? ' plain' : ''}" style="background:linear-gradient(115deg, ${colours[0]} 62%, ${colours[1]} 62%)"></i>` : '';
    return `<button class="swatch${on ? ' chosen' : ''} ${state}" data-do="${kind === 'paint' ? 'wearPaint' : 'wearTrinket'}" data-arg="${i.id}" aria-pressed="${on}"${state === 'locked' || state === 'short' ? ' aria-disabled="true"' : ''}>${chip}<b>${i.name}</b><small>${label}</small></button>`;
  }).join('')}</div>`;
}

function awardList(c: Company): string {
  const done = (id: string): boolean => c.awards.includes(id);
  // Still to win first: that's what the page is for.
  const list = [...AWARDS.filter((a) => !done(a.id)), ...AWARDS.filter((a) => done(a.id))];
  return `<ul class="awards">${list.map((a) => `<li tabindex="0" class="${done(a.id) ? 'won' : ''}">${STAR}<span><b>${a.name}</b><small>${a.how}</small></span><span class="deal"><b>${done(a.id) ? 'Won' : money(a.prize)}</b></span></li>`).join('')}</ul>`;
}

export function deskPage(c: Company, desk: Desk): string {
  if (desk === 'crew') return crewList(c);
  if (desk === 'awards') return awardList(c);
  return `<h3>Paint</h3>${swatches(c, 'paint', PAINTS)}<h3>On the roof</h3>${swatches(c, 'trinket', TRINKETS)}`;
}
