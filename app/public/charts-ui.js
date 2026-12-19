// Charts tab: birth details, a free taste, and every full chart for members.
(function () {
  const C = window.CTGCharts;
  const $ = (s, r = document) => r.querySelector(s);
  const el = (tag, attrs = {}, html = '') => { const e = document.createElement(tag); Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, v)); if (html) e.innerHTML = html; return e; };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const store = { get(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} } };

  const SIGN_LINE = {
    Aries: 'brave, quick to begin, here to light the first spark', Taurus: 'steady, sensual, here to grow what lasts', Gemini: 'curious, quick-witted, here to connect ideas and people',
    Cancer: 'tender, protective, here to make a home wherever you are', Leo: 'warm, radiant, here to shine and let others shine', Virgo: 'devoted, discerning, here to tend the details with care',
    Libra: 'graceful, fair, here to bring beauty and balance', Scorpio: 'deep, magnetic, here to transform what others avoid', Sagittarius: 'free, wise, here to seek meaning and share it',
    Capricorn: 'grounded, ambitious, here to build something that matters', Aquarius: 'original, visionary, here to imagine a kinder future', Pisces: 'intuitive, dreamy, here to feel the whole ocean',
  };
  const BIG3 = { sun: ['Sun', 'Your core light'], moon: ['Moon', 'What nourishes you'], rising: ['Rising', 'How you meet the world'] };
  const TYPE_LINE = {
    'Generator': 'You are a life force builder. When something lights you up, your energy is steady and deep. Let your gut respond before you commit.',
    'Manifesting Generator': 'You are a multi-passionate builder with speed. Respond first, then move fast, and let people know what you are up to.',
    'Manifestor': 'You are here to initiate. Ideas move through you to start things. Inform the people around you and the path gets smoother.',
    'Projector': 'You are a guide who sees deeply into people and systems. Wait for the right invitation, and your wisdom lands beautifully.',
    'Reflector': 'You are a mirror of your community. Give big decisions a full moon cycle, and choose places that feel good to be in.',
  };
  const AUTH_LINE = {
    'Emotional (Solar Plexus)': 'Ride your emotional wave before deciding. Clarity comes with time, not in the moment.',
    'Sacral': 'Trust your gut sounds, the uh-huh and the uhn-uhn. Your body knows in the now.',
    'Splenic': 'Listen to the quiet first instinct. It speaks once, softly, in the moment.',
    'Ego Manifested': 'Notice what you truly want and can commit your heart to.', 'Ego Projected': 'Notice what your heart wants, and talk it through with people you trust.',
    'Self-Projected': 'Talk it out and listen to your own voice. Your direction becomes clear as you speak.',
    'Mental (Environmental)': 'Talk it through with trusted people in places that feel right, then notice what feels true.', 'Lunar': 'Give big decisions a full lunar cycle.',
  };
  const LINE_NAME = { 1: 'Investigator', 2: 'Hermit', 3: 'Experimenter (Martyr)', 4: 'Opportunist', 5: 'Heretic', 6: 'Role Model' };
  const CENTER_LINE = {
    Head: 'inspiration and questions', Ajna: 'thinking and making sense', Throat: 'voice and action', G: 'identity, love and direction', Heart: 'willpower and worth',
    Sacral: 'life force and response', Spleen: 'instinct, health and timing', 'Solar Plexus': 'emotions and feeling', Root: 'drive and pressure to move',
  };
  const LIFE_PATH = {
    1: 'The Pioneer: here to lead and begin.', 2: 'The Peacemaker: here to partner, sense and harmonize.', 3: 'The Creative: here to express, play and uplift.',
    4: 'The Builder: here to create solid foundations.', 5: 'The Free Spirit: here to explore, change and experience.', 6: 'The Nurturer: here to care for home and community.',
    7: 'The Seeker: here to go deep and find inner truth.', 8: 'The Powerhouse: here to build abundance and lead with integrity.', 9: 'The Humanitarian: here to serve, complete and let go.',
    11: 'The Intuitive (master 11): here to inspire with insight.', 22: 'The Master Builder (master 22): here to make big visions real.', 33: 'The Master Teacher (master 33): here to heal through love.',
  };

  const isMember = () => !!(window.CTGMember && window.CTGMember.active);

  // ---- bodygraph ----
  const SHAPES = {
    Head: '150,20 122,64 178,64', Ajna: '122,80 178,80 150,122', Throat: '126,142 174,142 174,186 126,186', G: '150,204 180,234 150,264 120,234',
    Heart: '194,244 226,256 200,276', Sacral: '126,302 174,302 174,346 126,346', Spleen: '50,300 50,358 98,329', 'Solar Plexus': '250,300 250,358 202,329', Root: '126,394 174,394 174,438 126,438',
  };
  const FILL = { Head: '#D9A441', Ajna: '#9CC3DC', Throat: '#33698A', G: '#D9A441', Heart: '#B8336A', Sacral: '#B8336A', Spleen: '#33698A', 'Solar Plexus': '#9CC3DC', Root: '#33698A' };
  const mid = (pts) => { const p = pts.split(' ').map((x) => x.split(',').map(Number)); return [p.reduce((a, v) => a + v[0], 0) / p.length, p.reduce((a, v) => a + v[1], 0) / p.length]; };
  function bodygraph(hd) {
    let s = '<svg viewBox="40 10 220 440" role="img" aria-label="Your bodygraph" style="width:100%;max-width:260px;display:block;margin:0 auto">';
    const pairs = new Set();
    C.CHANNELS.forEach(([a, b]) => pairs.add([C.GATE_CENTER[a], C.GATE_CENTER[b]].sort().join('|')));
    const def = new Set(hd.channels.map((c) => { const [a, b] = c.split('-').map(Number); return [C.GATE_CENTER[a], C.GATE_CENTER[b]].sort().join('|'); }));
    pairs.forEach((k) => { const [a, b] = k.split('|'); const [x1, y1] = mid(SHAPES[a]); const [x2, y2] = mid(SHAPES[b]); s += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${def.has(k) ? '#B8336A' : 'var(--line)'}" stroke-width="${def.has(k) ? 5 : 3}" stroke-linecap="round"/>`; });
    Object.entries(SHAPES).forEach(([c, p]) => { const on = hd.definedCenters.includes(c); s += `<polygon points="${p}" fill="${on ? FILL[c] : 'var(--card)'}" stroke="var(--ink)" stroke-width="1.5"><title>${c}: ${on ? 'defined' : 'open'}</title></polygon>`; });
    return s + '</svg>';
  }

  // ---- UI ----
  const host = $('#chartsView');
  if (!host) return;
  let viewing = null; // a person from Your Circle, when a member taps their charts
  const birth = () => viewing || store.get('ctg-birth');
  let tab = 'west';

  function renderForm(prefill) {
    host.innerHTML = `
<div class="eyebrow">Your charts</div>
<h2 style="font-size:30px">Every chart, one place</h2>
<p style="margin:0;color:var(--soft)">Western astrology, Vedic, Human Design, Gene Keys and your numbers, all from one set of birth details. They stay saved on this device.</p>
<div class="prompt on" style="display:flex;flex-direction:column;gap:12px">
<label class="fld">First name<input id="bName" autocomplete="given-name"></label>
<label class="fld">Birth date<input type="date" id="bDate"></label>
<label class="fld">Birth time<input type="time" id="bTime"><small>Your birth certificate has the most accurate time.</small></label>
<label class="chk"><input type="checkbox" id="bNoTime">I don't know my birth time</label>
<label class="fld">Birth city<input id="bCity" autocomplete="off" placeholder="Start typing your city"></label>
<div id="bCities" style="display:flex;flex-direction:column;gap:6px"></div>
<div class="err" id="bErr"></div>
<button class="btn solid" id="bGo" style="flex:none">Draw my charts</button>
</div>`;
    let place = prefill ? prefill.place : null;
    if (prefill) { $('#bName').value = prefill.name || ''; $('#bDate').value = prefill.date; $('#bTime').value = prefill.time || ''; $('#bNoTime').checked = !!prefill.noTime; $('#bCity').value = prefill.place.label; }
    let tmr = null;
    $('#bCity').addEventListener('input', (e) => {
      place = null; clearTimeout(tmr);
      const q = e.target.value.trim(); if (q.length < 2) { $('#bCities').innerHTML = ''; return; }
      tmr = setTimeout(async () => {
        try {
          const r = await fetch('https://geocoding-api.open-meteo.com/v1/search?count=6&language=en&format=json&name=' + encodeURIComponent(q.split(',')[0]));
          const d = await r.json(); const box = $('#bCities'); box.innerHTML = '';
          (d.results || []).forEach((p) => {
            const label = [p.name, p.admin1, p.country].filter(Boolean).join(', ');
            const b = el('button', { type: 'button', class: 'btn', style: 'flex:none;text-align:left;font-weight:600;min-height:40px;padding:8px 14px' }); b.textContent = label;
            b.addEventListener('click', () => { place = { label, lat: p.latitude, lon: p.longitude, tz: p.timezone }; $('#bCity').value = label; box.innerHTML = ''; });
            box.append(b);
          });
          if (!(d.results || []).length) box.innerHTML = '<span style="color:var(--soft);font-size:14px">No matches yet. Try just the city name.</span>';
        } catch (err) { $('#bErr').textContent = 'City search needs a connection.'; }
      }, 300);
    });
    $('#bNoTime').addEventListener('change', (e) => { $('#bTime').disabled = e.target.checked; });
    $('#bGo').addEventListener('click', () => {
      const b = { name: $('#bName').value.trim(), date: $('#bDate').value, time: $('#bTime').value, noTime: $('#bNoTime').checked, place };
      if (!b.date || !place || (!b.time && !b.noTime)) { $('#bErr').textContent = 'Please add your birth date, choose your city from the list, and add a time or check that you don\'t know it.'; return; }
      store.set('ctg-birth', b);
      if (window.CTGMember && window.CTGMember.saveBirth) window.CTGMember.saveBirth(b);
      render();
    });
  }

  function card(title, body, extra = '') { return `<div class="sheet" style="${extra}"><h3>${title}</h3>${body}</div>`; }
  const deg = (p) => `${p.sign} ${C.fmtDeg(p.deg)}`;

  function render() {
    const b = birth();
    if (!b) return renderForm();
    let r;
    try { r = C.compute({ date: b.date, time: b.time, tz: b.place.tz, lat: b.place.lat, lon: b.place.lon, noTime: b.noTime }); }
    catch (e) { host.innerHTML = '<p>Something went wrong drawing your chart.</p>'; return renderForm(b); }
    const hd = r.humanDesign, member = isMember();
    const first = b.name ? esc(b.name.split(' ')[0]) + "'s" : 'Your';
    const topBtn = viewing ? '<button id="bBack" style="border:0;background:none;color:var(--rose);font-weight:700">Back to mine</button>' : '<button id="bEdit" style="border:0;background:none;color:var(--rose);font-weight:700">Edit</button>';
    let h = `<div class="eyebrow">${first} charts</div>
<div style="display:flex;justify-content:space-between;align-items:baseline;gap:8px"><h2 style="font-size:28px">${member ? 'Every chart, one place' : 'Your free taste'}</h2>${topBtn}</div>
<div style="color:var(--soft);font-size:14px">${esc(b.date)}${b.noTime ? ', time unknown' : ' at ' + esc(b.time)} · ${esc(b.place.label)}</div>
<div class="big3">${['sun', 'moon', 'rising'].map((k) => `<button type="button" data-k="${k}"><small>${BIG3[k][0]}</small><b>${r.bigThree[k] || '?'}</b></button>`).join('')}</div>
<div class="sheet" id="b3sheet"><h3>${r.bigThree.sun} Sun</h3><p style="margin:6px 0 0;color:var(--soft)">${BIG3.sun[1]}: ${SIGN_LINE[r.bigThree.sun]}.</p></div>
${card('Human Design', `<div style="display:grid;gap:4px;margin-top:6px"><div><b>${hd.type}</b> · ${hd.profile} ${LINE_NAME[hd.profile[0]]}/${LINE_NAME[hd.profile[2]]}</div><div style="color:var(--soft)">${TYPE_LINE[hd.type]}</div><div><b>Strategy:</b> ${hd.strategy}</div><div><b>Authority:</b> ${hd.authority}. <span style="color:var(--soft)">${AUTH_LINE[hd.authority] || ''}</span></div></div>`)}`;

    if (!member) {
      h += `<div class="gate" style="margin-top:0"><b>Unlock every chart</b>Your full bodygraph, birth chart with houses and Lots, Vedic chart with nakshatras and dashas, Gene Keys sequences and your numbers, plus Your Circle: save the charts of everyone you love, unlimited Phoenix readings and Musubi for any two of you. $7 a month, and Mirror clients have it included.<br><button type="button" id="joinBtn">Become a member</button> <button type="button" id="haveLink" style="background:none;color:#F7E6DF;text-decoration:underline">I already have a member link</button></div>`;
      host.innerHTML = h; wire(r); mountCircle(); return;
    }

    const tabs = [['west', 'Western'], ['vedic', 'Vedic'], ['hd', 'Human Design'], ['gk', 'Gene Keys'], ['num', 'Numbers']];
    h += `<div class="seg" role="group" aria-label="Choose a chart" style="grid-template-columns:repeat(3,minmax(0,1fr));border-radius:22px">${tabs.map(([k, n]) => `<button data-t="${k}" aria-pressed="${k === tab}">${n}</button>`).join('')}</div><div id="tabBody" style="display:flex;flex-direction:column;gap:12px"></div>`;
    host.innerHTML = h; wire(r); showTab(r); mountCircle();
  }
  const mountCircle = () => { if (window.CTGCircle) window.CTGCircle.mount(host, viewing); };

  function showTab(r) {
    const box = $('#tabBody'); if (!box) return;
    const hd = r.humanDesign, w = r.western, v = r.vedic;
    let h = '';
    if (tab === 'west') {
      h += card('Planets', `<div class="plist" style="margin-top:8px">${w.planets.map((p) => `<div style="display:flex;justify-content:space-between;gap:8px;border-bottom:1px solid var(--line);padding:6px 0"><span><b>${p.body}</b>${p.retro ? ' ℞' : ''}</span><span>${deg(p)}${p.house ? ' · house ' + p.house : ''}</span></div>`).join('')}</div>`);
      if (w.ascendant) h += card('Angles and Lots', `<div style="display:grid;gap:4px;margin-top:6px"><div><b>Ascendant</b> ${deg(w.ascendant)}</div><div><b>Midheaven</b> ${deg(w.midheaven)}</div><div><b>Lot of Fortune</b> ${deg(w.lots.Fortune)}</div><div><b>Lot of Spirit</b> ${deg(w.lots.Spirit)}</div><div style="color:var(--soft)">${w.sect} · whole sign houses</div></div>`);
      else h += card('Angles and houses', '<p style="margin:6px 0 0;color:var(--soft)">Add your birth time to see your Rising sign, houses and Lots.</p>');
    } else if (tab === 'vedic') {
      if (v.lagna) h += card('Lagna', `<p style="margin:6px 0 0"><b>${v.lagna.sign}</b> (${v.lagna.rashi}) ${C.fmtDeg(v.lagna.deg)} · ${v.lagna.nakshatra}</p>`);
      h += card('Grahas', `<div style="margin-top:8px">${v.grahas.map((g) => `<div style="display:flex;justify-content:space-between;gap:12px;border-bottom:1px solid var(--line);padding:6px 0"><b style="flex:none;min-width:64px">${g.body}</b><span style="text-align:right">${g.sign} ${C.fmtDeg(g.deg)} · ${g.nakshatra} ${g.pada}${g.house ? ' · ' + g.house : ''}</span></div>`).join('')}</div><div style="color:var(--soft);font-size:13px;margin-top:6px">Sidereal, Lahiri ayanamsa, whole sign houses</div>`);
      const now = Date.now();
      h += card('Vimshottari dashas', `<div style="margin-top:8px">${v.dashas.map((d) => { const cur = d.start <= now && now < d.end; return `<div style="display:flex;justify-content:space-between;padding:5px 0;${cur ? 'font-weight:700;color:var(--rose)' : ''}"><span>${d.lord}${cur ? ' · now' : ''}</span><span>${d.start.getFullYear()} to ${d.end.getFullYear()}</span></div>`; }).join('')}</div>`);
    } else if (tab === 'hd') {
      h += card('Bodygraph', bodygraph(hd) + `<div style="display:grid;gap:4px;margin-top:8px"><div><b>${hd.type}</b> · ${hd.profile} · ${hd.definition}</div><div><b>Signature:</b> ${hd.signature} · <b>Not-self:</b> ${hd.notSelf}</div><div><b>Incarnation Cross:</b> ${hd.cross.angle} (${hd.cross.gates})</div></div>`);
      h += card('Centers', `<div style="margin-top:6px">${Object.keys(CENTER_LINE).map((c) => { const on = hd.definedCenters.includes(c); return `<div style="padding:5px 0;border-bottom:1px solid var(--line)"><b>${c}</b> · ${on ? 'defined' : 'open'}<div style="color:var(--soft);font-size:14px">${on ? 'A steady, reliable source of ' : 'Where you take in and amplify '}${CENTER_LINE[c]}.</div></div>`; }).join('')}</div>`);
      h += card('Channels', `<p style="margin:6px 0 0">${hd.channels.join(' · ') || 'None'}</p>`);
      h += card('Gates', `<div style="display:grid;grid-template-columns:1fr 1fr;gap:4px 12px;margin-top:6px;font-size:14px"><b>Design</b><b>Personality</b>${['Sun', 'Earth', 'North Node', 'South Node', 'Moon', 'Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune', 'Pluto'].map((bd) => { const d = hd.activations.find((a) => a.side === 'Design' && a.body === bd), p = hd.activations.find((a) => a.side === 'Personality' && a.body === bd); return `<span>${bd} ${d.gate}.${d.line}</span><span>${bd} ${p.gate}.${p.line}</span>`; }).join('')}</div>`);
    } else if (tab === 'gk') {
      const seq = (name, o) => card(name, `<div style="margin-top:6px">${Object.entries(o).map(([k, val]) => `<div style="display:flex;justify-content:space-between;padding:5px 0;border-bottom:1px solid var(--line)"><span>${k}</span><b>${val}</b></div>`).join('')}</div>`);
      h += seq('Activation Sequence', r.geneKeys.activation) + seq('Venus Sequence', r.geneKeys.venus) + seq('Pearl Sequence', r.geneKeys.pearl);
      h += '<p style="color:var(--soft);font-size:14px;margin:0">Your Gene Keys come from your Human Design gates. To go deeper into what each key is asking of you, bring them to a reading or a voice note with Toyo.</p>';
    } else if (tab === 'num') {
      h += card('Life Path ' + r.numerology.lifePath, `<p style="margin:6px 0 0;color:var(--soft)">${LIFE_PATH[r.numerology.lifePath] || ''}</p>`);
      h += card('Personal Year ' + r.numerology.personalYear, `<p style="margin:6px 0 0;color:var(--soft)">The theme of your ${new Date().getFullYear()}.</p>`);
    }
    box.innerHTML = h;
  }

  function wire(r) {
    const be = $('#bEdit'); if (be) be.addEventListener('click', () => renderForm(birth()));
    const bb = $('#bBack'); if (bb) bb.addEventListener('click', () => { viewing = null; render(); host.scrollIntoView({ behavior: 'smooth' }); });
    host.querySelectorAll('.big3 button').forEach((b) => b.addEventListener('click', () => {
      const k = b.dataset.k, s = r.bigThree[k];
      $('#b3sheet').innerHTML = s ? `<h3>${s} ${BIG3[k][0]}</h3><p style="margin:6px 0 0;color:var(--soft)">${BIG3[k][1]}: ${SIGN_LINE[s]}.</p>` : '<h3>Rising</h3><p style="margin:6px 0 0;color:var(--soft)">Add your birth time to see your Rising sign.</p>';
    }));
    host.querySelectorAll('[data-t]').forEach((b) => b.addEventListener('click', () => { tab = b.dataset.t; host.querySelectorAll('[data-t]').forEach((x) => x.setAttribute('aria-pressed', x === b)); showTab(r); }));
    const j = $('#joinBtn'); if (j) j.addEventListener('click', () => window.CTGMember && window.CTGMember.join());
    const hl = $('#haveLink'); if (hl) hl.addEventListener('click', () => window.CTGMember && window.CTGMember.restore());
  }

  // Show someone from Your Circle in the full chart view
  const view = (b) => { viewing = b; tab = 'west'; render(); host.scrollIntoView({ behavior: 'smooth' }); };
  window.CTGChartsUI = { render, view };
  render();
})();
