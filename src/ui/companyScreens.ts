import { partsOf, saleState, upgradeCost, type Company } from '../company/company';
import { isBoat, isPlane, standsFor, VEHICLE_IDS, VEHICLES, vehicleTuning, type VehicleId } from '../config/vehicles';
import { ROUTE_IDS, routeVehicle } from '../sim/routes';
import { LEVELS, levelOf, MAX_NAME, nextLevel, reputationBonus, reputationWord } from '../company/company';
import { wages } from '../company/crew';
import { fits, newRoutesAt, newVehicleAt, ROUTE_LEVEL, starTargets, summary, vehicleFor, type Contract, type RouteId } from '../company/contracts';
import { MAX_LEVEL, partInfo, UPGRADE_IDS, type Stat, type UpgradeId } from '../company/upgrades';
import { CARGO, type CargoKind } from '../config/cargo';
import type { DeliveryRecord } from '../save/save';
import type { BiomeId, Route } from '../sim/Route';
import { clauseText, MODIFIERS } from '../sim/scoring';
import { cargoIcon, line, STAR } from './icons';

export const money = (n: number): string => `$${Math.round(n).toLocaleString('en-US')}`;
const BACK = (label: string): string => `<button class="back" data-do="back">${line('M15 5l-7 7 7 7')}<span>${label}</span></button>`;

