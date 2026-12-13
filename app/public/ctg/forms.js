// come.to.gather form renderer: draws intake + consent forms from their JSON
// definition, with a drawn signature pad. Shared by booking, forms and studio preview.

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Agreement text: "## Heading" lines and blank-line paragraphs
export function agreementHTML(text) {
  return String(text || '').split(/\n{2,}/).map(b => b.startsWith('## ') ? `<h4>${esc(b.slice(3))}</h4>` : `<p>${esc(b).replace(/\n/g, '<br>')}</p>`).join('');
}

// Renders one form into `host`. Returns { values(), signature(), validate() }.
export function renderForm(host, form, { people = 1, prefill = {} } = {}) {
  const fields = form.fields.filter(f => !f.for2 || people > 1);
  const id = k => `f_${form.slug}_${k}`;
  let html = form.intro ? `<p class="muted">${esc(form.intro)}</p>` : '';
  if (form.agreement) html += `<div class="agreement" tabindex="0">${agreementHTML(form.agreement)}</div>`;
  let lastSection = '';
  for (const f of fields) {
    if (f.section && f.section !== lastSection) { html += `<div class="section">${esc(f.section)}</div>`; lastSection = f.section; }
    const req = f.req ? ' <span class="req" aria-hidden="true">*</span>' : '';
    const help = f.help ? `<div class="help" id="${id(f.k)}_h">${esc(f.help)}</div>` : '';
    const aria = `${f.req ? ' required aria-required="true"' : ''}${f.help ? ` aria-describedby="${id(f.k)}_h"` : ''}`;
    const v = prefill[f.k] ?? '';
    switch (f.type) {
      case 'textarea':
        html += `<label class="f" for="${id(f.k)}">${esc(f.label)}${req}</label>${help}<textarea id="${id(f.k)}" data-k="${f.k}"${aria}>${esc(v)}</textarea>`; break;
      case 'select':
        html += `<label class="f" for="${id(f.k)}">${esc(f.label)}${req}</label>${help}<select id="${id(f.k)}" data-k="${f.k}"${aria}><option value="">Choose one</option>${(f.opts || []).map(o => `<option${o === v ? ' selected' : ''}>${esc(o)}</option>`).join('')}</select>`; break;
      case 'radio':
        html += `<fieldset style="border:0;padding:0;margin:0"><legend class="f" style="padding:0">${esc(f.label)}${req}</legend>${help}${(f.opts || []).map((o, i) => `<label class="check"><input type="radio" name="${id(f.k)}" data-k="${f.k}" value="${esc(o)}"${o === v ? ' checked' : ''}${i === 0 && f.req ? ' required' : ''}> ${esc(o)}</label>`).join('')}</fieldset>`; break;
      case 'checks':
        html += `<fieldset style="border:0;padding:0;margin:0"><legend class="f" style="padding:0">${esc(f.label)}${req}</legend>${help}${(f.opts || []).map(o => `<label class="check"><input type="checkbox" data-k="${f.k}" data-multi value="${esc(o)}"> ${esc(o)}</label>`).join('')}</fieldset>`; break;
      case 'checkbox':
        html += `<label class="check"><input type="checkbox" id="${id(f.k)}" data-k="${f.k}"${v ? ' checked' : ''}${aria}> <span>${esc(f.label)}${req}</span></label>${help}`; break;
      case 'signature':
        html += `<label class="f">${esc(f.label)}${req}</label><div class="help">Use your finger or mouse.</div><div class="sig" data-sig><div class="line"></div><div class="x">×</div><canvas aria-label="Signature pad"></canvas><button type="button" class="clear">Clear</button></div>`; break;
      default: {
        const t = ['email', 'tel', 'date', 'time'].includes(f.type) ? f.type : 'text';
        const ac = { name: 'name', email: 'email', phone: 'tel' }[f.k];
        html += `<label class="f" for="${id(f.k)}">${esc(f.label)}${req}</label>${help}<input type="${t}" id="${id(f.k)}" data-k="${f.k}" value="${esc(v)}"${ac ? ` autocomplete="${ac}"` : ''}${aria}>`;
      }
    }
  }
  host.innerHTML = html;

  // "I don't know this birth time" disables the matching time field
  host.querySelectorAll('[data-k$="birth_time_unknown"]').forEach(cb => {
    const t = host.querySelector(`[data-k="${cb.dataset.k.replace('_unknown', '')}"]`);
    const sync = () => { if (t) { t.disabled = cb.checked; if (cb.checked) t.value = ''; } };
    cb.addEventListener('change', sync); sync();
  });

  const pad = host.querySelector('[data-sig]') ? signaturePad(host.querySelector('[data-sig]')) : null;

  const values = () => {
    const out = {};
    for (const f of fields) {
      if (f.type === 'signature') continue;
      if (f.type === 'checks') out[f.k] = [...host.querySelectorAll(`[data-k="${f.k}"]:checked`)].map(x => x.value);
      else if (f.type === 'radio') out[f.k] = host.querySelector(`[data-k="${f.k}"]:checked`)?.value || '';
      else if (f.type === 'checkbox') out[f.k] = !!host.querySelector(`[data-k="${f.k}"]`)?.checked;
      else out[f.k] = (host.querySelector(`[data-k="${f.k}"]`)?.value || '').trim();
    }
    return out;
  };
  const validate = () => {
    const v = values(), miss = [];
    for (const f of fields) {
      if (!f.req) continue;
      if (f.type === 'signature') { if (!pad || pad.empty()) miss.push('your signature'); continue; }
      const x = v[f.k];
      if (!x || (Array.isArray(x) && !x.length)) miss.push(f.label.toLowerCase());
      else if (f.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x)) miss.push('a valid email');
    }
    return miss;
  };
  return { form, values, validate, signature: () => pad && !pad.empty() ? pad.dataURL() : null };
}

