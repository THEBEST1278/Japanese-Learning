/* Nihongo Dōjō — single-page app. No build step, no dependencies.
   Progress lives in localStorage on the learner's device. */
(() => {
"use strict";

const LIB = window.LIBRARY;
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fileURL = src => src.split("/").map(encodeURIComponent).join("/");
const rand = n => Math.floor(Math.random() * n);
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = rand(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const pad = n => String(n).padStart(2, "0");
const dateKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => dateKey();
const fmtTime = s => isFinite(s) ? `${Math.floor(s / 60)}:${pad(Math.floor(s % 60))}` : "0:00";
const norm = s => String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const FLAME = '<svg class="flame" viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path fill="currentColor" d="M12 1.5c1.2 4.3 6 6.4 6 12a6 6 0 0 1-12 0c0-2.6 1.3-4.4 2.6-5.6.1 2.4 1.2 3.6 2.5 3.8-1.2-3.4-.2-6.8.9-10.2z"/></svg>';

// ------------------------------------------------------------ lookups
const MODS = LIB.modules;
const MOD = Object.fromEntries(MODS.map(m => [m.id, m]));
const STAGE = Object.fromEntries(LIB.stages.map(s => [s.id, s]));
const ITEM = {};
MODS.forEach(m => [...m.items, ...(m.book ? [m.book] : [])].forEach(it => { ITEM[it.id] = { it, m }; }));
const TOTAL_ITEMS = MODS.reduce((n, m) => n + m.items.length, 0);
const APPS = LIB.apps || {};

// ------------------------------------------------------------ state
const KEY = "nihongo-dojo.v1";
const DEFAULT = () => ({
  xp: 0, done: {}, days: {}, ach: {}, mods: {}, kana: {}, cards: {}, unlock: {}, best: {},
  totals: { cards: 0, phrases: 0, lookups: 0, kana: 0 }, last: null, bestStreak: 0,
  settings: { goal: 30, theme: "auto", sound: true, rate: 1, kanaRows: "basic", kanaMode: "k2r", cardDir: "es" },
});
let S;
try { S = Object.assign(DEFAULT(), JSON.parse(localStorage.getItem(KEY) || "{}")); } catch { S = DEFAULT(); }
S.settings = Object.assign(DEFAULT().settings, S.settings);
S.totals = Object.assign(DEFAULT().totals, S.totals);
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} };
const day = (k = today()) => (S.days[k] ||= { xp: 0, c: {}, q: {} });
const dayRO = (k = today()) => S.days[k] || { xp: 0, c: {}, q: {} };

function applyTheme() {
  const t = S.settings.theme;
  if (t === "auto") document.documentElement.removeAttribute("data-theme");
  else document.documentElement.dataset.theme = t;
}
applyTheme();

// ------------------------------------------------------------ levels & ranks
const need = L => 50 + 15 * (L - 1);
function levelInfo(xp = S.xp) {
  let L = 1;
  while (xp >= need(L)) { xp -= need(L); L++; }
  return { level: L, into: xp, need: need(L) };
}
const RANKS = [
  { min: 1, k: "入", jp: "入門", name: "Nyūmon", en: "Recién llegado" },
  { min: 3, k: "習", jp: "見習い", name: "Minarai", en: "Aprendiz" },
  { min: 6, k: "生", jp: "門下生", name: "Monkasei", en: "Estudiante" },
  { min: 10, k: "弟", jp: "弟子", name: "Deshi", en: "Discípulo" },
  { min: 15, k: "輩", jp: "先輩", name: "Senpai", en: "Alumno veterano" },
  { min: 20, k: "範", jp: "師範代", name: "Shihandai", en: "Instructor asistente" },
  { min: 28, k: "師", jp: "先生", name: "Sensei", en: "Maestro" },
  { min: 38, k: "達", jp: "達人", name: "Tatsujin", en: "Experto" },
  { min: 50, k: "名", jp: "名人", name: "Meijin", en: "Gran maestro" },
];
const rankFor = L => RANKS.filter(r => L >= r.min).pop();

function streak() {
  const d = new Date();
  if (!(dayRO(dateKey(d)).xp > 0)) d.setDate(d.getDate() - 1); // today not started yet: streak still alive
  let n = 0;
  while (dayRO(dateKey(d)).xp > 0) { n++; d.setDate(d.getDate() - 1); }
  return n;
}

// ------------------------------------------------------------ sound
let actx;
function tone(notes, { type = "triangle", gap = .09, len = .35, vol = .12 } = {}) {
  if (!S.settings.sound) return;
  try {
    actx ||= new (window.AudioContext || window.webkitAudioContext)();
    const t0 = actx.currentTime + .01;
    notes.forEach((f, i) => {
      const o = actx.createOscillator(), g = actx.createGain();
      o.type = type; o.frequency.value = f;
      const t = t0 + i * gap;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(vol, t + .01);
      g.gain.exponentialRampToValueAtTime(.0001, t + len);
      o.connect(g).connect(actx.destination);
      o.start(t); o.stop(t + len + .05);
    });
  } catch {}
}
const SFX = {
  pon: () => tone([784, 1175], { gap: .07, len: .25 }),
  right: () => tone([880], { len: .18, vol: .09 }),
  wrong: () => tone([196], { type: "sine", len: .25, vol: .1 }),
  chime: () => tone([587, 659, 784, 880, 988, 1175], { gap: .1, len: .6 }),   // yo-scale run
  gong: () => tone([294, 440, 587, 880], { type: "sine", gap: .14, len: 1.2, vol: .1 }),
};

// ------------------------------------------------------------ speech
let jaVoice = null;
function pickVoice() {
  const vs = speechSynthesis.getVoices();
  jaVoice = vs.find(v => v.lang === "ja-JP") || vs.find(v => /^ja/i.test(v.lang)) || null;
}
if ("speechSynthesis" in window) { pickVoice(); speechSynthesis.onvoiceschanged = pickVoice; }
function speak(text) {
  if (!("speechSynthesis" in window)) return toast("Tu navegador no admite voz", "音");
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "ja-JP"; u.rate = .85; if (jaVoice) u.voice = jaVoice;
  speechSynthesis.speak(u);
}
const speakBtn = text => `<button class="icon-btn speak" data-speak="${esc(text)}" aria-label="Escuchar" title="Escuchar">🔊</button>`;

// ------------------------------------------------------------ petals (sakura confetti)
const cv = $("#petals"), ctx = cv.getContext("2d");
let petals = [], petalRAF = 0;
function sizeCanvas() { const r = devicePixelRatio || 1; cv.width = innerWidth * r; cv.height = innerHeight * r; ctx.setTransform(r, 0, 0, r, 0, 0); }
sizeCanvas(); addEventListener("resize", sizeCanvas);
const PETAL_COLORS = ["#f7c6d0", "#f3a7b9", "#fbd9e1", "#ee8fa6", "#ffe3ea", "#e8b84a"];
function burst(x, y, n = 28, spread = 1) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, v = (2 + Math.random() * 5) * spread;
    petals.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 3, r: Math.random() * 6.28, vr: (Math.random() - .5) * .3,
      s: 6 + Math.random() * 7, c: PETAL_COLORS[rand(PETAL_COLORS.length)], life: 0, max: 90 + rand(60), sway: Math.random() * 6 });
  }
  if (!petalRAF) petalRAF = requestAnimationFrame(petalLoop);
}
function rain(n = 70) {
  for (let i = 0; i < n; i++) {
    petals.push({ x: Math.random() * innerWidth, y: -20 - Math.random() * innerHeight * .6, vx: (Math.random() - .5) * 1.5, vy: 1 + Math.random() * 2,
      r: Math.random() * 6.28, vr: (Math.random() - .5) * .2, s: 7 + Math.random() * 8, c: PETAL_COLORS[rand(PETAL_COLORS.length)],
      life: 0, max: 260 + rand(120), sway: Math.random() * 6 });
  }
  if (!petalRAF) petalRAF = requestAnimationFrame(petalLoop);
}
function petalLoop() {
  ctx.clearRect(0, 0, innerWidth, innerHeight);
  petals = petals.filter(p => p.life < p.max && p.y < innerHeight + 30);
  for (const p of petals) {
    p.life++; p.vy += .08; p.vx *= .985; p.vy = Math.min(p.vy, 2.6);
    p.x += p.vx + Math.sin((p.life + p.sway * 10) / 14) * .8; p.y += p.vy; p.r += p.vr;
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r);
    ctx.globalAlpha = Math.min(1, (p.max - p.life) / 30);
    ctx.fillStyle = p.c; ctx.beginPath();
    const s = p.s;
    ctx.moveTo(0, -s); ctx.bezierCurveTo(s * .9, -s * .6, s * .7, s * .6, 0, s);
    ctx.bezierCurveTo(-s * .7, s * .6, -s * .9, -s * .6, -s * .15, -s * .75);
    ctx.lineTo(0, -s * .55); ctx.closePath(); ctx.fill(); ctx.restore();
  }
  petalRAF = petals.length ? requestAnimationFrame(petalLoop) : 0;
  if (!petalRAF) ctx.clearRect(0, 0, innerWidth, innerHeight);
}
const centerOf = el => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };

// ------------------------------------------------------------ toasts, floats, stamps, modals
function toast(text, k = "✓", cls = "") {
  const el = document.createElement("div");
  el.className = "toast " + cls;
  el.innerHTML = `<span class="tk">${esc(k)}</span><span>${esc(text)}</span>`;
  $("#toasts").append(el);
  setTimeout(() => { el.classList.add("out"); setTimeout(() => el.remove(), 300); }, 2600);
}
function xpFloat(n, pos) {
  if (!pos) return;
  const el = document.createElement("div");
  el.className = "xp-float"; el.textContent = `+${n} XP`;
  el.style.left = pos.x - 30 + "px"; el.style.top = pos.y - 20 + "px";
  document.body.append(el); setTimeout(() => el.remove(), 1200);
}
function stamp(host, char = "済") {
  if (!host) return;
  const r = host.getBoundingClientRect();
  const el = document.createElement("div");
  el.className = "hanko"; el.textContent = char;
  el.style.left = r.left + r.width / 2 - 46 + scrollX + "px";
  el.style.top = r.top + r.height / 2 - 46 + scrollY + "px";
  el.style.position = "absolute";
  document.body.append(el);
  host.classList.remove("thump"); void host.offsetWidth; host.classList.add("thump");
  setTimeout(() => el.remove(), 950);
}
const modalQueue = [];
function showModal(html, onOpen) {
  modalQueue.push({ html, onOpen });
  if (modalQueue.length === 1) openNextModal();
}
function openNextModal() {
  const m = modalQueue[0]; if (!m) return;
  const box = $("#modal");
  box.innerHTML = `<div class="modal-box" role="dialog" aria-modal="true">${m.html}</div>`;
  box.hidden = false;
  box.onclick = e => { if (e.target === box || e.target.closest("[data-close]")) closeModal(); };
  m.onOpen && m.onOpen(box);
  setTimeout(() => $(".btn", box)?.focus(), 50);
}
function closeModal() {
  $("#modal").hidden = true; modalQueue.shift();
  if (modalQueue.length) setTimeout(openNextModal, 200);
}
addEventListener("keydown", e => { if (e.key === "Escape" && !$("#modal").hidden) closeModal(); });