/** Names are typed by the player, so they never go in as markup. */
const safe = (text: string): string => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export const COMPANY_TEMPLATE = `
<div class="ledger" data-for="base board workshop map company" aria-live="polite">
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
    <button data-do="openCompany">Company<small data-id="crewNote"></small></button>
    <button data-do="openSettings">Settings<small>Sound, controls</small></button>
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
  <div class="tabs" data-id="fleet" role="group" aria-label="Vehicle"></div>
  <div class="part" data-id="part"></div>
</section>
<section class="screen sheet dim" data-for="map">
  <header class="bar-top">${BACK('Base')}<h2>Route map</h2></header>
  <div class="atlas"><div class="chart"><div class="tabs" data-id="regions" role="group" aria-label="Region"></div><div data-id="chart"></div></div><div class="road" data-id="road"></div></div>
</section>
<section class="screen sheet office" data-for="company">
  <header class="bar-top">${BACK('Base')}<h2>Company</h2><button class="back rename" data-do="openName">Change the name</button></header>
  <div class="desk"><div class="tabs" data-id="desks" role="group" aria-label="Company"></div><div class="page" data-id="desk"></div></div>
</section>
<section class="screen sheet dim options" data-for="settings">
  <header class="bar-top">${BACK('Back')}<h2>Settings</h2></header>
  <div class="desk"><div class="tabs" data-id="settingsTabs" role="group" aria-label="Settings"></div><div class="page" data-id="settingsPage"></div></div>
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
  const upcoming = LEVELS[level];
  const road = newRoutesAt(level + 1).find((r) => c.fleet[routeVehicle(r)]);
  const vehicle = newVehicleAt(level + 1);
  const gifts = [road ? ROAD_NAME[road] : '', vehicle ? `a ${VEHICLES[vehicle].name.toLowerCase()} for sale` : '', (upcoming?.base ?? '').replace(/^A/, 'a')].filter(Boolean);
  // Vehicles you could buy come before parts you could fit.
  const sales = VEHICLE_IDS.filter((v) => ['ready', 'short'].includes(saleState(c, v)));
  // One that opens new routes first.
  const sale = sales.find((v) => standsFor(v) === v) ?? sales[0];
  const bonus = reputationBonus(c.reputation);
  return {
    companyName: c.name,
    levelTitle: `Level ${level}. ${LEVELS[level - 1]?.title ?? ''}`,
    levelNote:
      next.need === null
        ? 'Top of the ladder. For now.'
        : `${next.need - next.have} more ${next.need - next.have === 1 ? 'star' : 'stars'} for ${gifts.length > 1 ? `${gifts.slice(0, -1).join(', ')} and ${gifts.at(-1)}` : gifts[0]}`,
    crewNote: c.crew.length ? `${money(wages(c))} an hour` : 'Drivers, paint, awards',
    boardNote: `${jobs} jobs waiting`,
    shopNote: sale ? `${VEHICLES[sale].name} for sale, ${money(VEHICLES[sale].price)}` : cheapest === null ? 'Fully upgraded' : c.money >= cheapest ? 'You can afford a part' : `Next part ${money(cheapest)}`,
    mapNote: `${ROUTE_IDS.filter((r) => ROUTE_LEVEL[r] <= level && c.fleet[routeVehicle(r)]).length} of ${Object.keys(ROUTE_LEVEL).length} routes open`,
    reputation: bonus > 0 ? `${reputationWord(c.reputation)} +${Math.round(bonus * 100)}%` : reputationWord(c.reputation),
  };
}

export const ROAD_NAME: Record<RouteId, string> = {
  'mill-lane': 'Mill Lane', 'windmill-ridge': 'Windmill Ridge', 'quarry-road': 'Quarry Road', 'timber-line': 'Timber Line',
  'lowbridge-canyon': 'Lowbridge Canyon', 'gulch-jump': 'Gulch Jump', 'cactus-crossing': 'Cactus Crossing', 'rattle-pass': 'Rattle Pass',
  'sled-run': 'Sled Run', 'big-grade': 'Big Grade', 'crumble-causeway': 'Crumble Causeway', 'long-white': 'The Long White',
  'lagoon-run': 'Lagoon Run', 'tidewater-flats': 'Tidewater Flats', 'reef-road': 'Reef Road',
  'driftwood-strait': 'Driftwood Strait', 'the-corkscrews': 'The Corkscrews', 'cape-calamity': 'Cape Calamity',
  'cumulus-hop': 'Cumulus Hop', 'goose-alley': 'Goose Alley', jetstream: 'Jetstream',
  'saddle-pass': 'Saddle Pass', 'icebox-col': 'Icebox Col', thunderhead: 'Thunderhead',
};

function goods(cargo: readonly CargoKind[]): string {
  const count = new Map<CargoKind, number>();
  for (const k of cargo) count.set(k, (count.get(k) ?? 0) + 1);
  return [...count].map(([k, n]) => `<li>${cargoIcon(k)}${n > 1 ? `<b>${n}</b>` : ''}</li>`).join('');
}

export function jobCards(jobs: readonly Contract[], routes: readonly Route[], sent: (c: Contract) => VehicleId = vehicleFor): string {
  return jobs
    .map((c, i) => {
      const route = routes.find((r) => r.id === c.route);
      const worth = c.cargo.reduce((s, k) => s + CARGO[k].pay, 0) * c.rate;
      const stars = starTargets(c);
      const twist = c.modifier && MODIFIERS[c.modifier];
      return `<button class="job${c.day ? ' daily' : ''}" data-do="take" data-arg="${c.id}"${i === 0 ? ' data-first' : ''} aria-label="${c.day ? 'Job of the day. ' : ''}${twist ? `${twist.name}. ` : ''}${c.title} for ${safe(c.client)}. ${summary(c.cargo)}">
  <span class="stub"><b>${c.day ? "Today's job ×1.5" : ROAD_NAME[c.route]}</b><span>${c.day ? ROAD_NAME[c.route] : `${VEHICLES[sent(c)].name}<i>, ${route?.finishX.toFixed(0)} m</i>`}</span></span>
  <span class="job-title">${c.title}</span>
  <span class="client">${safe(c.client)}</span>
  ${twist ? `<span class="twist"><b>${twist.name} +${Math.round(twist.share * 100)}%</b><span>${twist.about}</span></span>` : `<span class="note">${c.note}</span>`}
  <ul class="goods-list">${goods(c.cargo)}</ul>
  <span class="terms"><span>Goods worth</span><b>${money(worth)}</b><span>${clauseText(c.clause)}</span><b>+${money(c.clause.pay)}</b></span>
  <span class="goal">${stars.map((s, n) => `<span>${STAR.repeat(n + 1)}<b>${money(s)}</b></span>`).join('')}</span>
