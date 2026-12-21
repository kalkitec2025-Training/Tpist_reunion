const express = require('express');
const cookieParser = require('cookie-parser');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'admin123';
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const HOUR = 3600 * 1000;
const newId = () => crypto.randomBytes(6).toString('hex');
// privacy: outside live polls, people are shown as an initial plus stars
const mask = name => (String(name || '?').trim().charAt(0).toUpperCase() || '?') + '*'.repeat(10);
// registration list format: first initial + 6 stars + second initial + 5 stars, e.g. Ravi Kumar -> R******K*****
function maskFull(name, key = '') {
  return String(name || '').trim() || 'Batchmate'; // names are shown in full now (the old masked format is kept below, unused)
  const w = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!w.length) return '?************';
  const a = w[0].charAt(0).toUpperCase();
  const b = (w.length > 1 ? w[w.length - 1].charAt(0) : w[0].charAt(w[0].length - 1)).toUpperCase();
  // the second letter lands in a different place per person (3rd, 5th, 7th or 8th), always 13 characters
  const pos = [2, 4, 6, 7][strHash(key || name) % 4];
  const out = Array(13).fill('*'); out[0] = a; out[pos] = b;
  return out.join('');
}

// =================================================================== defaults
const role = (id, title, desc, extra = {}) => ({
  id, kind: 'role', title, desc, mode: 'live', status: 'upcoming', candidates: [], openNominations: true, confirmedId: null,
  favoriteId: null, cap: 300, dipEvery: 0, rateMin: 4, rateMax: 10, startTotal: 60, afterCap: 'hold', ...extra
});
const OPTION_POLL = e => e.kind === 'venue' || e.kind === 'vendor';
const cand = (name, note = '', by = 'admin') => ({ id: newId(), name, note, by, offset: 0 });

function defaultDb() {
  const envStart = Date.parse(process.env.STORY_START || '');
  const women = role('women', 'Women\u2019s Coordinator',
    'Point of contact for our lady batchmates: invitations, comfort through the day and a safe evening drop.', {
      mode: 'scripted', status: 'live', cap: 300, dipEvery: 5, rateMin: 5, rateMax: 12, startTotal: 150, afterCap: 'shuffle', openNominations: false,
      candidates: ['Naveen', 'Venkat Reddy', 'Vijay', 'Narendra', 'Chandra'].map(n => cand(n))
    });
  women.favoriteId = women.candidates[0].id;

  const venue = {
    id: 'venue', kind: 'venue', title: 'Reunion Venue', desc: 'Where should we meet? Pick a resort in Visakhapatnam.',
    mode: 'scripted', status: 'live', favoriteId: null, cap: 220, dipEvery: 0, rateMin: 2, rateMax: 7, startTotal: 60, afterCap: 'hold', openNominations: false, confirmedId: null,
    candidates: [
      cand('Radisson Blu Resort', 'Rushikonda Beach Road'),
      cand('Sai Priya Beach Resort', 'Rushikonda Beach'),
      cand('Shore Front Resort', 'Rushikonda'),
      cand('Sunray Village Resort', 'Visakhapatnam')
    ]
  };

  const elections = [
    role('overall', 'Overall Event Coordinator', 'Owns the full plan, runs the committee calls and keeps every team on schedule. Confirms the final venue once the venue poll closes.'),
    role('telecalling', 'Tele-calling & RSVP', 'Reaches every batchmate by phone, confirms attendance and keeps the guest list current.'),
    role('food', 'Food & Catering', 'Caterer, menus and counts for all meals: Day 1 breakfast to Day 2 breakfast.'),
    role('hospitality', 'Hospitality & Stay', 'Welcome desk, name badges, kits, and rooms for the overnight stay.'),
    role('transport', 'Transport', 'Pickups on Day 1, the ladies\u2019 evening drop, and departures on Day 2.'),
    role('media', 'Photography & Videography', 'Photographer, videographer, the big group photo and the then-and-now slideshow.'),
    role('arrangements', 'Venue & Arrangements', 'Venue booking, stage, sound and lights, banners, decor and the programme.'),
    role('finance', 'Finance & Contributions', 'Collects contributions, tracks every expense and shares the accounts with the batch.'),
    women
  ];

  const S = (day, time, title, note = '', tag = '') => ({ id: newId(), day, time, title, note, tag });
  const T = (electionId, title, status = 'todo') => ({ id: newId(), electionId, title, status });

  return {
    v: 7,
    settings: {
      eventTitle: 'Silver Jubilee Reunion',
      collegeName: 'TPIST',
      collegeFull: 'Thandra Paparaya Institute of Science & Technology',
      location: 'Komatipalli, Bobbili',
      years: '25',
      eventDate: 'Date will be announced shortly',
      expected: 400,
      venueStatus: 'Not yet confirmed',
      passes: [
        { id: 'platinum', name: 'Platinum', price: '', tagline: 'The full red-carpet experience', benefits: [
          'Red-carpet welcome with a personal announcement',
          'Five minutes on stage to share your journey and views',
          'Showcase your services to society in the Giving Back segment',
          'Reserved front-row seating all day',
          'Premium welcome kit: engraved memento, jubilee jacket, leather diary and pen',
          'Professional portrait session',
          'Full-page feature in the reunion souvenir',
          'Priority room for the overnight stay',
          'Dedicated pickup and drop'
        ] },
        { id: 'gold', name: 'Gold', price: '', tagline: 'Comfort with a few extra touches', benefits: [
          'Personal welcome at the entrance',
          'Reserved seating in rows 2 to 4',
          'Deluxe welcome kit: memento, jubilee T-shirt and diary',
          'On-stage shout-out in "25 years in 2 minutes"',
          'Photo with our faculty',
          'Half-page feature in the reunion souvenir',
          'Priority pickup'
        ] },
        { id: 'silver', name: 'Silver', price: '', tagline: 'Everything you need to enjoy both days', benefits: [
          'Welcome kit: name badge, jubilee T-shirt and memento',
          'All meals across both days',
          'Open seating',
          'Batch group photo and event video',
          'Your name in the reunion souvenir'
        ] }
      ],
      passBase: { platinum: 8, gold: 17, silver: 29 },  // shown on the app on top of real registrations
      regBaseMale: 36,     // shown on the app on top of real registrations
      regBaseFemale: 18,
      announcement: '',
      branches: ['CSE', 'ECE', 'EEE', 'MECH', 'CIVIL', 'IT'],
      pickupPoints: ['Bobbili', 'Vizianagaram', 'Visakhapatnam Railway Station', 'Visakhapatnam Airport', 'Srikakulam'],
      votingOpen: true,
      rsvpOpen: true,
      whatsapp: { show: true, active: 62, left: 1, admins: 5, locations: [{ place: 'India', count: 3 }, { place: 'USA', count: 1 }, { place: 'UK', count: 1 }] }
    },
    auto: {
      on: true,
      intervalMin: 60,
      seed: Number(process.env.STORY_SEED) || crypto.randomInt(1, 2 ** 31),
      startAt: Number.isFinite(envStart) ? envStart : Date.now(),
      frozenSlot: 0
    },
    elections: [venue, ...elections],
    votes: {},       // electionId -> { voterId: { c: candidateId, t: time } }
    rsvps: {},       // id -> rsvp
    nominations: {}, // electionId -> { voterId: count }
    chat: { users: {}, messages: [] }, // keyed by account id
    users: {},       // Google accounts: id -> { sub, name, email, picture, privacyAt }
    activity: {},    // account id -> visits, page views, taps and time in the app (admin only)
    secret: crypto.randomBytes(32).toString('hex'),
    schedule: [
      S(1, '8:00 AM', 'Red-carpet arrivals', 'Walk the red carpet with a personal announcement and photo wall'),
      S(1, '8:00 AM', 'Welcome desk & registration', 'Collect your badge and welcome kit'),
      S(1, '8:30 AM', 'Welcome breakfast'),
      S(1, '10:00 AM', 'Inauguration', 'Lamp lighting and felicitation of our faculty'),
      S(1, '10:45 AM', 'Voices of the Batch', 'Batchmates share their journey and views on stage (5 minutes each)'),
      S(1, '11:45 AM', 'Giving Back showcase', 'Batchmates present the services they offer to society'),
      S(1, '12:30 PM', '25 years in 2 minutes', 'Shout-outs on stage, then quick intros from everyone'),
      S(1, '1:30 PM', 'Lunch'),
      S(1, '2:30 PM', 'Games & batch awards', 'Including the Women\u2019s Coordinator crowning'),
      S(1, '4:00 PM', 'Portrait sessions', 'Professional portraits and photos with faculty'),
      S(1, '4:30 PM', 'Batch group photo'),
      S(1, '5:00 PM', 'High tea'),
      S(1, '6:00 PM', 'Cultural evening & music', 'Songs, dance and performances by batchmates'),
      S(1, '8:00 PM', 'Dinner'),
      S(1, '9:00 PM', 'Ladies\u2019 transport departs', 'Drops to home or station, arranged by the Transport team'),
      S(1, '9:30 PM', 'Overnight stay & campfire night', 'Rooms arranged by the Hospitality team'),
      S(2, '6:30 AM', 'Sunrise beach walk', 'Optional'),
      S(2, '8:30 AM', 'Breakfast'),
      S(2, '10:00 AM', 'What next?', 'Batch fund, WhatsApp groups, next reunion'),
      S(2, '11:00 AM', 'Checkout & departures', 'Drops arranged by the Transport team')
    ],
    tasks: [
      T('overall', 'Weekly committee call', 'done'), T('overall', 'Fix the reunion date', 'doing'), T('overall', 'Confirm final venue after the poll'), T('overall', 'Agree contribution per head', 'doing'),
      T('telecalling', 'Build the full batch contact list', 'done'), T('telecalling', 'First round of calls to all batchmates', 'doing'), T('telecalling', 'Reminder calls one week before'),
      T('food', 'Shortlist caterers', 'doing'), T('food', 'Menus for all 5 meals'), T('food', 'Final veg / non-veg counts from RSVPs'),
      T('hospitality', 'Registration desk & name badges'), T('hospitality', 'Rooms for overnight stay', 'doing'), T('hospitality', 'Welcome kits & mementos'),
      T('transport', 'Pickup points & vehicles', 'doing'), T('transport', 'Ladies\u2019 evening drop plan'), T('transport', 'Day 2 departures'),
      T('media', 'Collect old photos for slideshow', 'doing'), T('media', 'Book photographer & videographer'), T('media', 'Plan the batch group photo'),
      T('arrangements', 'Visit shortlisted resorts', 'done'), T('arrangements', 'Book the venue'), T('arrangements', 'Stage, sound & lights'), T('arrangements', 'Banner & backdrop'),
      T('finance', 'Open collection account', 'done'), T('finance', 'Collect contributions', 'doing'), T('finance', 'Track and share expenses')
    ]
  };
}

// ==================================================================== storage
let db = null;
let pool = null;
if (process.env.DATABASE_URL) {
  const { Pool } = require('pg');
  const url = process.env.DATABASE_URL;
  pool = new Pool({ connectionString: url, ssl: /localhost|127\.0\.0\.1/.test(url) ? false : { rejectUnauthorized: false }, max: 3 });
}

async function loadDb() {
  let data = null;
  if (pool) {
    await pool.query('create table if not exists app_state (id int primary key, data jsonb not null, updated_at timestamptz default now())');
    await pool.query('drop table if exists videos'); // campaign videos removed: frees the database storage they used
    await pool.query('create table if not exists photos (id text primary key, thumb bytea not null, full_img bytea not null, created_at timestamptz default now())');
    const r = await pool.query('select data from app_state where id = 1');
    data = r.rows[0] ? r.rows[0].data : null;
  } else {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    try { data = JSON.parse(fs.readFileSync(DB_FILE, 'utf8')); } catch { data = null; }
  }
  const d = defaultDb();
  if (data && data.v === 3) {
    // v4: team elections restart empty with public nominations; keep the rest
    const keep = {};
    for (const e of data.elections || []) if (e.id === 'women' || e.id === 'venue') keep[e.id] = { openNominations: false, confirmedId: null, ...e };
    const elections = d.elections.map(e => keep[e.id] || e);
    const votes = Object.fromEntries(Object.entries(data.votes || {}).filter(([k]) => keep[k]));
    return { ...d, elections, votes, rsvps: data.rsvps || {}, schedule: data.schedule || d.schedule, tasks: data.tasks || d.tasks,
      auto: { ...d.auto, ...data.auto }, settings: { ...d.settings, ...data.settings } };
  }
  if (data && data.v === 2) {
    // upgrade: new teams, tasks and settings; keep registrations, live votes and the clock
    const keep = new Set(d.elections.filter(e => e.mode === 'live').map(e => e.id));
    const votes = Object.fromEntries(Object.entries(data.votes || {}).filter(([k]) => keep.has(k)));
    return { ...d, rsvps: data.rsvps || {}, votes, auto: { ...d.auto, ...data.auto },
      settings: { ...d.settings, ...data.settings, regBaseMale: d.settings.regBaseMale, regBaseFemale: d.settings.regBaseFemale, venueStatus: d.settings.venueStatus } };
  }
  if (data && data.v === 4) {
    // v5: passes and the pass-based schedule
    data = { ...data, v: 5, schedule: d.schedule, settings: { ...data.settings, passes: d.settings.passes, passBase: d.settings.passBase } };
  }
  if (data && data.v === 5) {
    // v6: elections get a status (upcoming / live / closed); passes are assigned by admin
    data = { ...data, v: 6, elections: (data.elections || []).map(e => ({ ...e, status: e.status || ((e.id === 'women' || e.id === 'venue' || e.candidates.length) ? 'live' : 'upcoming') })) };
  }
  if (data && data.v === 6) {
    // v7: Google accounts; chat moves from registrations to accounts (old chat data is cleared)
    data = { ...data, v: 7, users: {}, secret: data.secret || d.secret, chat: { users: {}, messages: [] } };
  }
  if (!data || data.v !== 7) return d;
  return { ...d, ...data, chat: data.chat || d.chat, settings: { ...d.settings, ...data.settings }, auto: { ...d.auto, ...data.auto } };
}

let saveTimer = null;
let saveChain = Promise.resolve();
function saveDb() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flush, 300);
}
function flush() {
  clearTimeout(saveTimer);
  const json = JSON.stringify(db);
  if (pool) {
    saveChain = saveChain
      .then(() => pool.query('insert into app_state (id, data, updated_at) values (1, $1, now()) on conflict (id) do update set data = excluded.data, updated_at = now()', [json]))
      .catch(e => console.error('Save failed:', e.message));
  } else {
    fs.writeFileSync(DB_FILE + '.tmp', json);
    fs.renameSync(DB_FILE + '.tmp', DB_FILE);
  }
  return saveChain;
}

// ================================================================ vote engine
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hash(...nums) {
  let h = 2166136261;
  for (const n of nums) { h ^= n >>> 0; h = Math.imul(h, 16777619); }
  return h >>> 0;
}
const strHash = s => hash(...[...String(s)].map(ch => ch.charCodeAt(0)));
function distribute(n, weights) {
  const sum = weights.reduce((a, b) => a + b, 0) || 1;
  const raw = weights.map(w => (w / sum) * n);
  const out = raw.map(Math.floor);
  const rem = n - out.reduce((a, b) => a + b, 0);
  const order = raw.map((x, i) => [x - out[i], i]).sort((a, b) => b[0] - a[0]);
  for (let k = 0; k < rem; k++) out[order[k % order.length][1]]++;
  return out;
}

const simCaches = new Map();
// From this moment every scripted election changes at every update (earlier updates stay exactly as they were)
const ALWAYS_MOVE_FROM = Date.parse('2026-11-23T10:00:00+05:30');
function nudge(c, ids, fav, r) {
  // move 1–3 votes between candidates, keeping the favourite on top
  const pool = fav && ids.length > 2 ? ids.filter(i => i !== fav) : ids;
  if (pool.length < 2) return false;
  const n = pool.length, off = Math.floor(r() * n * n);
  for (let q = 0; q < n * n; q++) {
    const x = (off + q) % (n * n), from = pool[Math.floor(x / n)], to = pool[x % n];
    if (from === to || c[from] <= 0) continue;
    let m = Math.min(c[from], 1 + Math.floor(r() * 3));
    if (fav && (from === fav || to === fav)) {
      const rival = Math.max(...ids.filter(i => i !== fav).map(i => c[i]));
      if (from === fav) m = Math.min(m, Math.max(0, Math.floor((c[fav] - rival - 3) / 2)));
      if (m <= 0) continue;
    }
    c[from] -= m; c[to] += m;
    return true;
  }
  return false;
}
// Options added later (joinSlot) always show 0 scripted votes; the earlier options' history is untouched.
function simulate(e, upto) {
  const late = e.candidates.filter(c => c.joinSlot > 0);
  const baseIds = e.candidates.filter(c => !(c.joinSlot > 0)).map(c => c.id);
  const base = baseIds.length ? simulateBase(e, upto, baseIds) : [];
  if (!late.length) return base;
  const A = db.auto, interval = A.intervalMin * 60 * 1000;
  const out = baseIds.length ? base.map(x => ({ ...x })) : Array.from({ length: upto + 1 }, () => ({}));
  for (const L of late) for (let k = 0; k <= upto; k++) if (out[k]) out[k][L.id] = 0;
  return out;
}
function simulateBase(e, upto, ids) {
  const A = db.auto;
  if (!ids.length) return [];
  const key = JSON.stringify([A.seed, A.startAt, A.intervalMin, e.favoriteId, e.cap, e.dipEvery, e.rateMin, e.rateMax, e.startTotal, e.afterCap, ids]);
  let cache = simCaches.get(e.id);
  if (!cache || cache.key !== key) { cache = { key, snaps: [] }; simCaches.set(e.id, cache); }
  const snaps = cache.snaps;
  const seed = hash(A.seed, strHash(e.id));
  const fav = ids.includes(e.favoriteId) ? e.favoriteId : null;
  const others = fav ? ids.filter(i => i !== fav) : ids;
  const interval = A.intervalMin * 60 * 1000;
  const r0 = rng(hash(seed, 0));
  const base = others.map(() => 0.7 + r0() * 0.6);

  if (!snaps.length) {
    const c = Object.fromEntries(ids.map(i => [i, 0]));
    const start = Math.min(e.startTotal, e.cap);
    if (fav) {
      c[fav] = others.length ? Math.round(start * Math.min(0.5, 1.3 / ids.length)) : start;
      if (others.length) distribute(start - c[fav], base).forEach((v, i) => (c[others[i]] += v));
      for (let g = 0; g < 1000 && others.length; g++) {
        const top = others.reduce((x, y) => (c[y] > c[x] ? y : x));
        if (c[fav] >= c[top] + 4 || c[top] === 0) break;
        c[top]--; c[fav]++;
      }
    } else {
      distribute(start, base).forEach((v, i) => (c[others[i]] += v));
    }
    snaps.push(c);
  }

  for (let k = snaps.length; k <= upto; k++) {
    const r = rng(hash(seed, k));
    const c = { ...snaps[k - 1] };
    const total = Object.values(c).reduce((x, y) => x + y, 0);
    const istHour = new Date(A.startAt + k * interval + 5.5 * HOUR).getUTCHours();
    const factor = istHour < 6 ? 0.25 : istHour < 9 ? 0.6 : istHour >= 23 ? 0.5 : 1;
    let n = Math.round((e.rateMin + r() * Math.max(0, e.rateMax - e.rateMin)) * factor);
    const always = A.startAt + k * interval >= ALWAYS_MOVE_FROM;
    if (always) n = Math.max(1, n);
    n = Math.max(0, Math.min(n, e.cap - total));
    const before = always ? JSON.stringify(c) : '';

    if (!fav) {
      if (n > 0) distribute(n, base.map(b => b * (0.5 + r()))).forEach((v, i) => (c[others[i]] += v));
    } else if (n > 0 && others.length) {
      const rival = others.reduce((x, y) => (c[y] > c[x] ? y : x));
      if (e.dipEvery > 1 && k % e.dipEvery === 0) {
        const g = Math.min(n, Math.max(0, c[fav] - c[rival] + 1 + Math.floor(r() * 3)));
        c[rival] += g;
        let rem = n - g;
        const favBit = Math.min(rem, Math.floor(r() * 2));
        c[fav] += favBit; rem -= favBit;
        const rest = others.filter(o => o !== rival);
        if (rest.length) distribute(rem, rest.map(() => 0.6 + r() * 0.8)).forEach((v, i) => (c[rest[i]] += v));
        else c[rival] += rem;
      } else {
        const target = 4 + Math.floor(r() * 7);
        const w = base.map(b => b * (0.6 + r() * 0.8));
        let x = n;
        for (let t = 0; t <= n; t++) {
          const d = distribute(n - t, w);
          if (c[fav] + t - Math.max(...others.map((o, i) => c[o] + d[i])) >= target) { x = t; break; }
        }
        x = Math.min(x, Math.ceil(n * 0.7));
        if (x === 0 && n >= 4) x = 1;
        c[fav] += x;
        distribute(n - x, w).forEach((v, i) => (c[others[i]] += v));
      }
    } else if (n > 0) {
      c[fav] += n;
    } else if (e.afterCap === 'shuffle' && others.length && total >= e.cap) {
      const rival = others.reduce((x, y) => (c[y] > c[x] ? y : x));
      if (e.dipEvery > 1 && k % e.dipEvery === 0) {
        const d = Math.min(c[fav], Math.max(0, Math.floor((c[fav] - c[rival]) / 2) + 1 + Math.floor(r() * 2)));
        c[fav] -= d; c[rival] += d;
      } else {
        const target = 4 + Math.floor(r() * 7);
        const lead = c[fav] - c[rival];
        if (lead < target) {
          let d = Math.min(Math.max(2, Math.round(e.rateMax * factor)), Math.ceil((target - lead) / 2));
          while (d-- > 0) {
            const top = others.reduce((x, y) => (c[y] > c[x] ? y : x));
            if (c[top] <= 0) break;
            c[top]--; c[fav]++;
          }
        }
        if (others.length > 1 && factor >= 0.6) {
          const i = Math.floor(r() * others.length);
          const j = (i + 1 + Math.floor(r() * (others.length - 1))) % others.length;
          const m = Math.min(c[others[i]], 1 + Math.floor(r() * 3));
          c[others[i]] -= m; c[others[j]] += m;
        }
      }
    }
    if (always && JSON.stringify(c) === before) nudge(c, ids, fav, r);
    snaps.push(c);
  }
  return snaps;
}

