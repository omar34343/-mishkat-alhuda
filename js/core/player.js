// =====================================================================
//  المشغل الصوتي للتلاوات — مستوى الآية (EveryAyah) ومستوى السورة (MP3Quran)
//  يدعم: تحديد مدى الآيات، تكرار الآية، تكرار المدى، البسملة، التحميل،
//  ويبث حدث 'mishkat:ayah' لتظليل الآية الجارية في المصحف.
// =====================================================================
import { CONFIG } from '../config.js';
import { store, $, esc, pad3, remote, Q, toast, arNum } from './util.js';

const audio = new Audio();
audio.preload = 'auto';
const next = new Audio(); // تحميل مسبق للآية التالية
let queue = [], qi = 0, rep = 0, rangeRep = 0;
let opts = { reciter: store.get('reciter', 'ayyoub'), ayahRepeat: 1, rangeRepeat: 1, mode: 'ayah' };
let meta = null;

export const reciters = CONFIG.reciters;
export const getReciter = (id = opts.reciter) => reciters.find(r => r.id === id) || reciters[0];
export function setReciter(id) { opts.reciter = id; store.set('reciter', id); }
export const currentReciter = () => opts.reciter;

const ayahUrl = (r, s, a) => `${CONFIG.everyAyahBase}${r.ayah}/${pad3(s)}${pad3(a)}.mp3`;

// ---------- مستوى السورة عبر MP3Quran ----------
let mp3List = null;
async function surahUrl(r, s) {
  if (!mp3List) {
    const d = await remote(CONFIG.mp3QuranApi);
    mp3List = d.reciters || [];
  }
  const hit = mp3List.find(x => r.match.some(m => x.name.includes(m)));
  if (!hit) throw new Error('لم يُعثر على القارئ في خدمة MP3Quran');
  // نفضّل المصحف المرتل الكامل لرواية حفص
  const ms = [...hit.moshaf].sort((a, b) => (b.surah_total || 0) - (a.surah_total || 0));
  const m = ms.find(x => String(x.surah_list).split(',').includes(String(s))) || ms[0];
  return m.server + pad3(s) + '.mp3';
}

// ---------- التشغيل ----------
/**
 * تشغيل مدى من الآيات
 * @param {number} s السورة  @param {number} a1 من آية  @param {number} a2 إلى آية
 */
export async function playRange(s, a1, a2, { ayahRepeat = 1, rangeRepeat = 1, toEndOfSurah = false } = {}) {
  meta = meta || await Q.meta();
  const r = getReciter();
  if (!r.ayah) return playSurah(s); // قارئ متاح بالسور الكاملة فقط
  const max = meta.surahs[s - 1].ayahs;
  a2 = toEndOfSurah ? max : Math.min(a2 || a1, max);
  queue = [];
  if (a1 === 1 && s !== 1 && s !== 9) queue.push({ s: 1, a: 1, bism: true, forS: s });
  for (let a = a1; a <= a2; a++) queue.push({ s, a });
  opts.ayahRepeat = Math.max(1, ayahRepeat); opts.rangeRepeat = Math.max(1, rangeRepeat); opts.mode = 'ayah';
  qi = 0; rep = 0; rangeRep = 0;
  show(); playCurrent();
}

export async function playSurah(s) {
  meta = meta || await Q.meta();
  const r = getReciter();
  opts.mode = 'surah';
  try {
    const url = await surahUrl(r, s);
    queue = [{ s, a: 0, url }]; qi = 0;
    audio.src = url;
    await audio.play();
    show();
  } catch (e) {
    toast(e.message || 'تعذّر تشغيل التلاوة');
  }
}

function playCurrent() {
  const it = queue[qi];
  if (!it) return stop();
  const r = getReciter();
  audio.src = it.url || ayahUrl(r, it.s, it.a);
  audio.play().catch(() => toast('تعذّر التشغيل — تحقق من الاتصال'));
  // تحميل مسبق
  const n = queue[qi + 1];
  if (n && !n.url) next.src = ayahUrl(r, n.s, n.a);
  if (!it.bism) document.dispatchEvent(new CustomEvent('mishkat:ayah', { detail: { s: it.s, a: it.a } }));
  updateUi();
}