</button>`;
    })
    .join('');
}

const pips = (level: number): string => `<span class="pips" aria-hidden="true">${Array.from({ length: MAX_LEVEL }, (_, i) => `<i${i < level ? ' class="on"' : ''}></i>`).join('')}</span>`;

export const tab = (action: string, id: string, name: string, note: string, chosen: boolean, dim: boolean): string =>
  `<button class="tab${chosen ? ' chosen' : ''}${dim ? ' shut' : ''}" data-do="${action}" data-arg="${id}" aria-pressed="${chosen}"><b>${name}</b><span>${note}</span></button>`;

export function fleetTabs(c: Company, chosen: VehicleId): string {
  return VEHICLE_IDS.map((v) => {
    const state = saleState(c, v);
    const note = state === 'owned' ? 'Yours' : state === 'locked' ? `Level ${VEHICLES[v].level}` : money(VEHICLES[v].price);
    return tab('chooseVehicle', v, VEHICLES[v].name, note, v === chosen, state === 'locked');
  }).join('');
}

export function upgradeLines(c: Company, chosen: UpgradeId, v: VehicleId): string {
  if (!c.fleet[v]) {
    // Not yours yet, so show what it's for.
    const roads = ROUTE_IDS.filter((r) => fits(r, v)).map((r) => `<li><b>${ROAD_NAME[r]}</b><span>Level ${ROUTE_LEVEL[r]}, ${REGION_NAME[regionOf(r)]}</span></li>`);
    return `<div class="opens"><p class="label">${isPlane(v) ? 'Flights' : isBoat(v) ? 'Crossings' : 'Roads'} it ${standsFor(v) === v ? 'opens' : 'can take'}</p><ul>${roads.join('')}</ul></div>`;
  }
  return UPGRADE_IDS.map((id) => {
    const level = partsOf(c, v)[id];
    const cost = upgradeCost(c, id, v);
    const label = cost === null ? 'Done' : money(cost);
    return `<button class="line${id === chosen ? ' chosen' : ''}${cost !== null && c.money >= cost ? ' afford' : ''}" data-do="chooseLine" data-arg="${id}"${id === chosen ? ' data-first' : ''} aria-label="${partInfo(id, v).name}, level ${level} of ${MAX_LEVEL}">
  <span>${partInfo(id, v).name}</span>${pips(level)}<b>${label}</b></button>`;
  }).join('');
}

/** The for-sale card, in place of the parts. */
export function saleCard(c: Company, v: VehicleId): string {
  const spec = VEHICLES[v];
  const t = vehicleTuning(v);
  const state = saleState(c, v);
  const kg = t.chassis.mass + (spec.trailer?.mass ?? 0) + t.wheels.mass * spec.axles.length;
  const rows: [string, string][] = [
    ['Safe load', `${t.cargo.rated.toLocaleString('en-GB')} kg`],
    ['Weight, empty', `${(kg / 1000).toFixed(1)} t`],
    [spec.wing ? 'Hold' : spec.hull ? 'Deck length' : 'Bed length', spec.wing ? `${(spec.bed.to - spec.bed.from).toFixed(1)} × ${spec.wing.roof.toFixed(1)} m` : `${(spec.bed.to - spec.bed.from).toFixed(1)} m`],
    ['Power', `${t.engine.powerKw} kW`],
  ];
  const label = state === 'ready' ? `Buy it for ${money(spec.price)}` : state === 'short' ? `${money(spec.price - c.money)} short` : `Sold from level ${spec.level}`;
  return `<h3>${spec.name}</h3>
<p class="fine">${money(spec.price)}</p>
<p class="about">${spec.blurb}</p>
<table><tbody>${rows.map(([a, b]) => `<tr><th>${a}</th><td>${b}</td></tr>`).join('')}</tbody></table>
<div class="menu"><button class="buy${state === 'ready' ? '' : ' short'}" data-do="buyVehicle" ${state === 'ready' ? 'data-strong' : 'aria-disabled="true"'}>${label}</button></div>`;
}

export function partCard(c: Company, id: UpgradeId, v: VehicleId, now: readonly Stat[], next: readonly Stat[] | null): string {
  const def = partInfo(id, v);
  const level = partsOf(c, v)[id];
  const show = (s: Stat): string => `${s.value.toFixed(s.digits)}${s.unit && s.unit !== '%' && s.unit !== '°' ? ' ' : ''}${s.unit}`;
  const rows = now
    .map((s, i) => {
      const after = next?.[i];
      return `<tr><th>${s.name}</th><td>${after ? s.value.toFixed(s.digits) : show(s)}</td>${after ? `<td class="to" aria-label="becomes">${line('M4 12h15M13 6l6 6-6 6')}</td><td class="after">${show(after)}</td>` : ''}</tr>`;
    })
    .join('');
  const cost = upgradeCost(c, id, v);
  const short = cost === null ? 0 : cost - c.money;
  return `<h3>${next ? def.parts[level] : def.name}</h3>