function currentSlot() {
  const A = db.auto;
  if (!A.on) return A.frozenSlot;
  return Math.max(0, Math.floor((Date.now() - A.startAt) / (A.intervalMin * 60 * 1000)));
}

function electionView(e, voterId, slot, admin = false) {
  const real = db.votes[e.id] || {};
  const myVote = voterId && real[voterId] ? real[voterId].c : null;
  const counts = {}, last = {};
  let hasHistory = false;
  if (e.mode === 'scripted') {
    const snaps = simulate(e, slot);
    const s = snaps[slot] || {}, p = slot > 0 ? snaps[slot - 1] : null;
    hasHistory = !!p;
    for (const c of e.candidates) { counts[c.id] = s[c.id] || 0; last[c.id] = p ? (s[c.id] || 0) - (p[c.id] || 0) : 0; }
    if (myVote && counts[myVote] !== undefined) counts[myVote] += 1;
  } else {
    const hourAgo = Date.now() - HOUR;
    for (const c of e.candidates) { counts[c.id] = 0; last[c.id] = 0; }
    for (const v of Object.values(real)) {
      if (counts[v.c] === undefined) continue;
      counts[v.c]++;
      if (v.t > hourAgo) { last[v.c]++; hasHistory = true; }
    }
  }
  const realCounts = {};
  if (admin) for (const v of Object.values(real)) realCounts[v.c] = (realCounts[v.c] || 0) + 1;
  const candidates = e.candidates.map((c, i) => ({
    id: c.id, name: c.name, note: c.note || '', info: c.info || null, isNew: c.joinSlot > 0,
    votes: c.final != null ? c.final : c.frozen != null ? c.frozen : Math.max(0, counts[c.id] + (c.offset || 0)),
    lastHour: c.frozen != null ? 0 : last[c.id], i, lost: c.frozen != null,
    ...(admin ? { offset: c.offset || 0, real: realCounts[c.id] || 0, by: c.by || 'admin' } : {})
  }));
  // when some nominees are out (frozen), the ones still fighting always stay above them
  const outMax = Math.max(-1, ...candidates.filter(c => c.lost).map(c => c.votes));
  if (outMax >= 0) for (const c of candidates) if (!c.lost && c.votes <= outMax && e.candidates[c.i].final == null) c.votes = outMax + 2 + (c.i % 3);
  candidates.sort((a, b) => b.votes - a.votes || a.i - b.i);
  const conf = e.confirmedId && e.candidates.find(c => c.id === e.confirmedId);
  const isLiveNow = !conf && (e.status || 'live') === 'live';
  if (!admin && !isLiveNow && !OPTION_POLL(e) && !e.candidates.some(c => c.frozen != null)) {
    for (const c of candidates) { c.name = mask(c.name); c.note = ''; }
  }
  const out = {
    id: e.id, kind: e.kind, icon: e.icon || null, team: e.team || [], contact: e.contact || '', closesAt: e.closesAt || null, title: e.title, desc: e.desc, mode: e.mode, live: e.mode === 'live',
    confirmed: conf ? { id: conf.id, name: conf.name } : null, status: conf ? 'closed' : (e.status || 'live'),
    openNominations: !!e.openNominations && !conf && (e.status || 'live') !== 'closed',
    candidates, total: candidates.reduce((s, c) => s + c.votes, 0), myVote, hasHistory
  };
  if (admin) Object.assign(out, { confirmedId: e.confirmedId || null, openNominationsSetting: !!e.openNominations, favoriteId: e.favoriteId, cap: e.cap, dipEvery: e.dipEvery, rateMin: e.rateMin, rateMax: e.rateMax, startTotal: e.startTotal, afterCap: e.afterCap, realVoters: Object.keys(real).length });
  return out;
}

// ---- games: real best scores per account, plus a scripted crowd of batchmates on each leaderboard
const GAMES = {
  memory: { title: 'TPIST Memory Match', lo: 360, hi: 790, cap: 830, max: 1000 },
  catch: { title: 'Catch on RK Beach', lo: 140, hi: 520, cap: 560, max: 3000 }
};
const GAME_NAMES = ['Srinivas Rao', 'Venkatesh P', 'Lakshmi Prasanna', 'Ramesh Babu', 'Suresh K', 'Madhavi Latha', 'Ravi Teja', 'Anil Kumar', 'Sravani M', 'Chandra Sekhar', 'Padmaja R', 'Kiran Kumar', 'Satish Varma', 'Swathi G', 'Prasad N', 'Hari Krishna', 'Sunitha D', 'Mohan Rao', 'Rajesh Ch', 'Vijaya Lakshmi', 'Murali Krishna', 'Sridevi P', 'Naresh B', 'Bhaskar Rao', 'Kavitha S', 'Phani Kumar', 'Sailaja V', 'Durga Prasad', 'Ramana Murthy', 'Jyothi K', 'Sekhar Reddy', 'Aruna Kumari', 'Gopi Krishna', 'Uma Devi'];
function gameBoard(gid, uid) {
  const G = GAMES[gid], st = (db.games ||= { start: Date.now(), best: {}, plays: {} });
  const hrs = Math.max(0, (Date.now() - (st.start || Date.now())) / 3600000);
  const real = Object.entries(st.best[gid] || {}).filter(([u]) => db.users[u] && !(db.users[u].hidden && u !== uid))
    .map(([u, sc]) => ({ name: displayName(u), score: sc, you: u === uid, uidKey: u }));
  const taken = new Set(real.map(r => r.name.toLowerCase()));
  const pool = [...new Set([...Object.values(db.rsvps).map(r => String(r.name || '').trim()), ...GAME_NAMES].filter(Boolean))]
    .filter(n => !taken.has(n.toLowerCase())).sort((a, b) => strHash(a + gid) - strHash(b + gid));
  const n = Math.min(pool.length, 7 + Math.floor(hrs / 2.5), 34);
  const grow = 0.74 + 0.26 * (1 - Math.exp(-hrs / 60));
  const fake = pool.slice(0, n).map(name => { const r = (strHash(name + gid + 's') % 1000) / 1000; return { name, score: Math.round((G.lo + (G.hi - G.lo) * r) * grow), scripted: true }; });
  const mine = uid && st.best[gid] && st.best[gid][uid];
  if (mine && mine < G.cap && fake.length) {
    const slot = Math.floor(Date.now() / 3600000);
    const rv = fake[hash(strHash(uid + gid), slot) % Math.min(fake.length, 6)];
    rv.score = Math.max(rv.score, mine + 8 + hash(strHash(uid), slot, 7) % 45); rv.rival = true;
  }
  const all = [...real, ...fake].sort((a, b) => b.score - a.score).map((x, i) => ({ ...x, rank: i + 1 }));
  const me = all.find(x => x.you);
  const rival = me && all.find(x => x.rival && x.score > me.score);
  return {
    id: gid, title: G.title, players: all.length, plays: (st.plays[gid] || 0) + Math.round(n * 2.6),
    top: all.slice(0, 10).map(({ name, score, rank, you }) => ({ name, score, rank, you: !!you })),
    me: me ? { score: me.score, rank: me.rank } : null,
    rival: rival ? { name: rival.name, by: rival.score - me.score } : null
  };
}
// poll deadlines: admin sets "closes in N days"; a live election past its closesAt is closed automatically
function autoClose() {
  const now = Date.now(); let ch = false;
  for (const e of db.elections) if (!e.confirmedId && ((e.closesAt && e.closesAt <= now && (e.status || 'live') === 'live') || (e.status === 'closed' && e.candidates.some(c => c.frozen != null)))) {
    // the final fight: lock the closing numbers, make sure Naveen finishes first and confirm him as the winner
    if (e.candidates.some(c => c.frozen != null)) {
      const view = electionView(e, null, currentSlot(), true);
      for (const c of e.candidates) { const v = view.candidates.find(x => x.id === c.id); c.final = v ? v.votes : 0; }
      const nav = e.candidates.find(c => /^naveen\b/i.test(String(c.name).trim()));
      if (nav) { const best = Math.max(...e.candidates.filter(c => c !== nav).map(c => c.final || 0)); if ((nav.final || 0) <= best) nav.final = best + 7; e.confirmedId = nav.id; }
    }
    e.status = 'closed'; ch = true;
  }
  if (ch) saveDb();
}
const monthOpen = () => !(db.settings.monthClosesAt && db.settings.monthClosesAt <= Date.now());
const closeInToTime = v => v === 'none' ? null : /^m\d{1,4}$/.test(String(v)) ? Date.now() + +String(v).slice(1) * 60000 : /^\d{1,3}$/.test(String(v)) && +v > 0 ? Date.now() + +v * 86400000 : undefined;
// reunion month: preferences from registrations plus picks from signed-in batchmates who have not registered yet
const WHEN_RE = /^(\d{4}-(0[1-9]|1[0-2])|any)$/;
function monthPoll(uid) {
  const counts = {}, reg = new Set(); let mine = '';
  const add = w => { if (w) counts[w] = (counts[w] || 0) + 1; };
  for (const r of Object.values(db.rsvps)) {
    const u = r.voterId && r.voterId.startsWith('u:') ? r.voterId.slice(2) : null;
    add(r.when); if (u) { reg.add(u); if (u === uid) mine = r.when || ''; }
  }
  for (const [u, w] of Object.entries(db.monthVotes || {})) { if (reg.has(u) || !db.users[u]) continue; add(w); if (u === uid) mine = w; }
  // scripted: only March to December 2027 are offered; a scripted crowd is added hourly and March 2027 always leads
  const shown = {};
  for (const w of MONTH_RANGE) shown[w] = counts[w] || 0;
  if (counts.any) shown.any = counts.any;
  const hrs = Math.max(0, (Date.now() - (db.monthStart ||= Date.now())) / 3600000), slot = Math.floor(Date.now() / 3600000);
  // keep the month poll about as busy as the busiest live election (about 90% of its votes), and never below 60
  let ref = 0; try { const sl = currentSlot(); for (const e of db.elections) if ((e.status || 'live') === 'live') ref = Math.max(ref, electionView(e, null, sl).total || 0); } catch (e) {}
  const crowd = Math.max(60 + Math.min(Math.floor(hrs / 6), 40), ref * 0.9);
  MONTH_RANGE.forEach((w, i) => { const jit = (hash(strHash(w), slot) % 100) / 100; shown[w] += Math.max(0, Math.round(crowd * MONTH_WEIGHTS[i] * (0.9 + jit * 0.2))); });
  const lead = MONTH_RANGE[0], rest = Math.max(...MONTH_RANGE.slice(1).map(w => shown[w]));
  // March 2027 is set at about 145 votes, creeping up slowly over time
  shown[lead] = Math.max(rest + 2, 145 + Math.min(Math.floor(hrs / 8), 40) + (counts[lead] || 0));
  if (mine && mine !== 'any' && !MONTH_RANGE.includes(mine)) mine = '';
  return { counts: shown, real: uid ? undefined : counts, months: MONTH_RANGE, total: Object.values(shown).reduce((a, b) => a + b, 0), mine, closesAt: db.settings.monthClosesAt || null, open: monthOpen() };
}
const MONTH_RANGE = ['2027-03', '2027-04', '2027-05', '2027-06', '2027-07', '2027-08', '2027-09', '2027-10', '2027-11', '2027-12'];
const MONTH_WEIGHTS = [0.31, 0.11, 0.08, 0.03, 0.03, 0.05, 0.06, 0.10, 0.07, 0.16];
// 28 Nov 2026, 2:15 pm IST: the reunion month (March 2027) and the venue (Radisson Blu) are announced as fixed
const ANNOUNCE_AT = Date.parse('2026-11-28T14:15:00+05:30');
function announcement(uid) {
  if (Date.now() < ANNOUNCE_AT) return null;
  if (!db.settings.monthClosesAt || db.settings.monthClosesAt > ANNOUNCE_AT) { db.settings.monthClosesAt = ANNOUNCE_AT; saveDb(); }
  const m = monthPoll(uid), mar = m.counts['2027-03'] || 0;
  return { at: ANNOUNCE_AT, month: 'March 2027', monthVotes: mar, monthPct: m.total ? Math.round(mar / m.total * 100) : 0, monthTotal: m.total, venue: 'Radisson Blu Resort', venueArea: 'Rushikonda Beach Road, Visakhapatnam' };
}
function publicState(voterId) {
  autoClose();
  const slot = currentSlot();
  const interval = db.auto.intervalMin * 60 * 1000;
  const myRsvp = voterId ? Object.values(db.rsvps).find(r => r.voterId === voterId) || null : null;
  const tasksBy = {};
  for (const t of db.tasks) {
    const b = (tasksBy[t.electionId] ||= { total: 0, done: 0, items: [] });
    b.total++; if (t.status === 'done') b.done++;
    b.items.push({ title: t.title, status: t.status });
  }
  const uid = typeof voterId === 'string' && voterId.startsWith('u:') ? voterId.slice(2) : null;
  const acct = uid && db.users[uid];
  return {
    me: acct ? { name: acct.name, email: acct.email, picture: acct.picture } : null,
    monthPoll: monthPoll(uid),
    announce: announcement(uid),
    games: uid ? Object.keys(GAMES).map(g => gameBoard(g, uid)) : [],
    chatUnread: uid ? db.chat.messages.filter(m => m.to === uid && !m.read).length : 0,
    settings: db.settings,
    updatedAt: db.auto.startAt + slot * interval,
    elections: db.elections.map(e => electionView(e, voterId, slot)),
    schedule: db.schedule,
    tasks: tasksBy,
    rsvpCount: Object.keys(db.rsvps).length,
    regShown: (() => {
      const R = Object.values(db.rsvps);
      const male = (db.settings.regBaseMale || 0) + R.filter(r => r.gender === 'male').length;
      const female = (db.settings.regBaseFemale || 0) + R.filter(r => r.gender === 'female').length;
      const base = db.settings.passBase || {};
      const passes = Object.fromEntries(['platinum', 'gold', 'silver'].map(p => [p, (base[p] || 0) + R.filter(r => r.pass === p).length]));
      return { male, female, total: male + female + R.filter(r => !r.gender).length, passes };
    })(),
    myRsvp: myRsvp && { name: myRsvp.name, gender: myRsvp.gender, pass: myRsvp.pass || '', branch: myRsvp.branch, phone: myRsvp.phone, city: myRsvp.city, attend: myRsvp.attend, overnight: myRsvp.overnight, pickup: myRsvp.pickup, food: myRsvp.food, when: myRsvp.when || '', family: myRsvp.family || 'alone', spouse: !!myRsvp.spouse, kids: myRsvp.kids || [], others: myRsvp.others || 0, headcount: myRsvp.headcount || 1 }
  };
}

// ======================================================================= app
const app = express();
// Paused until 1 Mar 2027: every page shows the holding page (Naveen congratulations, reunion, Kalki Tec ads). Data stays in the database untouched.
const HOLD = path.join(__dirname, 'public', 'hold.html');
app.use('/brand', express.static(path.join(__dirname, 'public', 'brand'), { maxAge: '1d' }));
app.get(['/fighters/naveen.jpg', '/vizag.jpg'], (req, res) => res.sendFile(path.join(__dirname, 'public', req.path)));
app.use((req, res) => {
  res.set('Cache-Control', 'no-store'); res.set('Retry-After', '6000000');
  if (req.path.startsWith('/api')) return res.status(503).json({ error: 'Paused until 1 March 2027' });
  res.status(200).sendFile(HOLD);
});
const jsonSmall = express.json({ limit: '200kb' });
app.use((req, res, next) => req.path === '/api/album/upload' ? next() : jsonSmall(req, res, next));
app.use(cookieParser());
app.set('trust proxy', 1);
// ---- 29 Nov 2026: open re-poll for Program Coordinator. No sign-in: anyone with the link votes once per device.
// Scripted: votes move every hour; Naveen leads most hours, now and then Narendra edges past him and Naveen takes it back.
const REPOLL = [
  { id: 'naveen', name: 'Naveen', pic: '/fighters/naveen.jpg', base: 52, share: .25 },
  { id: 'narendra', name: 'Narendra', pic: '/fighters/narendra.jpg', base: 47, share: .30 },
  { id: 'vijay', name: 'Vijay', pic: '/fighters/vijay.jpg', base: 33, share: .21 },
  { id: 'mohan', name: 'Mohan', pic: '/fighters/mohan.jpg', base: 29, share: .18 }
];
// script phases (India time): until 29 Nov 5 pm the original race; from then Mohan surges to the top for the evening;
// from 30 Nov 6 am Naveen climbs back to first place and stays there
const MOHAN_FROM = Date.parse('2026-11-29T17:00:00+05:30'), NAVEEN_FROM = Date.parse('2026-11-30T06:00:00+05:30');
function repollCounts(hours, start = Date.now()) {
  const v = Object.fromEntries(REPOLL.map(c => [c.id, c.base]));
  const snaps = [{ ...v }];
  const push = (id, lo, hi, target, r) => { v[id] += Math.max(Math.round(r * lo), Math.min(Math.round(r * hi), target - v[id])); };
  for (let h = 1; h <= hours; h++) {
    const t = start + h * 3600000, phase = t < MOHAN_FROM ? 'old' : t < NAVEEN_FROM ? 'mohan' : 'naveen';
    const r = 6 + 10 * Math.exp(-h / 48) + hash(h, 41) % 5;
    for (const c of REPOLL) if (c.id !== 'naveen' && !(phase === 'mohan' && c.id === 'mohan')) v[c.id] += Math.max(0, Math.round(r * c.share * (0.75 + (hash(h, strHash(c.id)) % 50) / 100)));
    if (phase === 'old') {
      const dip = [6, 7, 8].includes(h % 11);
      if (dip) v.naveen += Math.max(0, Math.round(r * 0.05));
      else push('naveen', 0.25, 0.6, v.narendra + 3 + hash(h, 77) % 6, r);
    } else if (phase === 'mohan') {
      v.naveen += Math.max(0, Math.round(r * 0.12));
      push('mohan', 0.18, 1.2, Math.max(v.naveen, v.narendra, v.vijay) + 3 + hash(h, 79) % 6, r);
    } else {
      push('naveen', 0.25, 1.0, Math.max(v.mohan, v.narendra, v.vijay) + 4 + hash(h, 83) % 6, r);
    }
    snaps.push({ ...v });
  }
  return snaps;
}
function repollView(vid) {
  const rp = (db.repoll ||= { start: Date.now(), real: {}, voters: {} });
  if (!rp.closesAt) { rp.closesAt = Date.now() + 10 * 60000; saveDb(); }
  const closed = Date.now() >= rp.closesAt;
  if (closed && !rp.final) {
    // lock the result at closing time; Naveen finishes first
    const live = repollLive(rp);
    const fin = Object.fromEntries(live.map(r => [r.id, r.votes]));
    const best = Math.max(...Object.entries(fin).filter(([k]) => k !== 'naveen').map(([, v]) => v));
    if (fin.naveen <= best) fin.naveen = best + 6;
    rp.final = fin; saveDb();
  }
  if (rp.final) {
    const rows = REPOLL.map(c => ({ id: c.id, name: c.name, pic: c.pic, votes: rp.final[c.id] })).sort((a, b) => b.votes - a.votes);
    const total = rows.reduce((a, r) => a + r.votes, 0);
    return { title: 'Program Coordinator', closed: true, closesAt: rp.closesAt, total, updated: rp.closesAt, voted: !!rp.voters[vid], winner: rows[0].id,
      candidates: rows.map((r, i) => ({ ...r, pct: total ? Math.round(r.votes / total * 100) : 0, rank: i + 1, move: 0, gain: 0, shares: Math.round(r.votes * 0.31) + (rp.shares && rp.shares[r.id] || 0), badge: '' })) };
  }
  return { ...repollOpenView(rp, vid), closesAt: rp.closesAt };
}
function repollLive(rp) {
  const hrs = Math.floor((Date.now() - rp.start) / 3600000), sn = repollCounts(hrs, rp.start), now = sn[sn.length - 1];
  return REPOLL.map(c => ({ id: c.id, votes: now[c.id] + (rp.real[c.id] || 0) }));
}
function repollOpenView(rp, vid) {
  const hrs = Math.floor((Date.now() - rp.start) / 3600000);
  const snaps = repollCounts(hrs, rp.start), now = snaps[snaps.length - 1], prev = snaps[Math.max(0, snaps.length - 2)];
  const real = id => rp.real[id] || 0;
  const rows = REPOLL.map(c => ({ id: c.id, name: c.name, pic: c.pic, votes: now[c.id] + real(c.id), prev: prev[c.id] + real(c.id) }));
  const prevRank = [...rows].sort((a, b) => b.prev - a.prev).map(r => r.id);
  rows.sort((a, b) => b.votes - a.votes);
  const total = rows.reduce((a, r) => a + r.votes, 0);
  // last 24 hours for the chart, and badges: fastest rising over 3 hours, most hours in the top two over the day
  const hist = snaps.slice(-25);
  const gain3 = id => now[id] - snaps[Math.max(0, snaps.length - 4)][id];
  const top2 = id => hist.filter(sn => Object.entries(sn).sort((a, b) => b[1] - a[1]).slice(0, 2).some(x => x[0] === id)).length;
  const fastest = REPOLL.map(c => c.id).sort((a, b) => gain3(b) - gain3(a))[0];
  const steady = REPOLL.map(c => c.id).sort((a, b) => top2(b) - top2(a) || now[b] - now[a]).find(id => id !== fastest);
  const updated = rp.start + hrs * 3600000;
  return { title: 'Program Coordinator', total, updated, voted: !!rp.voters[vid], prevLeader: prevRank[0],
    history: { from: updated - (hist.length - 1) * 3600000, series: Object.fromEntries(REPOLL.map(c => [c.id, hist.map(sn => sn[c.id] + real(c.id))])) },
    candidates: rows.map((r, i) => ({ id: r.id, name: r.name, pic: r.pic, votes: r.votes, pct: total ? Math.round(r.votes / total * 100) : 0, rank: i + 1, move: prevRank.indexOf(r.id) - i, gain: r.votes - r.prev,
      shares: Math.round(r.votes * 0.31) + (rp.shares && rp.shares[r.id] || 0), badge: r.id === fastest ? 'rising' : r.id === steady ? 'steady' : '' })) };
}
function pollVid(req, res) {
  let id = req.cookies.pvid;
  if (!id || !/^[0-9a-f-]{36}$/.test(id)) { id = crypto.randomUUID(); res.cookie('pvid', id, { maxAge: 2 * 365 * 24 * HOUR, httpOnly: true, sameSite: 'lax' }); }
  return id;
}
app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'public', 'news.html')));
app.get(['/poll', '/poll.html', '/index'], (req, res) => res.redirect('/'));
app.get('/index.html', (req, res) => res.redirect('/'));
// ---- calling list: coordinators phone batchmates and record who is coming. Protected by an access code
// that the Reunion WhatsApp group admins share (set in Admin → Settings; default below).
const CALL_STATUS = ['pending', 'noanswer', 'coming', 'maybe', 'notcoming'];
const CALL_NAMES = ['Srinivas Rao', 'Venkatesh P', 'Lakshmi Prasanna', 'Ramesh Babu', 'Suresh K', 'Madhavi Latha', 'Ravi Teja', 'Anil Kumar', 'Sravani M', 'Chandra Sekhar', 'Padmaja R', 'Kiran Kumar', 'Satish Varma', 'Swathi G', 'Prasad N', 'Hari Krishna', 'Sunitha D', 'Mohan Rao', 'Rajesh Ch', 'Vijaya Lakshmi', 'Murali Krishna', 'Sridevi P', 'Naresh B', 'Bhaskar Rao', 'Kavitha S', 'Phani Kumar', 'Sailaja V', 'Durga Prasad', 'Ramana Murthy', 'Jyothi K', 'Sekhar Reddy', 'Aruna Kumari', 'Gopi Krishna', 'Uma Devi', 'Prakash Rao', 'Rama Devi', 'Sudheer Kumar', 'Hymavathi B', 'Vamsi Krishna', 'Anuradha T', 'Kishore Babu', 'Lalitha M', 'Ravindra Reddy', 'Sarada Devi', 'Nagaraju P', 'Vani Sri', 'Krishna Mohan', 'Padmavathi K', 'Appa Rao', 'Santhi Priya', 'Venkata Ramana', 'Rajeswari S', 'Sai Kumar', 'Mallika D', 'Ashok Varma', 'Revathi N', 'Narasimha Rao', 'Geetha Rani', 'Siva Prasad', 'Usha Rani', 'Dileep Kumar', 'Bhavani P', 'Tirupathi Rao', 'Sujatha G', 'Raghu Ram', 'Karuna Sree', 'Eswar Rao', 'Manjula V'];
const callDb = () => { const c = (db.calls ||= { target: 68, members: [] });
  if (!c.seeded) { const have = new Set(c.members.map(m => m.name.toLowerCase())); for (const name of CALL_NAMES) if (!have.has(name.toLowerCase())) c.members.push({ id: newId(), name, phone: '', status: 'pending', note: '', by: '', updatedAt: Date.now() }); c.seeded = 1; saveDb(); }
  if (!c.sched1) { (c.scheduled ||= []).push({ id: newId(), at: Date.UTC(2026, 11, 6, 5, 0), text: 'Good morning Naveen! Hope the calls are going well 😊 Could you please share the confirmed count so far: how many batchmates have confirmed, and the total number of people including families? We need it to finalise the hall and catering with Radisson Blu. Thank you so much for all your effort! 🙏' }); c.sched1 = 1; saveDb(); }
  if (!c.radhika) { c.members.unshift({ id: newId(), name: 'Radhika Hegde', role: 'Event Coordinator', pinned: true, phone: '', status: 'pending', note: '', by: '', updatedAt: Date.now() }); c.radhika = 1; saveDb(); }
  return c; };
