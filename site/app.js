{
const $ = (selector, root = document) => root.querySelector(selector);
const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const num = value => value == null ? '–' : Number(value).toLocaleString('en-GB');
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const fmtDate = iso => { if (!iso) return ''; const [y, m, d] = iso.split('-'); return `${+d} ${MONTHS[m - 1]} ${y}`; };
const fold = text => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[’']/g, '');
const POSTCODE = /^[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}$/i;
const OUTCODE = /^[A-Z]{1,2}\d[A-Z\d]?$/i;
const BORDER_M = 100;
const MAX_SAVED = 6;

const PHASES = [
  ['Primary', '#2a7fd4'], ['Secondary', '#d6127e'], ['All-through', '#7b3fc4'], ['Sixth form', '#a8551b'],
  ['Nursery', '#e0a100'], ['Special', '#138a72'], ['Alternative provision', '#6b7a86'],
  ['Independent', '#e4572e'], ['Independent special', '#9bc53d'],
];
const OFSTED_COLOURS = { 1: '#0f6e5a', 2: '#4fae7f', 3: '#c2b93e', 4: '#e8892b', 5: '#c8283c', 6: '#b9a6dc', 0: '#9aa5ad' };
const ADMISSION_COLOURS = { 1: '#ffffb2', 2: '#fecc5c', 3: '#fd8d3c', 4: '#f03b20', 5: '#bd0026', 0: '#9aa5ad' };
const CATCHMENT_COLOURS = { 7: '#ffffb2', 1: '#fecc5c', 2: '#fd8d3c', 3: '#f03b20', 4: '#bd0026', 8: '#8c6bb1', 0: '#9aa5ad', 9: '#c8cfd4', 11: '#1a9850', 12: '#e0a100', 13: '#d73027' };
const RESULT_COLOURS = { 1: '#2166ac', 2: '#67a9cf', 3: '#d9cf9c', 4: '#ef8a62', 5: '#b2182b', 0: '#9aa5ad' };
const GRADE_NAME = { 1: 'Outstanding', 2: 'Good', 3: 'Requires improvement', 4: 'Inadequate' };
const GRADE_BUCKET = { 1: 1, 2: 2, 3: 4, 4: 5 };
const RC_BUCKET = { 'Exceptional': 1, 'Strong standard': 2, 'Expected standard': 3, 'Needs attention': 4, 'Urgent improvement': 5 };
const RC_AREAS = { inc: 'Inclusion', cur: 'Curriculum and teaching', ach: 'Achievement', att: 'Attendance and behaviour', pd: 'Personal development and wellbeing', ey: 'Early years', p16: 'Post-16 provision', lg: 'Leadership and governance' };
const OEIF_AREAS = { qe: 'Quality of education', ba: 'Behaviour and attitudes', pd: 'Personal development', lm: 'Leadership and management', ey: 'Early years', sf: 'Sixth form' };
const SEN_NAMES = {
  ASD: 'Autism', SLCN: 'Speech, language & communication', SpLD: 'Specific learning difficulty',
  HI: 'Hearing impairment', SEMH: 'Social, emotional & mental health', MLD: 'Moderate learning difficulty',
  VI: 'Visual impairment', SLD: 'Severe learning difficulty', PD: 'Physical disability',
  PMLD: 'Profound & multiple learning difficulty', MSI: 'Multi-sensory impairment',
};
const IDACI_TEXT = { 1: 'most deprived 20% of areas', 2: '2nd most deprived fifth', 3: 'middle fifth for deprivation', 4: '2nd least deprived fifth', 5: 'least deprived 20% of areas' };
const AGE_BANDS = { nursery: [0, 3], primary: [5, 10], secondary: [12, 15], sixth: [17, 18] };
const CATCH_ENTRY = { p: 'Reception', s: 'Year 7' };
const QUINTILE_TEXT = { 1: 'top fifth', 2: 'second fifth', 3: 'middle fifth', 4: 'fourth fifth', 5: 'bottom fifth' };
const topPctText = (p, q) => p != null ? `Top ${100 - p}%` : (q ? QUINTILE_TEXT[q] : '');

const TFL_COLOURS = {
  tube: '#dc241f', 'elizabeth-line': '#6950a1', overground: '#ef7b10', dlr: '#00a4a7', tram: '#84b817', 'national-rail': '#1d3c6a',
};
const TFL_PRIORITY = ['elizabeth-line', 'tube', 'overground', 'dlr', 'tram', 'national-rail'];
const stationColour = st => {
  for (const mode of TFL_PRIORITY) if (st.m.includes(mode)) return TFL_COLOURS[mode];
  return '#1d3c6a';
};
const walkMins = metres => Math.max(1, Math.round((metres * 1.25) / 80));

const state = {
  mode: 'phase',
  hidden: { phase: new Set(), ofsted: new Set(), results: new Set(), admissions: new Set(), catchment: new Set() },
  la: '', sex: '', faith: '', sector: '', ages: '',
  sixth: false, nursery: false, selective: false, sen: false,
  rad: '', inCatch: false, showRings: false, showStations: true,
  sort: 'name',
  query: '', pin: null, selected: null, limit: 60,
  saved: [],
  modal: null,
  tableSort: { col: 'dist', asc: true },
};
let schools = [];
let stations = [];
let meta = {};
let stateCount = 0;
let indCount = 0;
const byId = new Map();

const preferPrimary = () => state.ages === 'primary' || state.ages === 'nursery';
const preferSixth = () => state.ages === 'sixth';
const headlineResult = s => {
  if (preferSixth() && s.k5?.aps != null) return { ...s.k5, ks: 'A level' };
  if (preferPrimary() && s.k2) return { ...s.k2, ks: 'KS2' };
  return s.k4 ? { ...s.k4, ks: 'GCSE' } : s.k2 ? { ...s.k2, ks: 'KS2' } : s.k5?.aps != null ? { ...s.k5, ks: 'A level' } : null;
};
const headlineAdmission = s => {
  if (!s.adm?.length) return null;
  if (preferPrimary()) return s.adm.find(e => e.entry === 'Reception') ?? s.adm[0];
  return s.adm.find(e => e.entry === 'Year 7') ?? s.adm[0];
};
const catchmentEntry = s => {
  if (!s.cat) return null;
  if (preferPrimary() && s.cat.p) return s.cat.p;
  const preferSecondary = ['Secondary', 'All-through'].includes(s.ph) || (s.lo ?? 0) >= 9;
  return (preferSecondary ? s.cat.s ?? s.cat.p : s.cat.p ?? s.cat.s) ?? null;
};
const isWalking = entry => meta.catchment_sources?.[entry?.src]?.meas === 'walking';
const median = values => { const v = [...values].sort((a, b) => a - b); const mid = v.length >> 1; return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2; };
const metresText = m => `${Number(m).toLocaleString('en-GB')} m (${(m / 1609.34).toFixed(m < 1609 ? 2 : 1)} mi)`;
const pinMetres = s => state.pin ? distanceMiles(state.pin, s) * 1609.34 : null;
const ringStatus = (from, m, walking) => {
  if (walking) return from <= m ? 'walk' : 'out';
  if (from <= m - BORDER_M) return 'in';
  if (from <= m + BORDER_M) return 'border';
  return 'out';
};
const reach = (s, entry) => {
  const from = pinMetres(s);
  if (from == null || !entry?.r?.length) return null;
  const walking = isWalking(entry);
  const statuses = entry.r.map(([, m]) => ringStatus(from, m, walking));
  if (walking) return statuses.some(st => st === 'walk') ? 'walk' : 'out';
  if (statuses.every(st => st === 'in')) return 'in';
  if (statuses.some(st => st === 'in' || st === 'border')) return entry.r.length === 1 ? 'border' : 'some';
  return 'out';
};
const ageText = s => s.lo != null && s.hi != null ? `${s.lo}–${s.hi}` : '';
const yearsAgo = iso => {
  if (!iso) return null;
  const ref = meta.built ? new Date(meta.built) : new Date();
  const then = new Date(iso);
  return Math.floor((ref - then) / (365.25 * 86400000));
};
const matchesFaith = (faith, filter) => {
  if (!filter) return true;
  if (filter === 'none') return !faith;
  if (filter === 'any') return !!faith;
  if (!faith) return false;
  if (filter === 'cofe') return /church of england|anglican/i.test(faith);
  if (filter === 'rc') return /catholic/i.test(faith);
  if (filter === 'jewish') return /jewish/i.test(faith);
  if (filter === 'muslim') return /muslim|islam/i.test(faith);
  if (filter === 'christian') return /christian|methodist|quaker|greek orthodox|seventh|evangelical|protestant|reformed/i.test(faith) && !/church of england|anglican|catholic|jewish/i.test(faith);
  if (filter === 'other') return !/church of england|anglican|catholic|jewish|muslim|islam|christian|methodist|quaker|greek orthodox|seventh|evangelical|protestant|reformed/i.test(faith);
  return true;
};

const KEYS = {
  phase: {
    note: 'Click a type to hide or show it.',
    items: PHASES.map(([key, colour]) => ({ key, label: key, colour })),
    of: s => s.ph,
  },
  ofsted: {
    note: 'Latest graded inspection. Report cards (from Nov 2025) are shown by their middle area grade; old and new scales are not strictly equivalent.',
    items: [
      { key: 1, label: 'Outstanding / Exceptional' }, { key: 2, label: 'Good / Strong standard' },
      { key: 3, label: 'Expected standard' }, { key: 4, label: 'Requires improvement / Needs attention' },
      { key: 5, label: 'Inadequate / Urgent improvement' }, { key: 6, label: 'Independent, inspected by ISI (no grades)' },
      { key: 0, label: 'Not yet graded' },
    ].map(item => ({ ...item, colour: OFSTED_COLOURS[item.key] })),
    of: s => s.insp === 'ISI' ? 6 : (s.of?.bucket ?? 0),
  },
  results: {
    note: 'Rank among London mainstream state schools: GCSE Attainment 8 for secondaries, KS2 reading, writing & maths for primaries, A level points for sixth forms.',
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
      const coverage = boroughs.length ? `${boroughs.length} of 33 boroughs covered.` : '';
      return state.pin
        ? `Is ${state.pin.label} within the furthest distance each school offered for September 2026? Straight-line from postcode (±100 m treated as borderline; walking-distance boroughs shown as approx.). ${coverage}`
        : `Furthest home-to-school distance offered for September 2026 (Reception or Year 7). Search a postcode to check your address. ${coverage}`;
    },
    get items() {
      const items = state.pin
        ? [
            { key: 11, label: 'Inside last year\'s distance' },
            { key: 12, label: 'Borderline (±100 m), some bands or walking' },
            { key: 13, label: 'Outside last year\'s distance' },
          ]
        : [
            { key: 1, label: '2 km or more' }, { key: 2, label: '1 to 2 km' },
            { key: 3, label: '500 m to 1 km' }, { key: 4, label: 'Under 500 m' },
          ];
      return [
        { key: 7, label: 'Every applicant offered' }, ...items,
        { key: 8, label: 'Priority groups only (faith, feeder etc.)' },
        { key: 0, label: 'State school, no catchment data yet' },
        { key: 9, label: 'Not applicable (independent, special, nursery)' },
      ].map(item => ({ ...item, colour: CATCHMENT_COLOURS[item.key] }));
    },
    of: s => {
      const entry = catchmentEntry(s);
      if (!entry) {
        return (s.ind || ['Nursery', 'Special', 'Alternative provision', 'Sixth form'].includes(s.ph)) ? 9 : 0;
      }
      if (entry.st === 'all') return 7;
      if (entry.st === 'crit') return 8;
      if (state.pin) return { in: 11, border: 12, some: 12, walk: 12, out: 13 }[reach(s, entry)] ?? 0;
      const m = median(entry.r.map(([, metres]) => metres));
      return m >= 2000 ? 1 : m >= 1000 ? 2 : m >= 500 ? 3 : 4;
    },
  },
};

const root = document.documentElement;
const darkQuery = matchMedia('(prefers-color-scheme: dark)');
const isDark = () => root.dataset.theme === 'dark' || (root.dataset.theme !== 'light' && darkQuery.matches);

function applyTheme(pref) {
  if (pref === 'light' || pref === 'dark') {
    root.dataset.theme = pref;
    localStorage.setItem('lsm_theme', pref);
  } else {
    delete root.dataset.theme;
    localStorage.removeItem('lsm_theme');
  }
  const labels = { light: 'Light', dark: 'Dark', auto: 'Auto' };
  $('#theme-toggle').textContent = labels[pref || 'auto'];
}
applyTheme(localStorage.getItem('lsm_theme') || 'auto');

const map = L.map('map', { preferCanvas: true, zoomControl: false, minZoom: 9, maxZoom: 18 }).setView([51.495, -0.105], 11);
L.control.zoom({ position: 'bottomright' }).addTo(map);
const renderer = L.canvas({ padding: 0.3, tolerance: 5 });
const nearbyRingsLayer = L.layerGroup().addTo(map);
const schoolLayer = L.layerGroup().addTo(map);
const stationLayer = L.layerGroup().addTo(map);
const shortlistLayer = L.layerGroup().addTo(map);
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

const radiusFor = (s, muted = false) => {
  const zoom = map.getZoom();
  const base = zoom <= 10 ? 2.6 : zoom === 11 ? 3.4 : zoom === 12 ? 4.4 : zoom === 13 ? 5.6 : 7;
  const sized = ['Secondary', 'All-through', 'Sixth form'].includes(s.ph) ? base + 1.6 : base;
  return muted ? Math.max(2, sized - 1.3) : sized;
};
const colourFor = s => {
  const key = KEYS[state.mode].of(s);
  return KEYS[state.mode].items.find(item => item.key === key)?.colour ?? '#9aa5ad';
};

function restyle() {
  const dark = isDark();
  const strongStroke = dark ? 'rgba(255,255,255,.72)' : 'rgba(19,36,46,.58)';
  const softStroke = dark ? 'rgba(255,255,255,.28)' : 'rgba(19,36,46,.25)';
  const keyOf = KEYS[state.mode].of;
  const mutedMode = state.mode !== 'phase';
  for (const s of schools) {
    const k = keyOf(s);
    const muted = mutedMode && (k === 0 || (state.mode === 'catchment' && k === 9));
    s.marker.setStyle({
      fillColor: colourFor(s),
      color: muted ? softStroke : strongStroke,
      fillOpacity: muted ? 0.42 : 0.92,
      radius: radiusFor(s, muted),
    });
  }
}

function isInCatchmentForPin(s) {
  if (!state.pin) return true;
  const entry = catchmentEntry(s);
  if (!entry) return false;
  if (entry.st === 'all') return true;
  if (!entry.r?.length) return false;
  const r = reach(s, entry);
  return r === 'in' || r === 'border' || r === 'some' || r === 'walk';
}

function passesExcept(s, skipDim) {
  for (const dim in KEYS) if (dim !== skipDim && state.hidden[dim].has(KEYS[dim].of(s))) return false;
  if (state.la && s.la !== state.la) return false;
  if (state.sex && s.sex !== state.sex) return false;
  if (!matchesFaith(s.faith, state.faith)) return false;
  if (state.sector === 'state' && s.ind) return false;
  if (state.sector === 'ind' && !s.ind) return false;
  if (state.ages) {
    if (state.ages === 'nursery') {
      if (!s.nur && s.ph !== 'Nursery' && (s.lo == null || s.lo > 3)) return false;
    } else {
      const [low, high] = AGE_BANDS[state.ages];
      if (s.lo == null || s.lo > high || s.hi < low) return false;
    }
  }
  if (state.sixth && !s.six && s.ph !== 'Sixth form') return false;
  if (state.nursery && !s.nur) return false;
  if (state.selective && !s.sel) return false;
  if (state.sen && !s.rp && s.ph !== 'Special' && s.ph !== 'Independent special') return false;
  if (state.pin && state.rad && distanceMiles(state.pin, s) > Number(state.rad)) return false;
  if (state.pin && state.inCatch && !isInCatchmentForPin(s)) return false;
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
  if (o.kind === 'rc') {
    const label = Object.entries(RC_BUCKET).find(([, b]) => b === o.bucket)?.[0] || 'Report card';
    return `Ofsted report card: ${label} (${when})`;
  }
  return `Ofsted: ${o.grade ? GRADE_NAME[o.grade] : 'no overall grade'} (${when})`;
}
function resultShort(s) {
  const r = headlineResult(s);
  if (!r) return '';
  if (r.ks === 'GCSE' && r.att8 != null) return `Attainment 8: ${r.att8}${r.p8 != null ? ` · P8 ${r.p8 > 0 ? '+' : ''}${r.p8}` : ''}`;
  if (r.ks === 'KS2' && r.exp != null) return `KS2 expected standard: ${r.exp}%`;
  if (r.ks === 'A level' && r.grade) return `A level average: ${r.grade}`;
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
  if (entry.st === 'crit' && !entry.r?.length) return 'Places only for priority groups (2026)';
  const distances = entry.r.map(([, m]) => m);
  const text = distances.length === 1 ? metresText(distances[0]) : `${Math.min(...distances).toLocaleString('en-GB')} to ${Math.max(...distances).toLocaleString('en-GB')} m`;
  const kind = entry.st === 'crit' ? 'Open/priority cut-off' : isWalking(entry) ? 'Last walking distance' : 'Last distance offered';
  return `${kind} (2026): ${text}`;
}

function tooltip(s) {
  const bits = [s.ph, s.la, s.sex !== 'Mixed' ? s.sex : '', s.faith ? 'Faith' : ''].filter(Boolean).join(' · ');
  const extra = [resultShort(s), admissionShort(s), catchmentShort(s)].filter(Boolean).map(line => '<br>' + esc(line)).join('');
  return `<b>${esc(s.n)}</b>${esc(bits)}<br>${esc(ofstedShort(s))}${extra}`;
}

function drawPriority(s) {
  const savedBoost = state.saved.includes(s.id) ? 10 : 0;
  const k = KEYS[state.mode].of(s);
  if (state.mode === 'phase') return 1 + savedBoost;
  if (k === 0 || (state.mode === 'catchment' && k === 9)) return 0 + savedBoost;
  if (state.mode === 'catchment' && (k === 11 || k === 7)) return 3 + savedBoost;
  if (state.mode === 'ofsted' && k <= 2) return 2 + savedBoost;
  if (state.mode === 'results' && k <= 2) return 2 + savedBoost;
  return 1 + savedBoost;
}

function drawNearbyRings(visible) {
  nearbyRingsLayer.clearLayers();
  if (!state.pin || !state.showRings) return;
  const colours = { in: '#1a9850', border: '#e0a100', some: '#e0a100', walk: '#e0a100', out: '#d73027' };
  const nearby = visible
    .filter(s => distanceMiles(state.pin, s) <= 2.5)
    .sort((a, b) => distanceMiles(state.pin, a) - distanceMiles(state.pin, b))
    .slice(0, 40);
  for (const s of nearby) {
    const entry = catchmentEntry(s);
    if (!entry?.r?.length) continue;
    const status = reach(s, entry) || 'out';
    const colour = colours[status] || '#9aa5ad';
    const walking = isWalking(entry);
    const maxR = Math.max(...entry.r.map(([, m]) => m));
    L.circle([s.lat, s.lon], {
      radius: maxR,
      color: colour,
      weight: status === 'out' ? 1 : 1.75,
      opacity: status === 'out' ? 0.35 : 0.75,
      dashArray: walking ? '2 6' : status === 'out' ? '4 6' : null,
      fill: status === 'in',
      fillOpacity: 0.04,
      interactive: false,
    }).addTo(nearbyRingsLayer);
  }
}

function stationRadius() {
  const z = map.getZoom();
  return z <= 10 ? 3 : z === 11 ? 3.8 : z === 12 ? 4.8 : z === 13 ? 5.8 : 6.8;
}

function renderStations() {
  stationLayer.clearLayers();
  const btn = $('#tfl-toggle');
  btn.classList.toggle('on', state.showStations);
  btn.setAttribute('aria-pressed', String(state.showStations));
  $('#tfl-key').hidden = !state.showStations;
  if (!state.showStations || !stations.length) return;
  const r = stationRadius();
  for (const st of stations) {
    st.marker.setStyle({ radius: r });
    stationLayer.addLayer(st.marker);
  }
}

function nearestStations(s, count = 3) {
  if (!stations.length) return [];
  const scored = [];
  for (const st of stations) {
    const dLat = Math.abs(st.lat - s.lat);
    const dLon = Math.abs(st.lon - s.lon);
    if (dLat > 0.06 || dLon > 0.09) continue;
    scored.push({ st, m: Math.round(distanceMiles(s, st) * 1609.34) });
  }
  if (!scored.length) {
    for (const st of stations) scored.push({ st, m: Math.round(distanceMiles(s, st) * 1609.34) });
  }
  scored.sort((a, b) => a.m - b.m);
  return scored.slice(0, count);
}

function drawShortlistHalos(visibleSet) {
  shortlistLayer.clearLayers();
  for (const id of state.saved) {
    const s = byId.get(id);
    if (s && visibleSet.has(s)) {
      L.circleMarker([s.lat, s.lon], {
        radius: radiusFor(s) + 4.5,
        color: '#d98a00',
        weight: 2.5,
        fill: false,
        interactive: false,
      }).addTo(shortlistLayer);
    }
  }
}

function sortSchools(rows) {
  const list = [...rows];
  const metric = state.sort;
  if (metric === 'dist' && state.pin) {
    for (const s of list) s.dist = distanceMiles(state.pin, s);
    return list.sort((a, b) => a.dist - b.dist);
  }
  if (metric === 'results') {
    const score = s => {
      const r = headlineResult(s);
      if (!r) return -1;
      return r.att8 ?? r.exp ?? r.aps ?? -1;
    };
    return list.sort((a, b) => (score(b) - score(a)) || a.n.localeCompare(b.n, 'en-GB'));
  }
  if (metric === 'offers') {
    const pct = s => headlineAdmission(s)?.pct ?? 999;
    return list.sort((a, b) => (pct(a) - pct(b)) || a.n.localeCompare(b.n, 'en-GB'));
  }
  if (metric === 'catchment') {
    const dist = s => {
      const e = catchmentEntry(s);
      if (!e) return -1;
      if (e.st === 'all') return 1e9;
      if (!e.r?.length) return 0;
      return Math.max(...e.r.map(([, m]) => m));
    };
    return list.sort((a, b) => (dist(b) - dist(a)) || a.n.localeCompare(b.n, 'en-GB'));
  }
  if (metric === 'size') return list.sort((a, b) => ((b.pup ?? -1) - (a.pup ?? -1)) || a.n.localeCompare(b.n, 'en-GB'));
  if (metric === 'fsm') return list.sort((a, b) => ((a.fsm ?? 999) - (b.fsm ?? 999)) || a.n.localeCompare(b.n, 'en-GB'));
  return list.sort((a, b) => a.n.localeCompare(b.n, 'en-GB'));
}

function extraFilterCount() {
  return [state.sector, state.sex, state.faith, state.sixth, state.nursery, state.selective, state.sen].filter(Boolean).length;
}

function syncControls() {
  const moreCount = extraFilterCount();
  const moreBtn = $('#more-filters-btn');
  moreBtn.textContent = moreCount ? `More filters (${moreCount})` : 'More filters';
  moreBtn.classList.toggle('on', moreCount > 0);
  const distOpt = $('#sort option[value="dist"]');
  distOpt.hidden = !state.pin;
  $('#sort').value = state.sort;
  for (const chip of document.querySelectorAll('[data-rad]')) chip.classList.toggle('on', chip.dataset.rad === String(state.rad));
  $('#f-incatch').classList.toggle('on', state.inCatch);
  $('#f-rings').classList.toggle('on', state.showRings);
  const bar = $('#shortlist-bar');
  bar.hidden = !state.saved.length;
  if (state.saved.length) $('#shortlist-label').textContent = `Shortlist: ${state.saved.length} of ${MAX_SAVED}`;
}

function syncUrl() {
  const p = new URLSearchParams();
  if (state.mode !== 'phase') p.set('mode', state.mode);
  if (state.la) p.set('la', state.la);
  if (state.ages) p.set('ages', state.ages);
  if (state.sector) p.set('sector', state.sector);
  if (state.sex) p.set('sex', state.sex);
  if (state.faith) p.set('faith', state.faith);
  if (state.sixth) p.set('sixth', '1');
  if (state.nursery) p.set('nur', '1');
  if (state.selective) p.set('sel', '1');
  if (state.sen) p.set('sen', '1');
  if (state.rad) p.set('rad', state.rad);
  if (state.inCatch) p.set('inc', '1');
  if (state.showRings) p.set('rings', '1');
  if (!state.showStations) p.set('tfl', '0');
  if (state.sort && state.sort !== (state.pin ? 'dist' : 'name')) p.set('sort', state.sort);
  if (state.pin) p.set('pin', `${state.pin.lat.toFixed(5)},${state.pin.lon.toFixed(5)},${state.pin.label}`);
  if (state.saved.length) p.set('save', state.saved.join(','));
  const qs = p.toString();
  const hash = state.selected ? '#' + state.selected.id : '';
  history.replaceState(null, '', location.pathname + (qs ? '?' + qs : '') + hash);
}

let lastVisible = [];

function refresh({ updateUrl = true } = {}) {
  schoolLayer.clearLayers();
  const visible = schools.filter(passes);
  lastVisible = visible;
  const ordered = [...visible].sort((a, b) => drawPriority(a) - drawPriority(b));
  for (const s of ordered) schoolLayer.addLayer(s.marker);
  drawShortlistHalos(new Set(visible));
  drawNearbyRings(visible);
  if (state.selected) ring.addTo(map); else ring.remove();
  renderLegend();
  renderList(visible);
  syncControls();
  const filtered = visible.length !== schools.length;
  $('#count').textContent = filtered
    ? `${num(visible.length)} of ${num(schools.length)} schools shown`
    : `${num(schools.length)} schools: ${num(stateCount)} state-funded and ${num(indCount)} independent`;
  const anyFilter = filtered || state.pin || extraFilterCount() > 0 || state.la || state.ages;
  $('#reset').hidden = !anyFilter;
  const others = Object.keys(KEYS).filter(dim => dim !== state.mode && state.hidden[dim].size);
  const names = { phase: 'type', ofsted: 'Ofsted', results: 'results', admissions: 'offers', catchment: 'catchment' };
  $('#other-filters').hidden = !others.length;
  $('#other-filters').textContent = others.length ? `Also filtering by ${others.map(dim => names[dim]).join(' and ')} (switch tabs to change).` : '';
  if (state.modal === 'table') renderTableModal();
  if (state.modal === 'compare') renderCompareModal();
  if (updateUrl) syncUrl();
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

function listMetric(s) {
  if (state.pin) return distanceMiles(state.pin, s).toFixed(1) + ' mi';
  if (state.sort === 'results') {
    const r = headlineResult(s);
    if (!r) return '';
    return r.att8 != null ? `A8 ${r.att8}` : r.exp != null ? `${r.exp}%` : r.grade || '';
  }
  if (state.sort === 'offers') { const a = headlineAdmission(s); return a?.pct != null ? `${a.pct}%` : ''; }
  if (state.sort === 'size') return s.pup != null ? num(s.pup) : '';
  if (state.sort === 'fsm') return s.fsm != null ? `${s.fsm}%` : '';
  if (state.sort === 'catchment') {
    const e = catchmentEntry(s);
    if (!e) return '';
    if (e.st === 'all') return 'All';
    if (!e.r?.length) return 'Crit';
    return `${Math.max(...e.r.map(([, m]) => m))} m`;
  }
  return '';
}

function renderList(visible) {
  const rows = sortSchools(visible);
  const shown = rows.slice(0, state.limit);
  $('#list').innerHTML = shown.map(s => {
    const saved = state.saved.includes(s.id);
    return `
      <li>
        <button type="button" class="row" data-id="${s.id}">
          <span class="sw" style="background:${colourFor(s)}"></span>
          <span class="nm">${esc(s.n)}</span>
          <span class="ds">${esc(listMetric(s))}</span>
          <span class="sub">${esc([s.ph, s.la, ofstedShort(s).replace('Ofsted: ', 'Ofsted ')].join(' · '))}</span>
        </button>
        <button type="button" class="star-btn${saved ? ' on' : ''}" data-star="${s.id}" aria-label="${saved ? 'Remove from shortlist' : 'Add to shortlist'}" title="${saved ? 'Remove from shortlist' : 'Save to shortlist'}">${saved ? '★' : '☆'}</button>
      </li>`;
  }).join('') +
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

function divergingBar(label, value, bench, lo, hi) {
  if (value == null) return '';
  const pct = v => Math.max(0, Math.min(100, ((v - lo) / (hi - lo)) * 100));
  const zero = pct(0);
  const valPct = pct(value);
  const left = Math.min(zero, valPct);
  const width = Math.abs(valPct - zero);
  const cls = value >= 0 ? 'pos' : 'neg';
  const sign = value > 0 ? '+' : '';
  const ticks = bench ? `${bench.london != null ? `<u style="left:${pct(bench.london)}%" title="London median ${bench.london > 0 ? '+' : ''}${bench.london}"></u>` : ''}${bench.england != null ? `<s style="left:${pct(bench.england)}%" title="England median ${bench.england}"></s>` : ''}` : '';
  return `<div class="m"><div class="ml"><span>${esc(label)}</span><b>${sign}${value}</b></div>
    <div class="track"><span class="zero"></span><i class="${cls}" style="left:${left}%;width:${width}%"></i>${ticks}</div></div>`;
}

const rankLine = (p, q) => {
  if (p != null) return `<p class="qt">In the <b>top ${100 - p}%</b> of London mainstream state schools.</p>`;
  return q ? `<p class="qt">In the <b>${QUINTILE_TEXT[q]}</b> of London mainstream state schools.</p>` : '';
};

function resultsHtml(s) {
  const parts = [];
  if (s.k4) {
    const b = meta.ks4.bench;
    const hist = s.k4.hist ? Object.entries(s.k4.hist).map(([y, v]) => `${y}: ${v}`).join(' · ') : '';
    const dis = s.k4.nd_att8 != null && s.k4.d_att8 != null
      ? `<p class="note">Attainment 8 by background: non-disadvantaged <b>${s.k4.nd_att8}</b> · disadvantaged <b>${s.k4.d_att8}</b>.</p>` : '';
    parts.push(`<div class="ks"><h4>GCSE (key stage 4), ${esc(meta.ks4.year)}</h4>${rankLine(s.k4.p, s.k4.q)}
      ${bar('Attainment 8 score (out of 90)', s.k4.att8, '', b.att8, 0, 90)}
      ${bar('Grade 5+ in English and maths', s.k4.em5, '%', b.em5, 0, 100)}
      ${bar('Grade 4+ in English and maths', s.k4.em4, '%', b.em4, 0, 100)}
      ${bar('Grade 7+ in English and maths', s.k4.em7, '%', b.em7, 0, 100)}
      ${s.k4.p8 != null ? divergingBar(`Progress 8 (${meta.ks4.p8_year || '2023/24'}, last published)`, s.k4.p8, b.p8, -1.5, 1.5) : ''}
      ${dis}
      ${hist ? `<p class="note">Earlier Attainment 8: ${esc(hist)}.</p>` : ''}
      ${s.k4.n ? `<p class="note">${num(s.k4.n)} pupils at the end of key stage 4.</p>` : ''}</div>`);
  }
  if (s.k2) {
    const b = meta.ks2.bench;
    const dis = s.k2.nd_exp != null && s.k2.d_exp != null
      ? `<p class="note">Expected standard by background: non-disadvantaged <b>${s.k2.nd_exp}%</b> · disadvantaged <b>${s.k2.d_exp}%</b>.</p>` : '';
    parts.push(`<div class="ks"><h4>SATs (key stage 2), ${esc(meta.ks2.year)}</h4>${rankLine(s.k2.p, s.k2.q)}
      ${bar('Expected standard in reading, writing and maths', s.k2.exp, '%', b.exp, 0, 100)}
      ${bar('Higher standard in reading, writing and maths', s.k2.high, '%', b.high, 0, 100)}
      ${bar('Reading, average scaled score (80–120)', s.k2.read, '', b.read, 80, 120)}
      ${bar('Maths, average scaled score (80–120)', s.k2.maths, '', b.maths, 80, 120)}
      ${dis}
      ${s.k2.exp3 != null ? `<p class="note">3-year average (2023 to 2025): ${s.k2.exp3}% met the expected standard.</p>` : ''}</div>`);
  }
  if (s.k5) {
    const b = meta.ks5.bench;
    const hasALevel = s.k5.aps != null;
    const hasVoc = s.k5.voc_g || s.k5.voc_aps != null;
    parts.push(`<div class="ks"><h4>16 to 18 results, ${esc(meta.ks5.year)}</h4>${rankLine(s.k5.p, s.k5.q)}
      ${hasALevel ? bar('Average result per A level entry', s.k5.aps, '', b.aps, 0, 60, s.k5.grade ? `${s.k5.grade} (${s.k5.aps} pts)` : null) : ''}
      ${hasALevel ? bar('AAB or better, including 2 facilitating subjects', s.k5.aab, '%', b.aab, 0, 100) : ''}
      ${s.k5.ret != null ? bar('A level students retained to 2nd year', s.k5.ret, '%', b.ret, 0, 100) : ''}
      ${hasVoc ? bar('Applied general (BTEC/vocational) average', s.k5.voc_aps, '', b.voc_aps, 0, 50, s.k5.voc_g ? `${s.k5.voc_g} (${s.k5.voc_aps} pts)` : null) : ''}
      ${s.k5.best3 ? `<p class="note">Best three A levels: average grade ${esc(s.k5.best3)}.</p>` : ''}
      ${s.k5.va ? `<p class="note">Progress (value added): ${esc(s.k5.va)}.</p>` : ''}
      ${s.k5.n ? `<p class="note">${num(s.k5.n)} A level students.</p>` : ''}</div>`);
  }
  const independentNote = s.ind ? '<p class="note">GCSE figures are not shown for independent schools: many sit IGCSEs, which DfE performance measures leave out, so their published scores understate results.</p>' : '';
  const contextBits = [];
  if (s.fsm != null) contextBits.push(`Free school meals: ${s.fsm}%`);
  if (s.of?.idaci) contextBits.push(`Area deprivation (IDACI): ${IDACI_TEXT[s.of.idaci]}`);
  const contextLine = contextBits.length ? `<p class="note">Intake context: ${esc(contextBits.join(' · '))}.</p>` : '';
  if (!parts.length) return (s.ind ? '<p class="mute">No published exam results. Independent schools often don\'t report to DfE; check the school\'s own website.</p>' : '<p class="mute">No published exam results for this school (infant, nursery and special schools, and schools too new or too small, often have none).</p>') + independentNote;
  return parts.join('') + independentNote + contextLine + '<p class="key"><span class="kl">London state-school median</span><span class="ke">England state-school median</span></p>';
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
  const age = yearsAgo(o.date);
  const stale = age != null && age >= 6 ? `<span class="stale">${age} yrs ago</span>` : '';
  if (o.kind === 'rc') {
    out.push(`<div class="verdict"><span class="big" style="background:${OFSTED_COLOURS[o.bucket ?? 0]}"></span><div><b>Report card</b><span>Inspected ${fmtDate(o.date)}${stale}</span></div></div>`);
    if (o.flag) out.push('<p class="note flag">Note: one or more areas need attention or safeguarding was not met — check the breakdown below.</p>');
    out.push('<ul class="grades">' + Object.entries(o.areas || {}).map(([area, grade]) =>
      `<li><span>${esc(RC_AREAS[area] || area)}</span><em>${dot(RC_BUCKET[grade])}${esc(grade)}</em></li>`).join('') +
      (o.sg ? `<li><span>Safeguarding</span><em>${dot(o.sg === 'Met' ? 2 : 5)}${esc(o.sg)}</em></li>` : '') + '</ul>');
  } else if (o.kind === 'oeif' || o.kind === 'old') {
    const label = o.grade ? GRADE_NAME[o.grade] : 'No overall grade';
    out.push(`<div class="verdict"><span class="big" style="background:${OFSTED_COLOURS[o.bucket ?? 0]}"></span><div><b>${esc(label)}</b><span>Graded inspection ${fmtDate(o.date)}${stale}</span></div></div>`);
    if (!o.grade) out.push('<p class="note">Inspections between September 2024 and November 2025 gave no single overall grade.</p>');
    if (o.flag) out.push('<p class="note flag">Note: at least one sub-grade was Requires improvement or Inadequate.</p>');
    const subs = Object.entries(o.subs || {});
    if (subs.length) out.push('<ul class="grades">' + subs.map(([area, grade]) =>
      `<li><span>${esc(OEIF_AREAS[area] || area)}</span><em>${dot(GRADE_BUCKET[grade])}${esc(GRADE_NAME[grade])}</em></li>`).join('') + '</ul>');
  } else {
    out.push(`<p class="mute">No graded inspection on record yet${s.open ? ` (opened ${s.open})` : ''}.</p>`);
  }
  if (o.ung) out.push(`<p class="note">Later ungraded inspection, ${fmtDate(o.ung.date)}: <b>${esc(o.ung.out)}</b>.</p>`);
  if (o.pred) out.push('<p class="note">This inspection was of the predecessor school (before it became an academy or changed its legal status).</p>');
  if (o.concern) out.push(`<p class="note flag"><b>Category of concern:</b> ${esc(o.concern)}.</p>`);
  if (o.iss) out.push(`<p class="note">Independent School Standards at last inspection: <b>${esc(o.iss)}</b>.</p>`);
  if (o.mon) out.push(`<p class="note">Progress monitoring visit, ${fmtDate(o.mon.date)}: ${esc(o.mon.out)}.</p>`);
  return out.join('');
}

function badgeForRing(from, m, walking, isCrit) {
  if (from == null) return '';
  const st = ringStatus(from, m, walking);
  const suffix = isCrit ? ' (open/priority)' : '';
  if (st === 'walk') return `<em class="walk" title="Council measures walking route, which is longer than straight-line distance">Approx. (walking)${suffix}</em>`;
  if (st === 'in') return `<em class="in">Inside${suffix}</em>`;
  if (st === 'border') return `<em class="border" title="Within 100 m of cut-off; postcode centroids and measuring points vary">Borderline${suffix}</em>`;
  return `<em class="out">Outside${suffix}</em>`;
}

function catchmentHtml(s, key) {
  const entry = s.cat?.[key];
  if (!entry) return '';
  const source = meta.catchment_sources?.[entry.src];
  const walking = isWalking(entry);
  const from = pinMetres(s);
  const out = [];
  if (entry.st === 'all') out.push('<p class="catch">Everyone who applied was offered a place here or at a school they ranked higher, so there was no distance cut-off.</p>');
  if (entry.st === 'crit') out.push(`<p class="catch">${entry.r ? 'Only these priority or open groups were offered places by distance:' : 'Places ran out before the distance criterion was reached, or no distance was published.'}</p>`);
  if (entry.r) {
    const isCrit = entry.st === 'crit';
    if (entry.r.length === 1 && !entry.r[0][0] && entry.st === 'dist') {
      out.push(`<div class="catch-big"><span>Last distance offered</span><b>${metresText(entry.r[0][1])}</b>${badgeForRing(from, entry.r[0][1], walking, false)}</div>`);
    } else {
      out.push('<ul class="grades rings">' + entry.r.map(([label, m]) =>
        `<li><span>${esc(label || 'Last distance offered')}</span><em>${metresText(m)}</em>${badgeForRing(from, m, walking, isCrit)}</li>`).join('') + '</ul>');
    }
  }
  if (from != null && entry.r?.length) {
    out.push(`<p class="note">${esc(state.pin.label)} is ${metresText(Math.round(from))} from the school in a straight line.${walking ? ' This borough measures <b>walking distance</b>, which is usually 20–40% longer than straight-line distance.' : ''}</p>`);
  }
  if (entry.hist) {
    const histStr = Object.entries(entry.hist).map(([yr, h]) => {
      if (h.st === 'all') return `${yr}: all offered`;
      if (!h.r?.length) return `${yr}: priority only`;
      const ms = h.r.map(([, m]) => m);
      return `${yr}: ${ms.length === 1 ? ms[0] + ' m' : `${Math.min(...ms)}–${Math.max(...ms)} m`}`;
    }).join(' · ');
    if (histStr) out.push(`<p class="note">Earlier years: ${esc(histStr)}.</p>`);
  }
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
    const xla = a.xla != null && a.xla > 0 ? ` ${a.xla}% of offers went to families in other boroughs.` : '';
    return `<div class="ks"><h4>${esc(a.entry)} entry</h4>
      <dl class="facts">
        <div><dt>Places offered</dt><dd>${num(a.places)}</dd></div>
        <div><dt>First choices</dt><dd>${num(a.first)}</dd></div>
        <div><dt>Per place</dt><dd>${perPlace ?? '–'}</dd></div>
      </dl>
      ${bar('Families who put it first and got a place', a.pct, '%', null, 0, 100)}
      <p class="note">${num(a.any)} families named it as any of their choices.${xla}${history ? ` Earlier 1st-choice offer rates: ${esc(history)}.` : ''}</p>
      ${catchmentHtml(s, a.entry === 'Reception' ? 'p' : a.entry === 'Year 7' ? 's' : '')}</div>`;
  });
  const general = s.cat
    ? 'Priority groups (children in care, siblings, faith or feeder schools where they apply) come first; the remaining places go by distance. The cut-off moves every year.'
    : `Most London schools offer places by priority group, then by distance. Distances for ${esc(s.la)} haven't been added yet; check its admissions brochure.`;
  return blocks.join('') + extraBlocks.join('') + `<p class="note">${general}</p>`;
}

function glanceHtml(s) {
  const ofKey = KEYS.ofsted.of(s);
  const ofLabel = s.insp === 'ISI' ? 'ISI (no grade)'
    : s.of?.kind === 'rc' ? (Object.entries(RC_BUCKET).find(([, b]) => b === s.of.bucket)?.[0] || 'Report card')
    : s.of?.grade ? GRADE_NAME[s.of.grade] : s.of?.kind ? 'No overall grade' : 'Not graded';
  const ofSub = s.of?.date ? `${s.of.date.slice(0, 4)}${s.of.flag ? ' · check areas' : ''}` : 'Ofsted';

  const res = headlineResult(s);
  const resVal = res ? (res.att8 != null ? `A8 ${res.att8}` : res.exp != null ? `${res.exp}% KS2` : res.grade || '–') : 'No results';
  const resSub = res?.p != null || res?.q ? topPctText(res.p, res.q) : (res?.ks || 'Exam results');

  const adm = headlineAdmission(s);
  const admVal = adm?.pct != null ? `${adm.pct}% offered` : (s.ind ? 'Own process' : 'No data');
  const admSub = adm ? `1st choices (${adm.entry})` : 'Admissions';

  const cat = catchmentEntry(s);
  let catVal = 'No data', catSub = 'Catchment', catCol = '#9aa5ad';
  if (cat) {
    if (cat.st === 'all') { catVal = 'All offered'; catSub = 'No distance cut-off'; catCol = '#1a9850'; }
    else if (cat.r?.length) {
      const ms = cat.r.map(([, m]) => m);
      catVal = ms.length === 1 ? `${Number(ms[0]).toLocaleString('en-GB')} m` : `${Math.min(...ms)}–${Math.max(...ms)} m`;
      if (state.pin) {
        const r = reach(s, cat);
        catSub = { in: 'Inside cut-off', border: 'Borderline (±100 m)', some: 'Inside some bands', walk: 'Approx. (walking)', out: 'Outside cut-off' }[r] || 'Last distance';
        catCol = { in: '#1a9850', border: '#e0a100', some: '#e0a100', walk: '#e0a100', out: '#d73027' }[r] || '#9aa5ad';
      } else {
        catSub = isWalking(cat) ? 'Last walking dist.' : cat.st === 'crit' ? 'Open/priority dist.' : 'Last distance';
        catCol = CATCHMENT_COLOURS[KEYS.catchment.of(s)];
      }
    } else { catVal = 'Priority only'; catSub = 'No distance places'; catCol = '#8c6bb1'; }
  }
  return `<div class="glance">
    <div><i style="background:${OFSTED_COLOURS[ofKey]}"></i><span><b>${esc(ofLabel)}</b><span>${esc(ofSub)}</span></span></div>
    <div><i style="background:${RESULT_COLOURS[res?.q ?? 0]}"></i><span><b>${esc(resVal)}</b><span>${esc(resSub)}</span></span></div>
    <div><i style="background:${ADMISSION_COLOURS[KEYS.admissions.of(s)]}"></i><span><b>${esc(admVal)}</b><span>${esc(admSub)}</span></span></div>
    <div><i style="background:${catCol}"></i><span><b>${esc(catVal)}</b><span>${esc(catSub)}</span></span></div>
  </div>`;
}

function senHtml(s) {
  if (!s.rp && !s.sen?.length) return '';
  const list = (s.sen || []).map(c => SEN_NAMES[c] || c).join(', ');
  return `<h3>Special educational needs</h3>
    ${s.rp ? `<p class="note" style="color:var(--ink)"><b>${esc(s.rp)}</b></p>` : ''}
    ${list ? `<p class="note">Provision includes: ${esc(list)}.</p>` : ''}`;
}

function stationsHtml(s) {
  const near = nearestStations(s, 3);
  if (!near.length) return '';
  return `<h3>Nearest stations</h3>
    <ul class="stations-list">${near.map(({ st, m }) => `
      <li>
        <span class="st-main">
          <i class="st-ring" style="border-color:${stationColour(st)}"></i>
          <span><b>${esc(st.n)}</b><span class="st-lines">${esc(st.l.join(' · '))}</span></span>
        </span>
        <span class="st-dist">${num(m)} m (~${walkMins(m)} min)</span>
      </li>`).join('')}</ul>`;
}

function cardHtml(s) {
  const tags = [
    s.ph, ageText(s) ? `Ages ${ageText(s)}` : '', s.sex !== 'Mixed' ? `${s.sex} only` : 'Mixed',
    s.faith, s.sel ? 'Selective' : '', s.six ? 'Sixth form' : '', s.nur && s.ph !== 'Nursery' ? 'Nursery class' : '',
    s.brd ? 'Boarding' : '', s.rp ? s.rp : '', s.open ? `Opened ${s.open}` : '', s.ty,
  ].filter(Boolean).map(tag => `<li>${esc(tag)}</li>`).join('') + (s.closing ? '<li class="warn">Proposed to close</li>' : '');
  const streetView = `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${s.lat},${s.lon}`;
  const dirsUrl = state.pin
    ? `https://www.google.com/maps/dir/?api=1&origin=${state.pin.lat},${state.pin.lon}&destination=${s.lat},${s.lon}&travelmode=transit`
    : `https://www.google.com/maps/dir/?api=1&destination=${s.lat},${s.lon}`;
  const citymapperUrl = state.pin
    ? `https://citymapper.com/directions?startcoord=${state.pin.lat},${state.pin.lon}&endcoord=${s.lat},${s.lon}&endname=${encodeURIComponent(s.n)}`
    : null;
  const ofstedProvider = s.of?.ind_of ? 27 : 21;
  const saved = state.saved.includes(s.id);
  const photo = s.photo ? `<figure class="photo"><img src="${esc(s.photo.src)}" alt="${esc(s.n)}" loading="lazy">
      <figcaption>Photo${s.photo.by ? ': ' + esc(s.photo.by) : ''}${s.photo.lic ? ', ' + esc(s.photo.lic) : ''} · <a href="${esc(s.photo.page)}" target="_blank" rel="noopener">Wikimedia Commons</a></figcaption></figure>` : '';
  const fill = s.pup && s.cap ? Math.round((s.pup / s.cap) * 100) : null;
  return `
    <div class="card-top">
      <button type="button" class="${saved ? 'saved' : ''}" data-star="${s.id}">${saved ? '★ Saved' : '☆ Save'}</button>
      <button type="button" data-copy>Copy link</button>
      <button type="button" data-close aria-label="Close">✕</button>
    </div>
    ${photo}
    <div class="card-body">
      <h2>${esc(s.n)}</h2>
      <ul class="tags">${tags}</ul>
      ${glanceHtml(s)}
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
      ${stationsHtml(s)}
      ${senHtml(s)}
      <h3>Contact</h3>
      <dl class="contact">
        <dt>Address</dt><dd>${esc(s.ad)}${s.pc ? ', ' + esc(s.pc) : ''}</dd>
        <dt>Borough</dt><dd>${esc(s.la)}</dd>
        ${s.tel ? `<dt>Phone</dt><dd><a href="tel:${esc(s.tel.replace(/\s/g, ''))}">${esc(s.tel)}</a></dd>` : ''}
        ${s.web ? `<dt>Website</dt><dd><a href="${esc(s.web)}" target="_blank" rel="noopener">${esc(s.web.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, ''))}</a></dd>` : ''}
        ${s.head ? `<dt>Head</dt><dd>${esc(s.head)}</dd>` : ''}
        ${s.trust ? `<dt>Trust</dt><dd>${esc(s.trust)}</dd>` : ''}
      </dl>
      <div class="links">
        ${s.web ? `<a class="primary" href="${esc(s.web)}" target="_blank" rel="noopener">School website</a>` : ''}
        ${s.insp === 'ISI' ? '' : `<a href="https://reports.ofsted.gov.uk/provider/${ofstedProvider}/${s.id}" target="_blank" rel="noopener">Ofsted reports</a>`}
        ${s.ind ? '' : `<a href="https://parentview.ofsted.gov.uk/parent-view-results/survey/result/${s.id}" target="_blank" rel="noopener">Parent View</a>`}
        <a href="https://find-compare-schools-colleges.service.gov.uk/school/${s.id}" target="_blank" rel="noopener">DfE profile</a>
        <a href="${streetView}" target="_blank" rel="noopener">Street View</a>
        <a href="${dirsUrl}" target="_blank" rel="noopener">${state.pin ? 'Transit directions' : 'Directions'}</a>
        ${citymapperUrl ? `<a href="${citymapperUrl}" target="_blank" rel="noopener">Citymapper</a>` : ''}
        ${s.wiki ? `<a href="${esc(s.wiki)}" target="_blank" rel="noopener">Wikipedia</a>` : ''}
        <a href="https://get-information-schools.service.gov.uk/Establishments/Establishment/Details/${s.id}" target="_blank" rel="noopener">GIAS</a>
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
    const walking = isWalking(entry);
    for (const [label, metres] of entry.r) {
      largest = Math.max(largest, metres);
      const single = entry.r.length === 1 && entries.length === 1;
      L.circle([s.lat, s.lon], {
        radius: metres,
        color: walking ? '#b86b00' : '#d6127e',
        weight: main ? 2 : 1.5,
        opacity: main ? 0.9 : 0.6,
        dashArray: walking ? '2 6' : single ? null : main ? '8 5' : '2 5',
        fill: single && !walking,
        fillOpacity: 0.06,
        interactive: false,
      }).addTo(catchmentLayer);
      const tag = [entries.length > 1 ? (entry === s.cat.p ? 'Reception' : 'Year 7') : '', label].filter(Boolean).join(': ');
      const suffix = walking ? ' (walking)' : '';
      const bearing = bearings[ringIndex++ % bearings.length] * Math.PI / 180;
      L.marker([s.lat + metres * Math.cos(bearing) / 111320, s.lon + metres * Math.sin(bearing) / (111320 * Math.cos(s.lat * Math.PI / 180))], {
        interactive: false, keyboard: false,
        icon: L.divIcon({ className: 'ring-label', html: `<span>${esc(tag ? tag + ' ' : '')}${Number(metres).toLocaleString('en-GB')} m${suffix}</span>`, iconSize: null }),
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
  if (fly && bounds) map.flyToBounds(bounds, { maxZoom: 16, duration, paddingTopLeft: [20, 20], paddingBottomRight: [matchMedia('(max-width: 760px)').matches ? 20 : 440, 20] });
  else if (fly) map.flyTo([s.lat, s.lon], Math.max(map.getZoom(), 14), { duration });
  if (matchMedia('(max-width: 760px)').matches) window.scrollTo({ top: 0, behavior: 'smooth' });
  syncUrl();
}

function closeCard() {
  state.selected = null;
  $('#card').hidden = true;
  ring.remove();
  catchmentLayer.clearLayers();
  syncUrl();
}

function toggleStar(urn) {
  const idx = state.saved.indexOf(urn);
  if (idx >= 0) state.saved.splice(idx, 1);
  else {
    if (state.saved.length >= MAX_SAVED) {
      $('#search-hint').hidden = false;
      $('#search-hint').textContent = `Shortlist holds up to ${MAX_SAVED} schools (matching London's 6 CAF preferences). Remove one to add another.`;
      setTimeout(() => { $('#search-hint').hidden = true; }, 3500);
      return;
    }
    state.saved.push(urn);
  }
  localStorage.setItem('lsm_saved_v1', JSON.stringify(state.saved));
  if (state.selected?.id === urn) $('#card').innerHTML = cardHtml(state.selected);
  refresh();
}