audio.addEventListener('ended', () => {
  if (opts.mode === 'surah') return stop();
  const it = queue[qi];
  if (!it.bism && ++rep < opts.ayahRepeat) return playCurrent();
  rep = 0;
  qi++;
  if (qi >= queue.length) {
    if (++rangeRep < opts.rangeRepeat) { qi = queue[0].bism ? 1 : 0; return playCurrent(); }
    return stop();
  }
  playCurrent();
});
audio.addEventListener('timeupdate', () => {
  const p = $('#plProg');
  if (p && audio.duration) p.value = (audio.currentTime / audio.duration) * 100;
});
audio.addEventListener('error', () => { if (audio.src) toast('تعذّر تحميل الملف الصوتي'); });

export function stop() {
  audio.pause();
  document.dispatchEvent(new CustomEvent('mishkat:ayah', { detail: null }));
  const el = $('#player'); if (el) el.hidden = true;
}
export const isPlaying = () => !audio.paused;

// ---------- واجهة شريط المشغل ----------
function show() {
  const el = $('#player');
  el.hidden = false;
  el.innerHTML = `
    <button class="icon-btn" id="plPrev" aria-label="السابق">⏮</button>
    <button class="icon-btn" id="plToggle" aria-label="تشغيل/إيقاف">⏸</button>
    <button class="icon-btn" id="plNext" aria-label="التالي">⏭</button>
    <span class="now" id="plNow"></span>
    <input class="prog" id="plProg" type="range" min="0" max="100" value="0" aria-label="التقدم">
    <select id="plRec" aria-label="القارئ" style="width:auto">${reciters.map(r => `<option value="${r.id}" ${r.id === opts.reciter ? 'selected' : ''}>${esc(r.name)}</option>`).join('')}</select>
    <a class="btn sm" id="plDl" target="_blank" rel="noopener" download>⤓</a>
    <button class="icon-btn" id="plClose" aria-label="إغلاق">✕</button>`;
  $('#plToggle').onclick = () => { audio.paused ? audio.play() : audio.pause(); updateUi(); };
  $('#plPrev').onclick = () => { if (opts.mode === 'ayah' && qi > 0) { qi--; rep = 0; playCurrent(); } else audio.currentTime = 0; };
  $('#plNext').onclick = () => { if (opts.mode === 'ayah' && qi < queue.length - 1) { qi++; rep = 0; playCurrent(); } };
  $('#plProg').oninput = e => { if (audio.duration) audio.currentTime = audio.duration * e.target.value / 100; };
  $('#plRec').onchange = e => {
    setReciter(e.target.value);
    const it = queue[qi];
    if (!it) return;
    if (opts.mode === 'surah' || !getReciter().ayah) playSurah(it.s);
    else { if (it.bism) qi++; playCurrent(); }
  };
  $('#plClose').onclick = stop;
  updateUi();
}
function updateUi() {
  const it = queue[qi]; if (!it) return;
  const r = getReciter();
  const sname = meta?.surahs[(it.bism ? it.forS : it.s) - 1]?.ar || '';
  const now = $('#plNow');
  if (now) now.textContent = `${r.name} — ${sname}${it.a && !it.bism ? ' : ' + arNum(it.a) : it.bism ? ' (البسملة)' : ''}`;
  const tg = $('#plToggle'); if (tg) tg.textContent = audio.paused ? '▶' : '⏸';
  const dl = $('#plDl'); if (dl) { dl.href = audio.src; dl.title = 'تحميل الملف'; }
}
audio.addEventListener('play', updateUi);
audio.addEventListener('pause', updateUi);

/** تشغيل ملف صوتي خارجي واحد (متون، أذكار…) */
export function playUrl(url, label = '') {
  opts.mode = 'surah';
  queue = [{ s: 0, a: 0, url }]; qi = 0;
  audio.src = url;
  audio.play().catch(() => toast('تعذّر التشغيل'));
  show();
  const now = $('#plNow'); if (now) now.textContent = label;
}
export { audio };
