import type { Company } from '../company/company';
import { LEVELS, levelOf, MAX_NAME, nextLevel, reputationBonus, reputationWord } from '../company/company';
import { newRouteAt, ROUTE_LEVEL, starTargets, summary, type Contract, type RouteId } from '../company/contracts';
import { MAX_LEVEL, UPGRADE_COST, UPGRADE_IDS, UPGRADES, type Stat, type UpgradeId } from '../company/upgrades';
import { CARGO, type CargoKind } from '../config/cargo';
import type { DeliveryRecord } from '../save/save';
import type { Route } from '../sim/Route';
import { clauseText } from '../sim/scoring';
import { cargoIcon, line, STAR } from './icons';

export const money = (n: number): string => `$${Math.round(n).toLocaleString('en-US')}`;
const BACK = (label: string): string => `<button class="back" data-do="back">${line('M15 5l-7 7 7 7')}<span>${label}</span></button>`;

/** Names are typed by the player, so they never go in as markup. */
const safe = (text: string): string => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export const COMPANY_TEMPLATE = `
<div class="ledger" data-for="base board workshop map" aria-live="polite">
  <span><span class="label">Reputation</span> <span class="value" data-id="reputation"></span></span>
  <span class="cash"><span class="label">Money</span> <span class="value" data-id="money"></span></span>
</div>
<section class="screen base" data-for="base">
  <header class="plaque">
    <h2 data-id="companyName"></h2>
    <p data-id="levelTitle"></p>
    <div class="bar"><i data-id="levelBar"></i></div>
    <p class="fine" data-id="levelNote"></p>
  </header>
  <nav class="dock" aria-label="Company">
    <button data-do="openBoard" data-first>Contracts<small data-id="boardNote"></small></button>
    <button data-do="openWorkshop">Workshop<small data-id="shopNote"></small></button>
    <button data-do="openMap">Route map<small data-id="mapNote"></small></button>
    <button data-do="openName">Name<small>Repaint the sign</small></button>
    <button data-do="openSettings">Settings<small>Sound, graphics</small></button>
    <button data-do="back">Main menu<small>Your company is saved</small></button>
  </nav>
</section>
<section class="screen sheet dim" data-for="board">
  <header class="bar-top">${BACK('Base')}<h2>Contracts</h2></header>
  <div class="jobs" data-id="jobs"></div>
</section>
<section class="screen sheet shop" data-for="workshop">
  <header class="bar-top">${BACK('Base')}<h2>Workshop</h2></header>
  <div class="lines" data-id="lines"></div>
  <div class="part" data-id="part"></div>
</section>
<section class="screen sheet dim" data-for="map">
  <header class="bar-top">${BACK('Base')}<h2>Route map</h2></header>
  <div class="atlas"><div class="chart" data-id="chart"></div><div class="road" data-id="road"></div></div>
</section>
<section class="screen dim" data-for="settings">
  <div class="card narrow">
    <h2>Settings</h2>
    <div class="menu">
      <button data-do="toggleSound" data-sound data-first></button>
      <button data-do="nextQuality" data-quality></button>
      <button data-do="eraseCompany" data-id="erase">Start a new company</button>
      <button data-do="back">Back</button>
    </div>
    <dl class="prompts"></dl>
  </div>
</section>
<section class="screen dim" data-for="name">
  <form class="card narrow naming" autocomplete="off">
    <h2>Name your company</h2>
    <p class="tagline">It goes on the sign and both doors.</p>
    <input data-id="nameInput" type="text" maxlength="${MAX_NAME}" aria-label="Company name" spellcheck="false" enterkeyhint="done">
    <div class="menu">
      <button type="submit" data-first>Paint the sign</button>
      <button type="button" data-do="nameIdea">Suggest a name</button>
      <button type="button" data-do="back">Back</button>
    </div>
  </form>
</section>`;