<p class="fine">${next ? `${def.name}, level ${level + 1} of ${MAX_LEVEL}` : 'Fully upgraded'}</p>
<p class="about">${def.about}</p>
<table><tbody>${rows}</tbody></table>
<div class="menu">
  ${next ? `<button class="buy${short > 0 ? ' short' : ''}" data-do="buy" ${short > 0 ? 'aria-disabled="true"' : 'data-strong'}>${short > 0 ? `${money(short)} short` : `Fit it for ${money(cost ?? 0)}`}</button>` : ''}
  <button data-do="testDrive">${isPlane(v) ? 'Test flight' : isBoat(v) ? 'Sea trial' : 'Test drive'}</button>
</div>`;
}

const REGION_NAME: Record<BiomeId, string> = { valley: 'Green Valley', desert: 'Red Desert', frost: 'Frost Pass', coral: 'Coral Coast', storm: 'Storm Sea', cloud: 'Cloud Line', peaks: 'High Peaks' };
interface Region {
  readonly roads: readonly RouteId[];
  readonly home: readonly [number, number];
  /** Hills, mesas or peaks. */
  readonly land: string;
  /** The river, the railway or the glacier. */
  readonly line: string;
  readonly lineClass: string;
}
const REGIONS: Record<BiomeId, Region> = {
  valley: {
    roads: ['mill-lane', 'windmill-ridge', 'quarry-road', 'timber-line'], home: [92, 300], lineClass: 'river',
    land: 'M306 66C360 34 430 40 446 80s-24 76-84 78-110-46-56-92zM330 78c30-20 88-18 100 4s-16 48-52 48-76-34-48-52zM566 158c30-20 80-12 84 16s-30 60-70 56-54-46-14-72zM40 122c36-28 90-24 102 2s-20 54-62 52-72-32-40-54zM64 130c20-14 50-10 54 4s-12 26-32 24-36-18-22-28zM180 336c30-18 88-14 98 6s-18 36-56 34-70-24-42-40z',
    line: 'M0 372C80 350 120 392 196 370S300 392 356 372 440 384 498 344 560 344 640 330',
  },
  desert: {
    roads: ['lowbridge-canyon', 'gulch-jump', 'cactus-crossing', 'rattle-pass'], home: [84, 232], lineClass: 'rail',
    land: 'M160 60l22-22h70l18 24-14 26h-80zM178 60l12-12h50l12 14-10 14h-54zM414 60l20-18h48l16 20-12 20h-58zM30 330l26-24h66l20 22-16 28H52zM50 330l14-12h44l12 12-10 14H60zM440 330l22-20h40l18 18-12 24h-54zM586 186l14-14h30l14 16-10 20h-36z',
    line: 'M0 372L640 268',
  },
  frost: {
    roads: ['sled-run', 'big-grade', 'crumble-causeway', 'long-white'], home: [88, 112], lineClass: 'river ice',
    land: 'M150 66l34-40 30 40M170 44l14 8 12-8M196 62l24-28 26 32M400 84l44-54 40 54M426 54l18 10 16-10M30 262l40-48 38 48M52 236l18 10 16-10M84 256l28-32 30 38M576 330l34-42 34 42M594 308l16 8 14-8M190 372l36-44 34 44M210 350l16 8 14-8',
    line: 'M0 330C70 300 120 330 170 306S270 360 340 344 470 380 640 366',
  },
  // Out here the outlines are islands and the line is a current.
  coral: {
    roads: ['lagoon-run', 'tidewater-flats', 'reef-road'], home: [96, 214], lineClass: 'river',
    land: 'M0 90C60 96 116 130 112 190S70 300 0 320M0 116C44 122 90 146 88 192S52 274 0 292M286 60c26-18 70-12 76 8s-24 32-48 28-48-22-28-36zM300 68c14-8 40-6 44 4s-14 14-26 12-28-8-18-16zM452 214c22-16 62-12 68 6s-20 30-44 26-42-18-24-32zM560 330c24-14 60-8 62 10s-28 26-46 20-34-18-16-30zM190 336c20-12 48-8 50 6s-20 22-36 18-28-14-14-24z',
    line: 'M130 30C210 60 220 130 330 134S500 90 560 130 610 220 640 226',
  },
  storm: {
    roads: ['driftwood-strait', 'the-corkscrews', 'cape-calamity'], home: [100, 152], lineClass: 'river',
    land: 'M0 180C70 176 140 150 150 96S130 20 120 0M0 152C54 150 112 130 122 90S108 22 98 0M640 116C580 130 552 186 566 242S610 330 640 340M640 146C602 156 582 196 592 238S620 296 640 306M250 40l14-20 12 14 12-18 14 26zM420 96l12-18 12 12 10-14 12 22zM330 330l14-22 12 14 14-20 14 30zM470 356l12-18 12 12 12-16 12 24z',
    line: 'M170 24C230 70 330 40 400 60S500 130 490 200 540 340 520 400',
  },
  // From up here the outlines are clouds, and the line is the wind.
  cloud: {
    roads: ['cumulus-hop', 'goose-alley', 'jetstream'], home: [90, 290], lineClass: 'river ice',
    land: 'M170 96a24 24 0 0 1 40-18 32 32 0 0 1 58 6 22 22 0 0 1 12 42H188a20 20 0 0 1-18-30zM420 74a20 20 0 0 1 34-14 28 28 0 0 1 50 6 19 19 0 0 1 10 36H436a17 17 0 0 1-16-28zM500 330a22 22 0 0 1 38-16 30 30 0 0 1 54 6 20 20 0 0 1 12 38H516a18 18 0 0 1-16-28zM200 350a17 17 0 0 1 28-12 23 23 0 0 1 42 5 15 15 0 0 1 8 29H212a14 14 0 0 1-12-22zM30 180a16 16 0 0 1 27-11 21 21 0 0 1 38 4 14 14 0 0 1 8 27H42a13 13 0 0 1-12-20z',
    line: 'M0 210C90 170 160 230 260 200S420 170 500 200 600 220 640 190',
  },
  peaks: {
    roads: ['saddle-pass', 'icebox-col', 'thunderhead'], home: [84, 318], lineClass: 'river ice',
    land: 'M130 120l58-78 34 44 20-24 48 58M172 64l16 12 14-14M330 96l50-62 28 34 18-20 40 48M366 52l14 10 12-12M470 210l54-72 32 40 16-18 40 50M510 158l14 10 14-12M190 300l44-56 40 56M218 264l16 10 14-10M380 384l50-64 28 34 16-18 40 48M416 338l14 10 12-10M20 210l36-46 34 46M42 182l14 8 12-8',
    line: 'M0 372C80 350 130 380 200 352S300 330 340 300 420 270 470 280 580 300 640 262',
  },
};
export const REGION_IDS = Object.keys(REGIONS) as BiomeId[];
export const regionOf = (id: RouteId): BiomeId => REGION_IDS.find((r) => REGIONS[r].roads.includes(id)) ?? 'valley';
export const firstRoadIn = (r: string): RouteId => REGIONS[REGION_IDS.find((id) => id === r) ?? 'valley'].roads[0] as RouteId;

const PLACE: Record<RouteId, { readonly path: string; readonly x: number; readonly y: number; readonly art: string }> = {
  'mill-lane': {
    path: 'M92 300 C150 296 170 262 226 268 S290 262 330 246', x: 330, y: 246,
    art: '<path d="M352 232v-22l13-11 13 11v22zM378 222a11 11 0 1 0 .1 0zM367 233h22M378 222v22"/>',
  },
  'windmill-ridge': {
    path: 'M92 300 C96 240 150 236 168 186 S220 160 236 128', x: 236, y: 128,
    art: '<path d="M256 126l5-34h10l5 34zM266 92l-20-18M266 92l20-18M266 92l-18 20M266 92l20 18"/>',
  },
  'quarry-road': {
    path: 'M92 300 C170 330 230 338 330 340 S450 330 470 286 520 262 540 254', x: 540, y: 254,
    art: '<path d="M562 244h52l-8-13h-9l-7-13h-9l-7 13h-6zM580 206l14-10M580 196l14 10"/>',
  },
  'timber-line': {
    path: 'M92 300 C190 292 230 210 310 196 S400 210 432 160 480 120 524 118', x: 524, y: 118,
    art: '<path d="M548 112l12-18h-6l10-16h-5l10-16 10 16h-5l10 16h-6l12 18zM569 112v8M592 114l8-13h-5l8-12 8 12h-5l8 13zM603 114v6"/>',
  },
  'lowbridge-canyon': {
    path: 'M84 232 C120 214 150 176 180 172 S226 158 240 150', x: 240, y: 150,
    art: '<path d="M262 144v-16a16 16 0 0 1 32 0v16M254 144v-24l12-14h24l14 14v24"/>',
  },
  'gulch-jump': {
    path: 'M84 232 C140 250 190 286 230 276 S250 268 262 266 M282 262 C300 260 310 262 322 260', x: 322, y: 260,
    art: '<path d="M344 254h14v10M392 254h-14v10M352 244c8-16 24-16 32-2M384 234l1 9-9-1"/>',
  },
  'cactus-crossing': {
    path: 'M84 232 C180 226 260 220 340 208 S400 140 452 136 500 122 530 116', x: 530, y: 116,
    art: '<path d="M564 112V86a6 6 0 0 1 12 0v26M564 100h-6a6 6 0 0 1-6-6v-6M576 96h6a6 6 0 0 0 6-6v-8M604 112l14-26M618 112l-14-26"/>',
  },
  'rattle-pass': {
    path: 'M84 232 C150 330 240 350 330 338 S420 300 452 290 500 262 528 250', x: 528, y: 250,
    art: '<path d="M552 244l10-14 12 2 6 12zM582 244l6-9 10 1 6 8zM566 222l5-7 8 2 2 7zM592 226l4-5 5 1 1 5z"/>',
  },
  'sled-run': {
    path: 'M88 112 C140 116 170 134 210 126 S270 118 296 122', x: 296, y: 122,
    art: '<path d="M318 116h34c8 0 8-10 2-10M324 116v-9M344 116v-9M320 107h28M322 98l4-6M334 98l4-6"/>',
  },
  'big-grade': {
    path: 'M88 112 C104 200 160 226 214 238 S250 262 262 268', x: 262, y: 268,
    art: '<path d="M284 264l34-28v28zM296 242l12-10M308 232l-9 0M308 232l-1 9"/>',
  },
  'crumble-causeway': {
    path: 'M88 112 C180 176 280 178 360 172 S430 130 460 124 490 116 502 110', x: 502, y: 110,
    art: '<path d="M524 96h22M552 100l12 4M570 96h22M528 96v14M540 96v14M574 96v14M588 96v14M554 112l6 3"/>',
  },
  'long-white': {
    path: 'M88 112 C120 230 200 292 300 296 S430 296 470 270 510 248 536 244', x: 536, y: 244,
    art: '<path d="M576 238v-34M561 212l30 17M561 229l30-17M571 206l5 5 5-5M571 236l5-5 5 5"/>',
  },
  'lagoon-run': {
    path: 'M96 214 C130 208 160 176 210 166 S280 130 318 104', x: 318, y: 104,
    art: '<path d="M372 80c4-12 2-22-4-30M368 50c-10-6-18 0-20 6M368 50c10-6 18 0 20 6M368 50c-2-8 4-14 12-14M368 50c0-8-6-12-14-10"/>',
  },
  'tidewater-flats': {
    path: 'M96 214 C150 236 200 270 260 262 S380 222 424 214', x: 424, y: 214,
    art: '<path d="M474 206c4-8 18-8 22 0zM484 200v-6M526 238h26M532 246h14M526 206v22M526 210h6M526 216h4M526 222h6"/>',
  },
  'reef-road': {
    path: 'M96 214 C120 300 200 316 290 310 S430 314 480 312 530 308 552 304', x: 552, y: 304,
    art: '<path transform="translate(-2 -36)" d="M586 376v-14M586 368c-6 0-10-4-10-10M586 366c6 0 10-4 10-10M586 362c0-6-3-8-3-12M612 376v-10M612 370c-4 0-7-3-7-8M612 370c4 0 7-3 7-8"/>',
  },
  'driftwood-strait': {
    path: 'M100 152 C150 126 180 140 230 146 S310 144 344 138', x: 344, y: 138,
    art: '<path d="M368 134l34-8M368 142l34-8M368 134a4 4 0 0 0 0 8M402 126a4 4 0 0 1 0 8M380 152l28 5M380 160l28 5M380 152a4 4 0 0 0 0 8"/>',
  },
  'the-corkscrews': {
    path: 'M100 152 C110 200 150 230 220 236 S310 244 346 236', x: 346, y: 236,
    art: '<path d="M424 236a5 5 0 1 1-6-5 10 10 0 1 1-6 14 15 15 0 0 0 24-2M418 222a19 19 0 0 1 20 16"/>',
  },
  'cape-calamity': {
    path: 'M100 152 C90 240 130 310 230 316 S400 300 450 306 520 312 544 298', x: 544, y: 298,
    art: '<path d="M590 246l4-30h10l4 30zM594 216v-8h10v8M592 208l7-6 7 6M586 204l-10-4M612 204l10-4"/>',
  },
  'cumulus-hop': {
    path: 'M90 290 C130 200 230 176 316 236', x: 316, y: 236,
    art: '<path d="M340 224a11 11 0 0 1 19-8 15 15 0 0 1 27 3 10 10 0 0 1 5 19H346a9 9 0 0 1-6-14z"/>',
  },
  'goose-alley': {
    path: 'M90 290 C160 110 320 90 412 150', x: 412, y: 150,
    art: '<path d="M440 138c6-6 11-4 16 3 5-7 10-9 16-3M470 124c4-4 8-3 11 2 4-5 7-6 11-2M470 156c4-4 8-3 11 2 4-5 7-6 11-2"/>',
  },
  jetstream: {
    path: 'M90 290 C200 400 420 390 540 262', x: 540, y: 262,
    art: '<path d="M562 240h36a8 8 0 1 0-8-8M562 250h50a8 8 0 1 1-8 8M562 260h24"/>',
  },
  'saddle-pass': {
    path: 'M84 318 C110 200 180 156 262 196', x: 262, y: 196,
    art: '<path transform="translate(-28 -18)" d="M316 210l20-30 12 16c5 4 9 4 13 0l10-14 18 28M330 190l6 4 6-4"/>',
  },
  'icebox-col': {
    path: 'M84 318 C190 400 360 350 440 262', x: 440, y: 262,
    art: '<path transform="translate(38 4)" d="M428 226h30v32h-30zM428 238h30M434 230v5M434 243v8M446 243v9M452 243v5"/>',
  },
  thunderhead: {
    path: 'M84 318 C130 60 400 40 540 122', x: 540, y: 122,
    art: '<path d="M566 98a11 11 0 0 1 19-8 15 15 0 0 1 27 3 10 10 0 0 1 5 19H572a9 9 0 0 1-6-14zM594 104l-8 12h9l-6 11"/>',
  },
};
/** What a way through this place is called. */
const WAYS: Partial<Record<BiomeId, string>> = { coral: 'crossings', storm: 'crossings', cloud: 'flights', peaks: 'flights' };

export const regionTabs = (c: Company, chosen: BiomeId): string => REGION_IDS.map((r) => {
  const open = REGIONS[r].roads.filter((id) => levelOf(c.stars) >= ROUTE_LEVEL[id]).length;
  const first = Math.min(...REGIONS[r].roads.map((id) => ROUTE_LEVEL[id]));
  return tab('chooseRegion', r, REGION_NAME[r], open ? `${open} of ${REGIONS[r].roads.length} ${WAYS[r] ?? 'roads'}` : `Level ${first}`, r === chosen, open === 0);
}).join('');

export function chart(c: Company, chosen: RouteId, jobs: readonly Contract[]): string {
  const level = levelOf(c.stars);
  const region = REGIONS[regionOf(chosen)];
  const [hx, hy] = region.home;
  const usable = (id: RouteId): boolean => level >= ROUTE_LEVEL[id] && c.fleet[routeVehicle(id)] !== undefined;
  const roads = region.roads
    .map((id) => `<g class="${usable(id) ? 'open' : 'shut'}${id === chosen ? ' chosen' : ''}"><path class="casing" d="${PLACE[id].path}"/><path class="way" d="${PLACE[id].path}"/><g class="art">${PLACE[id].art}</g></g>`)
    .join('');
  const pins = region.roads
    .map((id) => {
      const n = jobs.filter((j) => j.route === id).length;
      const note = level < ROUTE_LEVEL[id] ? `Level ${ROUTE_LEVEL[id]}` : !usable(id) ? `Needs a ${VEHICLES[routeVehicle(id)].name.toLowerCase()}` : n ? `${n} ${n === 1 ? 'job' : 'jobs'}` : 'No jobs today';
      return `<button class="pin${id === chosen ? ' chosen' : ''}${usable(id) ? '' : ' shut'}" style="left:${(PLACE[id].x / 640) * 100}%;top:${(PLACE[id].y / 400) * 100}%" data-do="chooseRoad" data-arg="${id}"${id === chosen ? ' data-first' : ''}><b>${ROAD_NAME[id]}</b><span>${note}</span></button>`;
    })
    .join('');
  return `<svg viewBox="0 0 640 400" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
  <path class="contour" d="${region.land}"/>
  <path class="${region.lineClass}" d="${region.line}"/>${region.lineClass === 'rail' ? `<path class="rail ties" d="${region.line}"/>` : ''}
  ${roads}
  <g class="home"><path d="M${hx - 14} ${hy}v-14l14-11 14 11v14z"/></g>
  <text x="${Math.max(hx, 46 + c.name.length * 4.3)}" y="${hy + (regionOf(chosen) === 'coral' || regionOf(chosen) === 'storm' ? -34 : 26)}">${safe(c.name)}</text>