// ------------------------------------------------------------ XP, quests, achievements
function addXP(n, pos) {
  if (!n) return;
  const before = levelInfo().level;
  const d = day(), prevDay = d.xp, goal = S.settings.goal;
  S.xp += n; d.xp += n;
  const hr = new Date().getHours();
  if (hr >= 23 || hr < 3) S.best.owl = 1;
  if (hr >= 4 && hr < 7) S.best.bird = 1;
  S.bestStreak = Math.max(S.bestStreak, streak());
  xpFloat(n, pos);
  save(); renderHUD(true);
  if (prevDay < goal && d.xp >= goal) {
    setTimeout(() => {
      toast(`¡Meta diaria cumplida! Racha de ${streak()} días`, "炎", "gold");
      rain(50); SFX.chime();
    }, 400);
  }
  const after = levelInfo().level;
  if (after > before) levelUp(after);
  checkQuests(); checkAch();
}
function levelUp(L) {
  const r = rankFor(L), newRank = r.min === L;
  SFX.gong(); rain(newRank ? 120 : 70);
  showModal(`
    <div class="eyebrow">Subiste de nivel · レベルアップ</div>
    <div class="big-seal gold square" style="margin-top:14px">${r.k}</div>
    <h2>Nivel ${L}</h2>
    <p>${newRank ? `Nuevo rango: <b>${r.jp}</b> — ${r.name} (${r.en})` : `Rango: ${r.jp} · ${r.en}`}<br>Sigue así — 頑張って！</p>
    <div class="btn-row"><button class="btn btn-primary" data-close>Continuar · 続ける</button></div>`);
}

const QUESTS = [
  { id: "l1", t: "Completa 1 lección o lectura", key: "items", n: 1 },
  { id: "l3", t: "Completa 3 lecciones o lecturas", key: "items", n: 3 },
  { id: "k80", t: "Saca 80% o más en un reto de kana", key: "kana80", n: 1, go: "#/practice/kana/hiragana" },
  { id: "c20", t: "Repasa 20 tarjetas", key: "cards", n: 20, go: "#/practice/cards" },
  { id: "p10", t: "Responde 10 preguntas de frases", key: "phrases", n: 10, go: "#/practice/phrases" },
  { id: "d3", t: "Busca 3 palabras en el diccionario", key: "lookups", n: 3, go: "#/dict" },
  { id: "x50", t: "Gana 50 XP hoy", key: "xp", n: 50 },
];
const QUEST_XP = 20;
function todaysQuests(k = today()) {
  let h = 0; for (const c of k) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const r = () => (h = (h * 1103515245 + 12345) >>> 0) / 2 ** 32;
  const first = r() < .5 ? QUESTS[0] : QUESTS[1];
  const rest = QUESTS.slice(2).map(q => [r(), q]).sort((a, b) => a[0] - b[0]).slice(0, 2).map(x => x[1]);
  return [first, ...rest];
}
const questProg = (q, d = dayRO()) => Math.min(q.n, q.key === "xp" ? d.xp : (d.c[q.key] || 0));
function bump(key, n = 1) { const d = day(); d.c[key] = (d.c[key] || 0) + n; save(); checkQuests(); }
function checkQuests() {
  const d = day();
  for (const q of todaysQuests()) {
    if (d.q[q.id] || questProg(q, d) < q.n) continue;
    d.q[q.id] = 1; save();
    setTimeout(() => { toast(`Misión cumplida: ${q.t}  +${QUEST_XP} XP`, "任", "gold"); SFX.chime(); addXP(QUEST_XP); }, 700);
    if (todaysQuests().every(x => d.q[x.id])) setTimeout(() => {
      showModal(`<div class="eyebrow">Misiones completas · 皆済</div><div class="big-seal" style="margin-top:14px">皆</div>
        <h2>¡Misiones del día completadas!</h2><p>Terminaste las tres misiones de hoy. Vuelve mañana por nuevas.</p>
        <div class="btn-row"><button class="btn btn-primary" data-close>やった！</button></div>`);
      rain(90);
    }, 1600);
  }
}

const doneCount = () => Object.keys(S.done).filter(id => ITEM[id] || id.startsWith("kana-") || id.startsWith("flash-")).length;
const modDone = m => m.items.filter(it => S.done[it.id]).length;
const modComplete = m => modDone(m) === m.items.length;
const ACH = [
  { id: "first", k: "初", t: "Primer paso", d: "Completa tu primera lección", ok: () => doneCount() >= 1 },
  { id: "ten", k: "十", t: "Diez listas", d: "Completa 10 lecciones", ok: () => doneCount() >= 10 },
  { id: "fifty", k: "五", t: "Medio centenar", d: "Completa 50 lecciones", ok: () => doneCount() >= 50 },
  { id: "hundred", k: "百", t: "Cien lecciones", d: "Completa 100 lecciones", ok: () => doneCount() >= 100 },
  { id: "s3", k: "三", t: "Tres días", d: "Estudia 3 días seguidos", ok: () => streak() >= 3 },
  { id: "s7", k: "七", t: "Una semana", d: "Estudia 7 días seguidos", ok: () => streak() >= 7 },
  { id: "s30", k: "月", t: "Una luna", d: "Estudia 30 días seguidos", ok: () => streak() >= 30 },
  { id: "kana100", k: "仮", t: "Cazador de kana", d: "Acierta 100 kana", ok: () => S.totals.kana >= 100 },
  { id: "hira", k: "平", t: "Maestro del hiragana", d: "Domina los 46 hiragana básicos", ok: () => masteredCount(KANA.basic) >= 46 },
  { id: "kata", k: "片", t: "Maestro del katakana", d: "Domina los 46 katakana básicos", ok: () => masteredCount(KANA.basic.map(toKata)) >= 46 },
  { id: "perfect", k: "満", t: "Puntuación perfecta", d: "Saca 100% en un quiz", ok: () => !!S.best.perfect },
  { id: "cards200", k: "札", t: "As de las tarjetas", d: "Repasa 200 tarjetas", ok: () => S.totals.cards >= 200 },
  { id: "phr100", k: "句", t: "Libro de frases", d: "Responde 100 preguntas de frases", ok: () => S.totals.phrases >= 100 },
  { id: "dict50", k: "辞", t: "Buscador de palabras", d: "Busca 50 palabras", ok: () => S.totals.lookups >= 50 },
  { id: "tales", k: "話", t: "Cuentacuentos", d: "Lee todos los cuentos", ok: () => modComplete(MOD.stories) },
  { id: "ear", k: "耳", t: "Buen oído", d: "Termina un curso de audio de la NHK", ok: () => ["anna", "cuong", "yasashii", "miamor"].some(id => modComplete(MOD[id])) },
  { id: "grammar", k: "文", t: "Gramático", d: "Lee toda la gramática básica", ok: () => modComplete(MOD.grammar) },
  { id: "exam", k: "試", t: "Examinado", d: "Haz un examen de muestra del Noken", ok: () => MODS.some(m => m.exam && m.items[1] && S.done[m.items[1].id] && S.done[m.items[2].id]) },
  { id: "owl", k: "夜", t: "Búho nocturno", d: "Estudia después de las 11 pm", ok: () => !!S.best.owl },
  { id: "bird", k: "朝", t: "Madrugador", d: "Estudia antes de las 7 am", ok: () => !!S.best.bird },
  { id: "xp1k", k: "千", t: "Mil XP", d: "Gana 1,000 XP", ok: () => S.xp >= 1000 },
  { id: "garden", k: "芽", t: "Jardín de kana", d: "Completa todas las metas de Mebae", ok: () => !!MOD.mebae && modComplete(MOD.mebae) },
  { id: "kanji50", k: "字", t: "Brotes de kanji", d: "Planta 50 kanji en Mebae Kanji", ok: () => !!S.done["app-kanji-3"] },
  { id: "xp5k", k: "万", t: "Cinco mil XP", d: "Gana 5,000 XP", ok: () => S.xp >= 5000 },
];
function checkAch() {
  ACH.forEach((a, i) => {
    if (S.ach[a.id] || !a.ok()) return;
    S.ach[a.id] = Date.now(); save();
    setTimeout(() => { toast(`Omamori conseguido: ${a.t}`, a.k, "gold"); SFX.chime(); }, 900 + i * 50);
  });
}

// ------------------------------------------------------------ completing items
function complete(id, el, { silent = false } = {}) {
  if (S.done[id]) return false;
  const ref = ITEM[id];
  S.done[id] = Date.now();
  const xp = ref ? ref.it.xp : 25;
  day(); bump("items");
  if (el) { stamp(el); burst(centerOf(el).x, centerOf(el).y, 26); }
  if (!silent) SFX.pon();
  addXP(xp, el ? centerOf(el) : null);
  if (ref) {
    const m = ref.m;
    if (m.items.includes(ref.it) && modComplete(m) && !S.mods[m.id]) {
      S.mods[m.id] = Date.now(); save();
      setTimeout(() => moduleComplete(m), 900);
    }
  }
  return true;
}
function uncomplete(id) {
  if (!S.done[id]) return;
  delete S.done[id];
  const ref = ITEM[id];
  const xp = ref ? ref.it.xp : 25;
  S.xp = Math.max(0, S.xp - xp);
  const d = day(); d.xp = Math.max(0, d.xp - xp); d.c.items = Math.max(0, (d.c.items || 0) - 1);
  save(); renderHUD();
}
function moduleComplete(m) {
  SFX.gong(); rain(130);
  showModal(`
    <div class="eyebrow">Goshuin conseguido · 御朱印</div>
    <div class="big-seal" style="margin-top:14px">${esc(m.icon)}</div>
    <h2>${esc(m.title)}</h2>
    <p>¡Módulo completado! Se agregó un nuevo sello a tu libro de sellos.<br><b style="color:var(--kin)">+50 XP de bonificación</b></p>
    <div class="btn-row"><a class="btn" href="#/me" data-close>Ver libro de sellos</a><button class="btn btn-primary" data-close>おめでとう！</button></div>`);
  addXP(50);
}

