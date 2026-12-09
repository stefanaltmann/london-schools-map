{
const $ = (selector, root = document) => root.querySelector(selector);
const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const num = value => value == null ? '–' : Number(value).toLocaleString('en-GB');
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const fmtDate = iso => { if (!iso) return ''; const [y, m, d] = iso.split('-'); return `${+d} ${MONTHS[m - 1]} ${y}`; };
const fold = text => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[’']/g, '');
const POSTCODE = /^[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}$/i;
const OUTCODE = /^[A-Z]{1,2}\d[A-Z\d]?$/i;

const PHASES = [
  ['Primary', '#2a7fd4'], ['Secondary', '#d6127e'], ['All-through', '#7b3fc4'], ['Sixth form', '#a8551b'],
  ['Nursery', '#e0a100'], ['Special', '#138a72'], ['Alternative provision', '#6b7a86'],
  ['Independent', '#e4572e'], ['Independent special', '#9bc53d'],
];
const OFSTED_COLOURS = { 1: '#0f6e5a', 2: '#4fae7f', 3: '#c2b93e', 4: '#e8892b', 5: '#c8283c', 6: '#b9a6dc', 0: '#9aa5ad' };
const ADMISSION_COLOURS = { 1: '#ffffb2', 2: '#fecc5c', 3: '#fd8d3c', 4: '#f03b20', 5: '#bd0026', 0: '#9aa5ad' };
const CATCHMENT_COLOURS = { 7: '#ffffb2', 1: '#fecc5c', 2: '#fd8d3c', 3: '#f03b20', 4: '#bd0026', 8: '#8c6bb1', 0: '#9aa5ad', 11: '#1a9850', 12: '#a6d96a', 13: '#d73027' };
const RESULT_COLOURS = { 1: '#2166ac', 2: '#67a9cf', 3: '#d9cf9c', 4: '#ef8a62', 5: '#b2182b', 0: '#9aa5ad' };
const GRADE_NAME = { 1: 'Outstanding', 2: 'Good', 3: 'Requires improvement', 4: 'Inadequate' };
const GRADE_BUCKET = { 1: 1, 2: 2, 3: 4, 4: 5 };
const RC_BUCKET = { 'Exceptional': 1, 'Strong standard': 2, 'Expected standard': 3, 'Needs attention': 4, 'Urgent improvement': 5 };
const RC_AREAS = { inc: 'Inclusion', cur: 'Curriculum and teaching', ach: 'Achievement', att: 'Attendance and behaviour', pd: 'Personal development and wellbeing', ey: 'Early years', p16: 'Post-16 provision', lg: 'Leadership and governance' };
const OEIF_AREAS = { qe: 'Quality of education', ba: 'Behaviour and attitudes', pd: 'Personal development', lm: 'Leadership and management', ey: 'Early years', sf: 'Sixth form' };

const headlineResult = s => s.k4 ? { ...s.k4, ks: 'GCSE' } : s.k2 ? { ...s.k2, ks: 'KS2' } : s.k5 ? { ...s.k5, ks: 'A level' } : null;
const headlineAdmission = s => s.adm?.find(entry => entry.entry === 'Year 7') ?? s.adm?.[0];
const CATCH_ENTRY = { p: 'Reception', s: 'Year 7' };
const catchmentEntry = s => {
  if (!s.cat) return null;
  const preferSecondary = ['Secondary', 'All-through'].includes(s.ph) || (s.lo ?? 0) >= 9;
  return (preferSecondary ? s.cat.s ?? s.cat.p : s.cat.p ?? s.cat.s) ?? null;
};
const median = values => { const v = [...values].sort((a, b) => a - b); const mid = v.length >> 1; return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2; };
const metresText = m => `${Number(m).toLocaleString('en-GB')} m (${(m / 1609.34).toFixed(m < 1609 ? 2 : 1)} mi)`;
const pinMetres = s => state.pin ? distanceMiles(state.pin, s) * 1609.34 : null;
const reach = (s, entry) => {
  const from = pinMetres(s);
  if (from == null || entry?.st !== 'dist') return null;
  const inside = entry.r.filter(([, m]) => from <= m).length;
  return inside === entry.r.length ? 'in' : inside ? 'some' : 'out';
};
const ageText = s => s.lo != null && s.hi != null ? `${s.lo}–${s.hi}` : '';
const AGE_BANDS = { nursery: [0, 3], primary: [5, 10], secondary: [11, 15], sixth: [16, 18] };

const KEYS = {
  phase: {
    note: 'Click a type to hide or show it.',
    items: PHASES.map(([key, colour]) => ({ key, label: key, colour })),
    of: s => s.ph,
  },
  ofsted: {
    note: 'Latest graded inspection. Report cards (from Nov 2025) are shown by their typical area grade; old and new scales are not strictly equivalent.',
    items: [
      { key: 1, label: 'Outstanding / Exceptional' }, { key: 2, label: 'Good / Strong standard' },
      { key: 3, label: 'Expected standard' }, { key: 4, label: 'Requires improvement / Needs attention' },
      { key: 5, label: 'Inadequate / Urgent improvement' }, { key: 6, label: 'Independent, inspected by ISI (no grades)' },
      { key: 0, label: 'Not yet graded' },
    ].map(item => ({ ...item, colour: OFSTED_COLOURS[item.key] })),
    of: s => s.insp === 'ISI' ? 6 : (s.of?.bucket ?? 0),
  },
  results: {
    note: 'Rank among London mainstream state schools: GCSE Attainment 8 for secondaries, KS2 reading, writing & maths for primaries, A level points for sixth forms. Independent schools are not ranked.',
    items: [
      { key: 1, label: 'Top fifth' }, { key: 2, label: 'Second fifth' }, { key: 3, label: 'Middle fifth' },
      { key: 4, label: 'Fourth fifth' }, { key: 5, label: 'Bottom fifth' }, { key: 0, label: 'No published results' },
    ].map(item => ({ ...item, colour: RESULT_COLOURS[item.key] })),
    of: s => headlineResult(s)?.q ?? 0,
  },
  admissions: {
    note: 'Share of families who put the school first that got an offer, for September 2026 entry (Reception or Year 7). State schools only.',
    items: [
      { key: 1, label: 'Every first choice offered' }, { key: 2, label: '80 to 99% offered' }, { key: 3, label: '50 to 79% offered' },
      { key: 4, label: '25 to 49% offered' }, { key: 5, label: 'Under 25% offered' }, { key: 0, label: 'No admissions data' },
    ].map(item => ({ ...item, colour: ADMISSION_COLOURS[item.key] })),
    of: s => {
      const pct = headlineAdmission(s)?.pct;
      if (pct == null) return 0;
      return pct >= 100 ? 1 : pct >= 80 ? 2 : pct >= 50 ? 3 : pct >= 25 ? 4 : 5;
    },
  },
  catchment: {
    get note() {
      const boroughs = [...new Set((meta.catchment_sources || []).map(source => source.la))].sort();
      const coverage = boroughs.length ? `So far: ${boroughs.join(', ')}.` : '';
      return state.pin
        ? `Is ${state.pin.label} within the furthest distance each school offered for September 2026? Straight-line distance from the pin, which is only approximate for a postcode. ${coverage}`
        : `Furthest home-to-school distance offered for September 2026 (Reception or Year 7), from borough allocation reports. Search a postcode to check your address. ${coverage}`;
    },
    get items() {
      const items = state.pin
        ? [{ key: 11, label: 'Inside last year\'s distance' }, { key: 12, label: 'Inside for some bands or groups' }, { key: 13, label: 'Outside last year\'s distance' }]
        : [{ key: 1, label: '2 km or more' }, { key: 2, label: '1 to 2 km' }, { key: 3, label: '500 m to 1 km' }, { key: 4, label: 'Under 500 m' }];
      return [{ key: 7, label: 'Every applicant offered' }, ...items, { key: 8, label: 'Priority groups only (faith, feeder etc.)' }, { key: 0, label: 'No catchment data yet' }]
        .map(item => ({ ...item, colour: CATCHMENT_COLOURS[item.key] }));
    },
    of: s => {
      const entry = catchmentEntry(s);
      if (!entry) return 0;
      if (entry.st === 'all') return 7;
      if (entry.st === 'crit') return 8;
      if (state.pin) return { in: 11, some: 12, out: 13 }[reach(s, entry)];
      const m = median(entry.r.map(([, metres]) => metres));
      return m >= 2000 ? 1 : m >= 1000 ? 2 : m >= 500 ? 3 : 4;
    },
  },
};

const state = {
  mode: 'phase',
  hidden: { phase: new Set(), ofsted: new Set(), results: new Set(), admissions: new Set(), catchment: new Set() },
  la: '', sex: '', faith: '', sector: '', ages: '', sixth: false, selective: false,
  query: '', pin: null, selected: null, limit: 60,
};
let schools = [];
let meta = {};
const byId = new Map();

const root = document.documentElement;
const darkQuery = matchMedia('(prefers-color-scheme: dark)');
const isDark = () => root.dataset.theme === 'dark' || (root.dataset.theme !== 'light' && darkQuery.matches);

const map = L.map('map', { preferCanvas: true, zoomControl: false, minZoom: 9, maxZoom: 18 }).setView([51.495, -0.105], 11);
L.control.zoom({ position: 'bottomright' }).addTo(map);
const renderer = L.canvas({ padding: 0.3, tolerance: 5 });
const schoolLayer = L.layerGroup().addTo(map);
const pinLayer = L.layerGroup().addTo(map);
const catchmentLayer = L.layerGroup().addTo(map);
const ring = L.circleMarker([0, 0], { radius: 13, color: '#d6127e', weight: 3, fill: false, interactive: false });
let baseTiles, boroughLayer;

function setTiles() {
  const style = `https://tiles.openfreemap.org/styles/${isDark() ? 'dark' : 'positron'}`;
  if (baseTiles) baseTiles.getMaplibreMap().setStyle(style);
  else baseTiles = L.maplibreGL({
    style,
    attribution: '<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> &copy; <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener">OpenMapTiles</a> &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors',
  }).addTo(map);
  restyleBoroughs();
  restyle();
}

function restyleBoroughs() {
  boroughLayer?.setStyle(feature => {
    const active = state.la && feature.properties.LAD26NM === state.la;
    return { color: active ? '#d6127e' : (isDark() ? '#9fb6c3' : '#13242e'), weight: active ? 2.5 : 1, opacity: active ? 0.9 : 0.3, fill: false };
  });
}

const radiusFor = s => {
  const zoom = map.getZoom();
  const base = zoom <= 10 ? 2.6 : zoom === 11 ? 3.4 : zoom === 12 ? 4.4 : zoom === 13 ? 5.6 : 7;
  return ['Secondary', 'All-through', 'Sixth form'].includes(s.ph) ? base + 1.6 : base;
};
const colourFor = s => {
  const key = KEYS[state.mode].of(s);
  return KEYS[state.mode].items.find(item => item.key === key)?.colour ?? '#9aa5ad';
};

function restyle() {
  const stroke = isDark() ? 'rgba(255,255,255,.7)' : 'rgba(19,36,46,.55)';
  for (const s of schools) s.marker.setStyle({ fillColor: colourFor(s), color: stroke, radius: radiusFor(s) });
}

function passesExcept(s, skipDim) {
  for (const dim in KEYS) if (dim !== skipDim && state.hidden[dim].has(KEYS[dim].of(s))) return false;
  if (state.la && s.la !== state.la) return false;
  if (state.sex && s.sex !== state.sex) return false;
  if (state.faith === 'none' && s.faith) return false;
  if (state.faith === 'any' && !s.faith) return false;
  if (state.sector === 'state' && s.ind) return false;
  if (state.sector === 'ind' && !s.ind) return false;
  if (state.ages) {
    const [low, high] = AGE_BANDS[state.ages];
    if (s.lo == null || s.lo > high || s.hi < low) return false;
  }
  if (state.sixth && !s.six && s.ph !== 'Sixth form') return false;
  if (state.selective && !s.sel) return false;
  if (state.query && !s.fold.includes(state.query)) return false;
  return true;
}
const passes = s => passesExcept(s, null);

function distanceMiles(a, b) {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 3958.8 * 2 * Math.asin(Math.sqrt(h));
}

function ofstedShort(s) {
  if (s.insp === 'ISI') return 'Inspected by ISI (no grades)';
  const o = s.of;
  if (!o?.kind) return o?.ung ? `Ofsted: ${o.ung.out}` : 'Ofsted: not yet graded';
  const when = o.date?.slice(0, 4);
  if (o.kind === 'rc') return `Ofsted report card (${when})`;
  return `Ofsted: ${o.grade ? GRADE_NAME[o.grade] : 'no overall grade'} (${when})`;
}
function resultShort(s) {
  if (s.k4?.att8 != null) return `Attainment 8: ${s.k4.att8}`;
  if (s.k2?.exp != null) return `KS2 expected standard: ${s.k2.exp}%`;
  if (s.k5?.grade) return `A level average: ${s.k5.grade}`;
  return '';
}
function admissionShort(s) {
  const a = headlineAdmission(s);
  return a?.pct != null ? `${a.pct}% of first choices offered (${a.entry}, 2026)` : '';
}

function catchmentShort(s) {
  const entry = catchmentEntry(s);
  if (!entry) return '';
  if (entry.st === 'all') return 'Every applicant offered a place (2026)';
  if (entry.st === 'crit') return 'Places only for priority groups (2026)';
  const distances = entry.r.map(([, m]) => m);
  const text = distances.length === 1 ? metresText(distances[0]) : `${Math.min(...distances).toLocaleString('en-GB')} to ${Math.max(...distances).toLocaleString('en-GB')} m`;
  return `Last distance offered (2026): ${text}`;
}

function tooltip(s) {
  const bits = [s.ph, s.la, s.sex !== 'Mixed' ? s.sex : '', s.faith ? 'Faith' : ''].filter(Boolean).join(' · ');
  const extra = [resultShort(s), admissionShort(s), catchmentShort(s)].filter(Boolean).map(line => '<br>' + esc(line)).join('');
  return `<b>${esc(s.n)}</b>${esc(bits)}<br>${esc(ofstedShort(s))}${extra}`;
}

function refresh() {
  schoolLayer.clearLayers();
  const visible = schools.filter(passes);
  for (const s of visible) schoolLayer.addLayer(s.marker);
  if (state.selected) ring.addTo(map); else ring.remove();
  renderLegend();
  renderList(visible);
  const filtered = visible.length !== schools.length;
  $('#count').textContent = filtered ? `${num(visible.length)} of ${num(schools.length)} schools shown` : `${num(schools.length)} schools: ${num(schools.filter(x => !x.ind).length)} state-funded and ${num(schools.filter(x => x.ind).length)} independent`;
  const anyFilter = filtered || state.pin;
  $('#reset').hidden = !anyFilter;
  const others = Object.keys(KEYS).filter(dim => dim !== state.mode && state.hidden[dim].size);
  const names = { phase: 'type', ofsted: 'Ofsted', results: 'results', admissions: 'offers', catchment: 'catchment' };
  $('#other-filters').hidden = !others.length;
  $('#other-filters').textContent = others.length ? `Also filtering by ${others.map(dim => names[dim]).join(' and ')} (switch tabs to change).` : '';
}

function renderLegend() {
  const key = KEYS[state.mode];
  $('#legend-note').textContent = key.note;
  const counts = new Map();
  for (const s of schools) if (passesExcept(s, state.mode)) counts.set(key.of(s), (counts.get(key.of(s)) || 0) + 1);
  $('#legend').innerHTML = key.items.map(item => `
    <li><button type="button" data-key="${esc(item.key)}" aria-pressed="${!state.hidden[state.mode].has(item.key)}">
      <span class="sw" style="background:${item.colour}"></span><span class="lb">${esc(item.label)}</span><span class="ct">${num(counts.get(item.key) || 0)}</span>
    </button></li>`).join('');
}

function renderList(visible) {
  let rows = visible;
  if (state.pin) {
    for (const s of rows) s.dist = distanceMiles(state.pin, s);
    rows = [...rows].sort((a, b) => a.dist - b.dist);
  }
  const shown = rows.slice(0, state.limit);
  $('#list').innerHTML = shown.map(s => `
    <li><button type="button" class="row" data-id="${s.id}">
      <span class="sw" style="background:${colourFor(s)}"></span>
      <span class="nm">${esc(s.n)}</span>
      <span class="ds">${state.pin ? s.dist.toFixed(1) + ' mi' : ''}</span>
      <span class="sub">${esc([s.ph, s.la, ofstedShort(s).replace('Ofsted: ', 'Ofsted ')].join(' · '))}</span>
    </button></li>`).join('') +
    (rows.length > shown.length ? `<li><button type="button" class="more" data-more>Show more (${num(rows.length - shown.length)} left)</button></li>` : '') +
    (!rows.length ? '<li class="mute" style="padding:12px 4px">No schools match. Try clearing a filter.</li>' : '');
}

function bar(label, value, unit, bench, lo, hi, display) {
  if (value == null) return '';
  const pct = v => Math.max(0, Math.min(100, ((v - lo) / (hi - lo)) * 100));
  const ticks = bench ? `${bench.london != null ? `<u style="left:${pct(bench.london)}%" title="London median ${bench.london}${unit}"></u>` : ''}${bench.england != null ? `<s style="left:${pct(bench.england)}%" title="England median ${bench.england}${unit}"></s>` : ''}` : '';
  return `<div class="m"><div class="ml"><span>${esc(label)}</span><b>${esc(display ?? value + unit)}</b></div>
    <div class="track"><i style="width:${pct(value)}%"></i>${ticks}</div></div>`;
}

const QUINTILE_TEXT = { 1: 'top fifth', 2: 'second fifth', 3: 'middle fifth', 4: 'fourth fifth', 5: 'bottom fifth' };
const rankLine = q => q ? `<p class="qt">In the <b>${QUINTILE_TEXT[q]}</b> of London mainstream state schools.</p>` : '';

function resultsHtml(s) {
  const parts = [];
  if (s.k4) {
    const b = meta.ks4.bench;
    parts.push(`<div class="ks"><h4>GCSE (key stage 4), ${esc(meta.ks4.year)}</h4>${rankLine(s.k4.q)}
      ${bar('Attainment 8 score', s.k4.att8, '', b.att8, 0, 80)}
      ${bar('Grade 5+ in English and maths', s.k4.em5, '%', b.em5, 0, 100)}
      ${bar('Grade 4+ in English and maths', s.k4.em4, '%', b.em4, 0, 100)}
      ${s.k4.p8 != null ? bar('Progress 8', s.k4.p8, '', null, -2, 2) : ''}
      ${s.k4.n ? `<p class="note">${num(s.k4.n)} pupils at the end of key stage 4.</p>` : ''}</div>`);
  }
  if (s.k2) {
    const b = meta.ks2.bench;
    parts.push(`<div class="ks"><h4>SATs (key stage 2), ${esc(meta.ks2.year)}</h4>${rankLine(s.k2.q)}
      ${bar('Expected standard in reading, writing and maths', s.k2.exp, '%', b.exp, 0, 100)}
      ${bar('Higher standard in reading, writing and maths', s.k2.high, '%', b.high, 0, 100)}
      ${bar('Reading, average scaled score', s.k2.read, '', b.read, 95, 115)}
      ${bar('Maths, average scaled score', s.k2.maths, '', b.maths, 95, 115)}
      ${s.k2.exp3 != null ? `<p class="note">3-year average (2023 to 2025): ${s.k2.exp3}% met the expected standard.</p>` : ''}</div>`);
  }
  if (s.k5) {
    const b = meta.ks5.bench;
    parts.push(`<div class="ks"><h4>A levels (16 to 18), ${esc(meta.ks5.year)}</h4>${rankLine(s.k5.q)}
      ${bar('Average result per A level entry', s.k5.aps, '', b.aps, 0, 60, s.k5.grade ? `${s.k5.grade} (${s.k5.aps} pts)` : null)}
      ${bar('AAB or better, including 2 facilitating subjects', s.k5.aab, '%', b.aab, 0, 100)}
      ${s.k5.best3 ? `<p class="note">Best three A levels: average grade ${esc(s.k5.best3)}.</p>` : ''}
      ${s.k5.va ? `<p class="note">Progress (value added): ${esc(s.k5.va)}.</p>` : ''}
      ${s.k5.n ? `<p class="note">${num(s.k5.n)} A level students.</p>` : ''}</div>`);
  }
  const independentNote = s.ind ? '<p class="note">GCSE figures are not shown for independent schools: many sit IGCSEs, which DfE performance measures leave out, so their published scores understate results.</p>' : '';
  if (!parts.length) return (s.ind ? '<p class="mute">No published exam results. Independent schools often don\'t report to DfE; check the school\'s own website.</p>' : '<p class="mute">No published exam results for this school (infant, nursery and special schools, and schools too new or too small, often have none).</p>') + independentNote;
  return parts.join('') + independentNote + '<p class="key"><span class="kl">London state-school median</span><span class="ke">England state-school median</span></p>';
}

function ofstedHtml(s) {
  if (s.insp === 'ISI') {
    const search = `https://www.google.com/search?q=${encodeURIComponent('site:isi.net ' + s.n)}`;
    return `<p>Inspected by the <b>Independent Schools Inspectorate</b> (ISI), not Ofsted. ISI reports judge whether the school meets the required standards and give no grades.</p>
      <div class="links"><a href="${search}" target="_blank" rel="noopener">Find the ISI report</a></div>`;
  }
  const o = s.of || {};
  const out = [];
  const dot = bucket => `<i style="background:${OFSTED_COLOURS[bucket]}"></i>`;
  if (o.kind === 'rc') {
    out.push(`<div class="verdict"><span class="big" style="background:${OFSTED_COLOURS[o.bucket ?? 0]}"></span><div><b>Report card</b><span>Inspected ${fmtDate(o.date)}</span></div></div>`);
    out.push('<ul class="grades">' + Object.entries(o.areas || {}).map(([area, grade]) =>
      `<li><span>${esc(RC_AREAS[area] || area)}</span><em>${dot(RC_BUCKET[grade])}${esc(grade)}</em></li>`).join('') +
      (o.sg ? `<li><span>Safeguarding</span><em>${dot(o.sg === 'Met' ? 2 : 5)}${esc(o.sg)}</em></li>` : '') + '</ul>');
  } else if (o.kind === 'oeif' || o.kind === 'old') {
    const label = o.grade ? GRADE_NAME[o.grade] : 'No overall grade';
    out.push(`<div class="verdict"><span class="big" style="background:${OFSTED_COLOURS[o.bucket ?? 0]}"></span><div><b>${esc(label)}</b><span>Graded inspection ${fmtDate(o.date)}</span></div></div>`);
    if (!o.grade) out.push('<p class="note">Inspections between September 2024 and November 2025 gave no single overall grade.</p>');
    const subs = Object.entries(o.subs || {});
    if (subs.length) out.push('<ul class="grades">' + subs.map(([area, grade]) =>
      `<li><span>${esc(OEIF_AREAS[area] || area)}</span><em>${dot(GRADE_BUCKET[grade])}${esc(GRADE_NAME[grade])}</em></li>`).join('') + '</ul>');
  } else {
    out.push('<p class="mute">No graded inspection on record for this school yet.</p>');
  }
  if (o.ung) out.push(`<p class="note">Later ungraded inspection, ${fmtDate(o.ung.date)}: <b>${esc(o.ung.out)}</b>.</p>`);
  if (o.pred) out.push('<p class="note">This inspection was of the predecessor school (before it became an academy or changed its legal status).</p>');
  if (o.concern) out.push(`<p class="note"><b>Category of concern:</b> ${esc(o.concern)}.</p>`);
  if (o.iss) out.push(`<p class="note">Independent School Standards at last inspection: <b>${esc(o.iss)}</b>.</p>`);
  if (o.mon) out.push(`<p class="note">Progress monitoring visit, ${fmtDate(o.mon.date)}: ${esc(o.mon.out)}.</p>`);
  return out.join('');
}

function catchmentHtml(s, key) {
  const entry = s.cat?.[key];
  if (!entry) return '';
  const source = meta.catchment_sources?.[entry.src];
  const from = pinMetres(s);
  const out = [];
  if (entry.st === 'all') out.push('<p class="catch">Everyone who applied was offered a place here or at a school they ranked higher, so there was no distance cut-off.</p>');
  if (entry.st === 'crit') out.push(`<p class="catch">${entry.r ? 'Only these priority groups were offered places, so these distances apply only to children in them:' : 'Places ran out before the distance criterion was reached, or no distance was published.'}</p>`);
  if (entry.r) {
    const status = m => from == null || entry.st !== 'dist' ? '' : `<em class="${from <= m ? 'in' : 'out'}">${from <= m ? 'Inside' : 'Outside'}</em>`;
    if (entry.r.length === 1 && !entry.r[0][0] && entry.st === 'dist') {
      out.push(`<div class="catch-big"><span>Last distance offered</span><b>${metresText(entry.r[0][1])}</b>${status(entry.r[0][1])}</div>`);
    } else {
      out.push('<ul class="grades rings">' + entry.r.map(([label, m]) =>
        `<li><span>${esc(label || 'Last distance offered')}</span><em>${metresText(m)}</em>${status(m)}</li>`).join('') + '</ul>');
    }
  }
  if (from != null && entry.st === 'dist') out.push(`<p class="note">${esc(state.pin.label)} is ${metresText(Math.round(from))} from the school in a straight line.</p>`);
  if (entry.nt) out.push(`<p class="note">${esc(entry.nt)}</p>`);
  if (source) out.push(`<p class="note src">Source: <a href="${esc(source.url)}" target="_blank" rel="noopener">${esc(source.la)} allocation report</a>${source.date ? `, offer day ${fmtDate(source.date)}` : ''}${source.meas ? `, ${esc(source.meas)} distance` : ''}.</p>`);
  return `<div class="catchment">${out.join('')}</div>`;
}

function admissionsHtml(s) {
  if (s.ind) return '<p class="mute">Independent schools run their own admissions (usually assessments and interviews). Check the school\'s website for dates.</p>';
  const catchmentOnly = Object.keys(s.cat || {}).filter(key => !s.adm?.some(a => a.entry === CATCH_ENTRY[key]));
  if (!s.adm?.length && !catchmentOnly.length) return '<p class="mute">No admissions data for this school. Nursery, special and alternative provision places aren\'t allocated through the main admissions round.</p>';
  const extraBlocks = catchmentOnly.map(key => `<div class="ks"><h4>${CATCH_ENTRY[key]} entry</h4>${catchmentHtml(s, key)}</div>`);
  const blocks = (s.adm || []).map(a => {
    const perPlace = a.places ? (a.first / a.places).toFixed(1) : null;
    const history = Object.entries(a.hist || {}).filter(([year]) => year !== '2026').map(([year, pct]) => `${year}: ${pct}%`).join(', ');
    return `<div class="ks"><h4>${esc(a.entry)} entry</h4>
      <dl class="facts">
        <div><dt>Places offered</dt><dd>${num(a.places)}</dd></div>
        <div><dt>First choices</dt><dd>${num(a.first)}</dd></div>
        <div><dt>Per place</dt><dd>${perPlace ?? '–'}</dd></div>
      </dl>
      ${bar('Families who put it first and got a place', a.pct, '%', null, 0, 100)}
      <p class="note">${num(a.any)} families named it as any of their choices.${history ? ` First choices offered in earlier years: ${esc(history)}.` : ''}</p>
      ${catchmentHtml(s, a.entry === 'Reception' ? 'p' : a.entry === 'Year 7' ? 's' : '')}</div>`;
  });
  const general = s.cat
    ? 'Priority groups (children in care, siblings, faith or feeder schools where they apply) come first; the remaining places go by distance. The cut-off moves every year with the number and location of applicants.'
    : `Most London schools offer places by priority group (children in care, siblings, faith or banding where they apply), then by distance. The resulting "catchment" changes every year. Distances for ${esc(s.la)} haven't been added yet; its admissions brochure lists each school's last distance offered.`;
  return blocks.join('') + extraBlocks.join('') + `<p class="note">${general}</p>`;
}

function cardHtml(s) {
  const tags = [s.ph, ageText(s) ? `Ages ${ageText(s)}` : '', s.sex !== 'Mixed' ? `${s.sex} only` : 'Mixed', s.faith, s.sel ? 'Selective' : '', s.six ? 'Sixth form' : '', s.ty]
    .filter(Boolean).map(tag => `<li>${esc(tag)}</li>`).join('') + (s.closing ? '<li class="warn">Proposed to close</li>' : '');
  const streetView = `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${s.lat},${s.lon}`;
  const photo = s.photo ? `<figure class="photo"><img src="${esc(s.photo.src)}" alt="${esc(s.n)}" loading="lazy">
      <figcaption>Photo${s.photo.by ? ': ' + esc(s.photo.by) : ''}${s.photo.lic ? ', ' + esc(s.photo.lic) : ''} · <a href="${esc(s.photo.page)}" target="_blank" rel="noopener">Wikimedia Commons</a></figcaption></figure>` : '';
  const fill = s.pup && s.cap ? Math.round((s.pup / s.cap) * 100) : null;
  return `
    <div class="card-top"><button type="button" data-copy>Copy link</button><button type="button" data-close aria-label="Close">✕</button></div>
    ${photo}
    <div class="card-body">
      <h2>${esc(s.n)}</h2>
      <ul class="tags">${tags}</ul>
      <dl class="facts">
        <div><dt>Pupils</dt><dd>${num(s.pup)}</dd></div>
        <div><dt>${fill != null ? 'Of capacity' : 'Capacity'}</dt><dd>${fill != null ? fill + '%' : num(s.cap)}</dd></div>
        <div><dt>Free school meals</dt><dd>${s.fsm != null ? s.fsm + '%' : '–'}</dd></div>
      </dl>
      <h3>Ofsted</h3>
      ${ofstedHtml(s)}
      <h3>Exam results</h3>
      ${resultsHtml(s)}
      <h3>Admissions, September 2026</h3>
      ${admissionsHtml(s)}
      <h3>Contact</h3>
      <dl class="contact">
        <dt>Address</dt><dd>${esc(s.ad)}${s.pc ? ', ' + esc(s.pc) : ''}</dd>
        <dt>Borough</dt><dd>${esc(s.la)}</dd>
        ${s.tel ? `<dt>Phone</dt><dd><a href="tel:${esc(s.tel.replace(/\s/g, ''))}">${esc(s.tel)}</a></dd>` : ''}
        ${s.web ? `<dt>Website</dt><dd><a href="${esc(s.web)}" target="_blank" rel="noopener">${esc(s.web.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, ''))}</a></dd>` : ''}
        ${s.head ? `<dt>Head</dt><dd>${esc(s.head)}</dd>` : ''}
        ${s.trust ? `<dt>Trust</dt><dd>${esc(s.trust)}</dd>` : ''}
      </dl>
      <div class="links">
        ${s.web ? `<a class="primary" href="${esc(s.web)}" target="_blank" rel="noopener">School website</a>` : ''}
        ${s.insp === 'ISI' ? '' : `<a href="https://reports.ofsted.gov.uk/provider/${s.ind ? 27 : 21}/${s.id}" target="_blank" rel="noopener">Ofsted reports</a>`}
        <a href="https://find-compare-schools-colleges.service.gov.uk/school/${s.id}" target="_blank" rel="noopener">DfE school profile</a>
        <a href="${streetView}" target="_blank" rel="noopener">Street View</a>
        <a href="https://www.google.com/maps/dir/?api=1&destination=${s.lat},${s.lon}" target="_blank" rel="noopener">Directions</a>
        ${s.wiki ? `<a href="${esc(s.wiki)}" target="_blank" rel="noopener">Wikipedia</a>` : ''}
        <a href="https://get-information-schools.service.gov.uk/Establishments/Establishment/Details/${s.id}" target="_blank" rel="noopener">GIAS record</a>
      </div>
      <p class="note">URN ${s.id}${state.pin ? ` · ${distanceMiles(state.pin, s).toFixed(1)} miles from ${esc(state.pin.label)}` : ''}</p>
    </div>`;
}

function drawCatchment(s) {
  catchmentLayer.clearLayers();
  const entries = ['p', 's'].map(key => s.cat?.[key]).filter(entry => entry?.r?.length);
  if (!entries.length) return null;
  const preferred = catchmentEntry(s);
  let largest = 0, ringIndex = 0;
  const bearings = [0, 40, -40, 80, -80, 140, -140, 180];
  for (const entry of entries) {
    const main = entry === preferred;
    for (const [label, metres] of entry.r) {
      largest = Math.max(largest, metres);
      const single = entry.r.length === 1 && entries.length === 1;
      L.circle([s.lat, s.lon], {
        radius: metres, color: '#d6127e', weight: main ? 2 : 1.5, opacity: main ? 0.9 : 0.6,
        dashArray: single ? null : main ? '8 5' : '2 5', fill: single, fillOpacity: 0.07, interactive: false,
      }).addTo(catchmentLayer);
      const tag = [entries.length > 1 ? (entry === s.cat.p ? 'Reception' : 'Year 7') : '', label].filter(Boolean).join(': ');
      const bearing = bearings[ringIndex++ % bearings.length] * Math.PI / 180;
      L.marker([s.lat + metres * Math.cos(bearing) / 111320, s.lon + metres * Math.sin(bearing) / (111320 * Math.cos(s.lat * Math.PI / 180))], {
        interactive: false, keyboard: false,
        icon: L.divIcon({ className: 'ring-label', html: `<span>${esc(tag ? tag + ' ' : '')}${Number(metres).toLocaleString('en-GB')} m</span>`, iconSize: null }),
      }).addTo(catchmentLayer);
    }
  }
  return L.latLng(s.lat, s.lon).toBounds(Math.min(largest, 3500) * 2.1);
}

function select(s, { fly = true } = {}) {
  state.selected = s;
  const card = $('#card');
  card.innerHTML = cardHtml(s);
  card.hidden = false;
  card.scrollTop = 0;
  ring.setLatLng([s.lat, s.lon]).addTo(map);
  const bounds = drawCatchment(s);
  const duration = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 0.8;
  if (fly && bounds) map.flyToBounds(bounds, { maxZoom: 16, duration, paddingTopLeft: [20, 20], paddingBottomRight: [matchMedia('(max-width: 760px)').matches ? 20 : 430, 20] });
  else if (fly) map.flyTo([s.lat, s.lon], Math.max(map.getZoom(), 14), { duration });
  if (matchMedia('(max-width: 760px)').matches) window.scrollTo({ top: 0, behavior: 'smooth' });
  history.replaceState(null, '', '#' + s.id);
}

function closeCard() {
  state.selected = null;
  $('#card').hidden = true;
  ring.remove();
  catchmentLayer.clearLayers();
  history.replaceState(null, '', location.pathname + location.search);
}

function setPin(lat, lon, label) {
  state.pin = { lat, lon, label };
  pinLayer.clearLayers();
  L.circle([lat, lon], { radius: 1609.34, color: '#d6127e', weight: 1.5, dashArray: '5 6', fill: false, interactive: false }).addTo(pinLayer);
  L.circleMarker([lat, lon], { radius: 7, color: '#fff', weight: 2.5, fillColor: '#d6127e', fillOpacity: 1, interactive: false }).addTo(pinLayer);
  map.flyTo([lat, lon], 14);
  if (matchMedia('(max-width: 760px)').matches) window.scrollTo({ top: 0, behavior: 'smooth' });
  $('#pin-line').hidden = false;
  $('#pin-line').innerHTML = `<span>Sorted by distance from <b>${esc(label)}</b> (dashed ring: 1 mile)</span><button type="button" class="link-btn" data-clear-pin>Clear</button>`;
  state.limit = 60;
  state.hidden.catchment.clear();
  restyle();
  refresh();
  if (state.selected) $('#card').innerHTML = cardHtml(state.selected);
}

function clearPin() {
  state.pin = null;
  pinLayer.clearLayers();
  $('#pin-line').hidden = true;
  state.hidden.catchment.clear();
  restyle();
  refresh();
  if (state.selected) $('#card').innerHTML = cardHtml(state.selected);
}

async function lookupPostcode(text) {
  const hint = $('#search-hint');
  const clean = text.trim().toUpperCase();
  hint.hidden = false;
  hint.textContent = `Looking up ${clean}…`;
  try {
    const url = POSTCODE.test(clean) ? `https://api.postcodes.io/postcodes/${encodeURIComponent(clean)}` : `https://api.postcodes.io/outcodes/${encodeURIComponent(clean)}`;
    const response = await fetch(url);
    if (!response.ok) throw new Error('not found');
    const { result } = await response.json();
    hint.hidden = true;
    $('#q').value = '';
    state.query = '';
    setPin(result.latitude, result.longitude, result.postcode || result.outcode || clean);
  } catch {
    hint.textContent = `Couldn't find the postcode ${clean}.`;
  }
}

function catchmentSourcesHtml() {
  const byBorough = new Map();
  for (const source of meta.catchment_sources || []) {
    if (!byBorough.has(source.la)) byBorough.set(source.la, []);
    byBorough.get(source.la).push(`<a href="${esc(source.url)}" target="_blank" rel="noopener">${source.ph === 'primary' ? 'Reception' : 'Year 7'} ${esc(source.y)}</a>`);
  }
  return byBorough.size ? 'So far: ' + [...byBorough].map(([la, links]) => `${esc(la)} (${links.join(', ')})`).join('; ') + '.' : '';
}

function about() {
  return `
    <p>Every open school in the 33 London boroughs: state-funded academies, free schools, maintained, special and alternative provision schools, plus independent (fee-paying) and independent special schools.</p>
    <h3>Sources</h3>
    <ul>
      <li>School details: <a href="https://get-information-schools.service.gov.uk/Downloads" target="_blank" rel="noopener">Get Information About Schools</a>, extract of ${esc(meta.gias?.replace(/(\d{4})(\d{2})(\d{2})/, '$3/$2/$1'))}.</li>
      <li>Ofsted: <a href="https://www.gov.uk/government/statistical-data-sets/monthly-management-information-ofsteds-school-inspections-outcomes" target="_blank" rel="noopener">${esc(meta.ofsted)}</a>. Grades for schools last graded before September 2019 come from the 31 August 2024 file.</li>
      <li>Independent schools: Ofsted <a href="https://www.gov.uk/government/statistical-data-sets/non-association-independent-schools-inspections-and-outcomes-management-information" target="_blank" rel="noopener">non-association independent schools data</a>. Schools in ISI associations are inspected by the <a href="https://www.isi.net/" target="_blank" rel="noopener">Independent Schools Inspectorate</a>, which gives no grades.</li>
      <li>Exam results: DfE via <a href="https://explore-education-statistics.service.gov.uk/" target="_blank" rel="noopener">Explore education statistics</a>. KS2 ${esc(meta.ks2?.year)}, GCSE ${esc(meta.ks4?.year)}, A level ${esc(meta.ks5?.year)}.</li>
      <li>Admissions: DfE <a href="https://explore-education-statistics.service.gov.uk/find-statistics/primary-and-secondary-school-applications-and-offers" target="_blank" rel="noopener">primary and secondary school applications and offers</a>, September ${esc(meta.offers)} entry, school level.</li>
      <li>Catchment distances (last distance offered): borough allocation reports, transcribed by hand. ${catchmentSourcesHtml()}</li>
      <li>Photos: Wikimedia Commons via Wikidata, where one exists. Each is credited on its card.</li>
      <li>Map: OpenFreeMap, &copy; OpenMapTiles, &copy; OpenStreetMap contributors. Borough outlines: ONS. Postcode search: postcodes.io.</li>
    </ul>
    <h3>Reading it carefully</h3>
    <ul>
      <li>Ofsted's new report cards (from November 2025) grade each area on a 5-point scale and give no overall grade. On the map they're coloured by their middle area grade; open a school for the full card.</li>
      <li>Inspections from September 2024 to November 2025 gave no overall grade either; those schools are coloured by their middle sub-grade.</li>
      <li>Progress 8 isn't published for 2024/25 or 2025/26, so GCSE results show attainment only. KS2 progress scores aren't available for 2025.</li>
      <li>Medians and ranks compare mainstream state schools only. Independent schools' GCSE scores are left out because IGCSEs don't count in DfE measures.</li>
      <li>"First choices offered" is the share of families who ranked the school first and got a place there. Below 100% means the school was oversubscribed with first choices.</li>
      <li>"Last distance offered" is how far away (usually in a straight line) the last child offered a place under the distance criterion lived, on national offer day. It is not a fixed catchment: it moves every year, and siblings, faith and other priority groups come first. Schools with banding or feeder schools have one distance per band or group.</li>
      <li>Raw attainment reflects intake as well as teaching. Free school meals % gives some context.</li>
    </ul>
    <p>Built ${esc(fmtDate(meta.built))}. Contains public sector information licensed under the <a href="https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/" target="_blank" rel="noopener">Open Government Licence v3.0</a>.</p>`;
}

function resetAll() {
  for (const dim in state.hidden) state.hidden[dim].clear();
  Object.assign(state, { la: '', sex: '', faith: '', sector: '', ages: '', sixth: false, selective: false, query: '', limit: 60 });
  $('#q').value = '';
  $('#f-la').value = ''; $('#f-sex').value = ''; $('#f-faith').value = ''; $('#f-sector').value = ''; $('#f-ages').value = '';
  $('#f-sixth').checked = false; $('#f-sel').checked = false;
  $('#search-hint').hidden = true;
  restyleBoroughs();
  if (state.pin) clearPin(); else refresh();
}

$('.seg').addEventListener('click', event => {
  const button = event.target.closest('button[data-mode]');
  if (!button) return;
  state.mode = button.dataset.mode;
  for (const b of document.querySelectorAll('.seg button')) b.classList.toggle('on', b === button);
  restyle();
  refresh();
});
$('#legend').addEventListener('click', event => {
  const button = event.target.closest('button[data-key]');
  if (!button) return;
  const raw = button.dataset.key;
  const key = state.mode === 'phase' ? raw : Number(raw);
  const hidden = state.hidden[state.mode];
  hidden.has(key) ? hidden.delete(key) : hidden.add(key);
  refresh();
});
$('#list').addEventListener('click', event => {
  if (event.target.closest('[data-more]')) { state.limit += 100; refresh(); return; }
  const row = event.target.closest('button[data-id]');
  if (row) select(byId.get(Number(row.dataset.id)));
});
$('#card').addEventListener('click', async event => {
  if (event.target.closest('[data-close]')) closeCard();
  const copy = event.target.closest('[data-copy]');
  if (copy) {
    try { await navigator.clipboard.writeText(location.href); copy.textContent = 'Copied'; }
    catch { copy.textContent = location.href; }
    setTimeout(() => { copy.textContent = 'Copy link'; }, 2000);
  }
});
document.addEventListener('click', event => { if (event.target.closest('[data-clear-pin]')) clearPin(); });
document.addEventListener('keydown', event => { if (event.key === 'Escape' && state.selected) closeCard(); });

$('#q').addEventListener('input', event => {
  const text = event.target.value.trim();
  const looksLikePostcode = POSTCODE.test(text) || (OUTCODE.test(text) && /\d/.test(text));
  $('#search-hint').hidden = !looksLikePostcode;
  if (looksLikePostcode) $('#search-hint').textContent = 'Press Enter to list schools nearest this postcode.';
  state.query = looksLikePostcode ? '' : fold(text);
  state.limit = 60;
  refresh();
});
$('#search').addEventListener('submit', event => {
  event.preventDefault();
  const text = $('#q').value.trim();
  if (POSTCODE.test(text) || (OUTCODE.test(text) && /\d/.test(text))) { lookupPostcode(text); return; }
  const first = schools.find(passes);
  if (text && first) select(first);
});
$('#near-me').addEventListener('click', () => {
  const hint = $('#search-hint');
  if (!navigator.geolocation) { hint.hidden = false; hint.textContent = 'Location is not available in this browser.'; return; }
  hint.hidden = false;
  hint.textContent = 'Finding your location…';
  navigator.geolocation.getCurrentPosition(
    position => { hint.hidden = true; setPin(position.coords.latitude, position.coords.longitude, 'your location'); },
    () => { hint.textContent = 'Location permission was refused. Type a postcode instead.'; },
    { enableHighAccuracy: false, timeout: 10000 },
  );
});
$('#f-la').addEventListener('change', event => {
  state.la = event.target.value;
  restyleBoroughs();
  if (state.la && boroughLayer) boroughLayer.eachLayer(layer => { if (layer.feature.properties.LAD26NM === state.la) map.flyToBounds(layer.getBounds(), { padding: [20, 20] }); });
  refresh();
});
$('#f-sex').addEventListener('change', event => { state.sex = event.target.value; refresh(); });
$('#f-faith').addEventListener('change', event => { state.faith = event.target.value; refresh(); });
$('#f-sector').addEventListener('change', event => { state.sector = event.target.value; refresh(); });
$('#f-ages').addEventListener('change', event => { state.ages = event.target.value; refresh(); });
$('#f-sixth').addEventListener('change', event => { state.sixth = event.target.checked; refresh(); });
$('#f-sel').addEventListener('change', event => { state.selective = event.target.checked; refresh(); });
$('#reset').addEventListener('click', resetAll);
map.on('zoomend', restyle);
darkQuery.addEventListener('change', setTiles);
new MutationObserver(setTiles).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
window.addEventListener('hashchange', () => {
  const s = byId.get(Number(location.hash.slice(1)));
  if (s && s !== state.selected) select(s);
});

async function load() {
  const loading = document.createElement('div');
  loading.className = 'loading';
  loading.textContent = 'Loading schools…';
  $('#stage').append(loading);
  try {
    const [data, boroughs] = await Promise.all([
      fetch('data/schools.json').then(r => r.json()),
      fetch('data/boroughs.geojson').then(r => r.json()).catch(() => null),
    ]);
    meta = data.meta;
    schools = data.schools.sort((a, b) => a.n.localeCompare(b.n, 'en-GB'));
    for (const s of schools) {
      s.fold = fold(s.n);
      s.marker = L.circleMarker([s.lat, s.lon], { renderer, weight: 1, fillOpacity: 0.92 });
      s.marker.bindTooltip(() => tooltip(s), { direction: 'top', offset: [0, -6], className: 'tip', opacity: 1 });
      s.marker.on('click', () => { s.marker.closeTooltip(); select(s, { fly: false }); });
      byId.set(s.id, s);
    }
    if (boroughs) {
      boroughLayer = L.geoJSON(boroughs, { interactive: false }).addTo(map);
      const names = boroughs.features.map(f => f.properties.LAD26NM).sort();
      $('#f-la').insertAdjacentHTML('beforeend', names.map(name => `<option>${esc(name)}</option>`).join(''));
    }
    $('#about-body').innerHTML = about();
    restyleBoroughs();
    restyle();
    refresh();
    const fromHash = byId.get(Number(location.hash.slice(1)));
    if (fromHash) select(fromHash);
  } catch (error) {
    $('#count').textContent = 'The school data could not be loaded. Please refresh.';
    console.error(error);
  } finally {
    loading.remove();
  }
}
setTiles();
load();
}