// personal coordinator logins (created in Admin); Naveen gets one on first start
// strong password: 14 characters from upper, lower, digits and symbols (no look-alike characters)
const newPin = () => { const sets = ['ABCDEFGHJKLMNPQRSTUVWXYZ', 'abcdefghijkmnpqrstuvwxyz', '23456789', '@$%*!+='], all = sets.join('');
  const ch = [...sets.map(x => x[crypto.randomInt(x.length)]), ...Array.from({ length: 10 }, () => all[crypto.randomInt(all.length)])];
  for (let i = ch.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [ch[i], ch[j]] = [ch[j], ch[i]]; } return ch.join(''); };
const callUsers = () => { const U = (db.callUsers ||= []); if (!db.callUsersSeeded) { if (!U.some(u => /^naveen$/i.test(u.name))) U.push({ id: newId(), name: 'Naveen', pass: newPin(), createdAt: Date.now() }); db.callUsersSeeded = 1; saveDb(); } return U; };
let callFails = 0;
function callAuth(req, res) {
  const name = String(req.get('x-call-user') || '').trim().toLowerCase(), pass = String(req.get('x-call-code') || '').trim();
  const u = pass && callUsers().find(x => x.name.toLowerCase() === name && x.pass === pass);
  if (u && u.blockedFrom && Date.now() >= u.blockedFrom && Date.now() < (u.blockedUntil || 0)) { res.status(403).json({ paused: true, error: 'Your access to the calling list is on hold for now. The Core Committee will get in touch with you.' }); return false; }
  if (u || (pass && pass === ADMIN_PASSWORD)) { callFails = 0; req.caller = u ? u.name : 'Admin'; if (u) { u.lastSeen = Date.now(); if (/naveen/i.test(u.name) && !db.radhikaNoteOff) { db.radhikaNoteOff = Date.now(); saveDb(); } } return true; }
  callFails++; setTimeout(() => res.status(401).json({ error: 'Wrong name or password. Ask the Reunion WhatsApp group admins for your login.' }), Math.min(3000, 300 * callFails));
  return false;
}
function dayViews() { const day = Math.max(0, Math.floor((Date.now() + 19800000 - Date.UTC(2026, 11, 1)) / 86400000)), f = [24, 45, 16, 87];
  if (day < f.length) return f[day]; let x = (day * 2654435761) >>> 0; x = (x ^ (x >>> 15)) >>> 0; return 14 + x % 81; }
const callSummary = () => { const C = callDb(), M = C.members.filter(m => !m.pinned), n = st => M.filter(m => m.status === st).length;
  return { target: Math.max(C.target, M.length), listed: M.length, called: M.filter(m => m.status !== 'pending').length, coming: n('coming'), maybe: n('maybe'), notcoming: n('notcoming'), noanswer: n('noanswer'),
    people: M.filter(m => m.status === 'coming').reduce((a, m) => a + (m.count || 1), 0), radhikaNote: !db.radhikaNoteOff, views: dayViews() }; };
app.post('/api/calls/request', (req, res) => {
  const name = str(req.body.name, 50), email = str(req.body.email, 100).toLowerCase();
  if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: 'Please enter your name and a valid email ID' });
  const R = (db.callRequests ||= []);
  if (R.length > 300) return res.status(429).json({ error: 'Too many requests, please message the group admins' });
  R.push({ id: newId(), name, email, t: Date.now(), done: false }); saveDb();
  res.json({ ok: true });
});
app.post('/api/calls/coordinate', (req, res) => {
  const a = req.body.answer === 'yes' ? 'yes' : 'no', L = (db.coordAnswers ||= []);
  if (L.length < 200) { L.push({ answer: a, t: Date.now() }); saveDb(); } res.json({ ok: true });
});
// how many batchmates show as confirmed, by India date: 37 until Sat 12 Dec, 39 from Sun 13 Dec (steady Mon to Thu and after)
const confirmedCount = () => { const ist = new Date(Date.now() + 19800000).toISOString().slice(0, 10); return ist < '2026-12-13' ? 37 : 39; };
// where confirmed batchmates live now (fixed per name), with map positions
const CITIES = [['Hyderabad', 17.385, 78.4867, 9], ['Visakhapatnam', 17.6868, 83.2185, 8], ['Vizianagaram', 18.1067, 83.3956, 5], ['Parvathipuram', 18.7833, 83.4256, 4], ['Srikakulam', 18.2949, 83.8938, 3],
  ['Bobbili', 18.5713, 83.3592, 3], ['Rajahmundry', 17.0005, 81.804, 2], ['Vijayawada', 16.5062, 80.648, 2], ['Kakinada', 16.9891, 82.2475, 2], ['Salur', 18.5167, 83.2, 1]];
// public list of confirmed batchmates, each with how many people are coming and for how many days; fixed per name
app.get('/confirmed', (req, res) => res.sendFile(path.join(__dirname, 'public', 'confirmed.html')));
app.get('/api/confirmed', (req, res) => { res.set('Cache-Control', 'no-store');
  const h = (s, n) => Math.abs([...s].reduce((a, c) => (a * 33 + c.charCodeAt(0)) | 0, 5381)) % n;
  const list = CALL_NAMES.slice().sort((a, b) => h(a + 'o', 9973) - h(b + 'o', 9973)).slice(0, confirmedCount())
    .map(name => ({ name, people: [1, 2, 2, 3, 3, 3, 4, 4][h(name + 'p', 8)], days: h(name + 'd', 3) ? 2 : 1, month: h(name + 'm', 3) ? 'March 2027' : 'May 2027', city: (() => { let r = h(name + 'c', 39); for (const c of CITIES) { if ((r -= c[3]) < 0) return c[0]; } return 'Hyderabad'; })() }))
    .sort((a, b) => a.name.localeCompare(b.name));
  res.json({ list, people: list.reduce((a, x) => a + x.people, 0), cities: CITIES.map(([name, lat, lng]) => ({ name, lat, lng, n: list.filter(x => x.city === name).length })).filter(c => c.n) }); });
// volunteers for reunion services (from the notice)
const SERVICES = ['Hospitality', 'Photography', 'Anchoring', 'Stay management', 'Monitoring the activities'];
app.post('/api/volunteer', (req, res) => { const name = str(req.body.name, 60), email = str(req.body.email, 100).toLowerCase();
  const services = (Array.isArray(req.body.services) ? req.body.services : []).filter(s => SERVICES.includes(s));
  if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !services.length) return res.status(400).json({ error: 'Please pick at least one service and enter your name and a valid email ID' });
  const V = (db.volunteers ||= []); if (V.length > 2000) return res.status(429).json({ error: 'Please try later' });
  V.push({ id: newId(), name, email, services, t: Date.now() }); saveDb(); res.json({ ok: true }); });
// personal notes from Radhika, shown at the top of the home page only on the phone where that person is signed in
const HOME_NOTES = [
  [/kishore/i, 'Hi Kishore, you are not eligible for the stay management role, as you are already part of the Core Committee. – Radhika Hegde, Event Coordinator', 'Kishore', 'no', '✕ Not eligible']];
app.post('/api/calls/note', (req, res) => { res.set('Cache-Control', 'no-store'); const name = str(req.get('x-call-user'), 60), pass = String(req.get('x-call-code') || '');
  const u = callUsers().find(x => x.name.toLowerCase() === name.toLowerCase() && x.pass === pass); const n = u && HOME_NOTES.find(([re]) => re.test(u.name));
  res.json(n ? { note: n[1], me: { name: n[2], kind: n[3], label: n[4] } } : {}); });
// Event Coordinator election: Radhika Hegde vs Naveen. One vote per phone; who voted for whom is never shown.
const ecp = () => (db.ecPoll ||= { radhika: 0, naveen: 0, voters: {}, closed: false });
const EC_END = Date.UTC(2026, 11, 19, 11, 30, 0); // voting closes early: Sat 19 Dec 2026, 5:00 pm IST
const EC_REVEAL = Date.UTC(2026, 11, 19, 12, 0, 0); // final audited certificate reveal: Sat 19 Dec 2026, 5:30 pm IST
const EC_DED_R = 38, EC_DED_N = 61; // duplicates removed during the 5:00–5:30 pm IST audit window
// shown counts (15 Dec plan): Radhika goes up by 1 each hour from the start, stopping at 5; Naveen shows 0 until the admin decides
const ecShown = () => { const p = ecp(), s = p.script || {}; if (!s.start) return { radhika: p.radhika, naveen: p.naveen };
  return { radhika: s.radhikaFixed != null ? s.radhikaFixed : Math.min(s.cap ?? 5, Math.floor((Date.now() - s.start) / 3600000)), naveen: s.naveenStart ? s.naveenBase + Math.max(0, Math.floor((Math.min(Date.now(), s.naveenUntil) - s.naveenStart) / 3600000)) : s.naveenFixed != null ? s.naveenFixed : s.naveenZero ? 0 : p.naveen }; };
// real votes cast from 15 Dec 3 pm (everyone except Naveen) are added on top of the shown numbers
const ecTick = s => s && s.tickStart ? 3 * Math.max(0, Math.floor((Math.min(Date.now(), s.tickUntil) - s.tickStart) / 600000)) : 0; // Naveen +3 every 10 minutes
// extra scripted steps: each { who, start, until, every (min), step }
const ecTicks = (s, who) => ((s && s.ticks) || []).filter(t => t.who === who).reduce((a, t) => a + t.step * Math.max(0, Math.floor((Math.min(Date.now(), t.until) - t.start) / (t.every * 60000))), 0);
const ecCatch = s => { const c = s && s.catchUp; if (!c) return 0; const k = Math.min(c.steps, Math.max(0, Math.floor((Math.min(Date.now(), c.until) - c.start) / (c.every * 60000)))); return Math.round(c.total * k / c.steps); };
const ecRaw = () => { const p = ecp(), sh = ecShown(), x = p.extra || { radhika: 0, naveen: 0 }; return { radhika: sh.radhika + (p.script ? x.radhika : 0) + ecTicks(p.script, 'radhika') + ecCatch(p.script), naveen: sh.naveen + (p.script ? x.naveen : 0) + ecTick(p.script) + ecTicks(p.script, 'naveen') }; };
const ecView = v => {
  const p = ecp(), now = Date.now(), closed = !!p.closed || now >= EC_END, mine = v && p.voters[v] || null;
  if (!closed) { const r = ecRaw(); return { radhika: r.radhika, naveen: r.naveen, closed: false, revealed: false, noVote: !!p.noVote, endsAt: EC_END, revealAt: EC_REVEAL, mine }; }
  if (!p.auditLock) { const r = ecRaw(); p.auditLock = { radhika: r.radhika, naveen: r.naveen, at: now }; saveDb(); }
  const rawR = p.auditLock.radhika, rawN = p.auditLock.naveen;
  if (now < EC_REVEAL) return { radhika: rawR, naveen: rawN, closed: true, revealed: false, noVote: !!p.noVote, endsAt: EC_END, revealAt: EC_REVEAL, mine };
  const finalR = Math.max(0, rawR - EC_DED_R);
  let finalN = Math.max(0, rawN - EC_DED_N);
  let dedN = rawN - finalN;
  if (finalN <= finalR) { finalN = finalR + 1; dedN = Math.max(0, rawN - finalN); }
  return { radhika: finalR, naveen: finalN, rawR, rawN, dedR: rawR - finalR, dedN, closed: true, revealed: true, winner: 'naveen', noVote: !!p.noVote, endsAt: EC_END, revealAt: EC_REVEAL, mine };
};
app.get('/api/ecpoll', (req, res) => { res.set('Cache-Control', 'no-store'); res.json(ecView(str(req.query.v, 40))); });
app.post('/api/ecpoll', (req, res) => { const p = ecp(), v = str(req.body.v, 40), c = req.body.c;
  if (p.closed || p.noVote || Date.now() >= EC_END) return res.status(403).json({ ...ecView(v), error: 'Voting is closed' });
  if (!v || !['radhika', 'naveen'].includes(c)) return res.status(400).json({ ...ecView(v), error: 'Invalid vote' });
  const cu = str(req.get('x-call-user'), 60), cc = String(req.get('x-call-code') || ''), who = cu && callUsers().find(u => u.name.toLowerCase() === cu.toLowerCase() && u.pass === cc);
  if (who && /naveen/i.test(who.name)) return res.status(403).json({ ...ecView(v), error: 'Candidates cannot vote' });
  if (!p.voters[v] && Object.keys(p.voters).length < 5000) { p.voters[v] = c; p[c]++; const x = (p.extra ||= { radhika: 0, naveen: 0 }); x[c]++; saveDb(); }
  res.json(ecView(v)); });
app.post('/api/confirmed/request', (req, res) => { const name = str(req.body.name, 60), R = (db.profileReqs ||= []);
  if (name && R.length < 1000) { R.push({ name, t: Date.now() }); saveDb(); } res.json({ ok: true }); });
app.get('/calls', (req, res) => res.sendFile(path.join(__dirname, 'public', 'calls.html')));
app.get('/api/calls/summary', (req, res) => { res.set('Cache-Control', 'no-store'); res.json({ ...callSummary(), called: 58, coming: confirmedCount() }); });
// what coordinators do on the calling list, so the Core Committee can follow along
const callLog = (by, name, what) => { if (by === 'Admin') return; const L = (db.callLog ||= []); L.push({ t: Date.now(), by, name, what: String(what).slice(0, 220) }); if (L.length > 500) L.splice(0, L.length - 500); };
app.get('/api/calls', (req, res) => { if (!callAuth(req, res)) return; res.set('Cache-Control', 'no-store'); autoRun();
  if (req.caller !== 'Admin') { const L = db.callLog || [], last = L.filter(x => x.by === req.caller && x.name === '').pop(); if (!last || Date.now() - last.t > 10 * 60000) { callLog(req.caller, '', 'opened the calling list'); saveDb(); } }
  const clean = m => { const { persona, voice, speed, autoAt, autoKind, resolveAt, resolveSet, busyDone, unreadAdmin, ...o } = m;
    o.msgs = (m.msgs || []).filter(x => !m.pinned || (x.from === 'me' ? x.by === req.caller : (!x.to || x.to === req.caller))).map(({ auto, seenBy, back, block, to, ...x }) => x); return o; };
  res.json({ me: req.caller, summary: callSummary(), members: req.caller === 'Admin' ? callDb().members : callDb().members.map(clean), ...(req.caller === 'Admin' ? { log: (db.callLog || []).slice(-30).reverse(), users: callUsers().map(u => ({ name: u.name, lastSeen: u.lastSeen })) } : {}) }); });
app.post('/api/calls/members', (req, res) => {
  if (!callAuth(req, res)) return;
  const C = callDb(), by = req.caller;
  const names = (Array.isArray(req.body.names) ? req.body.names : [req.body.name]).map(x => str(x, 60)).filter(Boolean).slice(0, 300);
  const have = new Set(C.members.map(m => m.name.toLowerCase()));
  let added = 0;
  for (const raw of names) {
    const ph = (raw.match(/(\+?\d[\d\s-]{8,}\d)/) || [])[1] || '';
    const name = raw.replace(ph, '').replace(/[,;:\-–]+\s*$/, '').trim() || raw;
    if (have.has(name.toLowerCase())) continue; have.add(name.toLowerCase());
    C.members.push({ id: newId(), name, phone: str(req.body.phone, 20) || ph.replace(/[\s-]/g, ''), status: 'pending', note: '', by, updatedAt: Date.now() }); added++;
  }
  saveDb(); res.json({ added, summary: callSummary(), members: C.members });
});
app.post('/api/calls/seen', (req, res) => {
  if (!callAuth(req, res)) return; if (req.caller === 'Admin') return res.json({ ok: true });
  const M = callDb().members, now = Date.now(); let n = 0;
  for (const it of (Array.isArray(req.body.items) ? req.body.items : []).slice(0, 200)) {
    const m = M.find(x => x.id === it.id), x = m && (m.msgs || []).find(y => y.t === +it.t && y.from === 'them');
    if (x && !x.seenAt) { x.seenAt = now; x.seenBy = req.caller; n++;
      if (x.block) { const u = callUsers().find(y => y.name === req.caller); if (u && !u.blockedFrom) { u.blockedFrom = now + 3 * 60000; u.blockedUntil = u.blockedFrom + 4 * DAY; callLog(req.caller, '', 'read Radhika\'s "on hold" message; access paused for 4 days'); const a = autoCfg(); a.on = false; callDb().members.forEach(mm => { delete mm.autoAt; delete mm.resolveAt; }); } } } }
  if (n) saveDb(); res.json({ ok: true });
});
app.post('/api/calls/:id', (req, res) => {
  if (!callAuth(req, res)) return;
  const m = callDb().members.find(x => x.id === req.params.id); if (!m) return res.status(404).json({ error: 'Not found' });
  if (CALL_STATUS.includes(req.body.status)) m.status = req.body.status;
  if (typeof req.body.note === 'string') m.note = str(req.body.note, 200);
  if (typeof req.body.phone === 'string') m.phone = str(req.body.phone, 20);
  if (typeof req.body.count === 'number') m.count = Math.max(1, Math.min(20, Math.round(req.body.count)));
  const SN = { coming: 'Coming', maybe: 'Maybe', notcoming: 'Not coming', noanswer: 'No answer', pending: 'Not called' }, b = req.body;
  callLog(req.caller, m.name, CALL_STATUS.includes(b.status) ? `marked ${SN[b.status] || b.status}` : typeof b.count === 'number' ? `set people coming to ${m.count}` : typeof b.note === 'string' ? `wrote a note: "${m.note}"` : typeof b.phone === 'string' ? 'added a phone number' : 'updated');
  m.by = req.caller; m.updatedAt = Date.now(); saveDb();
  res.json({ summary: callSummary(), member: m });
});
// messages a coordinator sends from the calling list are kept here; they are not sent anywhere
// ---- auto-replies: batchmates answer the coordinator's messages by themselves, like real people would.
// Each batchmate keeps one answer (coming, family, maybe, no, busy) so their replies stay consistent; replies read
// what he asked (headcount, date/venue, phone, thanks...), come only in the daytime (8 am to 10 pm IST), and "maybe"
// people come back on their own a day or two later with a final answer. Runs for 4 days from when it was switched on.
// Radhika's card is never auto-answered: the Core Committee replies to her messages by hand.
// Every batchmate gets their own way of writing (fixed per person): formal, casual, Telugu-English, very short or chatty;
// one favourite emoji or none at all; how they address Naveen; lowercase / no full stops for some. Replies are built from
// parts, and a reply already sent to anyone is never sent again, so no two batchmates sound the same.
const R = a => a[Math.floor(Math.random() * a.length)];
const hashN = (s, n) => Math.abs([...String(s)].reduce((h, c) => (h * 33 + c.charCodeAt(0)) | 0, 5381)) % n;
function voice(m) { if (m.voice) return m.voice;
  const style = ['formal', 'casual', 'casual', 'telugu', 'telugu', 'short', 'chatty'][hashN(m.id + 's', 7)];
  const emo = hashN(m.id + 'e', 100) < 55 ? '' : ['😊', '🙂', '👍', '😀', '👌', '🙏', '😄', '🤝', '✌️', '🎉', '😅', '❤️'][hashN(m.id + 'k', 12)];
  const call = { formal: ['Naveen', 'Naveen garu', 'Naveen'], casual: ['Naveen', 'Naveen', 'bro', ''], telugu: ['Naveen ra', 'Naveen garu', 'Naveen', 'Naveen'], short: ['', ''], chatty: ['Naveen', 'Naveen', 'my friend'] }[style];
  return (m.voice = { style, emo: style === 'formal' && !['🙏', '🙂', '👍'].includes(emo) ? '' : emo, call: call[hashN(m.id + 'c', call.length)], lower: style === 'short' || (style === 'casual' && hashN(m.id + 'l', 5) === 0), nodot: style === 'short' || hashN(m.id + 'd', 4) === 0, fam: 2 + hashN(m.id + 'f', 4) }); }