const isUnlocked = m => S.unlock[m.id] || (m.exam && S.done[m.items[1].id] && S.done[m.items[2].id]);
function nextItem() {
  if (S.last && ITEM[S.last.iid] && !S.done[S.last.iid]) return ITEM[S.last.iid];
  for (const m of MODS) {
    if (m.optional) continue;
    for (const it of m.items) if (!S.done[it.id] && !it.locked) return { it, m };
  }
  return null;
}

// ------------------------------------------------------------ lazy data
const loaded = {};
const loadScript = src => loaded[src] ||= new Promise((res, rej) => {
  const s = document.createElement("script"); s.src = src; s.onload = res;
  s.onerror = () => { delete loaded[src]; rej(new Error("Could not load " + src)); };
  document.head.append(s);
});
const loadWords = () => loadScript("site/data/words.js").then(() => window.WORDS);
const loadPhrases = () => loadScript("site/data/phrases.js").then(() => window.PHRASES);
const loadDocs = () => loadScript("site/data/docs.js").then(() => window.DOCS);

// ------------------------------------------------------------ kana data
const KANA = (() => {
  const row = (k, r) => k.split(" ").map((c, i) => [c, r.split(" ")[i]]);
  const basic = [
    ...row("あ い う え お", "a i u e o"), ...row("か き く け こ", "ka ki ku ke ko"),
    ...row("さ し す せ そ", "sa shi su se so"), ...row("た ち つ て と", "ta chi tsu te to"),
    ...row("な に ぬ ね の", "na ni nu ne no"), ...row("は ひ ふ へ ほ", "ha hi fu he ho"),
    ...row("ま み む め も", "ma mi mu me mo"), ...row("や ゆ よ", "ya yu yo"),
    ...row("ら り る れ ろ", "ra ri ru re ro"), ...row("わ を ん", "wa wo n"),
  ];
  const dakuten = [
    ...row("が ぎ ぐ げ ご", "ga gi gu ge go"), ...row("ざ じ ず ぜ ぞ", "za ji zu ze zo"),
    ...row("だ ぢ づ で ど", "da ji zu de do"), ...row("ば び ぶ べ ぼ", "ba bi bu be bo"),
    ...row("ぱ ぴ ぷ ぺ ぽ", "pa pi pu pe po"),
  ];
  const combos = [];
  [["き", "k"], ["し", "sh"], ["ち", "ch"], ["に", "n"], ["ひ", "h"], ["み", "m"], ["り", "r"], ["ぎ", "g"], ["じ", "j"], ["び", "b"], ["ぴ", "p"]]
    .forEach(([k, r]) => [["ゃ", "a"], ["ゅ", "u"], ["ょ", "o"]].forEach(([s, v]) =>
      combos.push([k + s, (r === "sh" || r === "ch" || r === "j") ? r + v : r + "y" + v])));
  return { basic, dakuten, combos };
})();
const toKata = ([k, r]) => [[...k].map(c => { const n = c.charCodeAt(0); return n >= 0x3041 && n <= 0x3096 ? String.fromCharCode(n + 0x60) : c; }).join(""), r];
const kanaSet = (script, rows) => {
  let s = KANA.basic.slice();
  if (rows !== "basic") s = s.concat(KANA.dakuten);
  if (rows === "all") s = s.concat(KANA.combos);
  return script === "katakana" ? s.map(toKata) : s;
};
const masteredCount = set => set.filter(([k]) => (S.kana[k] || 0) >= 3).length;

// ------------------------------------------------------------ HUD
function renderHUD(pop = false) {
  const li = levelInfo(), st = streak();
  $("#hud").innerHTML = `
    <span class="chip ${pop ? "pop" : ""}" title="Racha de días">${FLAME}${st}</span>
    <span class="chip hide-sm" title="XP total" style="color:var(--kin)">${S.xp} XP</span>
    <span class="chip lv ${pop ? "pop" : ""}" title="Nivel">Nv ${li.level}</span>`;
}

// ------------------------------------------------------------ audio player (global, survives navigation)
const audio = $("#player");
let nowPlaying = null; // {iid}
audio.playbackRate = S.settings.rate;
function playItem(iid) {
  const ref = ITEM[iid]; if (!ref || !ref.it.src) return;
  if (!nowPlaying || nowPlaying.iid !== iid) {
    audio.src = fileURL(ref.it.src);
    nowPlaying = { iid };
  }
  audio.playbackRate = S.settings.rate;
  audio.play().catch(() => toast("No se pudo reproducir este audio", "音"));
  S.last = { iid, mid: ref.m.id }; save();
}
function syncPlayerUI() {
  const playing = !audio.paused;
  const mp = $("#miniplayer");
  const onItemPage = nowPlaying && location.hash.includes(nowPlaying.iid);
  mp.hidden = !nowPlaying || onItemPage;
  if (nowPlaying) {
    const { it, m } = ITEM[nowPlaying.iid];
    $("#mpTitle").textContent = `${it.title} · ${m.title}`;
    $("#mpTitle").href = `#/i/${m.id}/${it.id}`;
    $("#mpToggle").textContent = playing ? "❚❚" : "▶";
    $("#mpProg").style.width = (audio.duration ? audio.currentTime / audio.duration * 100 : 0) + "%";
  }
  const v = $("#view");
  const pb = $("[data-play]", v);
  if (pb && nowPlaying && pb.dataset.play === nowPlaying.iid) {
    pb.textContent = playing ? "❚❚" : "▶";
    $(".disc", v)?.classList.toggle("spin", playing);
    const seek = $("#seek", v);
    if (seek && !seek.matches(":active")) seek.value = audio.duration ? audio.currentTime / audio.duration * 1000 : 0;
    $("#tCur", v) && ($("#tCur", v).textContent = fmtTime(audio.currentTime));
    $("#tDur", v) && ($("#tDur", v).textContent = fmtTime(audio.duration));
  }
}
["play", "pause", "timeupdate", "loadedmetadata"].forEach(e => audio.addEventListener(e, syncPlayerUI));
audio.addEventListener("ended", () => {
  if (!nowPlaying) return;
  const id = nowPlaying.iid;
  const btn = $("#markBtn");
  if (!S.done[id]) {
    complete(id, btn && location.hash.includes(id) ? btn : $("#miniplayer").hidden ? null : $("#miniplayer"));
    toast("Lección terminada — marcada como hecha", "済");
  }
  const { m } = ITEM[id];
  if (location.hash.includes(id) || location.hash === `#/m/${m.id}`) route();
  else syncPlayerUI();
});
$("#mpToggle").onclick = () => audio.paused ? audio.play() : audio.pause();
$("#mpClose").onclick = () => { audio.pause(); audio.removeAttribute("src"); audio.load(); nowPlaying = null; syncPlayerUI(); };

// ------------------------------------------------------------ views
const view = $("#view");
const ring = (p, label, c) => `<div class="ring" style="--p:${Math.round(p)};${c ? `--c:${c}` : ""}"><span>${label}</span></div>`;
const bar = (p, cls = "") => `<div class="bar ${cls}"><i style="width:${Math.max(0, Math.min(100, p))}%"></i></div>`;
const KIND = { audio: "Audio", pdf: "PDF", doc: "Lectura", lesson: "Lección", image: "Imagen", practice: "Práctica", file: "Archivo", app: "App" };
const TIPS = [
  "Riega tu jardín de Mebae cada día: unos minutos de repaso valen más que una hora una vez a la semana.",
  "Cuando tus kana estén en flor en Mebae, empieza con Mebae Kanji.",
  "No te apoyes en el rōmaji: te retrasa. Usa los kana todo lo que puedas.",
  "Escucha cada curso de la NHK hasta saberte los diálogos de memoria.",
  "Los kana se olvidan rápido si no los usas. Practica un poco cada día.",
  "Con los kanji no hay atajos: escríbelos a mano una y otra vez. 頑張って！",
  "Escribe la lectura de los kanji nuevos en kana para practicar ambos a la vez.",
  "“Japón, mi amor” explica menos: úsalo para ponerte a prueba con todo lo aprendido.",
  "Llena tu celular con los audios del curso y escúchalos durante el día.",
  "Aprende primero los kanji básicos, luego los radicales y después el libro de kanji al completo.",
  "Con un mes de estudio intensivo puedes llegar al N5.",
  "Escribe, lee, canta, escucha: ten el japonés presente todo el día.",
];

function greeting() {
  const h = new Date().getHours();
  if (h >= 5 && h < 11) return ["おはよう", "Buenos días"];
  if (h >= 11 && h < 18) return ["こんにちは", "Buenas tardes"];
  return ["こんばんは", "Buenas noches"];
}

function stageProgress(sid) {
  const ms = MODS.filter(m => m.stage === sid && !m.optional);
  const tot = ms.reduce((n, m) => n + m.items.length, 0), dn = ms.reduce((n, m) => n + modDone(m), 0);
  return tot ? dn / tot * 100 : 0;
}

function appCard(id, { big = false } = {}) {
  const a = APPS[id]; if (!a) return "";
  const mod = MODS.find(m => m.app === id);
  const p = mod ? modDone(mod) / mod.items.length * 100 : 0;
  return `<a class="card app-card ${big ? "big" : ""}" href="${esc(a.url)}" target="_blank" rel="noopener">
    <span class="app-seal">${esc(a.icon)}</span>
    <span class="grow"><span class="eyebrow">Tu app · ${esc(a.jp)}</span><b class="app-name">${esc(a.name)}</b>
      <span class="app-tag">${esc(a.tagline)}</span>${big ? `<span class="small muted app-desc">${esc(a.desc)}</span>` : ""}
      ${mod ? `<span class="app-prog">${bar(p, "green")}<span class="small muted">${modDone(mod)}/${mod.items.length} metas</span></span>` : ""}</span>
    <span class="btn btn-primary btn-sm">Abrir ↗</span></a>`;
}

