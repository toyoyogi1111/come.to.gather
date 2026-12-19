// Membership on this device: one private token unlocks every chart and Your Circle.
// Joining makes the token first, then opens the $7 Stripe link with it attached,
// so the payment finds its way back to this device on its own.
(function () {
  const get = (k) => { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } };
  const set = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
  const M = { active: false, token: get('ctg-member') || get('ctg-token'), name: '', status: '', portal: '' };
  const api = (path, opts = {}) => fetch('/api/member/' + M.token + path, { cache: 'no-store', headers: { 'content-type': 'application/json' }, ...opts })
    .then(async (r) => { const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || 'Please try again.'); return d; });

  const rerender = () => { window.CTGChartsUI && window.CTGChartsUI.render(); };

  M.check = async function () {
    if (!M.token) { rerender(); return; }
    try {
      const d = await api('');
      M.active = !!d.active; M.name = d.name || ''; M.kind = d.kind; M.status = d.status || ''; M.portal = d.portal || ''; M.email = d.email || '';
      if (d.birth && !get('ctg-birth')) set('ctg-birth', JSON.stringify(d.birth));
    } catch (e) { /* offline: keep the free view */ }
    rerender();
  };
  M.saveBirth = function (b) {
    if (!M.token) return;
    api('/birth', { method: 'PUT', body: JSON.stringify(b) }).catch(() => {});
  };
  M.link = () => (M.token ? location.origin + '/#m=' + M.token : '');

  // Your Circle
  M.circle = {
    list: () => api('/circle').then((d) => d.people || []),
    add: (person) => api('/circle', { method: 'POST', body: JSON.stringify(person) }).then((d) => d.person),
    update: (id, person) => api('/circle/' + id, { method: 'PUT', body: JSON.stringify(person) }),
    remove: (id) => api('/circle/' + id, { method: 'DELETE' }),
  };

  M.join = async function () {
    let b = null; try { b = JSON.parse(get('ctg-birth') || 'null'); } catch (e) {}
    try {
      const r = await fetch('/api/member/start', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: b && b.name, birth: b }) });
      const d = await r.json();
      if (!r.ok || !d.pay_url) throw new Error(d.error || '');
      M.token = d.token; set('ctg-member', d.token);
      location.href = d.pay_url;
    } catch (e) {
      if (window.showMail) window.showMail('I would love to become a Come.to.Gather member');
      else alert((e && e.message) || 'Membership opens soon. Please check back.');
    }
  };
  M.restore = function () {
    const v = prompt('Paste your private member link:');
    if (!v) return;
    const m = v.match(/[#=\/]([A-Za-z0-9_-]{16,64})\s*$/) || v.match(/^([A-Za-z0-9_-]{16,64})$/);
    if (!m) { alert('That link did not look right. Please copy the whole link and try again.'); return; }
    M.token = m[1]; set('ctg-member', M.token); M.check();
  };

  // A member link opens the app as /#m=<token>
  const fromHash = () => {
    const h = location.hash.match(/^#m=([A-Za-z0-9_-]{16,64})$/);
    if (!h) return false;
    M.token = h[1]; set('ctg-member', M.token); history.replaceState(null, '', location.pathname + '#charts');
    const t = document.querySelector('.tabs button[data-v="chartsView"]'); if (t) t.click();
    return true;
  };
  window.addEventListener('hashchange', () => { if (fromHash()) M.check(); });
  fromHash();
  window.CTGMember = M;

  // Back from Stripe (?joined=1): Stripe tells us a moment later, so check a few times.
  if (/[?&]joined=1/.test(location.search) && M.token) {
    history.replaceState(null, '', location.pathname + '#charts');
    let n = 0;
    const tick = async () => { await M.check(); if (!M.active && ++n < 8) setTimeout(tick, 2500); };
    setTimeout(() => { const t = document.querySelector('.tabs button[data-v="chartsView"]'); if (t) t.click(); }, 0);
    tick();
  } else if (M.token) M.check(); else rerender();
})();