export function baseNotes(c: Company, jobs: number, cheapest: number | null): Record<string, string> {
  const level = levelOf(c.stars);
  const next = nextLevel(c.stars);
  const road = newRouteAt(level + 1);
  const bonus = reputationBonus(c.reputation);
  const upcoming = LEVELS[level];
  return {
    companyName: c.name,
    levelTitle: `Level ${level}. ${LEVELS[level - 1]?.title ?? ''}`,
    levelNote:
      next.need === null
        ? 'Top of the ladder. For now.'
        : `${next.need - next.have} more ${next.need - next.have === 1 ? 'star' : 'stars'} for ${road ? `${ROAD_NAME[road]} and ` : ''}${(upcoming?.base ?? '').replace(/^A/, 'a')}`,
    boardNote: `${jobs} jobs waiting`,
    shopNote: cheapest === null ? 'Fully upgraded' : c.money >= cheapest ? 'You can afford a part' : `Next part ${money(cheapest)}`,
    mapNote: `${Object.values(ROUTE_LEVEL).filter((l) => l <= level).length} of ${Object.keys(ROUTE_LEVEL).length} roads open`,
    reputation: bonus > 0 ? `${reputationWord(c.reputation)} +${Math.round(bonus * 100)}%` : reputationWord(c.reputation),
  };
}

export const ROAD_NAME: Record<RouteId, string> = { 'mill-lane': 'Mill Lane', 'windmill-ridge': 'Windmill Ridge', 'quarry-road': 'Quarry Road' };

function goods(cargo: readonly CargoKind[]): string {
  const count = new Map<CargoKind, number>();
  for (const k of cargo) count.set(k, (count.get(k) ?? 0) + 1);
  return [...count].map(([k, n]) => `<li>${cargoIcon(k)}${n > 1 ? `<b>${n}</b>` : ''}</li>`).join('');
}

export function jobCards(jobs: readonly Contract[], routes: readonly Route[]): string {
  return jobs
    .map((c, i) => {
      const route = routes.find((r) => r.id === c.route);
      const worth = c.cargo.reduce((s, k) => s + CARGO[k].pay, 0) * c.rate;
      const stars = starTargets(c);
      return `<button class="job" data-do="take" data-arg="${c.id}"${i === 0 ? ' data-first' : ''} aria-label="${c.title} for ${safe(c.client)}. ${summary(c.cargo)}">
  <span class="stub"><b>${ROAD_NAME[c.route]}</b><span><i>${route?.finishX.toFixed(0)} m, </i>${route?.delivery?.surface.name.toLowerCase()}</span></span>
  <span class="job-title">${c.title}</span>
  <span class="client">${safe(c.client)}</span>
  <span class="note">${c.note}</span>
  <ul class="goods-list">${goods(c.cargo)}</ul>
  <span class="terms"><span>Goods worth</span><b>${money(worth)}</b><span>${clauseText(c.clause)}</span><b>+${money(c.clause.pay)}</b></span>
  <span class="goal">${stars.map((s, n) => `<span>${STAR.repeat(n + 1)}<b>${money(s)}</b></span>`).join('')}</span>
</button>`;
    })
    .join('');
}

const pips = (level: number): string => `<span class="pips" aria-hidden="true">${Array.from({ length: MAX_LEVEL }, (_, i) => `<i${i < level ? ' class="on"' : ''}></i>`).join('')}</span>`;

export function upgradeLines(c: Company, chosen: UpgradeId): string {
  return UPGRADE_IDS.map((id) => {
    const level = c.upgrades[id];
    const cost = UPGRADE_COST[level];
    const label = level >= MAX_LEVEL ? 'Done' : money(cost ?? 0);
    return `<button class="line${id === chosen ? ' chosen' : ''}${cost !== undefined && c.money >= cost ? ' afford' : ''}" data-do="chooseLine" data-arg="${id}"${id === chosen ? ' data-first' : ''} aria-label="${UPGRADES[id].name}, level ${level} of ${MAX_LEVEL}">
  <span>${UPGRADES[id].name}</span>${pips(level)}<b>${label}</b></button>`;
  }).join('');
}