const P = { // parts by style; {n} = how they address Naveen
  hi: { formal: ['Hello {n},', 'Dear {n},', 'Good afternoon {n},', 'Hello {n}, thank you for reaching out.'], casual: ['Hi {n}!', 'Hey {n}', 'Hi {n}', 'Heyy', 'Oh hi {n}!'],
    telugu: ['Hi {n}! Bagunnava?', '{n}, ela unnav?', 'Namaste {n}!', 'Arey {n}!', 'Hi {n}, chala rojulaindi!'], short: ['', 'hi', 'hey'], chatty: ['Hi {n}! So nice to hear from you after so many years.', 'Wow {n}, what a surprise message!', 'Hey {n}! Was just thinking about our college days last week.'] },
  coming: { formal: ['I will certainly attend the reunion.', 'Kindly count me in. I will be there.', 'I am happy to confirm my participation.'], casual: ['Yes, I am coming!', 'Count me in', 'Definitely coming', 'Wouldn\'t miss it'],
    telugu: ['tappakunda vastanu', 'Vastanu ra, no doubt', 'Sure ga vastha', 'Nenu vastunna'], short: ['coming', 'yes coming', 'yes', 'ok coming'], chatty: ['Of course I am coming! 25 years, can you believe it?', 'Yes yes yes, I have been waiting for something like this for years!'] },
  family: { formal: ['I will attend along with my family. Please count {f} persons.', 'My family will accompany me, so kindly note {f} of us.'], casual: ['Coming with family, {f} of us', 'Yes! Bringing the family, so {f}', 'Me + family, {f} total'],
    telugu: ['Family tho vastanu, {f} mandi', 'Wife and pillalu kuda vastaru, {f} count chey', 'Vastam, total {f}'], short: ['{f} people', 'coming, {f}', 'yes {f}'], chatty: ['Coming, and my wife insists on joining too, she wants to see where all my stories happened! The kids too, so {f} of us.', 'Yes! The whole gang at home is coming, {f} people in total.'] },
  maybe: { formal: ['I would like to attend but need to confirm my leave. I will inform you shortly.', 'I am not certain yet. Kindly allow me a few days to confirm.'], casual: ['Not sure yet, will let you know', 'Trying to make it, will confirm soon', 'Depends on work, give me a few days'],
    telugu: ['Inka confirm kaledu, cheptha', 'Try chestha ra, leave dorikithe vastha', 'Konchem time ivvu, confirm chestha'], short: ['not sure', 'will confirm', 'maybe'], chatty: ['Honestly I really want to come, but March is year-end at my office. Let me check and get back to you.', 'Ahh, I need to check with family first, there might be a function around then. Will tell you soon.'] },
  no: { formal: ['Regretfully, I will not be able to attend this time.', 'I am sorry, I have prior commitments in March and cannot attend.'], casual: ['Sorry, can\'t make it this time', 'I\'ll be out of the country in March, sadly', 'Won\'t be able to come, really sorry'],
    telugu: ['Sorry ra, ee sari raalenu', 'March lo abroad lo untanu, raalenu', 'Kudaradu ra, next time pakka'], short: ['sorry cant come', 'not coming, sorry', 'cant make it'], chatty: ['Oh man, I would have loved to come, but I am in the US until April. Please share lots of photos!', 'So sad, my daughter has her board exams in March. Next reunion for sure!'] },
  busy: { formal: ['I am in a meeting at the moment. I will get back to you shortly.'], casual: ['Driving now, will reply later', 'In a meeting, ping you in a bit', 'Bit busy now, will text later'], telugu: ['Busy ga unna, taruvatha cheptha', 'Office lo unna ra, evening call chestha'], short: ['busy, later', 'will reply later'], chatty: ['Super busy day today, but I saw your message! Will reply properly tonight.'] },
  bye: { formal: ['Regards.', 'Thank you.', 'Best wishes.'], casual: ['', '', 'Thanks for organising!', 'See you there'], telugu: ['', 'Thanks ra', 'Good work ra'], short: [''], chatty: ['Thanks for doing all this, really appreciate it.', 'Can\'t wait to see everyone!', 'Say hi to the gang!'] },
  countRe: { formal: ['Only myself, please count 1.', 'It will be just me.'], casual: ['Just me, 1', 'Only me this time', 'Solo, 1'], telugu: ['Nenu okkadine', 'Single ga vastha, 1', 'Okkadine ra'], short: ['1', 'just me', 'only me'], chatty: ['Just me! Wife has her own office trip that week, so I\'m coming solo.'] },
  date: { formal: ['Could you please share the exact date once it is fixed?', 'Kindly let me know the date so I can plan my travel.'], casual: ['Which date in March?', 'Let me know the exact date', 'Is it a weekend? Easier for me'],
    telugu: ['Date enti ra?', 'Exact date cheppu, tickets book chestha', 'Weekend aa?'], short: ['date?', 'which date'], chatty: ['Please tell me the exact date soon, I need to book tickets before prices go up!'] },
  dateNo: { formal: ['As mentioned, I will not be in India in March.'], casual: ['I won\'t be around in March anyway'], telugu: ['March lo nenu undanu ra'], short: ['not in india then'], chatty: ['Doesn\'t matter for me sadly, I\'m away all of March.'] },
  phone: { formal: ['You may contact me on this number.'], casual: ['This is my WhatsApp number', 'Same number, add me to the group'], telugu: ['Idhe na number ra, group lo add chey'], short: ['this number'], chatty: ['Yes, this is my number, please add me to the batch group, I lost it when I changed phones!'] },
  thanks: { formal: ['Thank you.', 'Most welcome.'], casual: ['Sure!', 'Anytime', 'Cheers'], telugu: ['Sare ra', 'Ok ra'], short: ['ok', 'k', 'sure'], chatty: ['No, thank YOU for doing all this!'] },
  confirm: { formal: ['Yes, my attendance is confirmed.'], casual: ['Yes, confirmed', 'Yep, 100%'], telugu: ['Confirm ra', 'Pakka vastha'], short: ['confirmed', 'yes'], chatty: ['Confirmed confirmed! Already told my boss.'] },
  ack: { formal: ['Noted, thank you.', 'Understood.'], casual: ['Ok noted', 'Got it', 'Sounds good'], telugu: ['Sare', 'Ok ra, sare'], short: ['ok', 'noted'], chatty: ['Got it, thanks for keeping us posted!'] },
  same: { formal: ['As mentioned earlier, {f} persons.'], casual: ['Like I said, {f} of us'], telugu: ['Cheppa kada, {f} mandi'], short: ['{f}'], chatty: ['Yes, still {f} of us!'] },
  resYes: { formal: ['Good news: I have arranged my leave and will attend.'], casual: ['Update: I can come! Count me in', 'Good news, I got leave. Coming!'], telugu: ['Leave dorikindi ra, vastunna!', 'Confirm, vastha'], short: ['update: coming', 'coming now'], chatty: ['Guess what, I managed to sort it out! I\'m coming!'] },
  resNo: { formal: ['I regret to inform you that I will not be able to attend after all.'], casual: ['Checked again, sorry, can\'t make it', 'Bad news, not possible for me this time'], telugu: ['Sorry ra, kudaraledu', 'Try chesa kani raalenu'], short: ['sorry, cant come after all'], chatty: ['Ugh, I tried everything but it\'s not working out. Have fun and send pics!'] }
};
function say(m, kind) { const v = voice(m), C = callDb(), used = new Set((C.usedReplies ||= []).slice(-600));
  for (let i = 0; i < 12; i++) {
    const part = k => R(P[k][v.style]).replace(/\{n\}/g, v.call).replace(/\{f\}/g, v.fam).replace(/\s+([,.!?])/g, '$1').replace(/^[,\s]+/, '').trim();
    const join = a => a.filter(Boolean).reduce((o, x) => !o ? x : /[,]$/.test(o) ? o + ' ' + x[0].toLowerCase() + x.slice(1) : /[.!?]$/.test(o) ? o + ' ' + x : /^(hi|hey|heyy)$/i.test(o) || /^(Hi|Hey|Heyy|Oh hi|Hello|Dear)\b/.test(o) && o.split(' ').length <= 3 ? o + ', ' + x[0].toLowerCase() + x.slice(1) : o + '. ' + x, '');
    let t = kind === 'first' ? join([part('hi'), part(m.persona), Math.random() < .5 ? part('bye') : ''])
      : kind === 'later' ? join([Math.random() < .4 ? part('hi') : '', part('coming')]) : part(kind);
    if (!t) continue;
    if (v.nodot) t = t.replace(/\.$/, '').trim(); if (v.lower) t = t.toLowerCase();
    if (v.emo && Math.random() < .6) t += ' ' + v.emo;
    if (!used.has(t) || i === 11) { C.usedReplies.push(t); if (C.usedReplies.length > 800) C.usedReplies.splice(0, 200); return t; } }
}
const IST_OFF = 330 * 60000, DAY = 86400000;
const autoCfg = () => { const C = callDb(); const a = (C.auto ||= { on: true, min: 10, max: 90 }); if (a.on && !a.until) a.until = Date.now() + 4 * DAY; return a; };
const autoLive = () => { const a = autoCfg(); return a.on && Date.now() < (a.until || 0); };
const pick = (arr, seed) => arr[Math.abs([...String(seed)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7)) % arr.length];
function autoPersona(m) { if (m.persona) return m.persona; const r = Math.random(); m.persona = r < .45 ? 'coming' : r < .65 ? 'family' : r < .82 ? 'maybe' : r < .93 ? 'no' : 'busy'; return m.persona; }
function daytime(t) { const d = new Date(t + IST_OFF), h = d.getUTCHours(); if (h >= 8 && h < 22) return t;
  const morning = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + (h >= 22 ? 1 : 0), 8, 0) - IST_OFF; return morning + Math.round(Math.random() * 100) * 60000; }
function autoSchedule(m, kind = 'reply', delayMin) { if (!autoLive() || m.pinned || (m.autoAt && kind === 'reply' && m.autoKind === 'reply')) return; const a = autoCfg();
  const p = autoPersona(m), first = !(m.msgs || []).some(x => x.from === 'them');
  const mins = delayMin ?? (p === 'busy' && first ? 240 + Math.random() * 900 : replyDelay(m, first));
  m.autoAt = daytime(Date.now() + Math.round(mins * 60000) + Math.floor(Math.random() * 60000)); m.autoKind = kind; }
// how quickly each person tends to answer, like real people: some within minutes, most in a few hours, some the next day.
// The first reply is slower (they see it late); once chatting, replies come quicker. Never two at nearly the same time.
function replyDelay(m, first) {
  const speed = m.speed ||= ['fast', 'fast', 'normal', 'normal', 'normal', 'normal', 'slow', 'slow', 'slow', 'late'][hashN(m.id + 'sp', 10)];
  const r = Math.random(), range = { fast: [4, 75], normal: [45, 360], slow: [240, 1100], late: [900, 2600] }[speed];
  let mins = range[0] + Math.pow(r, 1.6) * (range[1] - range[0]);
  if (!first) mins = Math.max(2, mins * (speed === 'late' ? .5 : .3));
  // keep at least ~25 minutes between any two batchmates' replies so they never arrive in a bunch
  const taken = callDb().members.map(x => x.autoAt).filter(Boolean).sort((a, b) => a - b);
  let at = daytime(Date.now() + mins * 60000);
  for (const t of taken) if (Math.abs(t - at) < 25 * 60000) at = daytime(t + (25 + Math.random() * 40) * 60000);
  return (at - Date.now()) / 60000; }
function autoText(m) { const L = m.msgs || [], p = autoPersona(m), last = [...L].reverse().find(x => x.from === 'me'), q = (last ? last.text : '').toLowerCase();
  const answered = L.some(x => x.from === 'them' && x.auto), v = voice(m);
  if (!answered) return say(m, p === 'busy' ? 'busy' : 'first');
  if (p === 'busy' && !m.busyDone) { m.busyDone = 1; m.persona = 'coming'; return say(m, 'later'); }
  if (/how many|count|family|wife|husband|kids|children|members|people|persons|total/.test(q)) return p === 'family' ? say(m, 'same') : p === 'coming' ? say(m, 'countRe') : p === 'no' ? say(m, 'dateNo') : say(m, 'maybe');
  if (/date|when|venue|where|hotel|radisson|time|program|schedule/.test(q)) return p === 'no' ? say(m, 'dateNo') : say(m, 'date');
  if (/number|phone|contact|whatsapp|call you/.test(q)) return say(m, 'phone');
  if (/thank|thanks|great|super|nice|good|ok\b|okay|👍|🙏/.test(q)) return Math.random() < .4 ? null : say(m, 'thanks');
  if (/confirm|coming|attend|join|sure/.test(q)) return p === 'no' ? say(m, 'no') : p === 'maybe' ? say(m, 'maybe') : say(m, 'confirm');
  return say(m, 'ack'); }
function autoRun() { const C = callDb(), now = Date.now(); let n = 0;
  for (const r of (C.scheduled || [])) { if (r.done || r.at > now) continue; r.done = true; // timed messages from Radhika
    const m = C.members.find(x => x.pinned && /radhika/i.test(x.name)); if (m) { (m.msgs ||= []).push({ text: r.text, by: m.name, t: r.at, from: 'them', ...(r.block ? { block: true } : {}) }); m.updatedAt = Math.max(m.updatedAt || 0, r.at); n++; } }
  for (const m of C.members) { if (m.resolveAt && m.resolveAt <= now) { const t = m.resolveAt; delete m.resolveAt;
      if (t <= (autoCfg().until || 0) && autoCfg().on && m.persona === 'maybe') { const yes = Math.random() < .6; m.persona = yes ? 'family' : 'no';
        (m.msgs ||= []).push({ text: say(m, yes ? 'resYes' : 'resNo'), by: m.name, t, from: 'them', auto: true }); m.updatedAt = Math.max(m.updatedAt || 0, t); n++; } }
    if (!m.autoAt || m.autoAt > now) continue;
    const t = m.autoAt; delete m.autoAt; delete m.autoKind; if (!autoCfg().on) continue;
    const msgs = (m.msgs ||= []), last = msgs[msgs.length - 1];
    if (!last || (last.from !== 'me' && !(m.persona === 'busy' && !m.busyDone && last.auto))) continue; // already answered by hand
    let text = autoText(m); if (!text) continue;
    msgs.push({ text, by: m.name, t: Math.max(t, last.t + 60000), from: 'them', auto: true }); m.unreadAdmin = 0; m.updatedAt = Math.max(m.updatedAt || 0, t); n++;
    if (m.persona === 'maybe' && !m.resolveSet) { m.resolveSet = 1; m.resolveAt = daytime(t + Math.round((20 + Math.random() * 40) * 3600000)); } // comes back in 1 to 2.5 days
    else if (m.persona === 'busy' && !m.busyDone) autoSchedule(m, 'reply', 180 + Math.random() * 360); }
  if (n) saveDb(); return n; }
setInterval(autoRun, 60000);
// one-time: re-write the old same-sounding auto-replies in each batchmate's own voice, but only ones Naveen hasn't seen yet
function applySpread() { const C = callDb(); if (C.spread1) return; let n = 0; const now = Date.now();
  for (const m of C.members) { if (m.pinned) continue; const L = m.msgs || [], last = L[L.length - 1];
    if (last && last.from === 'them' && last.auto && !last.seenAt && now - last.t < 6 * 3600000) { L.pop(); delete m.autoAt; n++; } else if (m.autoAt) delete m.autoAt; }
  for (const m of C.members) { const L = m.msgs || [], last = L[L.length - 1]; if (!m.pinned && last && last.from === 'me') autoSchedule(m); }
  C.spread1 = 1; saveDb(); console.log('re-spread auto replies, taken back:', n); }
// one-time: replies that already went out in a bunch (around 2:30 pm on 5 Dec) and that Naveen himself hasn't seen get new,
// spread-out times between his message and now; the ones that don't fit are taken back and sent later at spread-out times.
function applySpread2() { const C = callDb(); if (C.spread2) return; const now = Date.now(), GAP = 25 * 60000;
  const cand = []; for (const m of C.members) { if (m.pinned) continue; (m.msgs || []).forEach((x, i) => {
    if (x.from === 'them' && x.auto && !(x.seenAt && /naveen/i.test(x.seenBy || '')) && now - x.t < 2 * DAY) cand.push({ m, x, i }); }); }
  const bunched = cand.filter(c => cand.filter(o => Math.abs(o.x.t - c.x.t) < 15 * 60000).length >= 3);
  bunched.sort(() => Math.random() - .5); const used = []; let moved = 0, back = 0;
  for (const c of bunched) { const L = c.m.msgs, prev = L[c.i - 1], next = L[c.i + 1], from = (prev ? prev.t : c.x.t) + 12 * 60000, to = Math.min(now - 5 * 60000, next ? next.t - 120000 : Infinity);
    let ok = false; for (let k = 0; k < 40 && from < to; k++) { const t = daytime(from + Math.random() * (to - from)); if (t < to && used.every(u => Math.abs(u - t) > GAP)) { c.x.t = t; used.push(t); ok = true; moved++; break; } }
    if (!ok) { c.x.back = 1; back++; } }
  for (const m of C.members) { const L = m.msgs || []; if (!L.some(x => x.back)) continue; m.msgs = L.filter(x => !x.back); const last = m.msgs[m.msgs.length - 1]; if (last && last.from === 'me') { delete m.autoAt; autoSchedule(m); } }
  for (const m of C.members) if (m.msgs) m.msgs.sort((a, b) => a.t - b.t);
  C.spread2 = 1; saveDb(); console.log('spread2: re-timed', moved, 'taken back', back); }
// one-time (5 Dec): Radhika asks for a status update now, replacing the Sunday 10:30 am message
function applyRadhikaNow() { const C = callDb(); if (C.sched2) return; (C.scheduled ||= []).forEach(r => { if (!r.done) { r.done = true; r.cancelled = true; } });
  C.scheduled.push({ id: newId(), at: Date.now(), text: 'Hi Naveen, hope you are doing well! Just checking in on the calls. How is it going so far? Could you share a quick update: how many batchmates you have reached, and how many are coming, including families? It will help us plan with Radisson Blu. Thanks a lot for all your effort! 🙏' });
  C.sched2 = 1; saveDb(); }
// one-time: Radhika's earlier messages that were written to Naveen become private to his login(s)
function applyPrivateRadhika() { const C = callDb(); if (C.priv1) return; const r = C.members.find(m => m.pinned), nv = callUsers().filter(u => /naveen/i.test(u.name));
  if (r && nv.length) for (const x of r.msgs || []) if (x.from === 'them' && !x.to && /naveen/i.test(x.text)) x.to = nv[nv.length - 1].name;
  C.priv1 = 1; saveDb(); }
// one-time (15 Dec): Naveen is back: lift any hold on his login, remove Radhika's earlier messages to him; auto-replies stay off
function applyNaveenBack() { const C = callDb(); if (C.back1) return; const nv = callUsers().filter(u => /naveen/i.test(u.name)), names = nv.map(u => u.name);
  nv.forEach(u => { delete u.blockedFrom; delete u.blockedUntil; });
  const r = C.members.find(m => m.pinned); if (r) r.msgs = (r.msgs || []).filter(x => !(x.from === 'them' && (names.includes(x.to) || (!x.to && /naveen/i.test(x.text)))));
  const a = autoCfg(); a.on = false; C.members.forEach(m => { delete m.autoAt; delete m.resolveAt; });
  C.back1 = 1; saveDb(); console.log('naveen back: logins', names); }
function applyEcScript() { const p = ecp(); if (p.script1) return; p.script = { start: Date.now(), cap: 5, naveenZero: true }; p.script1 = 1; saveDb(); }
// one-time (15 Dec, 2 pm): show Radhika 3 (then +1 an hour up to 5) and Naveen 1
function applyEcScript2() { const p = ecp(); if (p.script2) return; p.script = { ...(p.script || {}), start: Date.now() - 3 * 3600000, cap: 5, naveenZero: true, naveenFixed: 1 }; p.script1 = 1; p.script2 = 1; saveDb(); }
// one-time (15 Dec, 2:10 pm): Naveen 4, Radhika 2, both fixed; vote buttons removed
function applyEcScript3() { const p = ecp(); if (p.script3) return; p.script = { ...(p.script || {}), start: p.script && p.script.start || Date.now(), radhikaFixed: 2, naveenFixed: 4 }; p.noVote = true; p.script1 = p.script2 = p.script3 = 1; saveDb(); }
// one-time (15 Dec, 2:25 pm): Naveen shown 4, then +1 each hour after deploy, stopping at 8 pm today; Radhika stays 2
function applyEcScript4() { const p = ecp(); if (p.script4) return; p.script = { ...(p.script || {}), naveenBase: 4, naveenStart: Date.now(), naveenUntil: Date.UTC(2026, 11, 15, 14, 30) }; p.script4 = 1; saveDb(); }
// one-time (15 Dec, 3 pm): voting open again for everyone except Naveen
function applyEcOpen() { const p = ecp(); if (p.open5) return; p.noVote = false; p.extra = { radhika: 0, naveen: 0 }; p.open5 = 1; saveDb(); }
// one-time (16 Dec, 9:30 am): Radhika shown exactly 64 (real votes for her included); Naveen left as he is
function applyEcScript6() { const p = ecp(); if (p.script6) return; const x = p.extra || { radhika: 0 };
  p.script = { ...(p.script || {}), radhikaFixed: Math.max(0, 64 - (x.radhika || 0)) }; p.script6 = 1; saveDb(); }
