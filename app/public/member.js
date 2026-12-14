// Membership on this device: one private token unlocks every chart.
// Mirror clients use their voice note link, so they are members too.
(function () {
  const MEMBER_LINK = ''; // Stripe payment link for the $7 membership, filled in at launch
  const get = (k) => { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } };
  const set = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
  const M = { active: false, token: get('ctg-member') || get('ctg-token'), name: '' };

  M.check = async function () {
    if (!M.token) return;
    try {
      const r = await fetch('/api/member/' + M.token, { cache: 'no-store' });
      const d = await r.json();
      M.active = !!d.active; M.name = d.name || ''; M.kind = d.kind;
      if (d.birth && !get('ctg-birth')) set('ctg-birth', JSON.stringify(d.birth));
    } catch (e) { /* offline: keep the free view */ }
    window.CTGChartsUI && window.CTGChartsUI.render();
  };
  M.saveBirth = function (b) {
    if (!M.token || !M.active) return;
    fetch('/api/member/' + M.token + '/birth', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }).catch(() => {});
  };
  M.join = function () {
    if (MEMBER_LINK) { location.href = MEMBER_LINK; return; }
    if (window.showMail) window.showMail('I would love to become a Come.to.Gather member');
  };
  M.restore = function () {
    const v = prompt('Paste the private member link from your welcome page (or your Voice Note Mirroring link):');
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
  if (M.token) M.check(); else window.CTGChartsUI && window.CTGChartsUI.render();
})();
