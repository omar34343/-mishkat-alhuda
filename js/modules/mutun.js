// =====================================================================
//  المتون العلمية والمنظومات — عرض الأبيات مقسّمة بالأبواب، وضع الحفظ
//  (إخفاء الشطر)، التكرار، والاستماع بصوت الشيخ بدر التركي.
// =====================================================================
import { CONFIG } from '../config.js';
import { local, store, $, $$, esc, arNum, normAr, debounce, toast } from '../core/util.js';
import { t } from '../core/i18n.js';
import * as P from '../core/player.js';

export async function mount(view, ctx) {
  const index = await local('mutun/index.json');
  if (!ctx.arg) return renderIndex(view, index);
  if (ctx.arg === 'nawawi40') { location.hash = 'hadith'; return; }
  const m = await local(`mutun/${ctx.arg}.json`);
  return renderMatn(view, m);
}

function renderIndex(view, index) {
  const order = ['التجويد', 'القراءات', 'العقيدة', 'الحديث'];
  view.innerHTML = `
  <div class="page-head"><h1>${esc(t('mutun'))}</h1><p>متون التجويد والقراءات والعقيدة والحديث، بنصّها المعتمد مقسّماً إلى أبيات وأبواب، مع وضع للحفظ والاستماع بصوت الشيخ ${esc(CONFIG.mutunReader)}</p></div>
  ${order.map(f => `<h2>${esc(f)}</h2><div class="grid">${index.filter(m => m.field === f).map(m => `
    <a class="card" href="#mutun-${m.id}" style="text-decoration:none;color:inherit">
      <h3 style="color:var(--primary)">${esc(m.title)}</h3><p class="muted small" style="margin:0">${esc(m.full)}</p>
      <p class="small" style="margin:.4em 0">${esc(m.author)}</p>
      <span class="badge">${arNum(m.count)} ${m.kind === 'poem' ? 'بيتاً' : m.kind === 'hadith' ? 'حديثاً' : 'فقرة'}</span>
      ${CONFIG.mutunAudio[m.id] ? '<span class="badge">♪ صوتي</span>' : ''}
    </a>`).join('')}</div>`).join('')}
  <div class="note" style="margin-top:18px">النصوص منقولة من «المكتبة الشاملة» عبر مستودع OpenITI المفتوح. هيكل القسم قابل للتوسّع: أضف ملف JSON جديداً في <code>data/mutun/</code> وسطراً في <code>index.json</code>.</div>`;
}