function vHome() {
  const [jp, en] = greeting(), li = levelInfo(), r = rankFor(li.level), d = dayRO(), goal = S.settings.goal;
  const nx = nextItem();
  const quests = todaysQuests();
  const tip = TIPS[(new Date().getDate()) % TIPS.length];
  return `
  <section class="hero">
    <div class="hero-greet">${jp}</div>
    <div class="hero-sub">¡${en}! ${S.xp ? "Qué bueno verte de nuevo en el dōjō." : "Te damos la bienvenida a tu dōjō de japonés."}</div>
    <div class="hero-rank">
      <div class="rank-badge">${r.k}</div>
      <div class="rank-info">
        <b>Nivel ${li.level} · ${r.jp}</b> <span class="small">${r.name} — ${r.en}</span>
        ${bar(li.into / li.need * 100, "gold")}
        <div class="small">${li.into} / ${li.need} XP para el nivel ${li.level + 1}</div>
      </div>
    </div>
  </section>

  <div class="stat-row">
    <div class="card stat"><b style="color:var(--shu)">${FLAME.replace('width="15" height="15"', 'width="22" height="22"')} ${streak()}</b><span>días de racha</span></div>
    <div class="card stat">${ring(d.xp / goal * 100, `${Math.min(d.xp, 999)}<br><small>/${goal}</small>`, d.xp >= goal ? "var(--matcha)" : "")}<span>XP de hoy</span></div>
    <div class="card stat"><b>${doneCount()}</b><span>de ${TOTAL_ITEMS} hechas</span></div>
  </div>

  <div class="section">
    ${nx ? `
    <a class="card continue" href="#/i/${nx.m.id}/${nx.it.id}">
      <div class="big-k">${esc(nx.m.icon)}</div>
      <div class="grow">
        <div class="eyebrow">${S.xp ? "Continuar · つづき" : "Empieza aquí · はじめ"}</div>
        <h3>${esc(nx.it.title)}</h3>
        <div class="muted small">${esc(nx.m.title)} · ${modDone(nx.m)}/${nx.m.items.length}</div>
      </div>
      <span class="btn btn-primary" aria-hidden="true">▶</span>
    </a>` : `<div class="card continue"><div class="big-k">極</div><div class="grow"><h3>¡Completaste toda la ruta!</h3><div class="muted">Sigue practicando para no perder el ritmo.</div></div></div>`}
  </div>

  <div class="grid grid-2 section">
    <div class="card">
      <div class="section-head" style="margin-bottom:4px"><h2>Misiones de hoy<span class="jp">今日の任務</span></h2><span class="small muted">+${QUEST_XP} XP c/u</span></div>
      ${quests.map(q => {
        const p = questProg(q), dn = !!d.q[q.id];
        return `<div class="quest ${dn ? "done" : ""}"><span class="q-box">済</span>
          <span class="q-text">${q.go && !dn ? `<a href="${q.go}">${esc(q.t)}</a>` : esc(q.t)}<br><span class="small muted">${p} / ${q.n}</span></span>
          <span class="q-xp">${dn ? "✓" : "+" + QUEST_XP}</span></div>`;
      }).join("")}
    </div>
    <div class="card wotd" id="wotd">
      <div class="eyebrow">Palabra del día · 今日の言葉</div>
      <div class="muted" style="margin-top:20px">Cargando…</div>
    </div>
  </div>

  <div class="section">
    <div class="section-head"><h2>Tu ruta<span class="jp">学びの道</span></h2><a href="#/path" class="small">Ver todo →</a></div>
    <div class="grid grid-3">
      ${LIB.stages.map(s => {
        const p = stageProgress(s.id);
        return `<a class="card" href="#/path" style="display:flex;gap:14px;align-items:center">
          ${ring(p, `<span class="jp" style="font-size:1.4rem">${s.num}</span>`)}
          <div><h3>${s.title} <span class="jp" style="color:var(--shu);font-size:.95rem">${s.jp}</span></h3>
          <div class="small muted">${Math.round(p)}% completado</div></div></a>`;
      }).join("")}
    </div>
  </div>

  <div class="section">
    <div class="section-head"><h2>Tus apps<span class="jp">姉妹アプリ</span></h2></div>
    <div class="grid grid-2">${appCard("mebae")}${appCard("kanji")}</div>
  </div>

  <div class="card section" style="display:flex;gap:14px;align-items:flex-start;background:var(--ai-soft);border-color:transparent">
    <span class="jp" style="font-size:1.8rem;color:var(--ai);line-height:1">助</span>
    <div><div class="eyebrow" style="color:var(--ai)">Consejo del sensei</div><div>${esc(tip)}</div></div>
  </div>
  <p class="footer-note">Tu progreso se guarda en este dispositivo</p>`;
}
function mountHome() {
  loadWords().then(W => {
    const withJp = W.filter(w => w[2]);
    let h = 0; for (const c of today()) h = (h * 33 + c.charCodeAt(0)) >>> 0;
    const w = withJp[h % withJp.length];
    const el = $("#wotd"); if (!el) return;
    el.innerHTML = `<div class="eyebrow">Palabra del día · 今日の言葉</div>
      <div style="display:flex;align-items:center;gap:12px;margin-top:10px">
        <div class="wotd-jp">${esc(w[2])}</div>${speakBtn(w[2])}</div>
      <div class="wotd-ro">${esc(w[1])}</div>
      <div style="font-size:1.1rem;margin-top:4px">${esc(w[0])}</div>
      ${w[3] && w[3] !== `${w[1]}「${w[2]}」` ? `<div class="small muted" style="margin-top:6px">${esc(w[3])}</div>` : ""}
      <a class="btn btn-sm" style="margin-top:14px" href="#/practice/cards">Practicar palabras →</a>`;
  }).catch(() => { const el = $("#wotd"); if (el) el.innerHTML += `<p class="muted small">No se pudieron cargar los datos del diccionario.</p>`; });
}

function modCard(m) {
  const dn = modDone(m), tot = m.items.length, complete = dn === tot;
  return `<a class="card mod-card ${complete ? "done" : ""}" href="#/m/${m.id}">
    ${complete ? `<span class="seal-mini">済</span>` : ""}
    <div class="mod-top"><div class="mod-icon">${esc(m.icon)}</div>
      <div><h3>${esc(m.title)}</h3><div class="jp">${esc(m.jp)}</div></div></div>
    <p>${esc(m.desc)}</p>
    <div class="mod-foot">${bar(dn / tot * 100, complete ? "green" : "")}<span>${dn}/${tot}</span>${m.optional ? `<span class="tag">Opcional</span>` : ""}</div>
  </a>`;
}
function vPath() {
  return `<div class="section-head"><div><div class="eyebrow">La ruta · 学びの道</div><h1 style="font-size:2rem">Ruta de aprendizaje</h1></div></div>
  <p class="muted" style="max-width:68ch;margin-top:0">Si eres principiante, sigue las etapas en orden. Cada módulo que termines te da un sello (御朱印) para tu libro de sellos.</p>
  ${LIB.stages.map(s => {
    const p = stageProgress(s.id);
    return `<section class="stage ${p >= 100 ? "complete" : ""}" id="stage-${s.id}">
      <div class="stage-num">${s.num}</div>
      <div class="stage-head"><h2>${s.title} <span class="jp">${s.jp}（${s.kana}）</span> <span class="small muted" style="font-family:var(--font);font-weight:500">${Math.round(p)}%</span></h2><p>${esc(s.desc)}</p></div>
      <div class="grid grid-3">${MODS.filter(m => m.stage === s.id).map(modCard).join("")}</div>
    </section>`;
  }).join("")}`;
}

function itemRow(m, it, cur) {
  const dn = !!S.done[it.id], locked = it.locked && !isUnlocked(m);
  const href = it.type === "practice" ? it.route : `#/i/${m.id}/${it.id}`;
  return `<div class="it ${dn ? "done" : ""} ${locked ? "locked" : ""} ${cur ? "current" : ""}" data-id="${it.id}">
    <button class="check" data-toggle="${it.id}" aria-label="${dn ? "Desmarcar" : "Marcar como hecho"}" ${locked ? "disabled" : ""}>済</button>
    <a class="grow" href="${href}" style="text-decoration:none"><span class="t">${esc(it.title)}</span>${it.note ? `<span class="n">${esc(it.note)}</span>` : ""}</a>
    <span class="kind">${KIND[it.type] || ""}</span><span class="xp">+${it.xp}</span>
  </div>`;
}
function vModule(mid) {
  const m = MOD[mid]; if (!m) return vNotFound();
  const dn = modDone(m), tot = m.items.length, st = STAGE[m.stage];
  const nx = m.items.find(it => !S.done[it.id] && !(it.locked && !isUnlocked(m)));
  return `<div class="crumbs"><a href="#/path">Ruta</a> › <a href="#/path">${st.title} ${st.jp}</a></div>
  <div class="mod-hero">
    <div class="mod-icon">${esc(m.icon)}</div>
    <div class="grow"><div class="eyebrow">${esc(m.jp)}</div><h1>${esc(m.title)}</h1><p class="muted" style="margin:4px 0 0">${esc(m.desc)}</p></div>
    ${ring(dn / tot * 100, `${dn}/${tot}`, dn === tot ? "var(--matcha)" : "")}
  </div>
  <div class="btn-row" style="margin-top:16px">
    ${nx ? `<a class="btn btn-primary" href="${nx.type === "practice" ? nx.route : `#/i/${m.id}/${nx.id}`}">▶ ${dn ? "Continuar" : "Empezar"}: ${esc(nx.title)}</a>` : `<span class="btn btn-done">✓ Módulo completado</span>`}
  </div>
  ${m.app ? `<div style="margin-top:16px">${appCard(m.app, { big: true })}</div><p class="small muted" style="margin:10px 2px 0">Tu progreso se guarda dentro de la app. Cuando alcances cada meta, márcala aquí para ganar XP y tu sello.</p>` : ""}
  ${m.book ? `<a class="card book" href="#/i/${m.id}/${m.book.id}"><span class="bk">本</span><div class="grow"><b>${esc(m.book.title)}</b><div class="small muted">Léelo junto con las lecciones de audio (PDF)</div></div><span class="kind tag">${S.done[m.book.id] ? "✓ Leído" : "PDF"}</span></a>` : ""}
  ${m.exam ? `<div class="card" style="margin-top:16px;background:var(--kin-soft);border-color:transparent"><b>Cómo hacer este examen:</b> imprime la hoja de respuestas y luego haz las preguntas escritas y la sección de audio sin hacer trampa. Las respuestas y la transcripción se desbloquean cuando marques ambas como hechas.</div>` : ""}
  <div class="card items">${m.items.map(it => itemRow(m, it, nx === it)).join("")}</div>`;
}
function mountModule() {
  $$("[data-toggle]", view).forEach(b => b.onclick = e => {
    e.preventDefault();
    const id = b.dataset.toggle;
    if (S.done[id]) { uncomplete(id); route(); }
    else { complete(id, b); setTimeout(route, 650); }
  });
}

