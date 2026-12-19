// Your Circle: the charts of everyone you love, saved in one place.
// Members: unlimited people, their full charts, a Phoenix reading for each, and Musubi for any two.
// Everyone: on your birthday, Musubi opens for the day as a gift.
(function () {
  const C = window.CTGCharts, L = window.MUSUBI_LIBRARY;
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const store = { get(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } } };
  const M = () => window.CTGMember || {};
  const ELEMENT = ['Fire', 'Earth', 'Air', 'Water'];
  const norm = (x) => ((x % 360) + 360) % 360;

  let people = null; // cached list for this visit
  let loadErr = '';

  // ---------- chart math ----------
  const chartOf = (b) => C.compute({ date: b.date, time: b.time, tz: b.place.tz, lat: b.place.lat, lon: b.place.lon, noTime: b.noTime });
  const midpoint = (a, b) => { const d = ((b - a + 540) % 360) - 180; return norm(a + d / 2); };
  const lonOf = (r, body) => r.western.planets.find((p) => p.body === body).lon;

  function musubi(a, b) {
    const ra = chartOf(a), rb = chartOf(b);
    const sun = C.signOf(midpoint(lonOf(ra, 'Sun'), lonOf(rb, 'Sun'))).sign;
    const moon = C.signOf(midpoint(lonOf(ra, 'Moon'), lonOf(rb, 'Moon'))).sign;
    const rising = ra.western.ascendant && rb.western.ascendant ? C.signOf(midpoint(ra.western.ascendant.lon, rb.western.ascendant.lon)).sign : null;
    const el = (s) => ELEMENT[C.SIGNS.indexOf(s) % 4];
    const gates = (r) => new Set(r.humanDesign.activations.map((x) => x.gate));
    const ga = gates(ra), gb = gates(rb);
    const links = { electromagnetic: [], companionship: [], dominance: [], compromise: [] };
    C.CHANNELS.forEach(([x, y]) => {
      const key = Math.min(x, y) + '-' + Math.max(x, y), name = L.channels[key] || key;
      const aFull = ga.has(x) && ga.has(y), bFull = gb.has(x) && gb.has(y);
      const aAny = ga.has(x) || ga.has(y), bAny = gb.has(x) || gb.has(y);
      const item = { key, name, who: '' };
      if (aFull && bFull) links.companionship.push(item);
      else if (aFull || bFull) { item.who = aFull ? 'a' : 'b'; ((aFull ? bAny : aAny) ? links.compromise : links.dominance).push(item); }
      else if ((ga.has(x) || gb.has(x)) && (ga.has(y) || gb.has(y)) && aAny && bAny) links.electromagnetic.push(item);
    });
    return { sun, moon, rising, essence: `${L.essenceImage[el(sun)]} ${L.essenceFeeds[el(moon)]}`, links, ra, rb };
  }

  // ---------- small helpers ----------
  const b64 = (o) => btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  function phoenixLink(b, gift) {
    const [y, m, d] = b.date.split('-').map(Number);
    const [h, mi] = (b.time || '12:00').split(':').map(Number);
    return location.origin + '/phoenix/#p=' + b64({ n: b.name || '', y, m, d, h, mi, unk: !!b.noTime, lat: b.place.lat, lon: b.place.lon, tz: b.place.tz, city: b.place.label, gift: gift || '' });
  }
  const today = () => { const t = new Date(); return String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0'); };
  const isBirthday = (b) => !!(b && b.date && b.date.slice(5) === today());
  const first = (n) => esc(String(n || '').split(' ')[0] || 'you');

  async function share(text, url, btn) {
    try {
      if (navigator.share) { await navigator.share({ text, url }); return; }
      await navigator.clipboard.writeText(text + ' ' + url);
      if (btn) { const t = btn.textContent; btn.textContent = 'Copied, ready to send'; setTimeout(() => (btn.textContent = t), 1800); }
    } catch (e) { /* closed the share sheet */ }
  }

  // ---------- the birth form (used for adding someone) ----------
  function personForm(prefill, onSave, onCancel) {
    const box = document.createElement('div');
    box.className = 'prompt on';
    box.style.cssText = 'display:flex;flex-direction:column;gap:12px';
    box.innerHTML = `
<label class="fld">Their name<input class="cName" autocomplete="off"></label>
<label class="fld">Who they are to you<input class="cRel" placeholder="Partner, son, best friend…" autocomplete="off"></label>
<label class="fld">Birth date<input type="date" class="cDate"></label>
<label class="fld">Birth time<input type="time" class="cTime"><small>A birth certificate has the most accurate time.</small></label>
<label class="chk"><input type="checkbox" class="cNoTime">I don't know their birth time</label>
<label class="fld">Birth city<input class="cCity" autocomplete="off" placeholder="Start typing, then tap their town"></label>
<div class="cCities" style="display:flex;flex-direction:column;gap:6px"></div>
<p style="margin:0;color:var(--soft);font-size:13px">Add people who are happy to share their birth details with you. You can remove anyone at any time.</p>
<div class="err cErr"></div>
<div style="display:flex;gap:8px"><button class="btn solid cSave" type="button">${prefill ? 'Save changes' : 'Add to my Circle'}</button>${onCancel ? '<button class="btn cCancel" type="button">Cancel</button>' : ''}</div>`;
    const q = (c) => box.querySelector(c);
    let place = prefill ? prefill.birth.place : null;
    if (prefill) {
      q('.cName').value = prefill.name || ''; q('.cRel').value = prefill.relation || ''; q('.cDate').value = prefill.birth.date;
      q('.cTime').value = prefill.birth.time || ''; q('.cNoTime').checked = !!prefill.birth.noTime; q('.cTime').disabled = !!prefill.birth.noTime; q('.cCity').value = prefill.birth.place.label;
    }
    q('.cNoTime').addEventListener('change', (e) => { q('.cTime').disabled = e.target.checked; });
    let tmr = null;
    q('.cCity').addEventListener('input', (e) => {
      place = null; clearTimeout(tmr);
      const v = e.target.value.trim(); if (v.length < 2) { q('.cCities').innerHTML = ''; return; }
      tmr = setTimeout(async () => {
        try {
          const r = await fetch('https://geocoding-api.open-meteo.com/v1/search?count=8&language=en&format=json&name=' + encodeURIComponent(v.split(',')[0]));
          const d = await r.json(); const list = q('.cCities'); list.innerHTML = '';
          (d.results || []).forEach((p) => {
            const label = [p.name, p.admin1, p.country].filter(Boolean).join(', ');
            const b = document.createElement('button'); b.type = 'button'; b.className = 'btn';
            b.style.cssText = 'flex:none;text-align:left;font-weight:600;min-height:40px;padding:8px 14px'; b.textContent = label;
            b.addEventListener('click', () => { place = { label, lat: p.latitude, lon: p.longitude, tz: p.timezone }; q('.cCity').value = label; list.innerHTML = ''; });
            list.append(b);
          });
          if (!(d.results || []).length) list.innerHTML = '<span style="color:var(--soft);font-size:14px">No matches yet. Try just the town name.</span>';
        } catch (err) { q('.cErr').textContent = 'Town search needs a connection.'; }
      }, 300);
    });
    q('.cSave').addEventListener('click', async () => {
      const name = q('.cName').value.trim();
      const birth = { name, date: q('.cDate').value, time: q('.cTime').value, noTime: q('.cNoTime').checked, place };
      if (!name) { q('.cErr').textContent = 'Please add their name.'; return; }
      if (!birth.date || !place || (!birth.time && !birth.noTime)) { q('.cErr').textContent = 'Please add their birth date, tap their town from the list, and add a time or check that you don\'t know it.'; return; }
      q('.cSave').disabled = true; q('.cErr').textContent = '';
      try { await onSave({ name, relation: q('.cRel').value.trim(), birth }); }
      catch (e) { q('.cErr').textContent = e.message || 'Please try again.'; q('.cSave').disabled = false; }
    });
    if (onCancel) q('.cCancel').addEventListener('click', onCancel);
    return box;
  }

  // ---------- Musubi view ----------
  function musubiHTML(a, b) {
    let r; try { r = musubi(a, b); } catch (e) { return '<p>Something went wrong reading these two charts.</p>'; }
    const na = first(a.name || 'You'), nb = first(b.name);
    const group = (k) => {
      const list = r.links[k]; if (!list.length) return '';
      const c = L.connect[k];
      return `<div style="padding:8px 0;border-bottom:1px solid var(--line)"><b>${c.title}</b><div style="color:var(--soft);font-size:14px;margin:2px 0 6px">${c.line}</div>
<div style="font-size:14px">${list.map((x) => `Channel of ${esc(x.name)} (${x.key})${x.who ? ', carried by ' + (x.who === 'a' ? na : nb) : ''}`).join('<br>')}</div></div>`;
    };
    return `
<div style="background:var(--plum);color:#F7E6DF;border-radius:18px;padding:16px"><small style="font-size:11px;font-weight:700;letter-spacing:.08em">ESSENCE</small>
<b style="display:block;font-family:'Libre Caslon Display',serif;font-weight:400;font-size:22px;line-height:1.2;margin-top:4px">${esc(r.essence)}</b>
<span style="display:block;margin-top:8px;font-size:13px;color:#F0D8DC">${na} and ${nb} · Musubi ${r.sun} Sun · ${r.moon} Moon${r.rising ? ' · ' + r.rising + ' Rising' : ''}</span></div>
<p style="margin:0;color:var(--soft);font-size:14px">${L.intro}</p>
<div class="sheet"><h3>What you build together</h3><p style="margin:6px 0 0;color:var(--soft)">${L.sun[r.sun]}</p></div>
<div class="sheet"><h3>What nourishes your bond</h3><p style="margin:6px 0 0;color:var(--soft)">${L.moon[r.moon]}</p></div>
${r.rising ? `<div class="sheet"><h3>How the world meets you two</h3><p style="margin:6px 0 0;color:var(--soft)">${L.rising[r.rising]}</p></div>` : '<div class="sheet"><h3>How the world meets you two</h3><p style="margin:6px 0 0;color:var(--soft)">Add both birth times to see your Musubi Rising.</p></div>'}
<div class="sheet"><h3>How your designs connect</h3><div style="color:var(--soft);font-size:14px;margin-top:4px">${r.ra.humanDesign.type} and ${r.rb.humanDesign.type}</div>${['electromagnetic', 'companionship', 'dominance', 'compromise'].map(group).join('') || '<p style="margin:6px 0 0;color:var(--soft)">No channels connect directly, which leaves lots of open space for each of you to be yourselves.</p>'}</div>
<div class="gate" style="margin-top:0"><b>Go deeper together</b>${L.closing}<br><button type="button" class="goUnity">See the reading</button></div>`;
  }
  function openMusubi(section, a, b) {
    const box = section.querySelector('.muBox');
    box.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:baseline"><div class="eyebrow">Musubi</div><button type="button" class="muClose" style="border:0;background:none;color:var(--rose);font-weight:700">Close</button></div>` + musubiHTML(a, b);
    box.hidden = false;
    box.querySelector('.muClose').addEventListener('click', () => { box.hidden = true; box.innerHTML = ''; });
    const u = box.querySelector('.goUnity'); if (u) u.addEventListener('click', () => { location.hash = '#offerings'; location.reload(); });
    box.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // ---------- section ----------
  function mount(host, viewing) {
    const old = $('#circleSec', host); if (old) old.remove();
    if (viewing || !C || !L) return;
    const me = store.get('ctg-birth');
    const member = !!M().active;
    const sec = document.createElement('section');
    sec.id = 'circleSec';
    sec.style.cssText = 'display:flex;flex-direction:column;gap:12px;margin-top:8px';
    host.append(sec);
    if (member) return renderMember(sec, me);
    if (isBirthday(me)) return renderBirthday(sec, me);
  }

  function renderBirthday(sec, me) {
    sec.innerHTML = `<div class="eyebrow">A birthday gift</div><h2 style="font-size:26px">Happy birthday, ${first(me.name)}</h2>
<p style="margin:0;color:var(--soft)">${esc(L.birthday)}</p><div class="formBox"></div><div class="muBox" style="display:flex;flex-direction:column;gap:12px" hidden></div>`;
    sec.querySelector('.formBox').append(personForm(null, async (p) => { openMusubi(sec, me, { ...p.birth, name: p.name }); }));
    sec.querySelector('.cSave').textContent = 'See our Musubi';
    sec.querySelector('.cRel').closest('label').remove();
  }

  async function renderMember(sec, me) {
    sec.innerHTML = `<div class="eyebrow">Your Circle</div>
<h2 style="font-size:28px">Everyone you love, in one place</h2>
<p style="margin:0;color:var(--soft)">Save your people once. Tap anyone to see their charts, their Phoenix reading, or the Musubi you make together.</p>
<div class="list" style="display:flex;flex-direction:column;gap:10px"><p style="color:var(--soft)">Gathering your Circle…</p></div>
<div class="muBox" style="display:flex;flex-direction:column;gap:12px" hidden></div>
<div class="addBox"></div>
<div class="sheet" style="min-height:0"><h3>Your member link</h3><p style="margin:6px 0 10px;color:var(--soft);font-size:14px">Open this link on any phone or computer to bring your charts and your Circle with you. Keep it private, like a key.</p>
<div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn copyLink" type="button" style="flex:none">Copy my link</button>${M().portal ? `<a class="btn" style="flex:none;text-decoration:none;text-align:center" href="${esc(M().portal)}" target="_blank" rel="noopener">Manage membership</a>` : ''}</div></div>`;
    sec.querySelector('.copyLink').addEventListener('click', async (e) => {
      try { await navigator.clipboard.writeText(M().link()); e.target.textContent = 'Copied'; } catch (err) { prompt('Your member link:', M().link()); }
      setTimeout(() => (e.target.textContent = 'Copy my link'), 1800);
    });
    showAdd(sec);
    if (people === null) {
      try { people = await M().circle.list(); loadErr = ''; } catch (e) { loadErr = e.message; people = null; }
    }
    drawList(sec, me);
  }

  function showAdd(sec) {
    const box = sec.querySelector('.addBox');
    box.innerHTML = '<button class="btn solid addBtn" type="button" style="width:100%">Add someone to my Circle</button>';
    box.querySelector('.addBtn').addEventListener('click', () => {
      box.innerHTML = '';
      box.append(personForm(null, async (p) => {
        const saved = await M().circle.add(p);
        (people = people || []).push(saved);
        showAdd(sec); drawList(sec, store.get('ctg-birth'));
      }, () => showAdd(sec)));
    });
  }

  function drawList(sec, me) {
    const list = sec.querySelector('.list');
    if (loadErr) { list.innerHTML = `<p style="color:var(--soft)">${esc(loadErr)}</p>`; return; }
    if (!people || !people.length) { list.innerHTML = '<p style="margin:0;color:var(--soft)">Your Circle is ready for its first person. Who comes to mind?</p>'; return; }
    list.innerHTML = '';
    people.forEach((p) => {
      let sum = ''; try { const r = chartOf(p.birth); sum = `${r.bigThree.sun} Sun · ${r.humanDesign.type} ${r.humanDesign.profile}`; } catch (e) {}
      const card = document.createElement('div');
      card.className = 'sheet'; card.style.minHeight = '0';
      card.innerHTML = `<div style="display:flex;justify-content:space-between;gap:8px;align-items:baseline"><h3>${esc(p.name)}</h3><span style="color:var(--soft);font-size:13px">${esc(p.relation)}</span></div>
<div style="color:var(--soft);font-size:14px">${esc(sum)}</div>
<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:10px">
<button class="btn" data-a="charts" type="button" style="flex:none;min-height:38px;padding:8px 14px">Charts</button>
<button class="btn" data-a="phoenix" type="button" style="flex:none;min-height:38px;padding:8px 14px">Phoenix</button>
<button class="btn" data-a="musubi" type="button" style="flex:none;min-height:38px;padding:8px 14px">Musubi</button>
<button class="btn" data-a="gift" type="button" style="flex:none;min-height:38px;padding:8px 14px">Send them a gift</button>
<button data-a="edit" type="button" style="border:0;background:none;color:var(--rose);font-weight:700">Edit</button>
</div><div class="pick"></div><div class="editBox"></div>`;
      card.querySelectorAll('[data-a]').forEach((b) => b.addEventListener('click', () => act(b.dataset.a, p, card, sec, me, b)));
      list.append(card);
    });
  }

  function act(a, p, card, sec, me, btn) {
    const pb = { ...p.birth, name: p.name };
    if (a === 'charts') return window.CTGChartsUI && window.CTGChartsUI.view(pb);
    if (a === 'phoenix') return window.open(phoenixLink(pb), '_blank', 'noopener');
    if (a === 'gift') {
      const from = (me && me.name) || M().name || '';
      return share(`${first(p.name)}, I made you something: your Phoenix Mirror reading for 2027.`, phoenixLink(pb, from), btn);
    }
    if (a === 'musubi') {
      const others = [...(me ? [{ id: 'me', name: 'Me', birth: me }] : []), ...people.filter((x) => x.id !== p.id)];
      if (others.length === 1) return openMusubi(sec, { ...others[0].birth, name: others[0].id === 'me' ? me.name || 'You' : others[0].name }, pb);
      const pick = card.querySelector('.pick');
      pick.innerHTML = `<p style="margin:10px 0 6px;font-size:14px;font-weight:600">Musubi of ${esc(p.name)} and…</p><div style="display:flex;gap:6px;flex-wrap:wrap">${others.map((o, i) => `<button class="btn" data-i="${i}" type="button" style="flex:none;min-height:36px;padding:6px 12px">${esc(o.name)}</button>`).join('')}</div>`;
      pick.querySelectorAll('[data-i]').forEach((b) => b.addEventListener('click', () => {
        const o = others[+b.dataset.i]; pick.innerHTML = '';
        openMusubi(sec, { ...o.birth, name: o.id === 'me' ? (me.name || 'You') : o.name }, pb);
      }));
      return;
    }
    if (a === 'edit') {
      const box = card.querySelector('.editBox'); box.innerHTML = '';
      const f = personForm(p, async (np) => {
        await M().circle.update(p.id, np);
        Object.assign(p, np); drawList(sec, me);
      }, () => { box.innerHTML = ''; });
      const rm = document.createElement('button'); rm.type = 'button'; rm.textContent = 'Remove from my Circle';
      rm.style.cssText = 'border:0;background:none;color:var(--rose);font-weight:700;align-self:flex-start';
      rm.addEventListener('click', async () => {
        if (!confirm(`Remove ${p.name} from your Circle? Their saved birth details will be deleted.`)) return;
        await M().circle.remove(p.id); people = people.filter((x) => x.id !== p.id); drawList(sec, me);
      });
      f.append(rm); box.append(f);
    }
  }

  window.CTGCircle = { mount, musubi, reset: () => { people = null; } };
})();