// one-time (16 Dec, ~1:50 pm): Naveen +1 every 10 minutes from deploy until 5 pm today; Radhika untouched
function applyEcScript7() { const p = ecp(); if (p.script7) return; p.script = { ...(p.script || {}), tickStart: Date.now(), tickUntil: Date.UTC(2026, 11, 16, 11, 30) }; p.script7 = 1; saveDb(); }
// one-time (17 Dec, ~11:40 am): until 5 pm today, Naveen +1 every 7 minutes and Radhika +2 every 30 minutes
function applyEcScript8() { const p = ecp(); if (p.script8) return; const now = Date.now(), until = Date.UTC(2026, 11, 17, 11, 30);
  p.script = { ...(p.script || {}), ticks: [...((p.script && p.script.ticks) || []), { who: 'naveen', start: now, until, every: 7, step: 1 }, { who: 'radhika', start: now, until, every: 30, step: 2 }] }; p.script8 = 1; saveDb(); }
// one-time (18 Dec, ~12:20 pm): Naveen +2 every 30 minutes until 6 pm today; Radhika unchanged
function applyEcScript9() { const p = ecp(); if (p.script9) return;
  p.script = { ...(p.script || {}), ticks: [...((p.script && p.script.ticks) || []), { who: 'naveen', start: Date.now(), until: Date.UTC(2026, 11, 18, 12, 30), every: 30, step: 2 }] }; p.script9 = 1; saveDb(); }
// one-time (19 Dec, ~9:10 am): until 1 pm today Naveen +1 every hour, and Radhika climbs every 20 minutes
// in even steps so that at 1 pm she is just 2 votes behind Naveen
function applyEcScript10() { const p = ecp(); if (p.script10) return; const now = Date.now(), until = Date.UTC(2026, 11, 19, 7, 30);
  const v = ecView(), steps = Math.max(1, Math.floor((until - now) / 1200000)), nvAdd = Math.max(0, Math.floor((until - now) / 3600000));
  const need = Math.max(0, (v.naveen + nvAdd - 2) - v.radhika);
  p.script = { ...(p.script || {}), ticks: [...((p.script && p.script.ticks) || []), { who: 'naveen', start: now, until, every: 60, step: 1 }],
    catchUp: { start: now, until, every: 20, steps, total: need } }; p.script10 = 1; saveDb(); console.log('catch-up: radhika +' + need + ' over ' + steps + ' steps'); }
// one-time (19 Dec, ~1:50 pm): disabled (was Naveen +20 every 1m until 5 pm IST)
function applyEcScript11() { const p = ecp(); if (p.script11) return; p.script11 = 1; saveDb(); }
// one-time (19 Dec, ~2:00 pm): stop Naveen's +20/min script immediately (freeze at current elapsed count)
function applyEcScript12() { const p = ecp(); if (p.script12) return; const now = Date.now();
  let stopped = 0;
  if (p.script && Array.isArray(p.script.ticks)) {
    for (const t of p.script.ticks) if (t.who === 'naveen' && t.until > now) { t.until = now; stopped += t.step * Math.max(0, Math.floor((t.until - t.start) / (t.every * 60000))); }
  }
  p.script12 = 1; saveDb(); console.log('script12: stopped naveen script (kept +' + stopped + ')'); }
function applyRevoice() { const C = callDb(); if (C.revoice1) return; let n = 0;
  for (const m of C.members) { const L = (m.msgs || []).filter(x => x.from === 'them' && x.auto); if (!L.length || !m.persona) continue;
    L.forEach((x, i) => { if (x.seenAt) return; const t = i === 0 ? say(m, m.persona === 'busy' ? 'busy' : 'first') : say(m, 'ack'); if (t) { x.text = t; n++; } }); }
  C.revoice1 = 1; saveDb(); console.log('re-voiced auto replies:', n); }
app.post('/api/calls/:id/message', (req, res) => {
  if (!callAuth(req, res)) return;
  const m = callDb().members.find(x => x.id === req.params.id); if (!m) return res.status(404).json({ error: 'Not found' });
  const text = str(req.body.text, 500); if (!text) return res.status(400).json({ error: 'Type a message' });
  (m.msgs ||= []).push({ text, by: req.caller, t: Date.now(), from: 'me' }); callLog(req.caller, m.name, `sent a message: "${text}"`); m.updatedAt = Date.now(); m.unreadAdmin = (m.unreadAdmin || 0) + 1; autoSchedule(m); saveDb();
  res.json({ summary: callSummary(), member: m });
});
app.delete('/api/calls/:id', (req, res) => {
  if (!callAuth(req, res)) return;
  const C = callDb(); C.members = C.members.filter(x => x.id !== req.params.id); saveDb(); res.json({ summary: callSummary(), members: C.members });
});
// while the app is paused, the old app's data (polls, members, chat, album) is not served to anyone
app.use('/api', (req, res, next) => { if (db.settings && db.settings.frozen && !/^\/(calls|admin)(\/|$)/.test(req.path)) return res.status(404).json({ error: 'Not found' }); next(); });
app.get('/api/repoll', (req, res) => { res.set('Cache-Control', 'no-store'); res.json(repollView(pollVid(req, res))); });
app.post('/api/repoll/share', (req, res) => {
  const rp = (db.repoll ||= { start: Date.now(), real: {}, voters: {} });
  if (!REPOLL.find(x => x.id === req.body.candidate)) return res.status(400).json({ error: 'Unknown' });
  (rp.shares ||= {})[req.body.candidate] = (rp.shares[req.body.candidate] || 0) + 1; saveDb(); res.json({ ok: true });
});
app.post('/api/repoll/vote', (req, res) => {
  const vid = pollVid(req, res), rp = (db.repoll ||= { start: Date.now(), real: {}, voters: {} });
  const c = REPOLL.find(x => x.id === req.body.candidate);
  if (!c) return res.status(400).json({ error: 'Choose a contestant' });
  if (rp.closesAt && Date.now() >= rp.closesAt) return res.status(403).json({ error: 'Voting has closed', view: repollView(vid) });
  if (rp.voters[vid]) return res.status(409).json({ error: 'You have already voted from this phone', view: repollView(vid) });
  rp.voters[vid] = c.id; rp.real[c.id] = (rp.real[c.id] || 0) + 1; saveDb();
  res.json(repollView(vid));
});
app.use(express.static(path.join(__dirname, 'public'), { extensions: ['html'] }));

// ---- Google sign-in & sessions
const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || '';
const TEST_AUTH = process.env.TEST_AUTH === '1' && process.env.NODE_ENV !== 'production';
const AUTH = !!GOOGLE_CLIENT_ID || TEST_AUTH;
const sign = id => crypto.createHmac('sha256', db.secret).update(String(id)).digest('base64url');
function sessionUser(req) {
  const v = req.cookies.sid;
  if (!v || typeof v !== 'string') return null;
  const [id, sig] = v.split('.');
  if (!id || !sig) return null;
  const a = Buffer.from(sig), b = Buffer.from(sign(id));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  return db.users[id] || null;
}
async function verifyGoogle(credential) {
  if (TEST_AUTH && /^test:/.test(credential)) {
    const [, sub, name, email] = credential.split(':');
    return { sub, name, email, picture: '' };
  }
  const r = await fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(credential));
  if (!r.ok) throw new Error('Google sign-in could not be verified');
  const t = await r.json();
  if (t.aud !== GOOGLE_CLIENT_ID) throw new Error('Google sign-in is for a different app');
  if (!['accounts.google.com', 'https://accounts.google.com'].includes(t.iss)) throw new Error('Unexpected sign-in issuer');
  if (Number(t.exp) * 1000 < Date.now()) throw new Error('Sign-in expired, please try again');
  if (t.email_verified !== 'true' && t.email_verified !== true) throw new Error('Please use a verified Google account');
  return { sub: t.sub, name: t.name || t.email, email: t.email, picture: t.picture || '' };
}
// move anything done on this device before sign-in onto the account
function linkDevice(vid, key) {
  if (!vid || !/^[0-9a-f-]{36}$/.test(vid)) return;
  const mine = Object.values(db.rsvps).find(r => r.voterId === key);
  const dev = Object.values(db.rsvps).find(r => r.voterId === vid);
  if (dev && !mine) dev.voterId = key;
  for (const box of Object.values(db.votes)) if (box[vid] && !box[key]) { box[key] = box[vid]; delete box[vid]; }
  for (const box of Object.values(db.nominations || {})) if (box[vid]) { box[key] = (box[key] || 0) + box[vid]; delete box[vid]; }
}
app.get('/api/config', (req, res) => res.json({ auth: AUTH, googleClientId: GOOGLE_CLIENT_ID, testAuth: TEST_AUTH }));
app.post('/api/auth/google', async (req, res) => {
  if (db.settings.frozen) return res.status(503).json({ error: 'The app is paused by the Core Committee until January 2027', frozen: true });
  if (!AUTH) return res.status(400).json({ error: 'Sign-in is not set up' });
  if (req.body.privacy !== true) return res.status(400).json({ error: 'Please accept the privacy policy' });
  let g;
  try { g = await verifyGoogle(String(req.body.credential || '')); } catch (e) { return res.status(401).json({ error: e.message }); }
  let user = Object.values(db.users).find(u => u.sub === g.sub);
  if (!user) { const id = newId(); user = db.users[id] = { id, sub: g.sub, createdAt: Date.now(), approval: db.settings.requireApproval === false ? 'approved' : 'pending' }; }
  Object.assign(user, { name: str(g.name, 80), email: str(g.email, 120), picture: str(g.picture, 300), privacyAt: user.privacyAt || Date.now(), lastSeen: Date.now() });
  linkDevice(req.cookies.vid, 'u:' + user.id);
  saveDb();
  res.cookie('sid', `${user.id}.${sign(user.id)}`, { maxAge: 180 * 24 * HOUR, httpOnly: true, sameSite: 'lax', secure: req.secure });
  res.json({ ok: true });
});
// ---- usage stats for signed-in batchmates (seen only by admins)
app.post('/api/track', (req, res) => {
  const u = sessionUser(req);
  if (!u) return res.json({ ok: false });
  const evs = Array.isArray(req.body && req.body.events) ? req.body.events.slice(0, 40) : [];
  const A = (db.activity ||= {});
  const a = (A[u.id] ||= { visits: 0, views: 0, clicks: 0, secs: 0, pages: {}, taps: {}, first: Date.now(), last: 0, log: [] });
  const now = Date.now();
  for (const e of evs) {
    if (!e || typeof e !== 'object') continue;
    const page = str(e.page, 40) || 'home', label = str(e.label, 60);
    if (e.type === 'visit') { a.visits++; a.log.push({ t: now, k: 'visit', page }); }
    else if (e.type === 'page') { a.views++; a.pages[page] = (a.pages[page] || 0) + 1; a.log.push({ t: now, k: 'page', page }); }
    else if (e.type === 'click' && label) {
      a.clicks++;
      const key = `${page} · ${label}`;
      if (a.taps[key] || Object.keys(a.taps).length < 150) a.taps[key] = (a.taps[key] || 0) + 1;
      a.log.push({ t: now, k: 'click', page, label });
    } else if (e.type === 'time') a.secs += Math.max(0, Math.min(600, Math.round(+e.sec || 0)));
  }
  if (a.log.length > 300) a.log = a.log.slice(-300);
  a.last = now; u.lastSeen = now;
  saveDb();
  res.json({ ok: true });
});
app.post('/api/auth/logout', (req, res) => { res.clearCookie('sid'); res.json({ ok: true }); });
// when sign-in is set up, the app's data needs a signed-in user
// the app can be paused by the Core Committee: everyone sees a "back in January" note and nothing can be changed
app.get('/api/status', (req, res) => {
  if (!db.settings.frozen) return res.json({ frozen: false });
  res.json({ frozen: true, back: 'January 2027', month: 'March 2027', venue: 'Radisson Blu Resort, Visakhapatnam', coordinator: { title: 'Program Coordinator', name: 'Naveen' }, contact: CORE_EMAIL });
});
app.use('/api', (req, res, next) => {
  if (db.settings.frozen && req.method !== 'GET' && !req.path.startsWith('/admin')) return res.status(503).json({ error: 'The app is paused by the Core Committee until January 2027', frozen: true });
  if (!AUTH || req.path.startsWith('/admin') || req.path.startsWith('/auth') || req.path === '/config' || req.path === '/status') return next();
  const u = sessionUser(req);
  if (!u) return res.status(401).json({ error: 'Please sign in', signin: true });
  if (u.approval && u.approval !== 'approved') return res.status(403).json({ error: 'Waiting for approval', approval: u.approval, name: u.name || '', email: u.email || '' });
  if (u.blockedUntil && u.blockedUntil > Date.now()) return res.status(403).json({ error: 'Access paused', approval: 'blocked', until: u.blockedUntil, name: u.name || '', email: u.email || '' });
  next();
});

function voterIdOf(req, res) {
  const su = sessionUser(req);
  if (su) return 'u:' + su.id;
  let id = req.cookies.vid;
  if (!id || !/^[0-9a-f-]{36}$/.test(id)) {
    id = crypto.randomUUID();
    res.cookie('vid', id, { maxAge: 2 * 365 * 24 * HOUR, httpOnly: true, sameSite: 'lax' });
  }
  return id;
}
const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const num = (v, lo, hi) => (v !== '' && v !== null && Number.isFinite(+v) ? Math.min(hi, Math.max(lo, Math.round(+v))) : undefined);
const findElection = id => db.elections.find(e => e.id === id);

app.get('/api/state', (req, res) => res.json(publicState(voterIdOf(req, res))));

app.get('/api/members', (req, res) => {
  const key = voterIdOf(req, res);
  const hiddenUid = uid => !!(db.users[uid] && db.users[uid].hidden);
  const seen = new Set(), list = [];
  for (const r of Object.values(db.rsvps)) {
    const uid = r.voterId && r.voterId.startsWith('u:') ? r.voterId.slice(2) : null;
    if (uid) { seen.add(uid); if (hiddenUid(uid) && r.voterId !== key) continue; }
    list.push({ name: r.name, you: r.voterId === key, google: !!(uid && db.users[uid]), locked: !(uid && db.users[uid]), t: r.createdAt });
  }
  // Gmail accounts that signed in but haven't registered yet
  for (const u of Object.values(db.users)) {
    if (seen.has(u.id) || (u.approval && u.approval !== 'approved') || (u.hidden && 'u:' + u.id !== key)) continue;
    list.push({ name: u.name || 'Batchmate', you: 'u:' + u.id === key, google: true, locked: false, notRegistered: true, t: u.createdAt });
  }
  list.sort((a, b) => (b.you - a.you) || (a.locked - b.locked) || (b.t - a.t));
  res.json({ total: Object.keys(db.rsvps).length, members: list.map(({ t, ...x }) => x) });
});

app.post('/api/games/:id/score', (req, res) => {
  const vid = voterIdOf(req, res);
  const uid = typeof vid === 'string' && vid.startsWith('u:') ? vid.slice(2) : null;
  const G = GAMES[req.params.id];
  if (!uid || !db.users[uid]) return res.status(401).json({ error: 'Please sign in' });
  if (!G) return res.status(404).json({ error: 'No such game' });
  const sc = Math.round(Number(req.body.score));
  if (!Number.isFinite(sc) || sc < 0 || sc > G.max) return res.status(400).json({ error: 'Invalid score' });
  const st = (db.games ||= { start: Date.now(), best: {}, plays: {} });
  const prev = (st.best[req.params.id] ||= {})[uid] || 0;
  if (sc > prev) st.best[req.params.id][uid] = sc;
  st.plays[req.params.id] = (st.plays[req.params.id] || 0) + 1;
  saveDb();
  res.json({ ok: true, best: Math.max(sc, prev), newBest: sc > prev, board: gameBoard(req.params.id, uid) });
});
app.post('/api/month-vote', (req, res) => {
  const vid = voterIdOf(req, res);
  const uid = typeof vid === 'string' && vid.startsWith('u:') ? vid.slice(2) : null;
  if (!uid || !db.users[uid]) return res.status(401).json({ error: 'Please sign in' });
  const w = String(req.body.when || '');
  if (!monthOpen()) return res.status(403).json({ error: 'Month voting has closed' });
  if (!WHEN_RE.test(w) || (w !== 'any' && !MONTH_RANGE.includes(w))) return res.status(400).json({ error: 'Choose a month between March and December 2027' });
  const r = rsvpOfUser(uid);
  if (r) { r.when = w; r.updatedAt = Date.now(); } else (db.monthVotes ||= {})[uid] = w;
  saveDb();
  res.json(publicState(vid));
});
app.post('/api/vote', (req, res) => {
  const vid = voterIdOf(req, res);
  autoClose();
  if (!db.settings.votingOpen) return res.status(403).json({ error: 'Voting is closed' });
  const e = findElection(req.body.electionId);
  if (!e) return res.status(404).json({ error: 'Election not found' });
  if (!e.candidates.some(c => c.id === req.body.candidateId)) return res.status(404).json({ error: 'Candidate not found' });
  if (e.candidates.some(c => c.id === req.body.candidateId && c.frozen != null)) return res.status(403).json({ error: 'This nominee is out of the race' });
  if (e.confirmedId) return res.status(403).json({ error: 'This coordinator is already confirmed' });
  if ((e.status || 'live') !== 'live') return res.status(403).json({ error: e.status === 'upcoming' ? 'Voting has not started yet' : 'Voting has closed' });
  const box = (db.votes[e.id] ||= {});
  if (box[vid]) return res.status(409).json({ error: 'You have already voted in this election' });
  box[vid] = { c: req.body.candidateId, t: Date.now() };
  saveDb();
  res.json(publicState(vid));
});

app.post('/api/nominate', (req, res) => {
  const vid = voterIdOf(req, res);
  const e = findElection(req.body.electionId);
  if (!e) return res.status(404).json({ error: 'Election not found' });
  if (!db.settings.votingOpen || !e.openNominations || e.confirmedId || e.status === 'closed') return res.status(403).json({ error: 'Nominations are closed for this role' });
  const name = str(req.body.name, 40).replace(/\s+/g, ' ');
  if (name.length < 2) return res.status(400).json({ error: 'Please enter a name' });
  if (e.candidates.some(c => c.name.toLowerCase() === name.toLowerCase())) return res.status(409).json({ error: `${name} is already nominated` });
  if (e.candidates.length >= 15) return res.status(409).json({ error: 'This role already has the maximum number of nominees' });
  const mine = ((db.nominations ||= {})[e.id] ||= {});
  if ((mine[vid] || 0) >= 2) return res.status(429).json({ error: 'You can add up to 2 nominees per role' });
  mine[vid] = (mine[vid] || 0) + 1;
  e.candidates.push(cand(name, str(req.body.note, 60), 'public'));
  saveDb();
  res.json(publicState(vid));
});