function neighbors(m, it) {
  const list = m.items.filter(x => x.type !== "practice");
  const i = list.indexOf(it);
  return { prev: i > 0 ? list[i - 1] : null, next: i >= 0 && i < list.length - 1 ? list[i + 1] : null };
}
const wide = () => matchMedia("(min-width: 900px)").matches;
function vItem(mid, iid) {
  const m = MOD[mid], ref = ITEM[iid];
  if (!m || !ref) return vNotFound();
  const it = ref.it, dn = !!S.done[iid];
  if (it.type === "practice") { location.hash = it.route; return ""; }
  if (!(it.locked && !isUnlocked(m))) { S.last = { mid, iid }; save(); }
  const { prev, next } = neighbors(m, it);
  const head = `<div class="crumbs"><a href="#/path">Ruta</a> › <a href="#/m/${m.id}">${esc(m.title)}</a></div>
    <div class="viewer-head"><div class="mod-icon">${esc(m.icon)}</div><div><div class="eyebrow">${KIND[it.type] || "Lección"}${it.note ? " · " + esc(it.note) : ""}</div><h1>${esc(it.title)}</h1></div></div>`;
  const doneBar = `<div class="complete-bar">
      ${prev ? `<a class="btn" href="#/i/${m.id}/${prev.id}" aria-label="Anterior">‹</a>` : ""}
      <button class="btn ${dn ? "btn-done" : "btn-primary"}" id="markBtn">${dn ? "✓ Hecho · 済" : `Marcar hecho · +${it.xp} XP`}</button>
      ${next ? `<a class="btn ${dn ? "btn-dark" : ""}" href="#/i/${m.id}/${next.id}" aria-label="Siguiente"><span class="hide-sm">Siguiente </span>›</a>` : `<a class="btn" href="#/m/${m.id}" aria-label="Volver al módulo"><span class="hide-sm">Volver al módulo</span><span class="show-sm">↩</span></a>`}
    </div>`;

  if (it.locked && !isUnlocked(m)) {
    return head + `<div class="card empty"><div class="ek">封</div><h2>Sellado hasta que termines</h2>
      <p style="max-width:44ch;margin:8px auto 16px">Aquí están: ${esc(it.title.toLowerCase())}. Verlas antes de hacer el examen arruina tu autoevaluación. Marca como hechas las preguntas del examen y la sección de audio para desbloquearlas.</p>
      <div class="btn-row" style="justify-content:center"><a class="btn btn-primary" href="#/m/${m.id}">Ir al examen</a><button class="btn" id="unlockBtn">Ya terminé — desbloquear</button></div></div>`;
  }

  if (it.type === "audio" || (it.type === "lesson" && it.src)) {
    return head + `<div class="card player-card">
      ${it.image ? `<img class="lesson-img" src="${fileURL(it.image)}" alt="${esc(it.title)} tarjeta de la lección" loading="lazy">` : `<div class="disc"><span>${esc(m.icon)}</span></div>`}
      <div class="controls">
        ${prev ? `<a class="icon-btn" href="#/i/${m.id}/${prev.id}" aria-label="Lección anterior">⏮</a>` : ""}
        <button class="icon-btn" data-skip="-10" aria-label="Atrás 10 segundos">↺</button>
        <button class="play-btn" data-play="${it.id}" aria-label="Reproducir o pausar">▶</button>
        <button class="icon-btn" data-skip="10" aria-label="Adelante 10 segundos">↻</button>
        ${next ? `<a class="icon-btn" href="#/i/${m.id}/${next.id}" aria-label="Siguiente lección">⏭</a>` : ""}
      </div>
      <div class="seek"><span id="tCur">0:00</span><input type="range" id="seek" min="0" max="1000" value="0" aria-label="Posición"><span id="tDur">0:00</span></div>
      <div class="speeds">${[.75, 1, 1.25, 1.5].map(r => `<button data-rate="${r}" class="${S.settings.rate === r ? "on" : ""}">${r}×</button>`).join("")}</div>
      <p class="small muted" style="margin:14px 0 0">Al terminar el audio se marca como hecho automáticamente. El audio sigue sonando aunque cambies de sección.</p>
    </div>` + doneBar;
  }
  if (it.type === "lesson" || it.type === "image") {
    return head + `<div class="card"><img class="lesson-img" src="${fileURL(it.image || it.src)}" alt="${esc(it.title)}"></div>` + doneBar;
  }
  if (it.type === "app") {
    const a = APPS[it.app] || {};
    return head + `<div style="margin-top:4px">${appCard(it.app, { big: true })}</div>
      <div class="card" style="margin-top:14px"><b>Meta:</b> ${esc(it.title)}${it.note ? ` <span class="muted">(${esc(it.note)})</span>` : ""}
      <p class="small muted" style="margin:8px 0 0">Ábrela en ${esc(a.name || "la app")}, trabaja hasta alcanzar esta meta y luego vuelve y márcala como hecha. ${esc(a.name || "La app")} guarda su propio progreso en tu navegador.</p></div>` + doneBar;
  }
  if (it.type === "pdf") {
    return head + `<div class="card pdf-cover"><div class="pdf-icon">PDF</div>
      <div style="flex:1;min-width:200px"><p style="margin:0 0 12px" class="muted">${m.exam && /pregunta/i.test(it.title) ? "Toma el tiempo y responde en la hoja de respuestas impresa." : "Se abre en el visor de PDF de tu navegador."}</p>
      <div class="btn-row"><a class="btn btn-dark" href="${fileURL(it.src)}" target="_blank" rel="noopener">Abrir PDF ↗</a><a class="btn" href="${fileURL(it.src)}" download>Descargar</a></div></div></div>
      ${wide() ? `<iframe class="pdf-frame" src="${fileURL(it.src)}#view=FitH" title="${esc(it.title)}" loading="lazy"></iframe>` : ""}` + doneBar;
  }
  if (it.type === "doc") {
    return head + `<article class="card reader" id="reader"><p class="muted">Cargando documento…</p></article>
      <div class="btn-row" style="margin-top:12px"><a class="btn btn-sm" href="${fileURL(it.src)}" download>Descargar original (.docx)</a></div>` + doneBar;
  }
  return head + `<div class="card"><a class="btn" href="${fileURL(it.src)}" download>Descargar archivo</a></div>` + doneBar;
}
function mountItem(mid, iid) {
  const ref = ITEM[iid]; if (!ref) return;
  const it = ref.it, m = ref.m;
  const mb = $("#markBtn");
  if (mb) mb.onclick = () => {
    if (S.done[iid]) { uncomplete(iid); route(); return; }
    complete(iid, mb);
    setTimeout(route, 700);
  };
  const ub = $("#unlockBtn");
  if (ub) ub.onclick = () => showModal(`<div class="big-seal square" style="font-size:2.6rem">封</div><h2>¿Romper el sello?</h2>
      <p>Abre las respuestas solo cuando hayas terminado el examen por tu cuenta. Sin trampas: tu yo del futuro te lo agradecerá.</p>
      <div class="btn-row"><button class="btn" data-close>Todavía no</button><button class="btn btn-primary" id="confirmUnlock">Sí, ya terminé</button></div>`,
    box => { $("#confirmUnlock", box).onclick = () => { S.unlock[m.id] = 1; save(); closeModal(); route(); }; });
  if (it.type === "doc") {
    loadDocs().then(D => { const r = $("#reader"); if (r) r.innerHTML = D[iid] || "<p>Documento no encontrado.</p>"; })
      .catch(() => { const r = $("#reader"); if (r) r.innerHTML = `<p>No se pudo cargar el documento. <a href="${fileURL(it.src)}" download>Descárgalo aquí</a>.</p>`; });
  }
  const pb = $("[data-play]", view);
  if (pb) {
    pb.onclick = () => (nowPlaying?.iid === iid && !audio.paused) ? audio.pause() : playItem(iid);
    $$("[data-skip]", view).forEach(b => b.onclick = () => { if (nowPlaying?.iid === iid) audio.currentTime = Math.max(0, audio.currentTime + +b.dataset.skip); });
    $$("[data-rate]", view).forEach(b => b.onclick = () => {
      S.settings.rate = +b.dataset.rate; audio.playbackRate = S.settings.rate; save();
      $$("[data-rate]", view).forEach(x => x.classList.toggle("on", x === b));
    });
    $("#seek").oninput = e => { if (nowPlaying?.iid === iid && audio.duration) audio.currentTime = e.target.value / 1000 * audio.duration; };
    syncPlayerUI();
  }
}