</svg>${pins}`;
}

export function roadCard(c: Company, id: RouteId, route: Route, record: DeliveryRecord | undefined, jobs: readonly Contract[]): string {
  const h = route.heights;
  const from = Math.round((0 - route.startX) / route.spacing);
  const to = Math.min(Math.round((route.finishX + 12 - route.startX) / route.spacing), h.length - 1);
  // At sea the drawing shows how high the waves run.
  const { sea } = route;
  const cut = sea ? h.slice(from, to).map((_, i) => ((sea.rough[from + i] ?? 0) * sea.trains.reduce((n, t) => n + t.height * (0.5 + 0.5 * Math.sin((i * route.spacing * Math.PI * 2) / t.length)), 0)) * 4) : h.slice(from, to);
  const low = Math.min(...cut);
  const high = Math.max(...cut);
  // Same scale on every road, so a hill looks like a hill.
  const span = Math.max(high - low, route.air ? 60 : 16);
  const points = cut.filter((_, i) => i % 8 === 0).map((y, i, all) => `${((i / (all.length - 1)) * 300).toFixed(1)},${(74 - ((y - low) / span) * 62).toFixed(1)}`);
  let climb = 0;
  for (let i = 1; i < cut.length; i++) climb += Math.max((cut[i] ?? 0) - (cut[i - 1] ?? 0), 0);
  const open = levelOf(c.stars) >= ROUTE_LEVEL[id];
  const here = jobs.filter((j) => j.route === id).length;
  const best = record ? `${money(record.pay)}` : 'None yet';
  return `<h3>${route.name}</h3>