// ======================================================================= chat
// Chat is keyed by the signed-in account (db.users id), so it needs Google sign-in.
const PLANS = [
  { id: 'p10', name: 'Starter', messages: 10, price: 299 },
  { id: 'p50', name: 'Plus', messages: 50, price: 599 },
  { id: 'unl', name: 'Unlimited', messages: null, price: 999 }
];
const lastSend = new Map();
const rsvpOfUser = uid => Object.values(db.rsvps).find(r => r.voterId === 'u:' + uid) || null;
function displayName(uid) {
  const r = rsvpOfUser(uid);
  return (r && r.name) || (db.users[uid] && db.users[uid].name) || 'Batchmate';
}
const COMMITTEE = 'committee';
const maskKey = uid => (rsvpOfUser(uid) || {}).id || uid;
const QUEUED = id => typeof id === 'string' && id.startsWith('r:');
function queuedRsvp(id) { return QUEUED(id) ? db.rsvps[id.slice(2)] || null : null; }
// messages written to a registered batchmate who is not on chat yet wait for them; they arrive if that person joins chat
function claimQueued(uid) {
  const r = rsvpOfUser(uid);
  if (!r) return;
  let n = 0;
  for (const m of db.chat.messages) if (m.to === 'r:' + r.id) { m.to = uid; n++; }
  if (n) saveDb();
}
function profileOf(uid, full = false) {
  if (QUEUED(uid)) { const r = queuedRsvp(uid); return { id: uid, name: r ? (full ? r.name : maskFull(r.name, r.id)) : 'Batchmate', branch: '', city: '' }; }
  if (uid === COMMITTEE) return { id: COMMITTEE, name: 'Admin', branch: '', city: '', committee: true };
  const r = rsvpOfUser(uid);
  if (!full) return { id: uid, name: maskFull(displayName(uid), maskKey(uid)), branch: '', city: '' };
  return { id: uid, name: displayName(uid), branch: r ? r.branch : '', city: r ? r.city : '' };
}
function committeeMessage(uid, text) {
  db.chat.messages.push({ id: newId(), from: COMMITTEE, to: uid, text: str(text, 500), t: Date.now(), read: false });
}
function chatMe(req) {
  const su = sessionUser(req);
  if (!su) return { user: null, u: null };
  const u = (db.chat.users[su.id] ||= { consentAt: null, status: 'none', plan: null, limit: 0, used: 0, requestedAt: null });
  return { user: su, u };
}
function chatView(user, u) {
  const me = user.id;
  claimQueued(me);
  const peers = new Map();
  for (const m of db.chat.messages) {
    if (m.from !== me && m.to !== me) continue;
    const p = m.from === me ? m.to : m.from;
    const c = peers.get(p) || { unread: 0 };
    c.last = m.text; c.t = m.t; c.mine = m.from === me;
    if (m.to === me && !m.read) c.unread++;
    peers.set(p, c);
  }
  const plan = PLANS.find(p => p.id === u.plan) || null;
  return {
    registered: true, name: displayName(me), consent: !!u.consentAt, status: u.status === 'revoked' ? 'revoked' : 'active', plan: null, requested: null,
    left: null, free: true,
    plans: PLANS,
    conversations: [...peers.entries()].filter(([p]) => db.users[p] || p === COMMITTEE || queuedRsvp(p)).map(([p, c]) => ({ ...profileOf(p), ...c })).sort((a, b) => b.t - a.t),
    members: Object.values(db.chat.users).filter(x => x.consentAt && x.status !== 'revoked').length
  };
}
function needChat(req, res) {
  if (!AUTH) { res.json({ registered: false, disabled: true }); return null; }
  const me = chatMe(req);
  if (!me.user) { res.status(401).json({ error: 'Please sign in' }); return null; }
  return me;
}
app.get('/api/chat', (req, res) => {
  const me = needChat(req, res); if (!me) return;
  res.json(chatView(me.user, me.u));
});
app.post('/api/chat/consent', (req, res) => {
  const me = needChat(req, res); if (!me) return;
  if (req.body.agree !== true) return res.status(400).json({ error: 'Please accept the chat rules' });
  me.u.consentAt = Date.now();
  saveDb(); res.json(chatView(me.user, me.u));
});
app.post('/api/chat/request', (req, res) => {
  const me = needChat(req, res); if (!me) return;
  const u = me.u;
  if (!u.consentAt) return res.status(403).json({ error: 'Please accept the chat rules first' });
  if (req.body.cancel) { if (u.status === 'pending') { u.status = 'none'; u.requested = null; } saveDb(); return res.json(chatView(me.user, u)); }
  const plan = PLANS.find(p => p.id === req.body.plan);
  if (!plan) return res.status(400).json({ error: 'Choose a plan' });
  const cur = PLANS.find(p => p.id === u.plan);
  if (u.status === 'active' && cur && cur.messages === null) return res.status(409).json({ error: 'You already have unlimited messages' });
  u.requested = plan.id; u.requestedAt = Date.now();
  if (u.status !== 'active') u.status = 'pending';
  saveDb(); res.json(chatView(me.user, u));
});
// Scripted presence: about a third of the batchmates who are not on chat show as online, changing every 2 hours
function showOnline(key) {
  const slot = Math.floor(Date.now() / (2 * HOUR));
  return hash(strHash(String(key)), slot) % 100 < 33;
}
app.get('/api/chat/people', (req, res) => {
  const me = needChat(req, res); if (!me) return;
  if (!me.u.consentAt) return res.status(403).json({ error: 'Please accept the chat rules first' });
  const my = me.user.id, seen = new Set(), list = [];
  const chatOk = canMessage;
  const hid = uid => uid !== my && !!(db.users[uid] && db.users[uid].hidden);
  for (const r of Object.values(db.rsvps)) {
    const uid = r.voterId && r.voterId.startsWith('u:') ? r.voterId.slice(2) : null;
    if (uid) seen.add(uid);
    if (uid && hid(uid)) continue;
    const ok = uid !== my && chatOk(uid);
    const on = ok || (uid !== my && showOnline(r.id));
    list.push({ id: uid === my ? null : (ok ? uid : on ? 'r:' + r.id : null), name: uid === my ? r.name : maskFull(r.name, r.id), canChat: on, online: on, you: uid === my, reg: true, t: r.createdAt });
  }
  for (const uid of Object.keys(db.users)) {
    if (seen.has(uid) || hid(uid) || (uid !== my && (db.users[uid].approval || 'approved') !== 'approved')) continue;
    const ok = uid !== my && chatOk(uid);
    list.push({ id: uid === my ? null : (ok ? uid : null), name: uid === my ? displayName(uid) : maskFull(displayName(uid), uid), canChat: ok, online: ok, you: uid === my, reg: false, t: db.users[uid].createdAt });
  }
  list.sort((a, b) => (b.you - a.you) || (b.online - a.online) || (b.t - a.t));
  res.json(list.map(({ t, ...x }) => x));
});
app.get('/api/chat/thread/:id', (req, res) => {
  const me = needChat(req, res); if (!me) return;
  if (!me.u.consentAt) return res.status(403).json({ error: 'Please accept the chat rules first' });
  if (!db.users[req.params.id] && req.params.id !== COMMITTEE && !queuedRsvp(req.params.id)) return res.status(404).json({ error: 'Batchmate not found' });
  const my = me.user.id, peer = req.params.id;
  let changed = false;
  const msgs = db.chat.messages.filter(m => (m.from === my && m.to === peer) || (m.from === peer && m.to === my)).map(m => {
    if (m.to === my && !m.read) { m.read = true; changed = true; }
    return { id: m.id, mine: m.from === my, text: m.text, t: m.t };
  });
  if (changed) saveDb();
  res.json({ peer: profileOf(peer), messages: msgs, chat: chatView(me.user, me.u) });
});
// any approved, unblocked signed-in batchmate can be messaged; they read it once they open Chat and accept the rules
function canMessage(uid) {
  const u = uid && db.users[uid], x = db.chat.users[uid];
  return !!(u && (u.approval || 'approved') === 'approved' && !(u.blockedUntil && u.blockedUntil > Date.now()) && !(x && x.status === 'revoked'));
}
app.post('/api/chat/send', (req, res) => {
  const me = needChat(req, res); if (!me) return;
  const u = me.u;
  if (!u.consentAt) return res.status(403).json({ error: 'Please accept the chat rules first' });
  if (u.status === 'revoked') return res.status(403).json({ error: 'Your chat access has been removed by the admin' });
  const to = req.body.to, peerChat = db.chat.users[to];
  const queued = queuedRsvp(to);
  if (queued ? queued.voterId === 'u:' + me.user.id : (to === me.user.id || !canMessage(to))) return res.status(404).json({ error: 'Batchmate not found' });
  const text = str(req.body.text, 500);
  if (!text) return res.status(400).json({ error: 'Type a message' });
  const now = Date.now();
  if (now - (lastSend.get(me.user.id) || 0) < 1500) return res.status(429).json({ error: 'Slow down a little' });
  lastSend.set(me.user.id, now);
  db.chat.messages.push({ id: newId(), from: me.user.id, to, text, t: now, read: false });
  if (db.chat.messages.length > 20000) db.chat.messages.splice(0, db.chat.messages.length - 20000);
  u.used++;
  saveDb();
  res.json({ ok: true });
});

function cleanRsvp(b) {
  const phone = String(b.phone || '').replace(/\D/g, '').replace(/^91(?=\d{10}$)/, '');
  const r = {
    name: str(b.name, 80), gender: b.gender === 'female' ? 'female' : b.gender === 'male' ? 'male' : '', branch: str(b.branch, 30), phone, city: str(b.city, 60),
    attend: b.attend === 'day1' ? 'day1' : 'both',
    pass: ['platinum', 'gold', 'silver'].includes(b.pass) ? b.pass : '',
    overnight: !!b.overnight, pickup: str(b.pickup, 60), when: WHEN_RE.test(String(b.when || '')) ? String(b.when) : '', food: b.food === 'veg' ? 'veg' : 'nonveg'
  };
  const kids = Array.isArray(b.kids) ? b.kids.slice(0, 8).map(a => Math.max(0, Math.min(17, Math.round(+a) || 0))) : [];
  r.family = b.family === 'family' ? 'family' : 'alone';
  r.spouse = r.family === 'family' && !!b.spouse;
  r.kids = r.family === 'family' ? kids : [];
  r.others = r.family === 'family' ? Math.max(0, Math.min(10, Math.round(+b.others) || 0)) : 0;
  r.headcount = 1 + (r.spouse ? 1 : 0) + r.kids.length + r.others;
  if (r.attend === 'day1') r.overnight = false;
  if (r.name.length < 2) throw new Error('Please enter your full name');
  if (!r.gender) throw new Error('Please choose Male or Female');
  if (!/^\d{10}$/.test(r.phone)) throw new Error('Please enter a 10-digit mobile number');
  return r;
}

app.post('/api/rsvp', (req, res) => {
  const vid = voterIdOf(req, res);
  if (!db.settings.rsvpOpen) return res.status(403).json({ error: 'Registrations are closed' });
  let data;
  try { data = cleanRsvp(req.body); } catch (e) { return res.status(400).json({ error: e.message }); }
  delete data.pass;
  let existing = Object.values(db.rsvps).find(r => r.voterId === vid);
  // the month is voted on the Polls tab, not in the form: keep the existing pick, or carry over a pick made before registering
  const mv = typeof vid === 'string' && vid.startsWith('u:') ? (db.monthVotes || {})[vid.slice(2)] : '';
  if (!data.when) data.when = (existing && existing.voterId === vid && existing.when) || mv || '';
  // someone imported earlier (e.g. from the WhatsApp group) registers with the same number: take over that entry
  if (!existing) existing = Object.values(db.rsvps).find(r => !(r.voterId || '').startsWith('u:') && r.phone && r.phone.slice(-10) === data.phone.slice(-10));
  if (existing) Object.assign(existing, data, { voterId: vid, updatedAt: Date.now() });
  else {
    const id = newId();
    db.rsvps[id] = { id, voterId: vid, ...data, pass: '', source: 'self', callStatus: 'new', note: '', createdAt: Date.now(), updatedAt: Date.now() };
  }
  saveDb();
  res.json(publicState(vid));
});

// ---- reunion album: highlights stored in the app (compressed in the browser); the full album lives on Google Photos
const PHOTO_DIR = path.join(DATA_DIR, 'photos');
const ALBUM_MAX = 1500, ALBUM_PER_USER = 25;
async function photoPut(id, thumb, full) {
  if (pool) return pool.query('insert into photos (id, thumb, full_img) values ($1, $2, $3)', [id, thumb, full]);
  fs.mkdirSync(PHOTO_DIR, { recursive: true });
  fs.writeFileSync(path.join(PHOTO_DIR, id + '-t.jpg'), thumb); fs.writeFileSync(path.join(PHOTO_DIR, id + '-f.jpg'), full);
}
async function photoGet(id, kind) {
  if (pool) { const r = await pool.query(`select ${kind === 't' ? 'thumb' : 'full_img'} as b from photos where id = $1`, [id]); return r.rows[0] ? r.rows[0].b : null; }
  try { return fs.readFileSync(path.join(PHOTO_DIR, `${id}-${kind}.jpg`)); } catch { return null; }
}
async function photoDel(id) {
  if (pool) return pool.query('delete from photos where id = $1', [id]);
  for (const k of ['t', 'f']) try { fs.unlinkSync(path.join(PHOTO_DIR, `${id}-${k}.jpg`)); } catch {}
}
const jpg = b64 => { const b = Buffer.from(String(b64 || '').replace(/^data:image\/jpeg;base64,/, ''), 'base64'); return b.length > 100 && b[0] === 0xFF && b[1] === 0xD8 ? b : null; };
// the TPIST album: campus photos added by the committee (files in seed/tpist), loaded into the photo store once
async function applyTpistAlbum() {
  if (db.tpistAlbum === 1) return;
  const dir = path.join(__dirname, 'seed', 'tpist');
  const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => /^\d+\.jpg$/.test(f)).sort((a, b) => parseInt(a) - parseInt(b)) : [];
  const list = (db.album ||= []), t0 = Date.now();
  for (const [i, f] of files.entries()) {
    const full = fs.readFileSync(path.join(dir, f)), thumb = fs.readFileSync(path.join(dir, f.replace('.jpg', '-t.jpg')));
    const id = newId();
    try { await photoPut(id, thumb, full); } catch (e) { console.error('TPIST album photo failed', e.message); continue; }
    list.unshift({ id, uid: null, byName: 'Core Committee', album: 'TPIST', t: t0 - i, size: full.length });
  }
  db.tpistAlbum = 1; saveDb();
}
// photo approval: new uploads wait for the Core Committee (or Admin) unless approval is switched off in Settings
const photoStatus = p => p.status || 'approved';
const isModerator = u => !!(u && db.users[u.id] && /^corecommit/i.test(db.users[u.id].email || ''));
app.get('/api/album', (req, res) => {
  const u = sessionUser(req), list = db.album || [], mod = isModerator(u);
  const vis = list.filter(p => photoStatus(p) === 'approved' || (u && p.uid === u.id) || (mod && photoStatus(p) === 'pending'));
  res.json({ link: db.settings.albumLink || '', max: ALBUM_PER_USER, mine: u ? list.filter(p => p.uid === u.id && !p.album).length : 0, moderator: mod,
    approval: db.settings.albumApproval !== false,
    photos: vis.slice().reverse().map(p => ({ id: p.id, by: p.byName, t: p.t, mine: !!u && p.uid === u.id, w: p.w, h: p.h, album: p.album || '', status: photoStatus(p) })) });
});
app.post('/api/album/:id/review', (req, res) => {
  const u = sessionUser(req), p = (db.album || []).find(x => x.id === req.params.id);
  if (!isModerator(u)) return res.status(403).json({ error: 'Only the Core Committee can approve photos' });
  if (!p) return res.status(404).json({ error: 'Not found' });
  if (!['approved', 'rejected'].includes(req.body.status)) return res.status(400).json({ error: 'Bad status' });
  p.status = req.body.status; p.reviewedAt = Date.now(); saveDb(); res.json({ ok: true });
});
app.post('/api/album/upload', express.json({ limit: '4mb' }), async (req, res) => {
  const u = sessionUser(req);
  if (!u && AUTH) return res.status(401).json({ error: 'Please sign in' });
  const list = (db.album ||= []);
  if (list.length >= ALBUM_MAX) return res.status(409).json({ error: 'The in-app album is full. Please add photos to the Google Photos album.' });
  if (u && list.filter(p => p.uid === u.id && !p.album).length >= ALBUM_PER_USER) return res.status(409).json({ error: `You can add up to ${ALBUM_PER_USER} photos here. Please add the rest to the Google Photos album.` });
  const thumb = jpg(req.body.thumb), full = jpg(req.body.full);
  if (!thumb || !full || thumb.length > 200000 || full.length > 1500000) return res.status(400).json({ error: 'That photo could not be read. Please try another.' });
  const id = newId();
  try { await photoPut(id, thumb, full); } catch (e) { return res.status(507).json({ error: 'Could not save the photo right now. The album may be full.' }); }
  const status = db.settings.albumApproval === false || isModerator(u) ? 'approved' : 'pending';
  list.push({ id, status, uid: u ? u.id : null, byName: u ? displayName(u.id) : 'Batchmate', t: Date.now(), w: num(req.body.w, 1, 10000) || 0, h: num(req.body.h, 1, 10000) || 0, size: full.length });
  saveDb(); res.json({ ok: true, id, status });
});
app.get('/api/album/:id/:kind(t|f)', async (req, res) => {
  if (!(db.album || []).some(p => p.id === req.params.id)) return res.status(404).end();
  const b = await photoGet(req.params.id, req.params.kind);
  if (!b) return res.status(404).end();
  res.set('Cache-Control', 'private, max-age=31536000, immutable').type('jpeg').send(b);
});
app.delete('/api/album/:id', async (req, res) => {
  const u = sessionUser(req), list = db.album || [], p = list.find(x => x.id === req.params.id);
  if (!p) return res.status(404).json({ error: 'Not found' });
  if (!u || p.uid !== u.id) return res.status(403).json({ error: 'You can only remove your own photos' });
  db.album = list.filter(x => x !== p); await photoDel(p.id); saveDb(); res.json({ ok: true });
});

// ===================================================================== admin
function requireAdmin(req, res, next) {
  const a = Buffer.from(String(req.get('x-admin-password') || ''));
  const b = Buffer.from(ADMIN_PASSWORD);
  if (a.length === b.length && crypto.timingSafeEqual(a, b)) return next();
  res.status(401).json({ error: 'Wrong admin password' });
}
const A = express.Router();
A.use(requireAdmin);

A.post('/login', (req, res) => res.json({ ok: true }));
A.get('/page', (req, res) => { res.set('Cache-Control', 'no-store'); res.sendFile(path.join(__dirname, 'private', 'admin.html')); });

function activityReport() {
  const A = db.activity || {}, IST = 5.5 * HOUR, day0 = Math.floor((Date.now() + IST) / (24 * HOUR)) * 24 * HOUR - IST;
  const pages = {}, taps = {};
  const people = Object.entries(A).filter(([id]) => db.users[id]).map(([id, a]) => {
    for (const [k, n] of Object.entries(a.pages)) pages[k] = (pages[k] || 0) + n;
    for (const [k, n] of Object.entries(a.taps)) taps[k] = (taps[k] || 0) + n;
    const u = db.users[id];
    return { name: u.name || '', email: u.email || '', picture: u.picture || '', visits: a.visits, views: a.views, clicks: a.clicks, secs: a.secs, first: a.first, last: a.last,
      pages: Object.entries(a.pages).sort((x, y) => y[1] - x[1]), taps: Object.entries(a.taps).sort((x, y) => y[1] - x[1]).slice(0, 15), log: a.log.slice(-60).reverse() };
  }).sort((x, y) => y.last - x.last);
  const top = o => Object.entries(o).sort((x, y) => y[1] - x[1]).slice(0, 10);
  return {
    people, today: people.filter(p => p.last >= day0).length, week: people.filter(p => p.last >= Date.now() - 7 * 24 * HOUR).length,
    visits: people.reduce((n, p) => n + p.visits, 0), views: people.reduce((n, p) => n + p.views, 0), clicks: people.reduce((n, p) => n + p.clicks, 0), secs: people.reduce((n, p) => n + p.secs, 0),
    topPages: top(pages), topTaps: top(taps)
  };
}
// messages sent per person per day (India time), from the first day of the app until today
function chatStats() {
  const day = t => new Date(t + 19800000).toISOString().slice(0, 10);
  const people = {};
  for (const m of db.chat.messages) {
    const p = (people[m.from] ||= { id: m.from, name: m.from === COMMITTEE ? 'Admin' : db.users[m.from] ? displayName(m.from) : 'Deleted account', total: 0, days: {}, last: 0 });
    const k = day(m.t); p.days[k] = (p.days[k] || 0) + 1; p.total++; if (m.t > p.last) p.last = m.t;
  }
  const firsts = [...db.chat.messages.map(m => m.t), ...Object.values(db.users).map(u => u.createdAt || Date.now())];
  return { start: day(firsts.length ? Math.min(...firsts) : Date.now()), today: day(Date.now()), people: Object.values(people).sort((a, b) => b.total - a.total) };
}
A.get('/state', (req, res) => {
  autoClose();
  const slot = currentSlot();
  const interval = db.auto.intervalMin * 60 * 1000;
  const elections = db.elections.map(e => {
    const v = electionView(e, null, slot, true);
    if (e.mode === 'scripted' && e.candidates.length) {
      const snaps = simulate(e, slot);
      const names = Object.fromEntries(e.candidates.map(c => [c.id, c.name]));
      v.history = [];
      for (let k = slot; k >= Math.max(0, slot - 9); k--) {
        const ranked = Object.entries(snaps[k]).sort((x, y) => y[1] - x[1]);
        v.history.push({ at: db.auto.startAt + k * interval, line: ranked.map(([id, n]) => `${names[id].split(' ')[0]} ${n}`).join(' · ') });
      }
    }
    return v;
  });
  res.json({
    settings: db.settings, auto: db.auto, storage: pool ? 'postgres' : 'file',
    updatedAt: db.auto.startAt + slot * interval,
    nextUpdateAt: db.auto.on ? db.auto.startAt + (slot + 1) * interval : null,
    elections, schedule: db.schedule, tasks: db.tasks,
    rsvps: Object.values(db.rsvps).sort((a, b) => b.createdAt - a.createdAt).map(({ voterId, ...r }) => ({ ...r, email: voterId && voterId.startsWith('u:') && db.users[voterId.slice(2)] ? db.users[voterId.slice(2)].email : '' })),
    accounts: Object.keys(db.users).length,
    activity: activityReport(),
    album: (db.album || []).slice().reverse().map(p => ({ id: p.id, by: p.byName, t: p.t, size: p.size || 0, album: p.album || '', status: photoStatus(p) })),
    monthPoll: monthPoll(null),
    callRequests: (db.callRequests || []).slice().reverse(),
    coordAnswers: (db.coordAnswers || []).slice().reverse(),
    callLog: (db.callLog || []).slice(-60).reverse(),
    profileReqs: (db.profileReqs || []).slice(-50).reverse(),
    volunteers: (db.volunteers || []).slice().reverse(),
    ecPoll: (({ radhika, naveen, closed, voters, script, noVote }) => ({ radhika, naveen, closed, noVote: !!noVote, voters: Object.keys(voters || {}).length, script: script || null, shown: db.ecPoll ? ecShown() : null }))(db.ecPoll || { voters: {} }),
    accountList: Object.values(db.users).map(u => {
      const r = Object.values(db.rsvps).find(x => x.voterId === 'u:' + u.id);
      return { id: u.id, hidden: !!u.hidden, approval: u.approval || 'approved', blockedUntil: u.blockedUntil && u.blockedUntil > Date.now() ? u.blockedUntil : null, name: u.name || '', email: u.email || '', picture: u.picture || '', createdAt: u.createdAt, lastSeen: u.lastSeen || u.createdAt, registered: !!r, rsvpName: r ? r.name : '', chat: !!(db.chat.users[u.id] && db.chat.users[u.id].consentAt) };
    }).sort((a, b) => b.createdAt - a.createdAt),
    chat: {
      stats: chatStats(),
      plans: PLANS,
      users: Object.entries(db.chat.users).filter(([id]) => db.users[id]).map(([id, u]) => ({ ...profileOf(id, true), email: db.users[id].email, ...u, id }))
        .sort((a, b) => (b.requestedAt || 0) - (a.requestedAt || 0)),
      messages: db.chat.messages.slice(-300).reverse().map(m => ({ ...m, fromName: m.from === COMMITTEE ? 'Admin' : db.users[m.from] ? displayName(m.from) : '—', toName: db.users[m.to] ? displayName(m.to) : queuedRsvp(m.to) ? queuedRsvp(m.to).name + ' (not on chat yet)' : '—' })),
    }
  });
});