// ---------------- practice hub
function vPractice() {
  const b = S.best;
  const stars = s => s == null ? "" : `<span class="stars">${"★".repeat(starCount(s))}${"☆".repeat(3 - starCount(s))}</span>`;
  return `<div class="eyebrow">Práctica · 練習</div><h1 style="font-size:2rem">Dōjō de práctica</h1>
  <p class="muted" style="margin-top:4px">Ejercicios cortos que dan XP y cuentan para tus misiones diarias.</p>
  <div class="grid grid-2 section">${appCard("mebae")}${appCard("kanji")}</div>
  <div class="grid grid-2 section">
    <a class="card practice-card" href="#/practice/kana/hiragana"><span class="pk">あ</span><h3>Reto de hiragana</h3>
      <p>20 preguntas rápidas. Saca 80% o más para completar la tarea de la ruta. Mejor: ${b.hiragana != null ? b.hiragana + "%" : "—"} ${stars(b.hiragana)}</p>
      ${bar(masteredCount(kanaSet("hiragana", "all")) / kanaSet("hiragana", "all").length * 100, "green")}<span class="small muted">${masteredCount(kanaSet("hiragana", "all"))} kana dominados</span></a>
    <a class="card practice-card" href="#/practice/kana/katakana"><span class="pk">ア</span><h3>Reto de katakana</h3>
      <p>La escritura de las palabras extranjeras. Mejor: ${b.katakana != null ? b.katakana + "%" : "—"} ${stars(b.katakana)}</p>
      ${bar(masteredCount(kanaSet("katakana", "all")) / kanaSet("katakana", "all").length * 100, "green")}<span class="small muted">${masteredCount(kanaSet("katakana", "all"))} kana dominados</span></a>
    <a class="card practice-card" href="#/practice/cards"><span class="pk">札</span><h3>Tarjetas de palabras</h3>
      <p>Vocabulario español ⇄ japonés del diccionario del paquete. Las palabras que ya sabes salen menos.</p>
      <span class="small muted">${Object.values(S.cards).filter(x => x >= 2).length} palabras aprendidas · ${S.totals.cards} tarjetas repasadas</span></a>
    <a class="card practice-card" href="#/practice/phrases"><span class="pk">句</span><h3>Quiz de frases</h3>
      <p>Lee una frase real en japonés y elige su significado. 20,000 frases por descubrir.</p>
      <span class="small muted">Mejor: ${b.phrases != null ? b.phrases + "%" : "—"} ${stars(b.phrases)}</span></a>
    <a class="card practice-card" href="#/practice/chart"><span class="pk">表</span><h3>Tablas de kana</h3>
      <p>Tablas completas de hiragana y katakana. Toca un carácter para escucharlo.</p></a>
  </div>`;
}
const starCount = s => s >= 95 ? 3 : s >= 80 ? 2 : s >= 60 ? 1 : 0;

function resultScreen({ title, score, correct, total, xp, again, extra = "" }) {
  const sc = starCount(score);
  return `<div class="card result">
    <div class="eyebrow">${esc(title)}</div>
    <div class="stars">${[0, 1, 2].map(i => `<i class="${i < sc ? "" : "off"}" style="animation-delay:${.2 + i * .25}s">★</i>`).join("")}</div>
    <div class="score">${score}%</div>
    <p class="muted">${correct} de ${total} correctas · <b style="color:var(--kin)">+${xp} XP</b></p>
    <p style="font-family:var(--serif);font-size:1.2rem">${score === 100 ? "完璧！ ¡Perfecto!" : score >= 80 ? "すごい！ ¡Excelente!" : score >= 60 ? "いいね！ ¡Bien hecho!" : "がんばって！ ¡Sigue intentándolo!"}</p>
    ${extra}
    <div class="btn-row" style="justify-content:center;margin-top:12px"><button class="btn btn-primary" id="again">${again}</button><a class="btn" href="#/practice">Volver a práctica</a></div>
  </div>`;
}
function celebrate(score) {
  if (score >= 80) { rain(score === 100 ? 120 : 60); SFX.chime(); }
  if (score === 100) S.best.perfect = 1;
}

// ---------------- kana quiz
function vKana(script) {
  if (!["hiragana", "katakana"].includes(script)) return vNotFound();
  return `<div class="crumbs"><a href="#/practice">Práctica</a> › ${script === "hiragana" ? "Hiragana" : "Katakana"}</div><div id="quiz"></div>`;
}
function mountKana(script) {
  const host = $("#quiz");
  const setup = () => {
    const o = S.settings;
    host.innerHTML = `<div class="quiz"><div class="card" style="padding:26px 18px">
      <span class="pk" style="font-family:var(--hand);font-size:4rem;color:var(--shu)">${script === "hiragana" ? "ひらがな" : "カタカナ"}</span>
      <h2 style="margin:8px 0 18px">Reto de ${script === "hiragana" ? "hiragana" : "katakana"}</h2>
      <div style="display:grid;gap:14px;justify-items:center">
        <div><div class="eyebrow" style="margin-bottom:6px">Caracteres</div><div class="seg" data-opt="kanaRows">
          ${[["basic", "Básicos 46"], ["dakuten", "+ Dakuten"], ["all", "+ Combinaciones"]].map(([v, l]) => `<button data-v="${v}" class="${o.kanaRows === v ? "on" : ""}">${l}</button>`).join("")}</div></div>
        <div><div class="eyebrow" style="margin-bottom:6px">Modo</div><div class="seg" data-opt="kanaMode">
          ${[["k2r", "Kana → Rōmaji"], ["r2k", "Rōmaji → Kana"]].map(([v, l]) => `<button data-v="${v}" class="${o.kanaMode === v ? "on" : ""}">${l}</button>`).join("")}</div></div>
        <button class="btn btn-primary" id="start" style="min-width:200px;margin-top:6px">Empezar · 始め</button>
      </div></div></div>`;
    $$(".seg", host).forEach(seg => seg.onclick = e => {
      const b = e.target.closest("button"); if (!b) return;
      S.settings[seg.dataset.opt] = b.dataset.v; save();
      $$("button", seg).forEach(x => x.classList.toggle("on", x === b));
    });
    $("#start", host).onclick = run;
  };
  const run = () => {
    const set = kanaSet(script, S.settings.kanaRows), r2k = S.settings.kanaMode === "r2k";
    const weighted = set.flatMap(x => (S.kana[x[0]] || 0) >= 3 ? [x] : [x, x, x]);
    const qs = []; while (qs.length < 20) { const c = weighted[rand(weighted.length)]; if (qs[qs.length - 1] !== c) qs.push(c); }
    let i = 0, correct = 0, combo = 0, xp = 0;
    const ask = () => {
      if (i >= qs.length) return finish();
      const [k, r] = qs[i];
      const pool = shuffle(set.filter(x => x[1] !== r && x[0] !== k));
      const opts = [];
      for (const x of pool) { if (opts.length >= 3) break; if (!opts.some(o => o[1] === x[1])) opts.push(x); }
      const choices = shuffle([[k, r], ...opts]);
      host.innerHTML = `<div class="quiz">
        <div class="quiz-top"><span class="small muted">${i + 1}/20</span>${bar(i / 20 * 100)}<span class="combo ${combo >= 3 ? "hot" : ""}">${combo >= 3 ? `${combo}連続!` : ""}</span></div>
        <div class="card prompt ${r2k ? "small-text" : ""}">${r2k ? esc(r) : esc(k)}${r2k ? "" : speakBtn(k)}</div>
        <div class="choices">${choices.map(c => `<button class="choice" data-r="${esc(c[1])}" ${r2k ? 'style="font-family:var(--hand);font-size:2rem"' : ""}>${esc(r2k ? c[0] : c[1])}</button>`).join("")}</div>
      </div>`;
      $$(".choice", host).forEach(b => b.onclick = () => {
        if (host.dataset.lock) return; host.dataset.lock = 1;
        const ok = b.dataset.r === r;
        if (ok) {
          correct++; combo++; S.kana[k] = (S.kana[k] || 0) + 1; S.totals.kana++;
          const gain = combo >= 5 ? 2 : 1; xp += gain;
          b.classList.add("right"); SFX.right();
          if (combo % 5 === 0) { const c = centerOf(b); burst(c.x, c.y, 18); toast(`¡${combo} seguidas!`, "連"); }
        } else {
          combo = 0; S.kana[k] = 0; b.classList.add("wrong"); SFX.wrong();
          $$(".choice", host).find(x => x.dataset.r === r)?.classList.add("right");
        }
        if (!r2k) speak(k);
        save();
        setTimeout(() => { delete host.dataset.lock; i++; ask(); }, ok ? 550 : 1300);
      });
    };
    const finish = () => {
      const score = Math.round(correct / 20 * 100);
      S.best[script] = Math.max(S.best[script] || 0, score); save();
      host.innerHTML = `<div class="quiz">${resultScreen({ title: `Reto de ${script}`, score, correct, total: 20, xp, again: "Jugar otra vez",
        extra: score >= 80 && !S.done[script === "hiragana" ? "kana-quiz-h" : "kana-quiz-k"] ? `<p class="tag" style="font-size:.85rem">¡Tarea de la ruta completada!</p>` : "" })}</div>`;
      $("#again", host).onclick = run;
      celebrate(score);
      addXP(xp, centerOf($(".score", host)));
      if (score >= 80) { bump("kana80"); complete(script === "hiragana" ? "kana-quiz-h" : "kana-quiz-k", null, { silent: true }); }
    };
    ask();
  };
  setup();
}

function vChart() {
  const grid = (script, list, cols = 5) => {
    const cells = [];
    const pushRow = (row, n = 5) => { for (let j = 0; j < n; j++) cells.push(row[j] || null); };
    const b = list === "basic" ? KANA.basic : list === "dakuten" ? KANA.dakuten : KANA.combos;
    let src = script === "katakana" ? b.map(toKata) : b;
    if (list === "basic") {
      const rows = [5, 5, 5, 5, 5, 5, 5, 3, 5, 3]; let p = 0;
      rows.forEach(n => {
        let row = src.slice(p, p + n); p += n;
        if (n === 3 && row[0][1] === "ya") pushRow([row[0], null, row[1], null, row[2]]);
        else if (n === 3) { pushRow([row[0], null, null, null, row[1]]); pushRow([row[2]]); }
        else pushRow(row);
      });
    } else if (list === "combos") { src.forEach((c, i) => { cells.push(c); if (i % 3 === 2) cells.push(null, null); }); }
    else pushRow(src, src.length);
    const c = list === "combos" ? 5 : cols;
    return `<div class="kana-chart" style="grid-template-columns:repeat(${c},1fr)">${cells.map(x => x ? `<button class="kana-cell ${(S.kana[x[0]] || 0) >= 3 ? "mastered" : ""}" data-speak="${esc(x[0])}" style="border:1px solid var(--line)"><b>${esc(x[0])}</b><span>${esc(x[1])}</span></button>` : `<span class="kana-cell empty"></span>`).join("")}</div>`;
  };
  const s = S.settings.chart || "hiragana";
  return `<div class="crumbs"><a href="#/practice">Práctica</a> › Tablas de kana</div>
  <div class="section-head"><h1 style="font-size:1.8rem">Tablas de kana</h1>
  <div class="seg" id="chartSeg">${["hiragana", "katakana"].map(v => `<button data-v="${v}" class="${s === v ? "on" : ""}">${v === "hiragana" ? "ひらがな" : "カタカナ"}</button>`).join("")}</div></div>
  <p class="small muted">Verde = dominado (3 aciertos seguidos). Toca para escuchar.</p>
  <div class="grid grid-2">
    <div class="card"><h3 style="margin-bottom:10px">Básicos · 清音</h3>${grid(s, "basic")}</div>
    <div class="card"><h3 style="margin-bottom:10px">Dakuten · 濁音</h3>${grid(s, "dakuten")}
      <h3 style="margin:18px 0 10px">Combinaciones · 拗音</h3>${grid(s, "combos")}</div>
  </div>`;
}
function mountChart() {
  const seg = $("#chartSeg");
  seg.onclick = e => { const b = e.target.closest("button"); if (!b) return; S.settings.chart = b.dataset.v; save(); route(); };
}