function signaturePad(box) {
  const c = box.querySelector('canvas'), ctx = c.getContext('2d');
  let drawing = false, strokes = 0, last = null;
  const size = () => {
    const r = c.getBoundingClientRect(), d = window.devicePixelRatio || 1;
    if (!r.width) return;
    const keep = strokes ? c.toDataURL() : null;
    c.width = r.width * d; c.height = r.height * d; ctx.scale(d, d);
    ctx.lineWidth = 2.4; ctx.lineCap = ctx.lineJoin = 'round'; ctx.strokeStyle = '#2A1424';
    if (keep) { const i = new Image(); i.onload = () => ctx.drawImage(i, 0, 0, r.width, r.height); i.src = keep; }
  };
  new ResizeObserver(size).observe(c);
  const pt = e => { const r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  c.addEventListener('pointerdown', e => { drawing = true; last = pt(e); c.setPointerCapture(e.pointerId); ctx.beginPath(); ctx.arc(last[0], last[1], 1.1, 0, 7); ctx.fill(); });
  c.addEventListener('pointermove', e => {
    if (!drawing) return; const p = pt(e);
    ctx.beginPath(); ctx.moveTo(...last); ctx.lineTo(...p); ctx.stroke(); last = p; strokes++;
  });
  const up = () => { drawing = false; };
  c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
  box.querySelector('.clear').addEventListener('click', () => { ctx.clearRect(0, 0, c.width, c.height); strokes = 0; });
  return {
    empty: () => strokes < 4,
    dataURL: () => {
      // Flatten onto white and shrink so the saved PNG stays small
      const o = document.createElement('canvas'); const w = Math.min(900, c.width), h = Math.round(c.height * w / c.width);
      o.width = w; o.height = h; const x = o.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.drawImage(c, 0, 0, w, h);
      return o.toDataURL('image/png');
    },
  };
}

export async function api(path, opts = {}) {
  const r = await fetch(path, { ...opts, headers: { 'content-type': 'application/json', 'x-ctg': '1', ...(opts.headers || {}) }, credentials: 'same-origin' });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(data.error || 'Something went sideways. Please try again.'); e.status = r.status; throw e; }
  return data;
}