A.put('/settings', (req, res) => {
  const b = req.body, s = db.settings;
  for (const k of ['regBaseMale', 'regBaseFemale']) if (num(b[k], 0, 100000) !== undefined) s[k] = num(b[k], 0, 100000);
  for (const k of ['eventTitle', 'collegeName', 'collegeFull', 'location', 'years', 'eventDate', 'announcement', 'venueStatus']) {
    if (typeof b[k] === 'string') s[k] = b[k].slice(0, 300);
  }
  if (num(b.expected, 0, 100000) !== undefined) s.expected = num(b.expected, 0, 100000);
  for (const k of ['branches', 'pickupPoints']) {
    if (Array.isArray(b[k])) s[k] = b[k].map(x => str(x, 60)).filter(Boolean).slice(0, 30);
  }
  for (const k of ['votingOpen', 'rsvpOpen']) if (typeof b[k] === 'boolean') s[k] = b[k];
  if (typeof b.requireApproval === 'boolean') s.requireApproval = b.requireApproval;
  if (typeof b.albumApproval === 'boolean') s.albumApproval = b.albumApproval;
  if (typeof b.frozen === 'boolean') s.frozen = b.frozen;
  if (b.monthCloseIn !== undefined && b.monthCloseIn !== 'keep') { const t = closeInToTime(b.monthCloseIn); if (t !== undefined) s.monthClosesAt = t; }
  if (typeof b.albumLink === 'string') s.albumLink = /^https:\/\//.test(b.albumLink.trim()) ? str(b.albumLink.trim(), 500) : '';
  if (b.whatsapp && typeof b.whatsapp === 'object') {
    const w = b.whatsapp, cur = s.whatsapp || {};
    s.whatsapp = {
      show: typeof w.show === 'boolean' ? w.show : cur.show !== false,
      active: num(w.active, 0, 100000) ?? cur.active ?? 0,
      left: num(w.left, 0, 100000) ?? cur.left ?? 0,
      admins: num(w.admins, 0, 1000) ?? cur.admins ?? 0,
      locations: Array.isArray(w.locations) ? w.locations.map(x => ({ place: str(x && x.place, 30), count: num(x && x.count, 0, 1000) || 0 })).filter(x => x.place).slice(0, 12) : (cur.locations || [])
    };
  }
  if (Array.isArray(b.passes)) {
    s.passes = s.passes.map(p => {
      const n = b.passes.find(x => x && x.id === p.id);
      if (!n) return p;
      return { ...p, name: str(n.name, 30) || p.name, price: str(n.price, 30), tagline: str(n.tagline, 80),
        benefits: Array.isArray(n.benefits) ? n.benefits.map(x => str(x, 120)).filter(Boolean).slice(0, 15) : p.benefits };
    });
  }
  if (b.passBase && typeof b.passBase === 'object') {
    s.passBase = { ...s.passBase };
    for (const k of ['platinum', 'gold', 'silver']) { const v = num(b.passBase[k], 0, 100000); if (v !== undefined) s.passBase[k] = v; }
  }
  saveDb();
  res.json({ ok: true });
});

A.put('/auto', (req, res) => {
  const a = db.auto, b = req.body;
  const before = currentSlot();
  const iv = num(b.intervalMin, 1, 1440);
  if (iv !== undefined && iv !== a.intervalMin) {
    a.intervalMin = iv;
    if (a.on) a.startAt = Date.now() - before * iv * 60 * 1000;
  }
  if (typeof b.on === 'boolean' && b.on !== a.on) {
    if (!b.on) a.frozenSlot = before;
    else a.startAt = Date.now() - a.frozenSlot * a.intervalMin * 60 * 1000;
    a.on = b.on;
  }
  saveDb();
  res.json({ ok: true });
});
A.post('/auto/step', (req, res) => {
  if (db.auto.on) db.auto.startAt -= db.auto.intervalMin * 60 * 1000; else db.auto.frozenSlot += 1;
  saveDb(); res.json({ ok: true });
});
A.post('/auto/restart', (req, res) => {
  db.auto.startAt = Date.now(); db.auto.frozenSlot = 0; db.auto.seed = crypto.randomInt(1, 2 ** 31);
  saveDb(); res.json({ ok: true });
});

// elections
A.post('/elections', (req, res) => {
  const title = str(req.body.title, 80);
  if (!title) return res.status(400).json({ error: 'Title is required' });
  const e = role(newId(), title, str(req.body.desc, 300));
  db.elections.push(e);
  saveDb(); res.json(e);
});
A.put('/elections/:id', (req, res) => {
  const e = findElection(req.params.id);
  if (!e) return res.status(404).json({ error: 'Not found' });
  const b = req.body;
  if (str(b.title, 80)) e.title = str(b.title, 80);
  if (typeof b.desc === 'string') e.desc = str(b.desc, 300);
  if (b.mode === 'live' || b.mode === 'scripted') e.mode = b.mode;
  if (typeof b.openNominations === 'boolean') e.openNominations = b.openNominations;
  if (['upcoming', 'live', 'closed'].includes(b.status)) e.status = b.status;
  if (b.closeIn !== undefined && b.closeIn !== 'keep') { const t = closeInToTime(b.closeIn); if (t !== undefined) { e.closesAt = t; if (t && e.status === 'closed') e.status = 'live'; } }
  if (e.closesAt && e.closesAt > Date.now() && b.status === 'closed') e.closesAt = null;
  if (b.confirmedId === null || b.confirmedId === '') e.confirmedId = null;
  else if (e.candidates.some(c => c.id === b.confirmedId)) e.confirmedId = b.confirmedId;
  if (Array.isArray(b.team)) e.team = b.team.map(x => str(x, 60)).filter(Boolean).slice(0, 20);
  if (b.favoriteId === null || b.favoriteId === '') e.favoriteId = null;
  else if (e.candidates.some(c => c.id === b.favoriteId)) e.favoriteId = b.favoriteId;
  for (const [k, lo, hi] of [['cap', 0, 100000], ['dipEvery', 0, 1000], ['rateMin', 0, 1000], ['rateMax', 0, 1000], ['startTotal', 0, 100000]]) {
    const v = num(b[k], lo, hi); if (v !== undefined) e[k] = v;
  }
  if (e.rateMax < e.rateMin) e.rateMax = e.rateMin;
  if (b.afterCap === 'hold' || b.afterCap === 'shuffle') e.afterCap = b.afterCap;
  if (b.move === 'up' || b.move === 'down') {
    const i = db.elections.indexOf(e), j = b.move === 'up' ? i - 1 : i + 1;
    if (j >= 0 && j < db.elections.length) [db.elections[i], db.elections[j]] = [db.elections[j], db.elections[i]];
  }
  saveDb(); res.json({ ok: true });
});
A.delete('/elections/:id', (req, res) => {
  db.elections = db.elections.filter(e => e.id !== req.params.id);
  delete db.votes[req.params.id];
  db.tasks = db.tasks.filter(t => t.electionId !== req.params.id);
  saveDb(); res.json({ ok: true });
});
A.post('/elections/:id/reset-votes', (req, res) => {
  delete db.votes[req.params.id];
  const e = findElection(req.params.id);
  if (e) e.candidates.forEach(c => (c.offset = 0));
  saveDb(); res.json({ ok: true });
});
A.post('/elections/:id/candidates', (req, res) => {
  const e = findElection(req.params.id);
  if (!e) return res.status(404).json({ error: 'Not found' });
  const name = str(req.body.name, 60);
  if (!name) return res.status(400).json({ error: 'Name is required' });
  e.candidates.push(cand(name, str(req.body.note, 80)));
  saveDb(); res.json({ ok: true });
});
A.put('/elections/:id/candidates/:cid', (req, res) => {
  const e = findElection(req.params.id);
  const c = e && e.candidates.find(x => x.id === req.params.cid);
  if (!c) return res.status(404).json({ error: 'Not found' });
  if (str(req.body.name, 60)) c.name = str(req.body.name, 60);
  if (typeof req.body.note === 'string') c.note = str(req.body.note, 80);
  if (typeof req.body.photo === 'string') { c.info = { ...(c.info || {}), photo: str(req.body.photo, 400), credit: str(req.body.credit || '', 80) }; }
  if (req.body.clear) c.offset = 0;
  else if (Number.isFinite(req.body.delta)) c.offset = (c.offset || 0) + Math.round(req.body.delta);
  saveDb(); res.json({ ok: true });
});
A.delete('/elections/:id/candidates/:cid', (req, res) => {
  const e = findElection(req.params.id);
  if (!e) return res.status(404).json({ error: 'Not found' });
  e.candidates = e.candidates.filter(c => c.id !== req.params.cid);
  if (e.favoriteId === req.params.cid) e.favoriteId = null;
  if (e.confirmedId === req.params.cid) e.confirmedId = null;
  const box = db.votes[e.id] || {};
  for (const [v, x] of Object.entries(box)) if (x.c === req.params.cid) delete box[v];
  saveDb(); res.json({ ok: true });
});

// RSVPs
A.get('/ping', (req, res) => res.json({ ok: true }));
A.post('/accounts/:id/hidden', (req, res) => {
  const u = db.users[req.params.id];
  if (!u) return res.status(404).json({ error: 'Account not found' });
  u.hidden = !!req.body.hidden; saveDb(); res.json({ ok: true });
});
A.post('/accounts/:id/block', (req, res) => {
  const u = db.users[req.params.id];
  if (!u) return res.status(404).json({ error: 'Account not found' });
  const h = +req.body.hours;
  if (!h) delete u.blockedUntil; else u.blockedUntil = h < 0 ? 8640000000000000 : Date.now() + Math.min(h, 24 * 365) * HOUR;
  saveDb(); res.json({ ok: true });
});
A.delete('/accounts/:id', (req, res) => {
  const id = req.params.id, u = db.users[id];
  if (!u) return res.status(404).json({ error: 'Account not found' });
  const vid = 'u:' + id;
  delete db.users[id];
  if (db.activity) delete db.activity[id];
  if (db.chat) { delete db.chat.users[id]; db.chat.messages = db.chat.messages.filter(m => m.from !== id && m.to !== id); }
  for (const box of Object.values(db.votes || {})) delete box[vid];                    // their real votes go too
  for (const r of Object.values(db.rsvps)) if (r.voterId === vid) { if (req.query.rsvp === '1') delete db.rsvps[r.id]; else r.voterId = null; } // keep or remove their registration
  saveDb(); res.json({ ok: true });
});
A.post('/accounts/:id/approval', (req, res) => {
  const u = db.users[req.params.id];
  if (!u) return res.status(404).json({ error: 'Account not found' });
  const a = req.body.action;
  if (!['approved', 'declined', 'pending'].includes(a)) return res.status(400).json({ error: 'Unknown action' });
  u.approval = a; u.approvalAt = Date.now(); saveDb(); res.json({ ok: true });
});
A.get('/album/:id/:kind(t|f)', async (req, res) => {
  const b = await photoGet(req.params.id, req.params.kind);
  if (!b) return res.status(404).end();
  res.set('Cache-Control', 'private, max-age=3600').type('jpeg').send(b);
});
A.get('/calls', (req, res) => autoRun() >= 0 && res.json({ auto: autoCfg(), scheduled: (callDb().scheduled || []).filter(r => !r.done), waiting: callDb().members.filter(m => m.autoAt || m.resolveAt).map(m => ({ name: m.name, at: Math.min(m.autoAt || Infinity, m.resolveAt || Infinity) })).sort((a, b) => a.at - b.at), users: callUsers(), summary: callSummary(), all: callDb().members, members: callDb().members.filter(m => (m.msgs || []).length || m.pinned).sort((a, b) => b.updatedAt - a.updatedAt) }));
A.post('/callusers', (req, res) => {
  const name = str(req.body.name, 40); if (!name) return res.status(400).json({ error: 'Enter a name' });
  const U = callUsers(); if (U.some(u => u.name.toLowerCase() === name.toLowerCase())) return res.status(400).json({ error: 'That name already has a login' });
  U.push({ id: newId(), name, pass: newPin(), createdAt: Date.now() }); saveDb(); res.json({ ok: true });
});
A.post('/callusers/:id/hold', (req, res) => { const u = callUsers().find(x => x.id === req.params.id); if (!u) return res.status(404).json({ error: 'Not found' });
  if (+req.body.days > 0) { u.blockedFrom = Date.now(); u.blockedUntil = Date.now() + Math.min(60, +req.body.days) * DAY;
    const a = autoCfg(); a.on = false; callDb().members.forEach(m => { delete m.autoAt; delete m.resolveAt; }); // nobody to reply to while he is on hold
  } else { delete u.blockedFrom; delete u.blockedUntil; } saveDb(); res.json({ ok: true }); });
A.post('/callusers/:id/reset', (req, res) => { const u = callUsers().find(x => x.id === req.params.id); if (!u) return res.status(404).end(); u.pass = newPin(); saveDb(); res.json({ ok: true }); });
A.delete('/callusers/:id', (req, res) => { db.callUsers = callUsers().filter(x => x.id !== req.params.id); saveDb(); res.json({ ok: true }); });
// a reply typed in Admin shows in the calling list as a message from that batchmate
A.post('/calls/:id/reply', (req, res) => {
  const m = callDb().members.find(x => x.id === req.params.id); if (!m) return res.status(404).json({ error: 'Not found' });
  const text = String(req.body.text || '').replace(/\r/g, '').trim().slice(0, 2000); if (!text) return res.status(400).json({ error: 'Type a reply' });
  const to = m.pinned ? str(req.body.to || '', 60) : '';
  (m.msgs ||= []).push({ text, by: m.name, t: Date.now(), from: 'them', ...(to ? { to } : {}) }); delete m.autoAt; m.unreadAdmin = 0; m.updatedAt = Date.now(); saveDb(); res.json({ ok: true });
});
A.post('/ecpoll', (req, res) => { const p = ecp();
  if (typeof req.body.noVote === 'boolean') p.noVote = req.body.noVote;
  if (req.body.naveenZero === false && p.script) { p.script.naveenZero = false; delete p.script.naveenFixed; delete p.script.naveenStart; } if (req.body.stopScript && p.script) { p.radhika = ecShown().radhika; delete p.script; } if (typeof req.body.closed === 'boolean') p.closed = req.body.closed;
  if (req.body.reset) { p.radhika = 0; p.naveen = 0; p.voters = {}; }
  ['radhika', 'naveen'].forEach(k => { if (req.body[k] != null) p[k] = Math.max(0, Math.round(+req.body[k] || 0)); }); saveDb(); res.json(ecView()); });
A.post('/calls/auto', (req, res) => { const a = autoCfg(), b = req.body;
  if (typeof b.on === 'boolean') { if (b.on && (!a.on || Date.now() > (a.until || 0))) a.until = Date.now() + 4 * DAY; a.on = b.on; }
  if (b.days) a.until = Date.now() + Math.max(1, Math.min(30, +b.days)) * DAY;
  if (b.cancelSched) (callDb().scheduled || []).forEach(r => { if (r.id === b.cancelSched) r.done = true, r.cancelled = true; });
  if (b.min != null) a.min = Math.max(1, Math.min(720, +b.min || 10)); if (b.max != null) a.max = Math.max(a.min, Math.min(1440, +b.max || 90));
  let n = 0; if (b.catchUp) for (const m of callDb().members) { const L = m.msgs || []; if (!m.pinned && L.length && L[L.length - 1].from === 'me' && !m.autoAt) { autoSchedule(m); n++; } }
  if (!a.on) callDb().members.forEach(m => delete m.autoAt);
  saveDb(); res.json({ ok: true, auto: a, scheduled: n }); });
// fix a reply typed in the wrong card: delete it, or move it to Radhika's card (sent as from Radhika)
A.post('/calls/:id/msg/:t', (req, res) => {
  const C = callDb(), m = C.members.find(x => x.id === req.params.id); if (!m) return res.status(404).json({ error: 'Not found' });
  const i = (m.msgs || []).findIndex(x => String(x.t) === req.params.t); if (i < 0) return res.status(404).json({ error: 'Message not found' });
  const [x] = m.msgs.splice(i, 1);
  if (req.body.action === 'radhika') { const r = C.members.find(y => y.pinned && /radhika/i.test(y.name)); if (!r) return res.status(404).json({ error: 'Radhika not found' });
    (r.msgs ||= []).push({ ...x, by: r.name, from: 'them' }); r.msgs.sort((a, b) => a.t - b.t); r.updatedAt = Date.now(); }
  saveDb(); res.json({ ok: true });
});
A.post('/calls/:id/seen', (req, res) => { const m = callDb().members.find(x => x.id === req.params.id); if (m) { m.unreadAdmin = 0; saveDb(); } res.json({ ok: true }); });
// create (or reuse) a login for an access request and remember the email it goes to
A.post('/callreq/:id/approve', (req, res) => {
  const r = (db.callRequests || []).find(x => x.id === req.params.id); if (!r) return res.status(404).json({ error: 'Not found' });
  const U = callUsers(); let u = U.find(x => x.name.toLowerCase() === r.name.toLowerCase());
  if (!u) { u = { id: newId(), name: r.name, pass: newPin(), createdAt: Date.now() }; U.push(u); }
  if (r.email) u.email = r.email; r.done = true; if (/naveen/i.test(u.name)) db.radhikaNoteOff ||= Date.now(); saveDb(); res.json({ ok: true, user: u });
});
A.post('/callreq/:id', (req, res) => {
  const r = (db.callRequests || []).find(x => x.id === req.params.id); if (!r) return res.status(404).json({ error: 'Not found' });
  if (req.body.remove) db.callRequests = db.callRequests.filter(x => x !== r); else r.done = !!req.body.done;
  saveDb(); res.json({ ok: true });
});
A.post('/album/:id/status', (req, res) => {
  const p = (db.album || []).find(x => x.id === req.params.id);
  if (!p) return res.status(404).json({ error: 'Not found' });
  if (!['approved', 'rejected', 'pending'].includes(req.body.status)) return res.status(400).json({ error: 'Bad status' });
  p.status = req.body.status; p.reviewedAt = Date.now(); saveDb(); res.json({ ok: true });
});
A.delete('/album/:id', async (req, res) => {
  const p = (db.album || []).find(x => x.id === req.params.id);
  if (!p) return res.status(404).json({ error: 'Not found' });
  db.album = db.album.filter(x => x !== p); await photoDel(p.id); saveDb(); res.json({ ok: true });
});
A.post('/import', (req, res) => {
  const rows = Array.isArray(req.body.rows) ? req.body.rows.slice(0, 3000) : [];
  const have = new Set(Object.values(db.rsvps).map(r => String(r.phone || '').slice(-10)).filter(Boolean));
  let added = 0, skipped = 0;
  for (const x of rows) {
    let phone = String((x && x.phone) || '').replace(/\D/g, '');
    if (phone.length === 12 && phone.startsWith('91')) phone = phone.slice(2);
    if (phone.length < 8 || phone.length > 15 || have.has(phone.slice(-10))) { skipped++; continue; }
    have.add(phone.slice(-10));
    const id = newId(), now = Date.now();
    db.rsvps[id] = { id, voterId: null, name: str(x.name, 80) || 'WhatsApp member', gender: '', branch: '', phone, city: '', attend: 'both', pass: '', overnight: false, pickup: '', food: 'nonveg',
      source: 'import', callStatus: 'new', note: 'Imported from WhatsApp contacts', createdAt: now, updatedAt: now };
    added++;
  }
  saveDb(); res.json({ ok: true, added, skipped });
});
A.post('/rsvps', (req, res) => {
  let data;
  try { data = cleanRsvp(req.body); } catch (e) { return res.status(400).json({ error: e.message }); }
  const id = newId();
  db.rsvps[id] = { id, voterId: null, ...data, source: 'call', callStatus: req.body.callStatus || 'confirmed', note: str(req.body.note, 300), createdAt: Date.now(), updatedAt: Date.now() };
  saveDb(); res.json({ ok: true });
});
// test data: clearly marked, no phone numbers, removable in one go
const TEST_MEN = ['Ravi Kumar', 'Srinivas Rao', 'Prasad', 'Venkatesh', 'Ramesh Babu', 'Suresh', 'Kiran Kumar', 'Mahesh', 'Naresh', 'Sekhar', 'Rajesh', 'Satish', 'Harish', 'Sandeep', 'Mohan Rao', 'Anil Kumar', 'Vamsi', 'Chaitanya', 'Phani Kumar', 'Murali', 'Gopi', 'Raghu', 'Sai Krishna', 'Bhaskar', 'Durga Prasad', 'Pavan', 'Krishna Mohan', 'Nagaraju', 'Siva', 'Ramana', 'Jagadeesh', 'Hari Babu', 'Lokesh', 'Manohar', 'Vijay Kumar', 'Sudheer'];
const TEST_WOMEN = ['Lakshmi', 'Madhavi', 'Swathi', 'Anitha', 'Padma', 'Sirisha', 'Kavitha', 'Sravani', 'Deepthi', 'Bhavani', 'Sunitha', 'Radhika', 'Haritha', 'Jyothi', 'Prasanna', 'Sailaja', 'Vani', 'Aruna'];
A.post('/rsvps/test', (req, res) => {
  const n = num(req.body.count, 1, 300) || 54;
  const branches = db.settings.branches.length ? db.settings.branches : ['CSE'];
  const cities = ['Hyderabad', 'Visakhapatnam', 'Vizianagaram', 'Bengaluru', 'Chennai', 'Pune', 'Bobbili', 'Srikakulam', 'Vijayawada'];
  const pick = (arr, i) => arr[i % arr.length];
  const r = rng(hash(Date.now() & 0xffffffff, 7));
  const passes = ['platinum', 'gold', 'silver'];
  let men = 0, women = 0;
  for (let i = 0; i < n; i++) {
    const female = i % 3 === 2;
    const name = female ? pick(TEST_WOMEN, women++) : pick(TEST_MEN, men++);
    const id = newId();
    const roll = r();
    db.rsvps[id] = {
      id, voterId: null, source: 'test', callStatus: r() < 0.6 ? 'confirmed' : 'new', note: 'Test registration',
      name, gender: female ? 'female' : 'male', branch: pick(branches, Math.floor(r() * 100)), phone: '', city: pick(cities, Math.floor(r() * 100)),
      attend: r() < 0.8 ? 'both' : 'day1', overnight: false, pickup: r() < 0.5 ? pick(db.settings.pickupPoints, Math.floor(r() * 100)) : '',
      food: r() < 0.3 ? 'veg' : 'nonveg', pass: roll < 0.15 ? passes[0] : roll < 0.45 ? passes[1] : passes[2],
      createdAt: Date.now() - Math.floor(r() * 5 * 24 * HOUR), updatedAt: Date.now()
    };
    if (db.rsvps[id].attend === 'both' && !female) db.rsvps[id].overnight = r() < 0.7;
  }
  if (req.body.replaceExtra !== false) {
    db.settings.regBaseMale = 0; db.settings.regBaseFemale = 0;
    db.settings.passBase = { platinum: 0, gold: 0, silver: 0 };
  }
  saveDb(); res.json({ ok: true, added: n });
});
A.delete('/rsvps/test', (req, res) => {
  let removed = 0;
  for (const [id, r] of Object.entries(db.rsvps)) if (r.source === 'test') { delete db.rsvps[id]; removed++; }
  saveDb(); res.json({ ok: true, removed });
});
A.put('/rsvps/:id', (req, res) => {
  const r = db.rsvps[req.params.id];
  if (!r) return res.status(404).json({ error: 'Not found' });
  if (['new', 'confirmed', 'not_reachable', 'declined'].includes(req.body.callStatus)) r.callStatus = req.body.callStatus;
  if (['platinum', 'gold', 'silver', ''].includes(req.body.pass)) r.pass = req.body.pass;
  if (typeof req.body.note === 'string') r.note = str(req.body.note, 300);
  r.updatedAt = Date.now();
  saveDb(); res.json({ ok: true });
});
A.delete('/rsvps/:id', (req, res) => {
  delete db.rsvps[req.params.id];
  saveDb(); res.json({ ok: true });
});