// ---------------- flashcards
function vCards() {
  return `<div class="crumbs"><a href="#/practice">Práctica</a> › Tarjetas de palabras</div><div id="quiz"><div class="empty"><div class="ek">札</div>Cargando palabras…</div></div>`;
}
function mountCards() {
  const host = $("#quiz");
  loadWords().then(W => {
    const usable = W.map((w, i) => [i, w]).filter(([, w]) => w[2] && w[0].length < 40 && w[2].length <= 10);
    const setup = () => {
      const dir = S.settings.cardDir;
      host.innerHTML = `<div class="quiz"><div class="card" style="padding:26px 18px">
        <span class="pk" style="font-family:var(--serif);font-size:3.4rem;color:var(--shu);font-weight:800">言葉</span>
        <h2 style="margin:8px 0 6px">Tarjetas de palabras</h2>
        <p class="muted">20 tarjetas. Voltéala y di si la sabías.</p>
        <div class="seg" id="dirSeg" style="margin:10px 0 18px">${[["es", "Español → Japonés"], ["jp", "Japonés → Español"]].map(([v, l]) => `<button data-v="${v}" class="${dir === v ? "on" : ""}">${l}</button>`).join("")}</div><br>
        <button class="btn btn-primary" id="start" style="min-width:200px">Empezar · 始め</button></div></div>`;
      $("#dirSeg").onclick = e => { const b = e.target.closest("button"); if (!b) return; S.settings.cardDir = b.dataset.v; save(); $$("#dirSeg button").forEach(x => x.classList.toggle("on", x === b)); };
      $("#start").onclick = run;
    };
    const run = () => {
      const review = shuffle(usable.filter(([i]) => S.cards[i] >= 1 && S.cards[i] < 4)).slice(0, 7);
      const fresh = shuffle(usable.filter(([i]) => !S.cards[i])).slice(0, 20 - review.length);
      let deck = shuffle([...review, ...fresh]);
      const TOTAL = 20; let seen = 0, known = 0;
      const show = () => {
        if (seen >= TOTAL || !deck.length) return finish();
        const [idx, w] = deck[0], es = S.settings.cardDir === "es";
        const front = es ? `<div class="big" style="font-family:var(--font)">${esc(w[0])}</div>` : `<div class="big">${esc(w[2])}</div>`;
        const back = `<div class="big">${esc(w[2])}</div><div class="ro">${esc(w[1])}</div><div style="font-size:1.1rem">${esc(w[0])}</div>${w[3] && w[3] !== `${w[1]}「${w[2]}」` ? `<div class="small muted">${esc(w[3])}</div>` : ""}`;
        host.innerHTML = `<div class="quiz">
          <div class="quiz-top"><span class="small muted">${seen + 1}/${TOTAL}</span>${bar(seen / TOTAL * 100)}<span class="combo">${S.cards[idx] ? "復習" : "新"}</span></div>
          <div class="flash" id="flash"><div class="flash-inner">
            <div class="card flash-face">${front}<span class="hint">Toca para voltear</span></div>
            <div class="card flash-face flash-back">${back}</div></div></div>
          <div class="btn-row" id="answer" style="justify-content:center;visibility:hidden">
            <button class="btn" id="again" style="flex:1">Otra vez · もう一度</button>
            <button class="btn btn-primary" id="got" style="flex:1">La sé · 分かった</button></div>
          <div style="margin-top:10px">${speakBtn(w[2])}</div></div>`;
        const fl = $("#flash");
        fl.onclick = () => { fl.classList.toggle("flipped"); $("#answer").style.visibility = "visible"; if (fl.classList.contains("flipped")) speak(w[2]); };
        $("#again").onclick = () => { S.cards[idx] = 1; deck.push(deck.shift()); next(false); };
        $("#got").onclick = () => { S.cards[idx] = (S.cards[idx] || 0) + 1; known++; deck.shift(); next(true); };
      };
      const next = ok => { seen++; S.totals.cards++; save(); bump("cards"); if (ok) SFX.right(); show(); };
      const finish = () => {
        const xp = known + 5, score = Math.round(known / Math.max(seen, 1) * 100);
        host.innerHTML = `<div class="quiz">${resultScreen({ title: "Tarjetas", score, correct: known, total: seen, xp, again: "Otro mazo" })}</div>`;
        $("#again").onclick = run;
        celebrate(score); addXP(xp, centerOf($(".score", host)));
        complete("flash-words", null, { silent: true });
      };
      show();
    };
    setup();
  }).catch(() => { host.innerHTML = `<div class="empty">No se pudo cargar la lista de palabras.</div>`; });
}

// ---------------- phrase quiz
function vPhrases() {
  return `<div class="crumbs"><a href="#/practice">Práctica</a> › Quiz de frases</div><div id="quiz"><div class="empty"><div class="ek">句</div>Cargando frases…</div></div>`;
}
function mountPhrases() {
  const host = $("#quiz");
  loadPhrases().then(P => {
    const pool = P.filter(p => p[2].length >= 3 && p[2].length <= 16 && p[0].length <= 70);
    const run = () => {
      const qs = shuffle(pool).slice(0, 10);
      let i = 0, correct = 0, xp = 0;
      const ask = () => {
        if (i >= qs.length) return finish();
        const q = qs[i];
        const opts = shuffle([q, ...shuffle(pool).filter(p => p[0] !== q[0]).slice(0, 3)]);
        host.innerHTML = `<div class="quiz">
          <div class="quiz-top"><span class="small muted">${i + 1}/10</span>${bar(i / 10 * 100)}<span class="combo"></span></div>
          <div class="card prompt small-text">${esc(q[2])}${speakBtn(q[2])}<div class="small muted" id="ro" style="font-family:var(--font);visibility:hidden;margin-top:8px">${esc(q[1])}</div></div>
          <div class="choices one-col">${opts.map(o => `<button class="choice" data-k="${esc(o[0])}">${esc(o[0])}</button>`).join("")}</div></div>`;
        $$(".choice", host).forEach(b => b.onclick = () => {
          if (host.dataset.lock) return; host.dataset.lock = 1;
          const ok = b.dataset.k === q[0];
          if (ok) { correct++; xp += 2; b.classList.add("right"); SFX.right(); }
          else { b.classList.add("wrong"); SFX.wrong(); $$(".choice", host).find(x => x.dataset.k === q[0])?.classList.add("right"); }
          $("#ro").style.visibility = "visible";
          S.totals.phrases++; save(); bump("phrases");
          setTimeout(() => { delete host.dataset.lock; i++; ask(); }, ok ? 1100 : 2200);
        });
      };
      const finish = () => {
        const score = Math.round(correct / 10 * 100);
        S.best.phrases = Math.max(S.best.phrases || 0, score); save();
        host.innerHTML = `<div class="quiz">${resultScreen({ title: "Quiz de frases", score, correct, total: 10, xp, again: "Nuevas frases" })}</div>`;
        $("#again").onclick = run;
        celebrate(score); addXP(xp, centerOf($(".score", host)));
      };
      ask();
    };
    run();
  }).catch(() => { host.innerHTML = `<div class="empty">No se pudieron cargar las frases.</div>`; });
}

// ---------------- dictionary
let dictTab = "words", dictQ = "";
function vDict() {
  return `<div class="eyebrow">Diccionario · 辞書</div><h1 style="font-size:2rem">Diccionario</h1>
  <p class="muted" style="margin-top:4px">Busca en español, rōmaji o japonés. Hecho con los diccionarios del paquete.</p>
  <div class="search" style="margin-top:14px"><input id="q" type="search" placeholder="ej. gato, taberu, 猫…" value="${esc(dictQ)}" autocomplete="off" enterkeyhint="search"></div>
  <div class="seg" id="dictSeg" style="margin-top:12px">${[["words", "Palabras"], ["phrases", "Frases"]].map(([v, l]) => `<button data-v="${v}" class="${dictTab === v ? "on" : ""}">${l}</button>`).join("")}</div>
  <div class="card" id="results" style="margin-top:14px"><div class="empty"><div class="ek">辞</div>Cargando…</div></div>`;
}
function mountDict() {
  const input = $("#q"), out = $("#results");
  let W, P, timer, lookTimer, lastCounted = "";
  const hl = (text, q) => {
    if (!q) return esc(text);
    const n = norm(text), i = n.indexOf(q);
    if (i < 0) return esc(text);
    return esc(text.slice(0, i)) + "<mark>" + esc(text.slice(i, i + q.length)) + "</mark>" + esc(text.slice(i + q.length));
  };
  const render = () => {
    const raw = input.value.trim(); dictQ = raw;
    const q = norm(raw);
    const data = dictTab === "words" ? W : P;
    if (!data) { out.innerHTML = `<div class="empty">Cargando…</div>`; return; }
    if (!q) {
      const sample = shuffle(data.filter(x => x[2])).slice(0, 8);
      out.innerHTML = `<div class="eyebrow" style="margin-bottom:6px">Al azar</div>` + sample.map(x => entry(x, "")).join("");
      return;
    }
    const res = [];
    const starts = [], contains = [];
    for (const x of data) {
      const es = norm(x[0]), ro = norm(x[1]), jp = x[2] || "";
      if (es === q || ro === q || jp === raw) res.push(x);
      else if (es.startsWith(q) || ro.startsWith(q) || jp.startsWith(raw)) starts.push(x);
      else if (es.includes(q) || ro.includes(q) || (raw && jp.includes(raw))) contains.push(x);
      if (res.length + starts.length > 60) break;
    }
    const all = [...res, ...starts, ...contains].slice(0, 60);
    out.innerHTML = all.length ? `<div class="small muted" style="margin-bottom:4px">${all.length >= 60 ? "Primeros 60" : all.length} resultados</div>` + all.map(x => entry(x, q)).join("")
      : `<div class="empty"><div class="ek">無</div>Sin resultados para “${esc(raw)}”${dictTab === "words" ? " — prueba en la pestaña Frases." : "."}</div>`;
    clearTimeout(lookTimer);
    if (all.length && q.length >= 2) lookTimer = setTimeout(() => {
      if (q === lastCounted) return; lastCounted = q;
      S.totals.lookups++; save(); bump("lookups"); checkAch();
    }, 1200);
  };
  const entry = (x, q) => `<div class="entry"><div class="grow">
      ${x[2] ? `<div class="e-jp">${hl(x[2], "")}</div>` : ""}
      <div class="e-ro">${hl(x[1], q)}</div><div class="e-es">${hl(x[0], q)}</div>
      ${x[3] && x[3] !== `${x[1]}「${x[2]}」` ? `<div class="e-note">${esc(x[3])}</div>` : ""}</div>
      ${x[2] ? speakBtn(x[2]) : ""}</div>`;
  input.oninput = () => { clearTimeout(timer); timer = setTimeout(render, 150); };
  $("#dictSeg").onclick = e => {
    const b = e.target.closest("button"); if (!b) return;
    dictTab = b.dataset.v; $$("#dictSeg button").forEach(x => x.classList.toggle("on", x === b));
    if (dictTab === "phrases" && !P) { out.innerHTML = `<div class="empty">Cargando 20,000 frases…</div>`; loadPhrases().then(d => { P = d; render(); }); }
    else render();
  };
  loadWords().then(d => { W = d; if (dictTab === "words") render(); });
  if (dictTab === "phrases") loadPhrases().then(d => { P = d; render(); });
  if (wide()) input.focus();
}