function setPin(lat, lon, label, { fly = true, updateUrl = true } = {}) {
  state.pin = { lat, lon, label };
  pinLayer.clearLayers();
  L.circle([lat, lon], { radius: 1609.34, color: '#d6127e', weight: 1.5, dashArray: '5 6', fill: false, interactive: false }).addTo(pinLayer);
  L.circleMarker([lat, lon], { radius: 7, color: '#fff', weight: 2.5, fillColor: '#d6127e', fillOpacity: 1, interactive: false }).addTo(pinLayer);
  if (fly) map.flyTo([lat, lon], 14);
  if (fly && matchMedia('(max-width: 760px)').matches) window.scrollTo({ top: 0, behavior: 'smooth' });
  $('#pin-box').hidden = false;
  $('#pin-line').innerHTML = `<span>From <b>${esc(label)}</b> (dashed: 1 mi)</span><button type="button" class="link-btn" data-clear-pin>Clear</button>`;
  state.limit = 60;
  if (state.sort === 'name') state.sort = 'dist';
  state.hidden.catchment.clear();
  restyle();
  refresh({ updateUrl });
  if (state.selected) $('#card').innerHTML = cardHtml(state.selected);
}

function clearPin() {
  state.pin = null;
  state.rad = '';
  state.inCatch = false;
  state.showRings = false;
  if (state.sort === 'dist') state.sort = 'name';
  pinLayer.clearLayers();
  nearbyRingsLayer.clearLayers();
  $('#pin-box').hidden = true;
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

/* ---------- Modals: Compare & Table ---------- */
function openModal(kind) {
  state.modal = kind;
  $('#modal-backdrop').hidden = false;
  if (kind === 'compare') renderCompareModal();
  if (kind === 'table') renderTableModal();
}
function closeModal() {
  state.modal = null;
  $('#modal-backdrop').hidden = true;
  $('#modal').innerHTML = '';
}

function renderCompareModal() {
  const list = state.saved.map(id => byId.get(id)).filter(Boolean);
  if (!list.length) { closeModal(); return; }
  const rows = [
    ['Phase & ages', s => `${esc(s.ph)}${ageText(s) ? ` (${ageText(s)})` : ''}`],
    ...(state.pin ? [['Distance', s => `${distanceMiles(state.pin, s).toFixed(2)} mi (${num(Math.round(pinMetres(s)))} m)`]] : []),
    ['Borough', s => esc(s.la)],
    ['Ofsted', s => `<span class="dot" style="background:${OFSTED_COLOURS[KEYS.ofsted.of(s)]}"></span>${esc(ofstedShort(s).replace(/^Ofsted:\s*/, ''))}`],
    ['Exam results', s => {
      const r = headlineResult(s);
      if (!r) return '–';
      const main = r.att8 != null ? `Att8 ${r.att8}` : r.exp != null ? `KS2 ${r.exp}%` : r.grade || '–';
      const sub = r.p != null || r.q ? `<div class="small mute">${esc(topPctText(r.p, r.q))}</div>` : '';
      return `<b>${esc(main)}</b>${sub}`;
    }],
    ['Progress 8', s => s.k4?.p8 != null ? `${s.k4.p8 > 0 ? '+' : ''}${s.k4.p8} (${meta.ks4?.p8_year || '23/24'})` : '–'],
    ['1st choices offered', s => {
      const a = headlineAdmission(s);
      return a?.pct != null ? `${a.pct}% (${num(a.first)} for ${num(a.places)} places)` : (s.ind ? 'Independent' : '–');
    }],
    ['Catchment (2026)', s => {
      const e = catchmentEntry(s);
      if (!e) return '–';
      if (e.st === 'all') return 'Every applicant offered';
      if (!e.r?.length) return 'Priority groups only';
      const ms = e.r.map(([, m]) => m);
      const txt = ms.length === 1 ? `${num(ms[0])} m` : `${num(Math.min(...ms))}–${num(Math.max(...ms))} m`;
      const badge = state.pin ? ' ' + badgeForRing(pinMetres(s), Math.max(...ms), isWalking(e), e.st === 'crit') : '';
      return txt + badge;
    }],
    ['Pupils & capacity', s => `${num(s.pup)}${s.pup && s.cap ? ` (${Math.round(100 * s.pup / s.cap)}%)` : ''}`],
    ['Free school meals', s => s.fsm != null ? `${s.fsm}%` : '–'],
    ['Nearest station', s => {
      const hit = nearestStations(s, 1)[0];
      if (!hit) return '–';
      return `<b>${esc(hit.st.n)}</b><div class="small mute">${esc(hit.st.l.join(', '))} · ${num(hit.m)} m (~${walkMins(hit.m)} min)</div>`;
    }],
    ['Gender & faith', s => [s.sex, s.faith || 'No faith'].join(' · ')],
    ['Extra provision', s => [s.six ? 'Sixth form' : '', s.nur ? 'Nursery' : '', s.sel ? 'Selective' : '', s.rp || ''].filter(Boolean).join(', ') || '–'],
  ];
  $('#modal').innerHTML = `
    <div class="modal-head">
      <h2 id="modal-title">Compare shortlisted schools (${list.length} of ${MAX_SAVED})</h2>
      <div class="modal-actions">
        <button type="button" class="chip" data-copy-shortlist>Copy share link</button>
        <button type="button" class="chip" data-close-modal>✕ Close</button>
      </div>
    </div>
    <div class="modal-body">
      <table class="tbl cmp-tbl">
        <thead><tr><th></th>${list.map(s => `<th>
          <button type="button" class="name-btn" data-jump="${s.id}">${esc(s.n)}</button><br>
          <button type="button" class="cmp-rm" data-star="${s.id}">Remove</button>
        </th>`).join('')}</tr></thead>
        <tbody>${rows.map(([label, fn]) => `<tr><td>${esc(label)}</td>${list.map(s => `<td>${fn(s)}</td>`).join('')}</tr>`).join('')}</tbody>
      </table>
    </div>`;
}

function tableSortValue(s, col) {
  if (col === 'name') return s.n.toLowerCase();
  if (col === 'dist') return state.pin ? distanceMiles(state.pin, s) : 9999;
  if (col === 'phase') return s.ph;
  if (col === 'ofsted') return KEYS.ofsted.of(s) || 99;
  if (col === 'results') { const r = headlineResult(s); return r ? (r.att8 ?? r.exp ?? r.aps ?? -1) : -1; }
  if (col === 'offers') return headlineAdmission(s)?.pct ?? 999;
  if (col === 'catch') {
    const e = catchmentEntry(s);
    if (!e) return -1;
    if (e.st === 'all') return 1e9;
    return e.r?.length ? Math.max(...e.r.map(([, m]) => m)) : 0;
  }
  if (col === 'fsm') return s.fsm ?? 999;
  return 0;
}

function renderTableModal() {
  const { col, asc } = state.tableSort;
  const activeCol = (col === 'dist' && !state.pin) ? 'name' : col;
  const sorted = [...lastVisible].sort((a, b) => {
    const va = tableSortValue(a, activeCol), vb = tableSortValue(b, activeCol);
    const cmp = typeof va === 'string' ? va.localeCompare(vb, 'en-GB') : (va - vb);
    return asc ? cmp : -cmp;
  });
  const shown = sorted.slice(0, 120);
  const cols = [
    ['name', 'School'],
    ...(state.pin ? [['dist', 'Dist']] : []),
    ['phase', 'Type'],
    ['ofsted', 'Ofsted'],
    ['results', 'Results'],
    ['offers', '1st choices'],
    ['catch', 'Catchment'],
    ['fsm', 'FSM'],
  ];
  $('#modal').innerHTML = `
    <div class="modal-head">
      <h2 id="modal-title">${num(lastVisible.length)} matching schools${sorted.length > shown.length ? ` (showing first ${shown.length})` : ''}</h2>
      <div class="modal-actions">
        <button type="button" class="chip" data-close-modal>✕ Close</button>
      </div>
    </div>
    <div class="modal-body">
      <table class="tbl">
        <thead><tr>
          <th>★</th>
          ${cols.map(([c, label]) => `<th><button type="button" data-tsort="${c}" class="${activeCol === c ? 'sorted' : ''}">${esc(label)}${activeCol === c ? (asc ? ' ▲' : ' ▼') : ''}</button></th>`).join('')}
        </tr></thead>
        <tbody>${shown.map(s => {
          const saved = state.saved.includes(s.id);
          const res = headlineResult(s);
          const resTxt = res ? (res.att8 != null ? `A8 ${res.att8}` : res.exp != null ? `${res.exp}%` : res.grade || '–') : '–';
          const adm = headlineAdmission(s);
          const cat = catchmentEntry(s);
          let catTxt = '–';
          if (cat) {
            if (cat.st === 'all') catTxt = 'All';
            else if (cat.r?.length) {
              const mx = Math.max(...cat.r.map(([, m]) => m));
              catTxt = `${num(mx)} m` + (state.pin ? ' ' + badgeForRing(pinMetres(s), mx, isWalking(cat), cat.st === 'crit') : '');
            } else catTxt = 'Priority';
          }
          return `<tr>
            <td><button type="button" class="star-btn${saved ? ' on' : ''}" data-star="${s.id}" aria-label="Toggle shortlist">${saved ? '★' : '☆'}</button></td>
            <td><button type="button" class="name-btn" data-jump="${s.id}">${esc(s.n)}</button><div class="small mute">${esc(s.la)}</div></td>
            ${state.pin ? `<td class="num">${distanceMiles(state.pin, s).toFixed(2)} mi</td>` : ''}
            <td>${esc(s.ph)}</td>
            <td><span class="dot" style="background:${OFSTED_COLOURS[KEYS.ofsted.of(s)]}"></span>${esc(ofstedShort(s).replace(/^Ofsted:\s*/, '').replace(/^Ofsted report card:\s*/, 'RC: '))}</td>
            <td class="num">${esc(resTxt)}${res?.p != null ? `<div class="small mute">Top ${100 - res.p}%</div>` : ''}</td>
            <td class="num">${adm?.pct != null ? adm.pct + '%' : '–'}</td>
            <td class="num">${catTxt}</td>
            <td class="num">${s.fsm != null ? s.fsm + '%' : '–'}</td>
          </tr>`;
        }).join('')}</tbody>
      </table>
    </div>`;
}

function catchmentSourcesHtml() {
  const byBorough = new Map();
  for (const source of meta.catchment_sources || []) {
    if (!byBorough.has(source.la)) byBorough.set(source.la, []);
    byBorough.get(source.la).push(`<a href="${esc(source.url)}" target="_blank" rel="noopener">${source.ph === 'primary' ? 'Reception' : 'Year 7'} ${esc(source.y)}</a>`);
  }
  return byBorough.size ? 'Covered: ' + [...byBorough].map(([la, links]) => `${esc(la)} (${links.join(', ')})`).join('; ') + '.' : '';
}

function about() {
  return `
    <p>Every open school in the 33 London boroughs: state-funded academies, free schools, maintained, special and alternative provision schools, plus independent (fee-paying) and independent special schools.</p>
    <h3>Sources</h3>
    <ul>
      <li>School details: <a href="https://get-information-schools.service.gov.uk/Downloads" target="_blank" rel="noopener">Get Information About Schools</a>, extract of ${esc(meta.gias?.replace(/(\d{4})(\d{2})(\d{2})/, '$3/$2/$1'))}.</li>
      <li>Ofsted: <a href="https://www.gov.uk/government/statistical-data-sets/monthly-management-information-ofsteds-school-inspections-outcomes" target="_blank" rel="noopener">${esc(meta.ofsted)}</a>. Grades for schools last graded before September 2019 come from the 31 August 2024 file.</li>
      <li>Independent schools: Ofsted <a href="https://www.gov.uk/government/statistical-data-sets/non-association-independent-schools-inspections-and-outcomes-management-information" target="_blank" rel="noopener">${esc(meta.independent_ofsted || 'non-association independent schools data')}</a>. Schools in ISI associations are inspected by the <a href="https://www.isi.net/" target="_blank" rel="noopener">Independent Schools Inspectorate</a>, which gives no grades.</li>
      <li>Exam results: DfE via <a href="https://explore-education-statistics.service.gov.uk/" target="_blank" rel="noopener">Explore education statistics</a>. KS2 ${esc(meta.ks2?.year)}, GCSE ${esc(meta.ks4?.year)} (Progress 8 from ${esc(meta.ks4?.p8_year || '2023/24')}), 16–18 ${esc(meta.ks5?.year)}.</li>
      <li>Admissions: DfE <a href="https://explore-education-statistics.service.gov.uk/find-statistics/primary-and-secondary-school-applications-and-offers" target="_blank" rel="noopener">primary and secondary school applications and offers</a>, September ${esc(meta.offers)} entry, school level.</li>
      <li>Catchment distances (last distance offered): borough allocation reports, transcribed by hand. ${catchmentSourcesHtml()}</li>
      <li>Stations: Tube, Elizabeth line, Overground, DLR, Tram and National Rail stops powered by <a href="https://tfl.gov.uk/info-for/open-data-users/" target="_blank" rel="noopener">TfL Open Data</a>.</li>
      <li>Photos: Wikimedia Commons via Wikidata, where one exists. Each is credited on its card.</li>
      <li>Map: OpenFreeMap, &copy; OpenMapTiles, &copy; OpenStreetMap contributors. Borough outlines: ONS. Postcode search: postcodes.io.</li>
    </ul>
    <h3>Reading it carefully</h3>
    <ul>
      <li>Ofsted's new report cards (from November 2025) grade each area on a 5-point scale and give no overall grade. On the map they're coloured by their middle area grade; open a school for the full breakdown.</li>
      <li>Progress 8 is paused for 2024/25 and 2025/26, so cards show each secondary school's last published Progress 8 (${esc(meta.ks4?.p8_year || '2023/24')}) alongside latest Attainment 8.</li>
      <li>Medians and ranks compare mainstream state schools only. Independent schools' GCSE scores are left out because IGCSEs don't count in DfE measures.</li>
      <li>"Last distance offered" is how far away the last child offered a place under the distance criterion lived on offer day. Distances within ±100 m are marked Borderline, and boroughs measuring walking distance are flagged as approximate.</li>
      <li>Co-located schools sharing an identical postcode coordinate are offset by ~14 m so each dot can be clicked independently.</li>
      <li>Raw attainment reflects intake as well as teaching. Free school meals %, IDACI, and disadvantaged breakdowns give context.</li>
    </ul>
    <p>Built ${esc(fmtDate(meta.built))}. Contains public sector information licensed under the <a href="https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/" target="_blank" rel="noopener">Open Government Licence v3.0</a>.</p>`;
}

function resetAll() {
  for (const dim in state.hidden) state.hidden[dim].clear();
  Object.assign(state, {
    la: '', sex: '', faith: '', sector: '', ages: '',
    sixth: false, nursery: false, selective: false, sen: false,
    rad: '', inCatch: false, showRings: false, query: '', limit: 60,
  });
  $('#q').value = '';
  $('#f-la').value = ''; $('#f-sex').value = ''; $('#f-faith').value = ''; $('#f-sector').value = ''; $('#f-ages').value = '';
  $('#f-sixth').checked = false; $('#f-nur').checked = false; $('#f-sel').checked = false; $('#f-sen').checked = false;
  $('#search-hint').hidden = true;
  restyleBoroughs();
  if (state.pin) clearPin(); else { state.sort = 'name'; restyle(); refresh(); }
}

function restoreFromUrl() {
  const p = new URLSearchParams(location.search);
  const mode = p.get('mode');
  if (mode && KEYS[mode]) {
    state.mode = mode;
    for (const b of document.querySelectorAll('.seg button')) {
      const on = b.dataset.mode === mode;
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', String(on));
    }
  }
  if (p.get('la')) { state.la = p.get('la'); $('#f-la').value = state.la; }
  if (p.get('ages')) { state.ages = p.get('ages'); $('#f-ages').value = state.ages; }
  if (p.get('sector')) { state.sector = p.get('sector'); $('#f-sector').value = state.sector; }
  if (p.get('sex')) { state.sex = p.get('sex'); $('#f-sex').value = state.sex; }
  if (p.get('faith')) { state.faith = p.get('faith'); $('#f-faith').value = state.faith; }
  if (p.get('sixth') === '1') { state.sixth = true; $('#f-sixth').checked = true; }
  if (p.get('nur') === '1') { state.nursery = true; $('#f-nur').checked = true; }
  if (p.get('sel') === '1') { state.selective = true; $('#f-sel').checked = true; }
  if (p.get('sen') === '1') { state.sen = true; $('#f-sen').checked = true; }
  if (p.get('rad')) state.rad = p.get('rad');
  if (p.get('inc') === '1') state.inCatch = true;
  if (p.get('rings') === '1') state.showRings = true;
  if (p.get('tfl') === '0') state.showStations = false;
  if (p.get('sort')) state.sort = p.get('sort');

  const saveParam = p.get('save');
  if (saveParam) {
    state.saved = saveParam.split(',').map(Number).filter(id => byId.has(id)).slice(0, MAX_SAVED);
  } else {
    try {
      const stored = JSON.parse(localStorage.getItem('lsm_saved_v1') || '[]');
      if (Array.isArray(stored)) state.saved = stored.filter(id => byId.has(id)).slice(0, MAX_SAVED);
    } catch { /* ignore */ }
  }

  const pinParam = p.get('pin');
  if (pinParam) {
    const [latStr, lonStr, ...rest] = pinParam.split(',');
    const lat = Number(latStr), lon = Number(lonStr);
    if (Number.isFinite(lat) && Number.isFinite(lon)) {
      setPin(lat, lon, rest.join(',') || 'pinned location', { fly: !location.hash, updateUrl: false });
      return true;
    }
  }
  return false;
}

/* ---------- Events ---------- */
$('#theme-toggle').addEventListener('click', () => {
  const cur = root.dataset.theme || 'auto';
  applyTheme(cur === 'auto' ? 'light' : cur === 'light' ? 'dark' : 'auto');
});

$('.seg').addEventListener('click', event => {
  const button = event.target.closest('button[data-mode]');
  if (!button) return;
  state.mode = button.dataset.mode;
  for (const b of document.querySelectorAll('.seg button')) {
    const on = b === button;
    b.classList.toggle('on', on);
    b.setAttribute('aria-selected', String(on));
  }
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
  const star = event.target.closest('[data-star]');
  if (star) { toggleStar(Number(star.dataset.star)); return; }
  if (event.target.closest('[data-more]')) { state.limit += 100; refresh({ updateUrl: false }); return; }
  const row = event.target.closest('button[data-id]');
  if (row) select(byId.get(Number(row.dataset.id)));
});

$('#card').addEventListener('click', async event => {
  if (event.target.closest('[data-close]')) { closeCard(); return; }
  const star = event.target.closest('[data-star]');
  if (star) { toggleStar(Number(star.dataset.star)); return; }
  const copy = event.target.closest('[data-copy]');
  if (copy) {
    try { await navigator.clipboard.writeText(location.href); copy.textContent = 'Copied'; }
    catch { copy.textContent = location.href; }
    setTimeout(() => { copy.textContent = 'Copy link'; }, 2000);
  }
});

$('#modal-backdrop').addEventListener('click', async event => {
  if (event.target === $('#modal-backdrop') || event.target.closest('[data-close-modal]')) { closeModal(); return; }
  const star = event.target.closest('[data-star]');
  if (star) { toggleStar(Number(star.dataset.star)); return; }
  const jump = event.target.closest('[data-jump]');
  if (jump) { const s = byId.get(Number(jump.dataset.jump)); closeModal(); if (s) select(s); return; }
  const tsort = event.target.closest('[data-tsort]');
  if (tsort) {
    const col = tsort.dataset.tsort;
    if (state.tableSort.col === col) state.tableSort.asc = !state.tableSort.asc;
    else state.tableSort = { col, asc: col === 'name' || col === 'dist' || col === 'ofsted' || col === 'offers' || col === 'fsm' };
    renderTableModal();
    return;
  }
  const copySl = event.target.closest('[data-copy-shortlist]');
  if (copySl) {
    try { await navigator.clipboard.writeText(location.href); copySl.textContent = 'Link copied'; }
    catch { copySl.textContent = location.href; }
    setTimeout(() => { copySl.textContent = 'Copy share link'; }, 2000);
  }
});

document.addEventListener('click', event => {
  if (event.target.closest('[data-clear-pin]')) clearPin();
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape') {
    if (state.modal) closeModal();
    else if (state.selected) closeCard();
  }
});