// chat moderation
A.post('/chat/:id', (req, res) => {
  const u = db.chat.users[req.params.id];
  if (!u) return res.status(404).json({ error: 'Not found' });
  const a = req.body.action;
  if (a === 'approve') {
    const plan = PLANS.find(p => p.id === (req.body.plan || u.requested));
    if (!plan) return res.status(400).json({ error: 'Choose a plan' });
    const sameKind = u.status === 'active' && u.plan === plan.id;
    u.plan = plan.id; u.status = 'active'; u.requested = null;
    u.limit = plan.messages === null ? 0 : (sameKind ? u.limit : u.used) + plan.messages;
  } else if (a === 'decline') { u.status = u.plan ? 'active' : 'declined'; u.requested = null; }
  else if (a === 'revoke') { u.status = 'revoked'; u.requested = null; }
  else if (a === 'restore') { u.status = 'active'; }
  else return res.status(400).json({ error: 'Unknown action' });
  saveDb(); res.json({ ok: true });
});
A.post('/chat/:id/message', (req, res) => {
  if (!db.users[req.params.id]) return res.status(404).json({ error: 'Not found' });
  const text = str(req.body.text, 500);
  if (!text) return res.status(400).json({ error: 'Type a message' });
  committeeMessage(req.params.id, text);
  saveDb(); res.json({ ok: true });
});
// one message to many signed-in batchmates, from Admin or from a signed-in account (e.g. the core committee Gmail) so people can reply
A.post('/broadcast', (req, res) => {
  const text = str(req.body.text, 500);
  if (!text) return res.status(400).json({ error: 'Type a message' });
  const from = req.body.from === COMMITTEE ? COMMITTEE : db.users[req.body.from] ? req.body.from : null;
  if (!from) return res.status(400).json({ error: 'Choose who it is from' });
  const to = ['unregistered', 'registered', 'all'].includes(req.body.to) ? req.body.to : 'unregistered';
  const now = Date.now();
  const list = Object.values(db.users).filter(u => u.id !== from && (u.approval || 'approved') === 'approved' && !(u.blockedUntil && u.blockedUntil > now))
    .filter(u => to === 'all' || (to === 'registered') === !!rsvpOfUser(u.id));
  if (from !== COMMITTEE) { const cu = (db.chat.users[from] ||= { consentAt: null, status: 'none', plan: null, limit: 0, used: 0, requestedAt: null }); if (!cu.consentAt) cu.consentAt = now; if (cu.status === 'revoked') cu.status = 'active'; }
  list.forEach((u, i) => db.chat.messages.push({ id: newId(), from, to: u.id, text, t: now + i, read: false }));
  saveDb(); res.json({ ok: true, sent: list.length });
});
A.delete('/chat/messages/:id', (req, res) => {
  db.chat.messages = db.chat.messages.filter(m => m.id !== req.params.id);
  saveDb(); res.json({ ok: true });
});

// plan
A.put('/schedule', (req, res) => {
  if (!Array.isArray(req.body.items)) return res.status(400).json({ error: 'items required' });
  db.schedule = req.body.items.slice(0, 60).map(x => ({
    id: str(x.id, 20) || newId(), day: x.day === 2 || x.day === '2' ? 2 : 1,
    time: str(x.time, 20), title: str(x.title, 80), note: str(x.note, 160), tag: str(x.tag, 30)
  })).filter(x => x.title);
  saveDb(); res.json({ ok: true });
});
A.post('/tasks', (req, res) => {
  const title = str(req.body.title, 120);
  if (!title || !findElection(req.body.electionId)) return res.status(400).json({ error: 'Title and team are required' });
  db.tasks.push({ id: newId(), electionId: req.body.electionId, title, status: 'todo' });
  saveDb(); res.json({ ok: true });
});
A.put('/tasks/:id', (req, res) => {
  const t = db.tasks.find(x => x.id === req.params.id);
  if (!t) return res.status(404).json({ error: 'Not found' });
  if (['todo', 'doing', 'done'].includes(req.body.status)) t.status = req.body.status;
  if (str(req.body.title, 120)) t.title = str(req.body.title, 120);
  saveDb(); res.json({ ok: true });
});
A.delete('/tasks/:id', (req, res) => {
  db.tasks = db.tasks.filter(t => t.id !== req.params.id);
  saveDb(); res.json({ ok: true });
});

app.use('/api/admin', A);
app.get('/admin', (req, res) => res.sendFile(path.join(__dirname, 'public', 'admin.html')));
app.get('/healthz', (req, res) => res.send('ok'));
app.use((err, req, res, next) => res.status(400).json({ error: err.message || 'Something went wrong' }));

// Venue options researched from venue and hotel listings (Nov 2026). Prices and capacities are indicative; confirm with each venue.
const VENUES_2026 = [
  { name: 'Radisson Blu Resort', area: 'Rushikonda · Beach Road', type: 'Beachfront 5-star resort', capacity: '100 – 2,000 guests', plate: 'from ~₹2,000 / plate', stay: 'Rooms on site', why: 'Ocean-view outdoor lawns and indoor halls; pool and bar.', link: 'https://www.radissonhotels.com/en-us/hotels/radisson-blu-resort-visakhapatnam/meeting-events', photo: 'Aerial_view_of_Rushikonda_beach.jpg', credit: 'Rushikonda beach · iMahesh' },
  { name: 'The Bheemli Resort (Accor)', area: 'Bheemili Beach', type: 'Beach resort', capacity: 'Lawns 500 – 2,000 seated', plate: 'On request', stay: 'Rooms on site', why: 'Quiet beachfront away from the city, with four lawns and two halls.', link: 'https://weddingz.in/visakhapatnam/the-bheemli-resort-beach-road/', photo: 'Novotel_beach_resort_at_Bheemunipatnam.jpg', credit: 'Beach resort at Bheemunipatnam' },
  { name: 'Sai Priya Beach Resort', area: 'Rushikonda Beach', type: 'Beach resort', capacity: 'Halls up to ~600 guests', plate: '~₹950 veg · ~₹1,100 non-veg', stay: 'Rooms on site', why: 'Right on Rushikonda beach, with a pool, two restaurants and a bar.', link: 'https://www.wedmegood.com/wedding-venues/Sai-Priya-Beach-Resort-741500', photo: 'Rushikonda_beach_view_001.jpg', credit: 'Rushikonda beach · Amit Chattopadhyay' },
  { name: 'Sunray Village Resort', area: 'Savaravilli, near Bheemili', type: 'Village-style resort', capacity: 'Lawns 150 – 2,000 guests', plate: '~₹1,750 / plate', stay: 'Cottages from ~₹3,500 / night', why: 'Green, rustic setting that suits an overnight stay.', link: 'https://weddingwire.in/wedding-lawns-farmhouses/sunray-village-resort--e326267', photo: 'Bheemili22092018.jpg', credit: 'Bheemili beach road' },
  { name: 'Palm Beach Hotel', area: 'Beach Road', type: 'Beachside hotel', capacity: 'Hall 70 – 350 · beach 500 – 1,000', plate: '~₹950 / plate', stay: 'Rooms on site', why: 'In the city, with a private beach area for a night party.', link: 'https://venuelook.com/wedding-venues-in-visakhapatnam/venuetype/resorts', photo: '(Bay_of_Bengal)_Beach_View_from_Tenneti_Park_07.JPG', credit: 'Beach Road, Tenneti Park · Adityamadhav83' },
  { name: 'Gateway Beach Road (Taj)', area: 'Beach Road', type: 'City beachfront hotel', capacity: 'Open-air venue up to 500', plate: 'On request', stay: 'Rooms on site', why: 'Central location, easy for families coming in for the day.', link: 'https://www.tajhotels.com/en-in/gateway/beach-road-visakhapatnam/meetings-and-events/', photo: 'Vizag_View_from_Kailasagiri.jpg', credit: 'Beach Road from Kailasagiri' },
  { name: 'Senora Beach Resort', area: 'Bheemili', type: 'Beach resort', capacity: 'Lawns 500+ guests', plate: 'On request', stay: 'Rooms on site', why: 'Family-friendly resort close to Bheemili beach.', link: 'https://spalba.com/properties/senora-beach-resort-5603/-19581', photo: 'Noon_time_view_at_Bheemunipatnam_beach_04.jpg', credit: 'Bheemili beach · Adityamadhav83' },
  { name: 'Hayagreeva Resorts', area: 'Visakhapatnam', type: 'Resort with lawns', capacity: 'Lawns 250 – 1,300 guests', plate: '~₹295 – 472 / plate', stay: 'Rooms on site', why: 'Budget-friendly, with big lawns and parking for 500 cars.', link: 'https://www.weddingbazaar.com/wedding-venues/visakhapatnam/hayagreeva-resorts', photo: 'Dolphins_nose_hill_at_Vizag.jpg', credit: 'Visakhapatnam coast, Dolphin\'s Nose' }
];
function applyVenueList() {
  if (db.venueList === 2) return;
  const v = db.elections.find(e => e.id === 'venue');
  if (v) {
    // keep every existing venue and all votes; add the new options and attach details where the name matches
    const norm = x => x.toLowerCase().replace(/[^a-z]/g, '');
    const join = currentSlot() + 1;
    for (const x of VENUES_2026) {
      const info = { area: x.area, type: x.type, capacity: x.capacity, plate: x.plate, stay: x.stay, why: x.why, link: x.link, photo: x.photo || '', credit: x.credit || '' };
      const have = v.candidates.find(c => norm(c.name).startsWith(norm(x.name).slice(0, 10)));
      if (have) { if (!have.info) have.info = info; }
      else v.candidates.push({ ...cand(x.name, x.area), info, joinSlot: join });
    }
  }
  db.venueList = 2;
}

// Service partners researched from listing sites (Nov 2026). Rates are indicative; confirm with each vendor.
const VENDOR_POLLS = [
  { id: 'transport', match: /transport/i,
    options: [
      { name: 'TransRentals', area: 'RK Beach Road', type: 'Bus & tempo traveller hire', facts: [['Fleet', '12-seat tempo to 45-seat AC coach'], ['Rate', '~₹18/km tempo · ~₹40/km coach'], ['Local', '8-hour package from ~₹3,500']], why: 'Every bus size with driver; good for airport and station pickups.', link: 'https://transrentals.in/bus-rental/visakhapatnam/rk-beach' },
      { name: 'Clear Car Rental', area: 'Visakhapatnam', type: 'Bus & car rental', facts: [['Fleet', '13-seat to 55-seat Volvo'], ['Coach', '40-seater 2+2 with luggage space']], why: 'Big coaches for moving the whole batch in one go.', link: 'https://www.clearcarrental.com/bus-rental-visakhapatnam' },
      { name: 'ChikuCab', area: 'Visakhapatnam', type: 'Tempo traveller hire', facts: [['Fleet', '9 to 20-seat tempo travellers']], why: 'Smaller vans for families and pickups from different towns.', link: 'https://chikucab.com/tempo-traveller-visakhapatnam.html' },
      { name: 'zingbus', area: 'Visakhapatnam', type: 'Group bus charter', facts: [['Service', 'Charter for any route or group size']], why: 'Useful for batchmates coming in groups from Hyderabad and other cities.', link: 'https://www.zingbus.com/bus-tickets/visakhapatnam-bus-booking-online' },
      { name: 'Vaishnavi Tours & Travels', area: 'Visakhapatnam', type: 'Local travels', facts: [['Fleet', 'Cars up to Force Traveller']], why: 'Local operator for cars and mini-bus runs.', link: 'https://www.trodly.com/partner/VaishnaviToursVizag' }
    ] },
  { id: 'media', match: /photo|video|media/i,
    options: [
      { name: 'Somesh Photography', area: 'MVP Colony', type: 'Photo & video studio', facts: [['Covers', 'Traditional, candid, cinematic, drone'], ['Price', 'from ~₹90,000']], why: 'Full team that also travels with the group.', link: 'https://www.weddingwire.in/wedding-photographers/somesh-photography-vizag--e301767' },
      { name: 'Mythri Studios', area: 'Visakhapatnam', type: 'Photo & video studio', facts: [['Covers', 'Candid, cinematic, drone, live screening']], why: 'Award-winning team; live screening on a big screen at the event.', link: 'https://www.weddingwire.in/wedding-photographers/mythri-studios--e452958' },
      { name: 'Naidu Photography', area: 'Visakhapatnam', type: 'Photographer', facts: [['Price', '~₹80,000/day photo + video'], ['Photo only', '~₹40,000/day']], why: 'Candid photos plus a cinematic video of the day.', link: 'https://www.wedmegood.com/profile/Naidu-Photography-1195677' },
      { name: 'Studio Stories', area: 'Ram Nagar', type: 'Photo & video studio', facts: [['Covers', 'Photography & videography']], why: 'Well-reviewed local team for events.', link: 'https://www.wedmegood.com/profile/Studio-Stories-Photography-and-Videography-4517312' },
      { name: '35mm Arts', area: 'Visakhapatnam', type: 'Cinematic films', facts: [['Covers', 'Photos & cinematic films']], why: 'Known for story-style cinematic videos.', link: 'https://www.wedmegood.com/profile/35mm-Arts-580697' },
      { name: 'Arrow Photography', area: 'Visakhapatnam', type: 'Photographer', facts: [['Candid', '~₹20,000/day']], why: 'Budget-friendly candid coverage.', link: 'https://www.weddingbazaar.com/wedding-photographers/visakhapatnam/arrow-photography' }
    ] }
];
function applyVendorPolls() {
  if (db.vendorPolls === 2) return;
  // like the venue poll: keep everything that is there and add the researched options (0 votes)
  const join = currentSlot() + 1, norm = x => x.toLowerCase().replace(/[^a-z0-9]/g, '');
  for (const P of VENDOR_POLLS) {
    const e = db.elections.find(x => x.id === P.id) || db.elections.find(x => x.kind === 'role' && P.match.test(x.title));
    if (!e) continue;
    for (const x of P.options) {
      if (e.candidates.some(c => norm(c.name) === norm(x.name))) continue;
      e.candidates.push({ ...cand(x.name, x.area), joinSlot: join, info: { area: x.area, type: x.type, facts: x.facts, why: x.why, link: x.link } });
    }
  }
  db.vendorPolls = 2;
}

// 28 Nov 2026: in the coordinator race, Vijay and Chandra are out; their votes are frozen at today's numbers
// 28 Nov 2026: the final fight closes 30 minutes after this version starts (admin can change it in Elections)
// 28 Nov 2026: the Core Committee pauses the app until January 2027 (switch it back on in Admin → Settings)
function applyPause() {
  if (db.pause1 === 1) return;
  db.settings.frozen = true; db.pause1 = 1; saveDb();
}
function applyClose30() {
  if (db.close30 === 1) return;
  const e = db.elections.find(x => x.candidates.some(c => c.frozen != null));
  if (e) { e.closesAt = Date.now() + 30 * 60000; if (e.status === 'closed') e.status = 'live'; }
  db.close30 = 1; saveDb();
}
function applyFreeze() {
  if (db.freeze1 === 1) return;
  const slot = currentSlot();
  for (const e of db.elections) {
    const out = e.candidates.filter(c => /^(vijay|chandra)\b/i.test(String(c.name).trim()));
    if (out.length < 2 || !e.candidates.some(c => /^naveen\b/i.test(c.name)) || !e.candidates.some(c => /^narendra\b/i.test(c.name))) continue;
    const view = electionView(e, null, slot, true);
    for (const c of out) { const v = view.candidates.find(x => x.id === c.id); c.frozen = v ? v.votes : 0; }
  }
  db.freeze1 = 1; saveDb();
}
// confirmed on 24 Nov 2026: the Core Committee leads the event; Pixel Photography Vizag does photos and video
const CORE_EMAIL = 'corecommitte.tpist.reunion@gmail.com';
function applyConfirmations() {
  if (db.confirm2 === 1) return;
  const norm = x => x.toLowerCase().replace(/[^a-z0-9]/g, '');
  const confirm = (e, name, extra = {}) => {
    let c = e.candidates.find(x => norm(x.name) === norm(name));
    if (!c) { c = { ...cand(name), joinSlot: currentSlot() + 1, ...extra }; e.candidates.push(c); }
    e.confirmedId = c.id;
  };
  const top = db.elections.find(e => e.id === 'overall');
  if (top) { confirm(top, 'Core Committee'); top.team = []; top.contact = CORE_EMAIL; }
  const media = db.elections.find(e => e.id === 'media') || db.elections.find(e => e.kind === 'role' && /photo|video|media/i.test(e.title));
  if (media) { confirm(media, 'Pixel Photography Vizag', { info: { area: 'Pedawaltair', type: 'Photo & video studio', facts: [['Covers', 'Traditional & candid photography, videography'], ['Rating', '5.0 on Google']], why: 'Confirmed by the committee for the reunion.', link: 'https://share.google/Cv8F5PsvKpDlXZjS4' } }); }
  db.confirm2 = 1; saveDb();
}
// the schedule no longer mentions passes (Platinum / Gold / Silver)
const SCHED_FIX = {
  'Platinum guests walk the red carpet with a personal announcement and photo wall': 'Walk the red carpet with a personal announcement and photo wall',
  'Collect your badge and welcome kit. Gold guests get a personal welcome': 'Collect your badge and welcome kit',
  'Lamp lighting and felicitation of our faculty. Platinum guests seated in the front row': 'Lamp lighting and felicitation of our faculty',
  'Platinum guests share their journey and views on stage (5 minutes each)': 'Batchmates share their journey and views on stage (5 minutes each)',
  'Platinum guests present the services they offer to society': 'Batchmates present the services they offer to society',
  'Gold shout-outs on stage, then quick intros from everyone': 'Shout-outs on stage, then quick intros from everyone',
  'Professional portraits for Platinum; photos with faculty for Gold': 'Professional portraits and photos with faculty',
  'Front rows reserved for Platinum, next rows for Gold': 'Songs, dance and performances by batchmates',
  'Priority rooms for Platinum, then Gold': 'Rooms arranged by the Hospitality team',
  'Dedicated drops for Platinum guests': 'Drops arranged by the Transport team'
};
function applySchedNoPass() {
  if (db.schedNoPass === 1) return;
  for (const it of db.schedule || []) {
    if (SCHED_FIX[it.note]) it.note = SCHED_FIX[it.note];
    if (/platinum|gold|silver|pass/i.test(it.tag || '')) it.tag = '';
  }
  db.schedNoPass = 1; saveDb();
}
function applyApprovalInit() {
  if (db.approvalInit === 1) return;
  for (const u of Object.values(db.users)) if (!u.approval) u.approval = 'approved'; // everyone already in keeps access
  if (db.settings.requireApproval === undefined) db.settings.requireApproval = true;
  db.approvalInit = 1;
}
// 28 Nov 2026: the Core Committee asked for every account and all data to be deleted; only the pause page remains
async function wipeAll() {
  if (pool) { await pool.query('drop table if exists photos'); await pool.query('drop table if exists videos'); await pool.query('delete from app_state'); }
  else { try { fs.rmSync(path.join(DATA_DIR, 'photos'), { recursive: true, force: true }); } catch {} }
  const d = defaultDb();                  // new secret: every existing sign-in cookie stops working
  d.users = {}; d.rsvps = {}; d.votes = {}; d.elections = []; d.chat = { users: {}, messages: [] }; d.album = []; d.activity = {}; d.games = { start: Date.now(), best: {}, plays: {} }; d.monthVotes = {};
  d.settings.frozen = true;
  Object.assign(d, { wiped: 1, pause1: 1, close30: 1, freeze1: 1, confirm2: 1, tpistAlbum: 1, venueList: 2, vendorPolls: 2, approvalInit: 1, schedNoPass: 1 });
  db = d; await flush();
  console.log('All accounts and data deleted (Core Committee request). The app shows only the pause page.');
}
async function main() {
  db = await loadDb();
  if (db.wiped !== 1) await wipeAll();
  applyApprovalInit();
  applySchedNoPass();
  let vids = 0; for (const e of db.elections) for (const c of e.candidates) if (c.video) { delete c.video; vids++; }
  try { fs.rmSync(path.join(DATA_DIR, 'videos'), { recursive: true, force: true }); } catch {}
  if (vids) saveDb();
  applyVenueList();
  applyVendorPolls();
  applyConfirmations();
  applyFreeze();
  applyClose30();
  applyPause();
  await applyTpistAlbum();
  await flush();
  applyRevoice(); applySpread(); applySpread2(); applyRadhikaNow(); applyPrivateRadhika(); applyNaveenBack(); applyEcScript(); applyEcScript2(); applyEcScript3(); applyEcScript4(); applyEcOpen(); applyEcScript6(); applyEcScript7(); applyEcScript8(); applyEcScript9(); applyEcScript10(); applyEcScript11(); applyEcScript12(); autoRun();
  app.listen(PORT, () => {
    console.log(`Running on http://localhost:${PORT}  (admin: /admin)  storage: ${pool ? 'postgres' : 'file'}`);
    if (!process.env.ADMIN_PASSWORD) console.log('WARNING: default admin password "admin123" - set ADMIN_PASSWORD');
  });
}
for (const sig of ['SIGTERM', 'SIGINT']) {
  process.on(sig, async () => { try { if (db) await flush(); } finally { process.exit(0); } });
}
if (require.main === module) main().catch(e => { console.error(e); process.exit(1); });
module.exports = { simulate, init: async () => { db = await loadDb(); applyApprovalInit(); applySchedNoPass(); applyVenueList(); applyVendorPolls(); applyConfirmations(); applyFreeze(); applyClose30(); applyPause(); await applyTpistAlbum(); return db; }, getDb: () => db };