export function partCard(c: Company, id: UpgradeId, now: readonly Stat[], next: readonly Stat[] | null): string {
  const def = UPGRADES[id];
  const level = c.upgrades[id];
  const show = (s: Stat): string => `${s.value.toFixed(s.digits)}${s.unit && s.unit !== '%' && s.unit !== '°' ? ' ' : ''}${s.unit}`;
  const rows = now
    .map((s, i) => {
      const after = next?.[i];
      return `<tr><th>${s.name}</th><td>${after ? s.value.toFixed(s.digits) : show(s)}</td>${after ? `<td class="to" aria-label="becomes">${line('M4 12h15M13 6l6 6-6 6')}</td><td class="after">${show(after)}</td>` : ''}</tr>`;
    })
    .join('');
  const cost = UPGRADE_COST[level];
  const short = cost === undefined ? 0 : cost - c.money;
  return `<h3>${next ? def.parts[level] : def.name}</h3>
<p class="fine">${next ? `${def.name}, level ${level + 1} of ${MAX_LEVEL}` : 'Fully upgraded'}</p>
<p class="about">${def.about}</p>
<table><tbody>${rows}</tbody></table>
<div class="menu">
  ${next ? `<button class="buy${short > 0 ? ' short' : ''}" data-do="buy" ${short > 0 ? 'aria-disabled="true"' : 'data-strong'}>${short > 0 ? `${money(short)} short` : `Fit it for ${money(cost ?? 0)}`}</button>` : ''}
  <button data-do="testDrive">Test drive</button>
</div>`;
}

const PLACE: Record<RouteId, { readonly path: string; readonly x: number; readonly y: number; readonly art: string }> = {
  'mill-lane': {
    path: 'M112 262 C176 256 200 282 262 292 S350 330 402 318', x: 402, y: 318,
    art: '<path d="M424 300v-22l13-11 13 11v22zM450 290a11 11 0 1 0 .1 0zM439 301h22M450 290v22"/>',
  },
  'windmill-ridge': {
    path: 'M112 262 C130 200 190 210 214 164 S300 150 330 108', x: 330, y: 108,
    art: '<path d="M366 112l5-34h10l5 34zM376 78L356 60M376 78l20-18M376 78l-18 20M376 78l20 18"/>',
  },
  'quarry-road': {
    path: 'M112 262 C190 236 230 222 300 226 S400 170 452 196 S520 214 548 186', x: 548, y: 186,
    art: '<path d="M560 176h52l-8-13h-9l-7-13h-9l-7 13h-6zM578 138l14-10M578 128l14 10"/>',
  },
};