// ---------------- me
function vMe() {
  const li = levelInfo(), r = rankFor(li.level);
  const daysStudied = Object.values(S.days).filter(d => d.xp > 0).length;
  // heatmap: last 18 weeks
  const cells = [];
  const end = new Date(); const start = new Date(); start.setDate(end.getDate() - 7 * 18 + 1 - end.getDay());
  for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
    const k = dateKey(d), xp = dayRO(k).xp;
    const l = xp <= 0 ? 0 : xp < 15 ? 1 : xp < S.settings.goal ? 2 : xp < S.settings.goal * 2 ? 3 : 4;
    cells.push(`<i data-l="${l}" class="${k === today() ? "today" : ""}" title="${k}: ${xp} XP"></i>`);
  }
  const rot = id => { let h = 0; for (const c of id) h = (h * 17 + c.charCodeAt(0)) % 23; return h - 11; };
  const got = Object.keys(S.ach).length;
  return `<div class="eyebrow">Perfil · 私の道場</div><h1 style="font-size:2rem">Mi dōjō</h1>
  <div class="hero section" style="margin-top:14px">
    <div class="hero-rank" style="margin-top:0">
      <div class="rank-badge">${r.k}</div>
      <div class="rank-info"><b>Nivel ${li.level} · ${r.jp}</b> <span class="small">${r.name} — ${r.en}</span>
      ${bar(li.into / li.need * 100, "gold")}<div class="small">${li.into} / ${li.need} XP · ${S.xp} XP en total</div></div>
    </div>
    <div class="small" style="margin-top:14px;opacity:.8">Rangos: ${RANKS.map(x => `<span style="${x === r ? "color:var(--kin);font-weight:700" : ""}">${x.jp}</span>`).join(" → ")}</div>
  </div>
  <div class="stat-row">
    <div class="card stat"><b>${streak()}</b><span>días de racha<br><small>mejor ${Math.max(S.bestStreak, streak())}</small></span></div>
    <div class="card stat"><b>${daysStudied}</b><span>días de estudio</span></div>
    <div class="card stat"><b>${doneCount()}</b><span>tareas hechas</span></div>
  </div>
  <div class="card section"><div class="section-head"><h2>Calendario de estudio<span class="jp">稽古の記録</span></h2></div><div class="heat">${cells.join("")}</div></div>

  <div class="section"><div class="section-head"><h2>Libro de sellos<span class="jp">御朱印帳</span></h2><span class="small muted">${MODS.filter(modComplete).length}/${MODS.length} sellos</span></div>
    <div class="card"><div class="goshuin">${MODS.map(m => `<a class="gs ${modComplete(m) ? "got" : ""}" href="#/m/${m.id}" style="text-decoration:none;--rot:${rot(m.id)}deg"><div class="gs-seal">${esc(m.icon)}</div>${esc(m.title)}</a>`).join("")}</div></div></div>

  <div class="section"><div class="section-head"><h2>Omamori<span class="jp">お守り</span></h2><span class="small muted">${got}/${ACH.length} conseguidos</span></div>
    <div class="omamori">${ACH.map(a => `<div class="om ${S.ach[a.id] ? "got" : ""}"><div class="om-k">${a.k}</div><div><b>${esc(a.t)}</b><span>${esc(a.d)}</span></div></div>`).join("")}</div></div>

  <div class="section"><div class="section-head"><h2>Ajustes<span class="jp">設定</span></h2></div>
    <div class="card settings">
      <div class="row"><div><b>Meta diaria</b><div class="small muted">XP por día para llenar tu anillo de meta</div></div>
        <div class="seg" data-set="goal">${[20, 30, 50, 100].map(v => `<button data-v="${v}" class="${S.settings.goal === v ? "on" : ""}">${v}</button>`).join("")}</div></div>
      <div class="row"><div><b>Tema</b></div>
        <div class="seg" data-set="theme">${[["auto", "Auto"], ["light", "昼 Claro"], ["dark", "夜 Oscuro"]].map(([v, l]) => `<button data-v="${v}" class="${S.settings.theme === v ? "on" : ""}">${l}</button>`).join("")}</div></div>
      <div class="row"><div><b>Efectos de sonido</b></div>
        <div class="seg" data-set="sound">${[["1", "Sí"], ["0", "No"]].map(([v, l]) => `<button data-v="${v}" class="${(S.settings.sound ? "1" : "0") === v ? "on" : ""}">${l}</button>`).join("")}</div></div>
      <div class="row"><div><b>Copia de seguridad</b><div class="small muted">Lleva tu progreso a otro dispositivo</div></div>
        <div class="btn-row"><button class="btn btn-sm" id="exportBtn">Exportar</button><label class="btn btn-sm">Importar<input type="file" id="importFile" accept="application/json" hidden></label></div></div>
      <div class="row"><div><b>Reiniciar progreso</b><div class="small muted">Empezar desde cero</div></div><button class="btn btn-sm" id="resetBtn" style="color:var(--shu)">Reiniciar</button></div>
    </div></div>`;
}
function mountMe() {
  $$("[data-set]").forEach(seg => seg.onclick = e => {
    const b = e.target.closest("button"); if (!b) return;
    const k = seg.dataset.set;
    S.settings[k] = k === "goal" ? +b.dataset.v : k === "sound" ? b.dataset.v === "1" : b.dataset.v;
    save(); applyTheme();
    if (k === "sound" && S.settings.sound) SFX.pon();
    route();
  });
  $("#exportBtn").onclick = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(S, null, 1)], { type: "application/json" }));
    a.download = `nihongo-dojo-progreso-${today()}.json`; a.click();
  };
  $("#importFile").onchange = e => {
    const f = e.target.files[0]; if (!f) return;
    f.text().then(t => {
      const data = JSON.parse(t);
      if (typeof data.xp !== "number" || typeof data.done !== "object") throw new Error();
      S = Object.assign(DEFAULT(), data); S.settings = Object.assign(DEFAULT().settings, data.settings);
      save(); applyTheme(); renderHUD(); route(); toast("Progreso importado", "✓");
    }).catch(() => toast("Ese archivo no es una copia válida", "✕"));
  };
  $("#resetBtn").onclick = () => showModal(`<div class="big-seal square">無</div><h2>¿Reiniciar todo?</h2>
    <p>Se borrará de este dispositivo todo tu XP, rachas, sellos y omamori. Considera exportar una copia primero.</p>
    <div class="btn-row"><button class="btn" data-close>Cancelar</button><button class="btn btn-primary" id="doReset">Reiniciar</button></div>`,
    box => { $("#doReset", box).onclick = () => { S = DEFAULT(); save(); applyTheme(); closeModal(); renderHUD(); route(); }; });
}

function vNotFound() {
  return `<div class="empty"><div class="ek">迷</div><h2>Perdido en el dōjō</h2><p>Esa página no existe.</p><a class="btn btn-primary" href="#/">Ir al inicio</a></div>`;
}

// ------------------------------------------------------------ router
const ROUTES = [
  [/^#?\/?$/, () => [vHome(), mountHome, "home"]],
  [/^#\/path$/, () => [vPath(), null, "path"]],
  [/^#\/m\/([\w-]+)$/, (id) => [vModule(id), mountModule, "path"]],
  [/^#\/i\/([\w-]+)\/([\w-]+)$/, (m, i) => [vItem(m, i), () => mountItem(m, i), "path"]],
  [/^#\/practice$/, () => [vPractice(), null, "practice"]],
  [/^#\/practice\/kana\/(\w+)$/, (s) => [vKana(s), () => mountKana(s), "practice"]],
  [/^#\/practice\/chart$/, () => [vChart(), mountChart, "practice"]],
  [/^#\/practice\/cards(?:\/\w+)?$/, () => [vCards(), mountCards, "practice"]],
  [/^#\/practice\/phrases$/, () => [vPhrases(), mountPhrases, "practice"]],
  [/^#\/dict$/, () => [vDict(), mountDict, "dict"]],
  [/^#\/me$/, () => [vMe(), mountMe, "me"]],
];
let lastHash = null;
function route() {
  const h = location.hash || "#/";
  let html = vNotFound(), mount = null, nav = "";
  for (const [re, fn] of ROUTES) {
    const m = h.match(re);
    if (m) { [html, mount, nav] = fn(...m.slice(1)); break; }
  }
  if (html === "") return;
  const changed = h !== lastHash;
  const y = scrollY;
  view.innerHTML = html;
  if (changed) { view.classList.remove("view-enter"); void view.offsetWidth; view.classList.add("view-enter"); scrollTo(0, 0); }
  else scrollTo(0, y);
  lastHash = h;
  $$("#nav a").forEach(a => a.classList.toggle("active", a.dataset.nav === nav));
  mount && mount();
  syncPlayerUI();
}
addEventListener("hashchange", route);
document.addEventListener("click", e => {
  const s = e.target.closest("[data-speak]");
  if (s) { e.preventDefault(); speak(s.dataset.speak); }
});

renderHUD();
route();
checkAch();
})();
