// =====================================================================
//  الشرح الصوتي — قراءة نص الخطوات بصوت عربي ذكوري عبر Web Speech (speechSynthesis)
//  لا يُختار صوت أنثوي تلقائياً أبداً: يُعتمد صوت معروف أنه ذكوري، أو يختاره المستخدم.
// =====================================================================
import { store } from './util.js';

const MALE = /(maged|majed|hamed|naayf|shakir|fahed|hamdan|omar|tarik|tariq|hassan|bassel|moaz|rami|saleh|taim|khalid|ahmad|male|ذكر|رجل)/i;
const FEMALE = /(zariyah|hoda|salma|laila|layla|amina|amna|rana|mouna|mona|sana|fatima|hala|noura|nora|female|zeina|mariam|sara|lana|aisha|iman|dalia|reem)/i;
export const supported = () => 'speechSynthesis' in window;
export function arabicVoices() {
  if (!supported()) return [];
  return speechSynthesis.getVoices().filter(v => /^ar/i.test(v.lang));
}
export const isMale = (v) => MALE.test(v.name) && !FEMALE.test(v.name);
export const isFemale = (v) => FEMALE.test(v.name);
/** الصوت المعتمد: اختيار المستخدم، أو أول صوت عربي معروف أنه ذكوري؛ وإلا null */
export function pickVoice() {
  const vs = arabicVoices();
  const saved = store.get('narratorVoice');
  if (saved) { const v = vs.find(x => x.voiceURI === saved || x.name === saved); if (v) return v; }
  return vs.find(isMale) || null;
}
export function onVoices(cb) { if (!supported()) return; speechSynthesis.addEventListener?.('voiceschanged', cb); setTimeout(cb, 400); }
let current = null;
export function speak(text, { onend } = {}) {
  stop();
  const v = pickVoice();
  if (!v) return false;
  const u = new SpeechSynthesisUtterance(text);
  u.voice = v; u.lang = v.lang; u.rate = 0.95; u.pitch = 0.9;
  u.onend = () => { if (current === u) { current = null; onend?.(); } };
  u.onerror = () => { if (current === u) current = null; };
  current = u;
  speechSynthesis.speak(u);
  return true;
}
export function stop() { current = null; if (supported()) speechSynthesis.cancel(); }
