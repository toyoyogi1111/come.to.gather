// Come.to.Gather chart engine: one set of birth details, every chart.
// Western (tropical, whole sign houses), Vedic (sidereal Lahiri, whole sign),
// Human Design (Ra Uru Hu's system), Gene Keys sequences, and numerology.
// Needs Astronomy Engine (vendor/astronomy.browser.min.js) as window.Astronomy, or require() in Node.
(function (root) {
  const A = root.Astronomy || (typeof require !== 'undefined' ? require('astronomy-engine') : null);
  const norm = (x) => ((x % 360) + 360) % 360;
  const rad = Math.PI / 180;

  const SIGNS = ['Aries', 'Taurus', 'Gemini', 'Cancer', 'Leo', 'Virgo', 'Libra', 'Scorpio', 'Sagittarius', 'Capricorn', 'Aquarius', 'Pisces'];
  const RASHI = ['Mesha', 'Vrishabha', 'Mithuna', 'Karka', 'Simha', 'Kanya', 'Tula', 'Vrishchika', 'Dhanu', 'Makara', 'Kumbha', 'Meena'];
  const NAK = ['Ashwini', 'Bharani', 'Krittika', 'Rohini', 'Mrigashira', 'Ardra', 'Punarvasu', 'Pushya', 'Ashlesha', 'Magha', 'Purva Phalguni', 'Uttara Phalguni', 'Hasta', 'Chitra', 'Swati', 'Vishakha', 'Anuradha', 'Jyeshtha', 'Mula', 'Purva Ashadha', 'Uttara Ashadha', 'Shravana', 'Dhanishta', 'Shatabhisha', 'Purva Bhadrapada', 'Uttara Bhadrapada', 'Revati'];
  const NAK_LORD = ['Ketu', 'Venus', 'Sun', 'Moon', 'Mars', 'Rahu', 'Jupiter', 'Saturn', 'Mercury'];
  const DASHA_YEARS = { Ketu: 7, Venus: 20, Sun: 6, Moon: 10, Mars: 7, Rahu: 18, Jupiter: 16, Saturn: 19, Mercury: 17 };

  // Human Design: gates around the wheel, starting at 302 degrees tropical (2 Aquarius).
  const GATE_ORDER = [41, 19, 13, 49, 30, 55, 37, 63, 22, 36, 25, 17, 21, 51, 42, 3, 27, 24, 2, 23, 8, 20, 16, 35, 45, 12, 15, 52, 39, 53, 62, 56, 31, 33, 7, 4, 29, 59, 40, 64, 47, 6, 46, 18, 48, 57, 32, 50, 28, 44, 1, 43, 14, 34, 9, 5, 26, 11, 10, 58, 38, 54, 61, 60];
  const CENTERS = {
    Head: [64, 61, 63], Ajna: [47, 24, 4, 17, 43, 11], Throat: [62, 23, 56, 35, 12, 45, 33, 8, 31, 20, 16],
    G: [7, 1, 13, 10, 25, 15, 46, 2], Heart: [21, 40, 26, 51], Sacral: [5, 14, 29, 59, 9, 3, 42, 27, 34],
    Spleen: [48, 57, 44, 50, 32, 28, 18], 'Solar Plexus': [36, 22, 37, 6, 49, 55, 30], Root: [53, 60, 52, 19, 39, 41, 58, 38, 54],
  };
  const CHANNELS = [[1, 8], [2, 14], [3, 60], [4, 63], [5, 15], [6, 59], [7, 31], [9, 52], [10, 20], [10, 34], [10, 57], [11, 56], [12, 22], [13, 33], [16, 48], [17, 62], [18, 58], [19, 49], [20, 34], [20, 57], [21, 45], [23, 43], [24, 61], [25, 51], [26, 44], [27, 50], [28, 38], [29, 46], [30, 41], [32, 54], [34, 57], [35, 36], [37, 40], [39, 55], [42, 53], [47, 64]];
  const GATE_CENTER = {};
  Object.entries(CENTERS).forEach(([c, gs]) => gs.forEach((g) => (GATE_CENTER[g] = c)));
  const MOTORS = ['Sacral', 'Heart', 'Solar Plexus', 'Root'];

  const gateOf = (lon) => {
    const p = norm(lon - 302);
    const i = Math.floor(p / 5.625);
    const within = p - i * 5.625;
    const line = Math.floor(within / 0.9375) + 1;
    const color = Math.floor((within % 0.9375) / 0.15625) + 1;
    return { gate: GATE_ORDER[i], line, color };
  };

  // ---- astronomy helpers ----
  function lonOfDate(body, t) {
    if (body === 'Sun') return A.SunPosition(t).elon;
    const v = A.GeoVector(A.Body[body], t, true);
    const r = A.RotateVector(A.Rotation_EQJ_ECT(t), v);
    return norm(A.SphereFromVector(r).lon);
  }
  function trueNode(t) {
    const T = t.tt / 36525;
    const D = norm(297.8501921 + 445267.1114034 * T);
    const M = norm(357.5291092 + 35999.0502909 * T);
    const Mp = norm(134.9633964 + 477198.8675055 * T);
    const F = norm(93.272095 + 483202.0175233 * T);
    const mean = 125.0445479 - 1934.1362891 * T + 0.0020754 * T * T;
    return norm(mean - 1.4979 * Math.sin(2 * (D - F) * rad) - 0.15 * Math.sin(M * rad) - 0.1226 * Math.sin(2 * D * rad) + 0.1176 * Math.sin(2 * F * rad) - 0.0801 * Math.sin(2 * (Mp - F) * rad));
  }
  function angles(t, lat, lon) {
    const ramc = norm(A.SiderealTime(t) * 15 + lon) * rad;
    const eps = A.e_tilt(t).tobl * rad;
    const phi = lat * rad;
    const asc = norm(Math.atan2(Math.cos(ramc), -(Math.sin(ramc) * Math.cos(eps) + Math.tan(phi) * Math.sin(eps))) / rad);
    const mc = norm(Math.atan2(Math.sin(ramc), Math.cos(ramc) * Math.cos(eps)) / rad);
    return { asc, mc };
  }
  const lahiri = (t) => 23.85306 + (t.tt / 36525) * 1.39689;

  const BODIES = ['Sun', 'Moon', 'Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune', 'Pluto'];
  function positions(t) {
    const out = {};
    BODIES.forEach((b) => (out[b] = lonOfDate(b, t)));
    out['North Node'] = trueNode(t);
    out['South Node'] = norm(out['North Node'] + 180);
    return out;
  }
  function isRetro(body, t) {
    if (body === 'Sun' || body === 'Moon') return false;
    const a = lonOfDate(body, t.AddDays(-0.5)), b = lonOfDate(body, t.AddDays(0.5));
    let d = b - a; if (d > 180) d -= 360; if (d < -180) d += 360;
    return d < 0;
  }

  // ---- local birth time to UTC, using the browser's time zone history ----
  function toUTC(dateStr, timeStr, tz) {
    const [y, mo, d] = dateStr.split('-').map(Number);
    const [h, mi] = (timeStr || '12:00').split(':').map(Number);
    let guess = Date.UTC(y, mo - 1, d, h, mi);
    for (let i = 0; i < 3; i++) {
      const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(guess)).map((p) => [p.type, p.value]));
      const shown = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour % 24, +parts.minute);
      guess += Date.UTC(y, mo - 1, d, h, mi) - shown;
    }
    return new Date(guess);
  }

  const signOf = (lon) => ({ sign: SIGNS[Math.floor(norm(lon) / 30)], deg: norm(lon) % 30 });
  const fmtDeg = (d) => Math.floor(d) + '°' + String(Math.floor((d % 1) * 60)).padStart(2, '0') + "'";

  function lifePath(dateStr) {
    const red = (n, keepMaster) => { while (n > 9 && !(keepMaster && (n === 11 || n === 22 || n === 33))) n = String(n).split('').reduce((a, c) => a + +c, 0); return n; };
    const [y, m, d] = dateStr.split('-').map(Number);
    const total = red(m, true) + red(d, true) + red(y, true);
    return red(total, true);
  }
  function personalYear(dateStr, now) {
    const red = (n) => { while (n > 9) n = String(n).split('').reduce((a, c) => a + +c, 0); return n; };
    const [, m, d] = dateStr.split('-').map(Number);
    return red(red(m) + red(d) + red(now.getFullYear()));
  }

  function humanDesign(pPos, dPos) {
    const acts = [];
    const add = (pos, side) => {
      const list = ['Sun', 'Earth', 'North Node', 'South Node', 'Moon', 'Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune', 'Pluto'];
      list.forEach((b) => {
        const lon = b === 'Earth' ? norm(pos.Sun + 180) : pos[b];
        acts.push({ side, body: b, lon, ...gateOf(lon) });
      });
    };
    add(pPos, 'Personality'); add(dPos, 'Design');
    const gates = new Set(acts.map((a) => a.gate));
    const channels = CHANNELS.filter(([a, b]) => gates.has(a) && gates.has(b));
    const defined = new Set();
    channels.forEach(([a, b]) => { defined.add(GATE_CENTER[a]); defined.add(GATE_CENTER[b]); });
    // connections between defined centers
    const adj = {}; Object.keys(CENTERS).forEach((c) => (adj[c] = new Set()));
    channels.forEach(([a, b]) => { adj[GATE_CENTER[a]].add(GATE_CENTER[b]); adj[GATE_CENTER[b]].add(GATE_CENTER[a]); });
    const reach = (from) => { const seen = new Set([from]), st = [from]; while (st.length) { const c = st.pop(); adj[c].forEach((n) => { if (!seen.has(n)) { seen.add(n); st.push(n); } }); } return seen; };
    const motorToThroat = defined.has('Throat') && MOTORS.some((m) => defined.has(m) && reach('Throat').has(m));
    let type;
    if (!defined.size) type = 'Reflector';
    else if (defined.has('Sacral')) type = motorToThroat ? 'Manifesting Generator' : 'Generator';
    else if (motorToThroat) type = 'Manifestor';
    else type = 'Projector';
    let authority;
    if (type === 'Reflector') authority = 'Lunar';
    else if (defined.has('Solar Plexus')) authority = 'Emotional (Solar Plexus)';
    else if (defined.has('Sacral')) authority = 'Sacral';
    else if (defined.has('Spleen')) authority = 'Splenic';
    else if (defined.has('Heart')) authority = reach('Heart').has('Throat') && adj.Heart.has('Throat') ? 'Ego Manifested' : 'Ego Projected';
    else if (defined.has('G')) authority = 'Self-Projected';
    else authority = 'Mental (Environmental)';
    // definition: components
    const left = new Set(defined); let comps = 0;
    while (left.size) { const c = [...left][0]; reach(c).forEach((x) => left.delete(x)); comps++; }
    const definition = ['None', 'Single', 'Split', 'Triple Split', 'Quadruple Split'][comps] || 'Split';
    const pSun = acts.find((a) => a.side === 'Personality' && a.body === 'Sun');
    const pEarth = acts.find((a) => a.side === 'Personality' && a.body === 'Earth');
    const dSun = acts.find((a) => a.side === 'Design' && a.body === 'Sun');
    const dEarth = acts.find((a) => a.side === 'Design' && a.body === 'Earth');
    const profile = pSun.line + '/' + dSun.line;
    const angle = profile === '4/1' ? 'Juxtaposition' : pSun.line >= 5 ? 'Left Angle' : 'Right Angle';
    const strategy = { 'Generator': 'To respond', 'Manifesting Generator': 'To respond, then inform', 'Manifestor': 'To inform', 'Projector': 'To wait for the invitation', 'Reflector': 'To wait a lunar cycle' }[type];
    const signature = { 'Generator': ['Satisfaction', 'Frustration'], 'Manifesting Generator': ['Satisfaction', 'Frustration and anger'], 'Manifestor': ['Peace', 'Anger'], 'Projector': ['Success', 'Bitterness'], 'Reflector': ['Surprise', 'Disappointment'] }[type];
    return {
      type, strategy, authority, profile, definition, signature: signature[0], notSelf: signature[1],
      cross: { angle, gates: `${pSun.gate}/${pEarth.gate} | ${dSun.gate}/${dEarth.gate}` },
      definedCenters: Object.keys(CENTERS).filter((c) => defined.has(c)),
      openCenters: Object.keys(CENTERS).filter((c) => !defined.has(c)),
      channels: channels.map(([a, b]) => `${a}-${b}`),
      activations: acts.map(({ side, body, gate, line }) => ({ side, body, gate, line })),
    };
  }

  function geneKeys(hd) {
    const f = (side, body) => { const a = hd.activations.find((x) => x.side === side && x.body === body); return a.gate + '.' + a.line; };
    return {
      activation: { "Life's Work": f('Personality', 'Sun'), Evolution: f('Personality', 'Earth'), Radiance: f('Design', 'Sun'), Purpose: f('Design', 'Earth') },
      venus: { Attraction: f('Design', 'Moon'), IQ: f('Personality', 'Venus'), EQ: f('Personality', 'Mars'), SQ: f('Design', 'Venus'), Core: f('Design', 'Mars') },
      pearl: { Vocation: f('Design', 'Mars'), Culture: f('Design', 'Jupiter'), Pearl: f('Personality', 'Jupiter') },
    };
  }

  function vimshottari(moonSid, birth) {
    const nakLen = 360 / 27;
    const n = Math.floor(moonSid / nakLen);
    const frac = (moonSid - n * nakLen) / nakLen;
    let lordI = n % 9;
    const order = NAK_LORD;
    let start = new Date(birth.getTime() - frac * DASHA_YEARS[order[lordI]] * 365.25 * 864e5);
    const list = [];
    for (let k = 0; k < 9; k++) {
      const lord = order[(lordI + k) % 9];
      const end = new Date(start.getTime() + DASHA_YEARS[lord] * 365.25 * 864e5);
      list.push({ lord, start, end });
      start = end;
    }
    return list;
  }

  function compute({ date, time, tz, lat, lon, noTime }) {
    const birth = toUTC(date, noTime ? '12:00' : time, tz);
    const t = A.MakeTime(birth);
    const pos = positions(t);
    const ang = noTime ? null : angles(t, lat, lon);

    // Western
    const ascSign = ang ? Math.floor(ang.asc / 30) : null;
    const house = (l) => (ascSign === null ? null : ((Math.floor(norm(l) / 30) - ascSign + 12) % 12) + 1);
    const western = {
      planets: Object.entries(pos).map(([body, l]) => ({ body, lon: l, ...signOf(l), house: house(l), retro: body.includes('Node') ? false : isRetro(body, t) })),
      ascendant: ang ? { lon: ang.asc, ...signOf(ang.asc) } : null,
      midheaven: ang ? { lon: ang.mc, ...signOf(ang.mc) } : null,
    };
    const sun = pos.Sun, moon = pos.Moon;
    const day = ang ? norm(sun - ang.asc) > 180 : null; // Sun above the horizon
    if (ang) {
      const fortune = day ? norm(ang.asc + moon - sun) : norm(ang.asc + sun - moon);
      const spirit = day ? norm(ang.asc + sun - moon) : norm(ang.asc + moon - sun);
      western.lots = { Fortune: { lon: fortune, ...signOf(fortune) }, Spirit: { lon: spirit, ...signOf(spirit) } };
      western.sect = day ? 'Day chart' : 'Night chart';
    }

    // Vedic
    const ay = lahiri(t);
    const sid = (l) => norm(l - ay);
    const lagnaI = ang ? Math.floor(sid(ang.asc) / 30) : null;
    const vbodies = ['Sun', 'Moon', 'Mars', 'Mercury', 'Jupiter', 'Venus', 'Saturn'];
    const vedic = {
      ayanamsa: ay,
      lagna: ang ? { lon: sid(ang.asc), rashi: RASHI[lagnaI], sign: SIGNS[lagnaI], deg: sid(ang.asc) % 30, nakshatra: NAK[Math.floor(sid(ang.asc) / (360 / 27))] } : null,
      grahas: [...vbodies.map((b) => [b, pos[b]]), ['Rahu', pos['North Node']], ['Ketu', pos['South Node']]].map(([b, l]) => {
        const s = sid(l), si = Math.floor(s / 30);
        return { body: b, lon: s, sign: SIGNS[si], rashi: RASHI[si], deg: s % 30, nakshatra: NAK[Math.floor(s / (360 / 27))], pada: Math.floor((s % (360 / 27)) / (360 / 108)) + 1, house: lagnaI === null ? null : ((si - lagnaI + 12) % 12) + 1 };
      }),
    };
    vedic.dashas = vimshottari(sid(moon), birth);

    // Human Design: design moment is when the Sun was 88 degrees earlier.
    const target = norm(sun - 88);
    const designT = A.SearchSunLongitude(target, t.AddDays(-96), 10);
    const hd = humanDesign(pos, positions(designT));
    hd.designDate = designT.date;
    const gk = geneKeys(hd);

    return {
      input: { date, time: noTime ? null : time, tz, lat, lon, noTime: !!noTime },
      utc: birth.toISOString(),
      bigThree: { sun: signOf(sun).sign, moon: signOf(moon).sign, rising: ang ? signOf(ang.asc).sign : null },
      western, vedic, humanDesign: hd, geneKeys: gk,
      numerology: { lifePath: lifePath(date), personalYear: personalYear(date, new Date()) },
    };
  }

  const api = { compute, gateOf, toUTC, signOf, fmtDeg, SIGNS, CENTERS, CHANNELS, GATE_CENTER };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.CTGCharts = api;
})(typeof window !== 'undefined' ? window : globalThis);