export function chart(c: Company, chosen: RouteId, jobs: readonly Contract[]): string {
  const level = levelOf(c.stars);
  const ids = Object.keys(PLACE) as RouteId[];
  const roads = ids
    .map((id) => {
      const open = level >= ROUTE_LEVEL[id];
      return `<g class="${open ? 'open' : 'shut'}${id === chosen ? ' chosen' : ''}"><path class="casing" d="${PLACE[id].path}"/><path class="way" d="${PLACE[id].path}"/><g class="art">${PLACE[id].art}</g></g>`;
    })
    .join('');
  const pins = ids
    .map((id) => {
      const n = jobs.filter((j) => j.route === id).length;
      const open = level >= ROUTE_LEVEL[id];
      return `<button class="pin${id === chosen ? ' chosen' : ''}${open ? '' : ' shut'}" style="left:${(PLACE[id].x / 640) * 100}%;top:${(PLACE[id].y / 400) * 100}%" data-do="chooseRoad" data-arg="${id}"${id === chosen ? ' data-first' : ''}><b>${ROAD_NAME[id]}</b><span>${open ? (n ? `${n} ${n === 1 ? 'job' : 'jobs'}` : 'No jobs today') : `Level ${ROUTE_LEVEL[id]}`}</span></button>`;
    })
    .join('');
  return `<svg viewBox="0 0 640 400" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
  <g class="contour">
    <path d="M236 60C300 20 420 24 446 70s-24 86-104 90-152-50-106-100zM262 74c44-30 134-28 152 2s-24 54-76 56-112-28-76-58zM296 84c26-16 76-14 84 0s-16 26-42 26-64-12-42-26z"/>
    <path d="M492 148c40-26 110-18 124 18s-30 76-84 72-88-58-40-90zM520 166c24-14 66-10 72 10s-20 40-48 38-46-34-24-48z"/>
    <path d="M36 82c40-30 100-26 112 2s-22 60-68 58-80-36-44-60zM64 92c20-14 54-10 58 4s-12 28-34 26-38-20-24-30z"/>
    <path d="M470 330c30-18 98-16 110 6s-20 44-62 42-78-30-48-48z"/>
  </g>
  <path class="river" d="M0 352C80 330 120 372 196 350S300 372 356 352 440 372 498 292 560 268 640 262"/>
  ${roads}
  <g class="home"><path d="M98 262v-14l14-11 14 11v14z"/></g>
  <text x="112" y="290">${safe(c.name)}</text>
  <text class="legend" x="24" y="34">GREEN VALLEY</text>
</svg>${pins}`;
}

export function roadCard(c: Company, id: RouteId, route: Route, record: DeliveryRecord | undefined, jobs: readonly Contract[]): string {
  const h = route.heights;
  const from = Math.round((0 - route.startX) / route.spacing);
  const to = Math.min(Math.round((route.finishX + 12 - route.startX) / route.spacing), h.length - 1);
  const cut = h.slice(from, to);
  const low = Math.min(...cut);
  const high = Math.max(...cut);
  // Same scale on every road, so a hill looks like a hill.
  const span = Math.max(high - low, 16);
  const points = cut.filter((_, i) => i % 8 === 0).map((y, i, all) => `${((i / (all.length - 1)) * 300).toFixed(1)},${(74 - ((y - low) / span) * 62).toFixed(1)}`);
  let climb = 0;
  for (let i = 1; i < cut.length; i++) climb += Math.max((cut[i] ?? 0) - (cut[i - 1] ?? 0), 0);
  const open = levelOf(c.stars) >= ROUTE_LEVEL[id];
  const here = jobs.filter((j) => j.route === id).length;
  const best = record ? `${money(record.pay)}` : 'Not driven yet';
  return `<h3>${route.name}</h3>
<p class="fine">${route.delivery?.surface.name}, ${route.features.map((f) => f.name.toLowerCase()).join(', ')}</p>
<svg class="profile" viewBox="0 0 300 80" preserveAspectRatio="none" aria-hidden="true"><path class="fill" d="M0,80 L${points.join(' L')} L300,80z"/><path class="edge" d="M${points.join(' L')}"/></svg>
<table><tbody>
  <tr><th>Length</th><td>${route.finishX.toFixed(0)} m</td></tr>
  <tr><th>Climb</th><td>${climb.toFixed(0)} m</td></tr>
  <tr><th>Best pay</th><td>${best}</td></tr>
  ${record ? `<tr><th>Best stars</th><td class="won-stars">${STAR.repeat(record.stars) || 'None'}</td></tr>` : ''}
</tbody></table>
${open ? (here ? `<div class="menu"><button data-do="openBoard" data-strong>See the ${here === 1 ? 'job' : `${here} jobs`}</button></div>` : '<p class="fine">Nothing on the board here today. It changes after every delivery.</p>') : `<p class="fine">Opens at company level ${ROUTE_LEVEL[id]}. Stars from any job count.</p>`}`;
}