<p class="fine">${route.delivery?.idea}.</p>
<svg class="profile" viewBox="0 0 300 80" preserveAspectRatio="none" aria-hidden="true"><path class="fill" d="M0,80 L${points.join(' L')} L300,80z"/><path class="edge" d="M${points.join(' L')}"/></svg>
<table><tbody>
  <tr><th>Vehicle</th><td>${VEHICLES[routeVehicle(id)].name}</td></tr>
  <tr><th>Length</th><td>${route.finishX.toFixed(0)} m</td></tr>
  <tr><th>${sea ? 'Biggest wave' : route.air ? 'Highest ground' : 'Climb'}</th><td>${sea ? `${(sea.trains.reduce((n, t) => n + t.height, 0) * Math.max(...sea.rough) * 2).toFixed(1)} m` : route.air ? `${high < 1 ? 'Flat fields' : `${high.toFixed(0)} m`}` : `${climb.toFixed(0)} m`}</td></tr>
  <tr><th>${sea ? 'Water' : route.air ? 'Sky' : 'Surface'}</th><td>${route.delivery?.surface.name}</td></tr>
  <tr><th>Best pay</th><td>${best}</td></tr>
  ${record ? `<tr><th>Best stars</th><td class="won-stars">${STAR.repeat(record.stars) || 'None'}</td></tr>` : ''}
</tbody></table>
${open && !c.fleet[routeVehicle(id)] ? `<div class="menu"><button data-do="openWorkshop" data-arg="${routeVehicle(id)}" data-strong>See the ${VEHICLES[routeVehicle(id)].name.toLowerCase()}</button></div>` : open ? (here ? `<div class="menu"><button data-do="openBoard" data-strong>See the ${here === 1 ? 'job' : `${here} jobs`}</button></div>` : '<p class="fine">Nothing on the board here today. It changes after every delivery.</p>') : `<p class="fine">Opens at company level ${ROUTE_LEVEL[id]}. Stars from any job count.</p>`}`;
}