let searchTimer;
$('#q').addEventListener('input', event => {
  const text = event.target.value.trim();
  const looksLikePostcode = POSTCODE.test(text) || (OUTCODE.test(text) && /\d/.test(text));
  $('#search-hint').hidden = !looksLikePostcode;
  if (looksLikePostcode) $('#search-hint').textContent = 'Press Enter to list schools nearest this postcode.';
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    state.query = looksLikePostcode ? '' : fold(text);
    state.limit = 60;
    refresh({ updateUrl: false });
  }, 120);
});
$('#search').addEventListener('submit', event => {
  event.preventDefault();
  clearTimeout(searchTimer);
  const text = $('#q').value.trim();
  if (POSTCODE.test(text) || (OUTCODE.test(text) && /\d/.test(text))) { lookupPostcode(text); return; }
  state.query = fold(text);
  refresh({ updateUrl: false });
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

$('#pin-box').addEventListener('click', event => {
  const radBtn = event.target.closest('[data-rad]');
  if (radBtn) { state.rad = radBtn.dataset.rad; refresh(); return; }
  if (event.target.closest('#f-incatch')) { state.inCatch = !state.inCatch; refresh(); return; }
  if (event.target.closest('#f-rings')) { state.showRings = !state.showRings; refresh(); return; }
});

$('#more-filters-btn').addEventListener('click', () => {
  const box = $('#more-filters');
  const open = box.hidden;
  box.hidden = !open;
  $('#more-filters-btn').setAttribute('aria-expanded', String(open));
});

$('#f-la').addEventListener('change', event => {
  state.la = event.target.value;
  restyleBoroughs();
  if (state.la && boroughLayer) boroughLayer.eachLayer(layer => { if (layer.feature.properties.LAD26NM === state.la) map.flyToBounds(layer.getBounds(), { padding: [20, 20] }); });
  refresh();
});
$('#f-ages').addEventListener('change', event => { state.ages = event.target.value; restyle(); refresh(); if (state.selected) $('#card').innerHTML = cardHtml(state.selected); });
$('#f-sex').addEventListener('change', event => { state.sex = event.target.value; refresh(); });
$('#f-faith').addEventListener('change', event => { state.faith = event.target.value; refresh(); });
$('#f-sector').addEventListener('change', event => { state.sector = event.target.value; refresh(); });
$('#f-sixth').addEventListener('change', event => { state.sixth = event.target.checked; refresh(); });
$('#f-nur').addEventListener('change', event => { state.nursery = event.target.checked; refresh(); });
$('#f-sel').addEventListener('change', event => { state.selective = event.target.checked; refresh(); });
$('#f-sen').addEventListener('change', event => { state.sen = event.target.checked; refresh(); });
$('#sort').addEventListener('change', event => { state.sort = event.target.value; refresh(); });
$('#open-table').addEventListener('click', () => openModal('table'));
$('#open-compare').addEventListener('click', () => openModal('compare'));
$('#clear-shortlist').addEventListener('click', () => {
  state.saved = [];
  localStorage.removeItem('lsm_saved_v1');
  if (state.selected) $('#card').innerHTML = cardHtml(state.selected);
  refresh();
});
$('#tfl-toggle').addEventListener('click', () => {
  state.showStations = !state.showStations;
  renderStations();
  syncUrl();
});
$('#reset').addEventListener('click', resetAll);
map.on('zoomend', () => { restyle(); drawShortlistHalos(new Set(lastVisible)); renderStations(); });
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
    const [data, boroughs, stationsData] = await Promise.all([
      fetch('data/schools.json').then(r => r.json()),
      fetch('data/boroughs.geojson').then(r => r.json()).catch(() => null),
      fetch('data/stations.json').then(r => r.json()).catch(() => []),
    ]);
    meta = data.meta;
    stations = (stationsData || []).map(st => {
      const marker = L.circleMarker([st.lat, st.lon], {
        renderer,
        radius: 5,
        color: stationColour(st),
        weight: 2.4,
        fillColor: '#ffffff',
        fillOpacity: 0.96,
      });
      marker.bindTooltip(() => `<b>${esc(st.n)}</b>${esc(st.l.join(' · '))}<br><span class="mute">Click to list schools near this station</span>`, {
        direction: 'top', offset: [0, -6], className: 'tip', opacity: 1,
      });
      marker.on('click', () => {
        marker.closeTooltip();
        setPin(st.lat, st.lon, `${st.n} station`);
      });
      return { ...st, marker };
    });
    schools = data.schools.sort((a, b) => a.n.localeCompare(b.n, 'en-GB'));
    stateCount = schools.filter(x => !x.ind).length;
    indCount = schools.length - stateCount;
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
    const initialHash = location.hash;
    const hadPin = restoreFromUrl();
    restyleBoroughs();
    restyle();
    renderStations();
    if (!hadPin) refresh({ updateUrl: false });
    const fromHash = byId.get(Number(initialHash.slice(1)));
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