function renderMatn(view, m) {
  const st = Object.assign({ hide: 0, size: 22, cur: 0 }, store.get('matn:' + m.id, {}));
  const save = () => store.set('matn:' + m.id, st);
  const audio = CONFIG.mutunAudio[m.id];
  const yt = `https://www.youtube.com/results?search_query=${encodeURIComponent(`${CONFIG.mutunReader} ${m.title}`)}`;
  let n = 0;
  const body = m.kind === 'poem'
    ? m.sections.map((s, si) => `<section id="sec${si}"><h3 style="margin-top:22px;color:var(--accent)">${esc(s.title)}</h3>
        ${s.verses.map(([a, b]) => { n++; return `<div class="verse" data-i="${n}"><span class="n">${arNum(n)}</span><span class="h1">${esc(a)}</span><span class="h2">${esc(b)}</span></div>`; }).join('')}</section>`).join('')
    : `<div class="prose">${m.paras.map(p => `<p>${esc(p)}</p>`).join('')}</div>`;

  view.innerHTML = `
  <div class="page-head"><h1>${esc(m.title)}</h1><p>${esc(m.full)} — ${esc(m.author)}</p></div>
  <div class="card" style="margin-bottom:12px">
    <div class="row">
      <a class="btn sm" href="#mutun">→ ${esc(t('mutun'))}</a>
      ${m.kind === 'poem' ? `<select id="mtSec" style="width:auto;max-width:260px">${m.sections.map((s, i) => `<option value="${i}">${esc(s.title || 'القسم ' + (i + 1))}</option>`).join('')}</select>
      <div class="chips" id="mtHide"><button class="chip" data-h="0">النص كاملاً</button><button class="chip" data-h="2">إخفاء العجز</button><button class="chip" data-h="1">إخفاء الصدر</button></div>` : ''}
      <label class="row small">الحجم<input type="range" id="mtSize" min="16" max="36" value="${st.size}" style="width:120px"></label>
      <input type="search" id="mtFind" placeholder="${esc(t('search'))}…" style="width:180px">
    </div>
    <div class="row" style="margin-top:10px">
      <b>الاستماع بصوت الشيخ ${esc(CONFIG.mutunReader)}:</b>
      ${audio ? `<button class="btn sm primary" id="mtPlay">▶ ${esc(t('play'))}</button>` : `<span class="muted small">لم يُربط تسجيل مرخّص لهذا المتن بعد —</span>`}
      <a class="btn sm" href="${yt}" target="_blank" rel="noopener">ابحث عن التسجيل ↗</a>
      <label class="btn sm">تشغيل ملف لديك<input type="file" id="mtFile" accept="audio/*" hidden></label>
    </div>
    ${m.kind === 'poem' ? `<div class="row small muted" style="margin-top:8px">وضع الحفظ: اضغط على الشطر المخفي لإظهاره، واستخدم ↑↓ للتنقل بين الأبيات و«مسافة» لإظهار البيت الحالي.</div>` : ''}
  </div>
  <div class="card" id="mtBody" style="--fs:${st.size}px">${body}</div>
  <p class="small muted">${esc(t('source'))}: ${esc(m.source)}</p>`;

  const bodyEl = $('#mtBody');
  const applyHide = () => {
    $$('#mtHide .chip').forEach(c => c.classList.toggle('on', +c.dataset.h === st.hide));
    $$('.verse', bodyEl).forEach(v => { v.classList.toggle('hide', st.hide === 2); v.classList.toggle('hide1', st.hide === 1); });
  };
  const applySize = () => { $$('.verse, .prose p', bodyEl).forEach(el => el.style.fontSize = st.size + 'px'); };
  const setCur = (i) => {
    const vs = $$('.verse', bodyEl); if (!vs.length) return;
    st.cur = Math.max(1, Math.min(vs.length, i)); save();
    vs.forEach(v => v.classList.toggle('cur', +v.dataset.i === st.cur));
    vs[st.cur - 1].scrollIntoView({ block: 'center', behavior: 'smooth' });
  };
  applyHide(); applySize();
  if (st.cur) requestAnimationFrame(() => setCur(st.cur));

  $$('#mtHide .chip').forEach(c => c.onclick = () => { st.hide = +c.dataset.h; save(); applyHide(); });
  $('#mtSec')?.addEventListener('change', e => $('#sec' + e.target.value)?.scrollIntoView({ behavior: 'smooth' }));
  $('#mtSize').oninput = e => { st.size = +e.target.value; save(); applySize(); };
  bodyEl.addEventListener('click', e => {
    const v = e.target.closest('.verse'); if (!v) return;
    if (v.classList.contains('hide') || v.classList.contains('hide1')) { v.classList.remove('hide', 'hide1'); setTimeout(applyHide, 4000); }
    setCur(+v.dataset.i);
  });
  $('#mtFind').oninput = debounce(e => {
    const q = normAr(e.target.value); if (!q) return;
    const hit = $$('.verse, .prose p', bodyEl).find(el => normAr(el.textContent).includes(q));
    if (hit) { hit.scrollIntoView({ block: 'center', behavior: 'smooth' }); hit.classList.add('cur'); setTimeout(() => hit.classList.remove('cur'), 2500); }
    else toast('لا نتيجة');
  }, 400);
  $('#mtPlay')?.addEventListener('click', () => P.playUrl(audio, `${m.title} — ${CONFIG.mutunReader}`));
  $('#mtFile').onchange = e => { const f = e.target.files[0]; if (f) P.playUrl(URL.createObjectURL(f), `${m.title} — ${f.name}`); };
  const onKey = (e) => {
    if (/INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName)) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setCur(st.cur + 1); }
    if (e.key === 'ArrowUp') { e.preventDefault(); setCur(st.cur - 1); }
    if (e.key === ' ') { e.preventDefault(); const v = $(`.verse[data-i="${st.cur}"]`, bodyEl); v?.classList.remove('hide', 'hide1'); }
  };
  document.addEventListener('keydown', onKey);
  return () => document.removeEventListener('keydown', onKey);
}
