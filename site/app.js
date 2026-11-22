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
  { min: 1, k: "入", jp: "入門", name: "Nyūmon", en: "Newcomer" },
  { min: 3, k: "習", jp: "見習い", name: "Minarai", en: "Apprentice" },
  { min: 6, k: "生", jp: "門下生", name: "Monkasei", en: "Student" },
  { min: 10, k: "弟", jp: "弟子", name: "Deshi", en: "Disciple" },
  { min: 15, k: "輩", jp: "先輩", name: "Senpai", en: "Senior Student" },
  { min: 20, k: "範", jp: "師範代", name: "Shihandai", en: "Assistant Instructor" },
  { min: 28, k: "師", jp: "先生", name: "Sensei", en: "Teacher" },
  { min: 38, k: "達", jp: "達人", name: "Tatsujin", en: "Expert" },
  { min: 50, k: "名", jp: "名人", name: "Meijin", en: "Grandmaster" },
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
  if (!("speechSynthesis" in window)) return toast("Speech isn't supported on this browser", "音");
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "ja-JP"; u.rate = .85; if (jaVoice) u.voice = jaVoice;
  speechSynthesis.speak(u);
}
const speakBtn = text => `<button class="icon-btn speak" data-speak="${esc(text)}" aria-label="Listen" title="Listen">🔊</button>`;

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
      toast(`Daily goal reached! ${streak()}-day streak`, "炎", "gold");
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
    <div class="eyebrow">Level up · レベルアップ</div>
    <div class="big-seal gold square" style="margin-top:14px">${r.k}</div>
    <h2>Level ${L}</h2>
    <p>${newRank ? `New rank: <b>${r.jp}</b> — ${r.name} (${r.en})` : `Rank: ${r.jp} · ${r.en}`}<br>Keep going — 頑張って！</p>
    <div class="btn-row"><button class="btn btn-primary" data-close>Continue · 続ける</button></div>`);
}

const QUESTS = [
  { id: "l1", t: "Complete 1 lesson or reading", key: "items", n: 1 },
  { id: "l3", t: "Complete 3 lessons or readings", key: "items", n: 3 },
  { id: "k80", t: "Score 80%+ on a kana challenge", key: "kana80", n: 1, go: "#/practice/kana/hiragana" },
  { id: "c20", t: "Review 20 flashcards", key: "cards", n: 20, go: "#/practice/cards" },
  { id: "p10", t: "Answer 10 phrase questions", key: "phrases", n: 10, go: "#/practice/phrases" },
  { id: "d3", t: "Look up 3 words in the dictionary", key: "lookups", n: 3, go: "#/dict" },
  { id: "x50", t: "Earn 50 XP today", key: "xp", n: 50 },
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
    setTimeout(() => { toast(`Quest complete: ${q.t}  +${QUEST_XP} XP`, "任", "gold"); SFX.chime(); addXP(QUEST_XP); }, 700);
    if (todaysQuests().every(x => d.q[x.id])) setTimeout(() => {
      showModal(`<div class="eyebrow">All quests done · 皆済</div><div class="big-seal" style="margin-top:14px">皆</div>
        <h2>Daily quests cleared!</h2><p>All three of today's quests are done. Come back tomorrow for new ones.</p>
        <div class="btn-row"><button class="btn btn-primary" data-close>やった！</button></div>`);
      rain(90);
    }, 1600);
  }
}

const doneCount = () => Object.keys(S.done).filter(id => ITEM[id] || id.startsWith("kana-") || id.startsWith("flash-")).length;
const modDone = m => m.items.filter(it => S.done[it.id]).length;
const modComplete = m => modDone(m) === m.items.length;
const ACH = [
  { id: "first", k: "初", t: "First Step", d: "Complete your first lesson", ok: () => doneCount() >= 1 },
  { id: "ten", k: "十", t: "Ten Down", d: "Complete 10 lessons", ok: () => doneCount() >= 10 },
  { id: "fifty", k: "五", t: "Half-Hundred", d: "Complete 50 lessons", ok: () => doneCount() >= 50 },
  { id: "hundred", k: "百", t: "Hundred Lessons", d: "Complete 100 lessons", ok: () => doneCount() >= 100 },
  { id: "s3", k: "三", t: "Three Days", d: "Study 3 days in a row", ok: () => streak() >= 3 },
  { id: "s7", k: "七", t: "One Week", d: "Study 7 days in a row", ok: () => streak() >= 7 },
  { id: "s30", k: "月", t: "One Moon", d: "Study 30 days in a row", ok: () => streak() >= 30 },
  { id: "kana100", k: "仮", t: "Kana Hunter", d: "Answer 100 kana correctly", ok: () => S.totals.kana >= 100 },
  { id: "hira", k: "平", t: "Hiragana Master", d: "Master all 46 basic hiragana", ok: () => masteredCount(KANA.basic) >= 46 },
  { id: "kata", k: "片", t: "Katakana Master", d: "Master all 46 basic katakana", ok: () => masteredCount(KANA.basic.map(toKata)) >= 46 },
  { id: "perfect", k: "満", t: "Perfect Score", d: "Get 100% on a quiz", ok: () => !!S.best.perfect },
  { id: "cards200", k: "札", t: "Card Shark", d: "Review 200 flashcards", ok: () => S.totals.cards >= 200 },
  { id: "phr100", k: "句", t: "Phrasebook", d: "Answer 100 phrase questions", ok: () => S.totals.phrases >= 100 },
  { id: "dict50", k: "辞", t: "Word Seeker", d: "Look up 50 words", ok: () => S.totals.lookups >= 50 },
  { id: "tales", k: "話", t: "Storyteller", d: "Read every folk tale", ok: () => modComplete(MOD.stories) },
  { id: "ear", k: "耳", t: "Good Ears", d: "Finish an NHK audio course", ok: () => ["anna", "cuong", "yasashii", "miamor"].some(id => modComplete(MOD[id])) },
  { id: "grammar", k: "文", t: "Grammarian", d: "Read all basic grammar", ok: () => modComplete(MOD.grammar) },
  { id: "exam", k: "試", t: "Test Taker", d: "Sit a JLPT sample exam", ok: () => MODS.some(m => m.exam && m.items[1] && S.done[m.items[1].id] && S.done[m.items[2].id]) },
  { id: "owl", k: "夜", t: "Night Owl", d: "Study after 11 pm", ok: () => !!S.best.owl },
  { id: "bird", k: "朝", t: "Early Bird", d: "Study before 7 am", ok: () => !!S.best.bird },
  { id: "xp1k", k: "千", t: "A Thousand XP", d: "Earn 1,000 XP", ok: () => S.xp >= 1000 },
  { id: "xp5k", k: "万", t: "Five Thousand XP", d: "Earn 5,000 XP", ok: () => S.xp >= 5000 },
];
function checkAch() {
  ACH.forEach((a, i) => {
    if (S.ach[a.id] || !a.ok()) return;
    S.ach[a.id] = Date.now(); save();
    setTimeout(() => { toast(`Omamori earned: ${a.t}`, a.k, "gold"); SFX.chime(); }, 900 + i * 50);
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
    <div class="eyebrow">Goshuin earned · 御朱印</div>
    <div class="big-seal" style="margin-top:14px">${esc(m.icon)}</div>
    <h2>${esc(m.title)}</h2>
    <p>Module complete! A new seal has been added to your stamp book.<br><b style="color:var(--kin)">+50 XP bonus</b></p>
    <div class="btn-row"><a class="btn" href="#/me" data-close>See stamp book</a><button class="btn btn-primary" data-close>おめでとう！</button></div>`);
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
    <span class="chip ${pop ? "pop" : ""}" title="Day streak">${FLAME}${st}</span>
    <span class="chip hide-sm" title="Total XP" style="color:var(--kin)">${S.xp} XP</span>
    <span class="chip lv ${pop ? "pop" : ""}" title="Level">Lv ${li.level}</span>`;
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
  audio.play().catch(() => toast("Couldn't play this audio file", "音"));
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
    toast("Lesson finished — marked as done", "済");
  }
  route();
});
$("#mpToggle").onclick = () => audio.paused ? audio.play() : audio.pause();
$("#mpClose").onclick = () => { audio.pause(); audio.removeAttribute("src"); audio.load(); nowPlaying = null; syncPlayerUI(); };

// ------------------------------------------------------------ views
const view = $("#view");
const ring = (p, label, c) => `<div class="ring" style="--p:${Math.round(p)};${c ? `--c:${c}` : ""}"><span>${label}</span></div>`;
const bar = (p, cls = "") => `<div class="bar ${cls}"><i style="width:${Math.max(0, Math.min(100, p))}%"></i></div>`;
const KIND = { audio: "Audio", pdf: "PDF", doc: "Read", lesson: "Lesson", image: "Image", practice: "Practice", file: "File" };
const TIPS = [
  "Don't lean on rōmaji — it slows you down. Use kana as much as you can.",
  "Listen to each NHK course until you know the dialogues by heart.",
  "Kana fade fast if you don't use them. Practice a little every day.",
  "There's no shortcut for kanji: write them by hand, over and over. 頑張って！",
  "Write the readings of new kanji in kana to practice both at once.",
  "“Japan, My Love” explains less — use it to test everything you've learned.",
  "Fill your phone with the course audio and listen while you go about your day.",
  "Learn basic kanji first, then the radicals, then the complete kanji book.",
  "A month of focused study is enough to reach JLPT N5.",
  "Write, read, sing, listen — keep Japanese in your head all day.",
];

function greeting() {
  const h = new Date().getHours();
  if (h >= 5 && h < 11) return ["おはよう", "Good morning"];
  if (h >= 11 && h < 18) return ["こんにちは", "Good afternoon"];
  return ["こんばんは", "Good evening"];
}

function stageProgress(sid) {
  const ms = MODS.filter(m => m.stage === sid && !m.optional);
  const tot = ms.reduce((n, m) => n + m.items.length, 0), dn = ms.reduce((n, m) => n + modDone(m), 0);
  return tot ? dn / tot * 100 : 0;
}

function vHome() {
  const [jp, en] = greeting(), li = levelInfo(), r = rankFor(li.level), d = dayRO(), goal = S.settings.goal;
  const nx = nextItem();
  const quests = todaysQuests();
  const tip = TIPS[(new Date().getDate()) % TIPS.length];
  return `
  <section class="hero">
    <div class="hero-greet">${jp}</div>
    <div class="hero-sub">${en}! ${S.xp ? "Welcome back to the dōjō." : "Welcome to your Japanese dōjō."}</div>
    <div class="hero-rank">
      <div class="rank-badge">${r.k}</div>
      <div class="rank-info">
        <b>Level ${li.level} · ${r.jp}</b> <span class="small">${r.name} — ${r.en}</span>
        ${bar(li.into / li.need * 100, "gold")}
        <div class="small">${li.into} / ${li.need} XP to level ${li.level + 1}</div>
      </div>
    </div>
  </section>

  <div class="stat-row">
    <div class="card stat"><b style="color:var(--shu)">${FLAME.replace('width="15" height="15"', 'width="22" height="22"')} ${streak()}</b><span>day streak</span></div>
    <div class="card stat">${ring(d.xp / goal * 100, `${Math.min(d.xp, 999)}<br><small>/${goal}</small>`, d.xp >= goal ? "var(--matcha)" : "")}<span>today's XP</span></div>
    <div class="card stat"><b>${doneCount()}</b><span>of ${TOTAL_ITEMS} done</span></div>
  </div>

  <div class="section">
    ${nx ? `
    <a class="card continue" href="#/i/${nx.m.id}/${nx.it.id}">
      <div class="big-k">${esc(nx.m.icon)}</div>
      <div class="grow">
        <div class="eyebrow">${S.xp ? "Continue · つづき" : "Start here · はじめ"}</div>
        <h3>${esc(nx.it.title)}</h3>
        <div class="muted small">${esc(nx.m.title)} · ${modDone(nx.m)}/${nx.m.items.length}</div>
      </div>
      <span class="btn btn-primary" aria-hidden="true">▶</span>
    </a>` : `<div class="card continue"><div class="big-k">極</div><div class="grow"><h3>You've completed the whole path!</h3><div class="muted">Keep practicing to stay sharp.</div></div></div>`}
  </div>

  <div class="grid grid-2 section">
    <div class="card">
      <div class="section-head" style="margin-bottom:4px"><h2>Today's quests<span class="jp">今日の任務</span></h2><span class="small muted">+${QUEST_XP} XP each</span></div>
      ${quests.map(q => {
        const p = questProg(q), dn = !!d.q[q.id];
        return `<div class="quest ${dn ? "done" : ""}"><span class="q-box">済</span>
          <span class="q-text">${q.go && !dn ? `<a href="${q.go}">${esc(q.t)}</a>` : esc(q.t)}<br><span class="small muted">${p} / ${q.n}</span></span>
          <span class="q-xp">${dn ? "✓" : "+" + QUEST_XP}</span></div>`;
      }).join("")}
    </div>
    <div class="card wotd" id="wotd">
      <div class="eyebrow">Word of the day · 今日の言葉</div>
      <div class="muted" style="margin-top:20px">Loading…</div>
    </div>
  </div>

  <div class="section">
    <div class="section-head"><h2>Your path<span class="jp">学びの道</span></h2><a href="#/path" class="small">See all →</a></div>
    <div class="grid grid-3">
      ${LIB.stages.map(s => {
        const p = stageProgress(s.id);
        return `<a class="card" href="#/path" style="display:flex;gap:14px;align-items:center">
          ${ring(p, `<span class="jp" style="font-size:1.4rem">${s.num}</span>`)}
          <div><h3>${s.title} <span class="jp" style="color:var(--shu);font-size:.95rem">${s.jp}</span></h3>
          <div class="small muted">${Math.round(p)}% complete</div></div></a>`;
      }).join("")}
    </div>
  </div>

  <div class="card section" style="display:flex;gap:14px;align-items:flex-start;background:var(--ai-soft);border-color:transparent">
    <span class="jp" style="font-size:1.8rem;color:var(--ai);line-height:1">助</span>
    <div><div class="eyebrow" style="color:var(--ai)">Sensei's tip</div><div>${esc(tip)}</div></div>
  </div>
  <p class="footer-note">Course materials are in Spanish · Progress is saved on this device</p>`;
}
function mountHome() {
  loadWords().then(W => {
    const withJp = W.filter(w => w[2]);
    let h = 0; for (const c of today()) h = (h * 33 + c.charCodeAt(0)) >>> 0;
    const w = withJp[h % withJp.length];
    const el = $("#wotd"); if (!el) return;
    el.innerHTML = `<div class="eyebrow">Word of the day · 今日の言葉</div>
      <div style="display:flex;align-items:center;gap:12px;margin-top:10px">
        <div class="wotd-jp">${esc(w[2])}</div>${speakBtn(w[2])}</div>
      <div class="wotd-ro">${esc(w[1])}</div>
      <div style="font-size:1.1rem;margin-top:4px">${esc(w[0])}</div>
      ${w[3] && w[3] !== `${w[1]}「${w[2]}」` ? `<div class="small muted" style="margin-top:6px">${esc(w[3])}</div>` : ""}
      <a class="btn btn-sm" style="margin-top:14px" href="#/practice/cards">Practice words →</a>`;
  }).catch(() => { const el = $("#wotd"); if (el) el.innerHTML += `<p class="muted small">Dictionary data couldn't be loaded.</p>`; });
}

function modCard(m) {
  const dn = modDone(m), tot = m.items.length, complete = dn === tot;
  return `<a class="card mod-card ${complete ? "done" : ""}" href="#/m/${m.id}">
    ${complete ? `<span class="seal-mini">済</span>` : ""}
    <div class="mod-top"><div class="mod-icon">${esc(m.icon)}</div>
      <div><h3>${esc(m.title)}</h3><div class="jp">${esc(m.jp)}</div></div></div>
    <p>${esc(m.desc)}</p>
    <div class="mod-foot">${bar(dn / tot * 100, complete ? "green" : "")}<span>${dn}/${tot}</span>${m.optional ? `<span class="tag">Optional</span>` : ""}</div>
  </a>`;
}
function vPath() {
  return `<div class="section-head"><div><div class="eyebrow">The path · 学びの道</div><h1 style="font-size:2rem">Learning path</h1></div></div>
  <p class="muted" style="max-width:68ch;margin-top:0">Follow the stages in order if you're a beginner. Each module you finish earns a seal (御朱印) for your stamp book.</p>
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
    <button class="check" data-toggle="${it.id}" aria-label="${dn ? "Mark as not done" : "Mark as done"}" ${locked ? "disabled" : ""}>済</button>
    <a class="grow" href="${href}" style="text-decoration:none"><span class="t">${esc(it.title)}</span>${it.note ? `<span class="n">${esc(it.note)}</span>` : ""}</a>
    <span class="kind">${KIND[it.type] || ""}</span><span class="xp">+${it.xp}</span>
  </div>`;
}
function vModule(mid) {
  const m = MOD[mid]; if (!m) return vNotFound();
  const dn = modDone(m), tot = m.items.length, st = STAGE[m.stage];
  const nx = m.items.find(it => !S.done[it.id] && !(it.locked && !isUnlocked(m)));
  return `<div class="crumbs"><a href="#/path">Path</a> › <a href="#/path">${st.title} ${st.jp}</a></div>
  <div class="mod-hero">
    <div class="mod-icon">${esc(m.icon)}</div>
    <div class="grow"><div class="eyebrow">${esc(m.jp)}</div><h1>${esc(m.title)}</h1><p class="muted" style="margin:4px 0 0">${esc(m.desc)}</p></div>
    ${ring(dn / tot * 100, `${dn}/${tot}`, dn === tot ? "var(--matcha)" : "")}
  </div>
  <div class="btn-row" style="margin-top:16px">
    ${nx ? `<a class="btn btn-primary" href="${nx.type === "practice" ? nx.route : `#/i/${m.id}/${nx.id}`}">▶ ${dn ? "Continue" : "Start"}: ${esc(nx.title)}</a>` : `<span class="btn btn-done">✓ Module complete</span>`}
  </div>
  ${m.book ? `<a class="card book" href="#/i/${m.id}/${m.book.id}"><span class="bk">本</span><div class="grow"><b>${esc(m.book.title)}</b><div class="small muted">Read along with the audio lessons (PDF, Spanish)</div></div><span class="kind tag">${S.done[m.book.id] ? "✓ Read" : "PDF"}</span></a>` : ""}
  ${m.exam ? `<div class="card" style="margin-top:16px;background:var(--kin-soft);border-color:transparent"><b>How to take this exam:</b> print the answer sheet, then do the written questions and the listening section without peeking. The answer key and transcript unlock once you've marked both as done.</div>` : ""}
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
  S.last = { mid, iid }; save();
  const { prev, next } = neighbors(m, it);
  const head = `<div class="crumbs"><a href="#/path">Path</a> › <a href="#/m/${m.id}">${esc(m.title)}</a></div>
    <div class="viewer-head"><div class="mod-icon">${esc(m.icon)}</div><div><div class="eyebrow">${KIND[it.type] || "Lesson"}${it.note ? " · " + esc(it.note) : ""}</div><h1>${esc(it.title)}</h1></div></div>`;
  const doneBar = `<div class="complete-bar">
      ${prev ? `<a class="btn" href="#/i/${m.id}/${prev.id}" aria-label="Previous">‹</a>` : ""}
      <button class="btn ${dn ? "btn-done" : "btn-primary"}" id="markBtn">${dn ? "✓ Done · 済" : `Mark done · +${it.xp} XP`}</button>
      ${next ? `<a class="btn ${dn ? "btn-dark" : ""}" href="#/i/${m.id}/${next.id}">Next ›</a>` : `<a class="btn" href="#/m/${m.id}">Back to module</a>`}
    </div>`;

  if (it.locked && !isUnlocked(m)) {
    return head + `<div class="card empty"><div class="ek">封</div><h2>Sealed until you finish</h2>
      <p style="max-width:44ch;margin:8px auto 16px">This is the ${esc(it.title.toLowerCase())}. Looking at it before you sit the exam spoils your self-assessment. Mark the exam questions and listening section as done to unlock it.</p>
      <div class="btn-row" style="justify-content:center"><a class="btn btn-primary" href="#/m/${m.id}">Go to the exam</a><button class="btn" id="unlockBtn">I've finished — unlock</button></div></div>`;
  }

  if (it.type === "audio" || (it.type === "lesson" && it.src)) {
    return head + `<div class="card player-card">
      ${it.image ? `<img class="lesson-img" src="${fileURL(it.image)}" alt="${esc(it.title)} lesson card" loading="lazy">` : `<div class="disc"><span>${esc(m.icon)}</span></div>`}
      <div class="controls">
        ${prev ? `<a class="icon-btn" href="#/i/${m.id}/${prev.id}" aria-label="Previous lesson">⏮</a>` : ""}
        <button class="icon-btn" data-skip="-10" aria-label="Back 10 seconds">↺</button>
        <button class="play-btn" data-play="${it.id}" aria-label="Play or pause">▶</button>
        <button class="icon-btn" data-skip="10" aria-label="Forward 10 seconds">↻</button>
        ${next ? `<a class="icon-btn" href="#/i/${m.id}/${next.id}" aria-label="Next lesson">⏭</a>` : ""}
      </div>
      <div class="seek"><span id="tCur">0:00</span><input type="range" id="seek" min="0" max="1000" value="0" aria-label="Seek"><span id="tDur">0:00</span></div>
      <div class="speeds">${[.75, 1, 1.25, 1.5].map(r => `<button data-rate="${r}" class="${S.settings.rate === r ? "on" : ""}">${r}×</button>`).join("")}</div>
      <p class="small muted" style="margin:14px 0 0">Finishing the audio marks it done automatically. Audio keeps playing if you browse elsewhere.</p>
    </div>` + doneBar;
  }
  if (it.type === "lesson" || it.type === "image") {
    return head + `<div class="card"><img class="lesson-img" src="${fileURL(it.image || it.src)}" alt="${esc(it.title)}"></div>` + doneBar;
  }
  if (it.type === "pdf") {
    return head + `<div class="card pdf-cover"><div class="pdf-icon">PDF</div>
      <div style="flex:1;min-width:200px"><p style="margin:0 0 12px" class="muted">${m.exam && /question/i.test(it.title) ? "Time yourself and answer on the printed answer sheet." : "Opens in your browser's PDF viewer. Material is in Spanish."}</p>
      <div class="btn-row"><a class="btn btn-dark" href="${fileURL(it.src)}" target="_blank" rel="noopener">Open PDF ↗</a><a class="btn" href="${fileURL(it.src)}" download>Download</a></div></div></div>
      ${wide() ? `<iframe class="pdf-frame" src="${fileURL(it.src)}#view=FitH" title="${esc(it.title)}" loading="lazy"></iframe>` : ""}` + doneBar;
  }
  if (it.type === "doc") {
    return head + `<article class="card reader" id="reader"><p class="muted">Loading document…</p></article>
      <div class="btn-row" style="margin-top:12px"><a class="btn btn-sm" href="${fileURL(it.src)}" download>Download original (.docx)</a></div>` + doneBar;
  }
  return head + `<div class="card"><a class="btn" href="${fileURL(it.src)}" download>Download file</a></div>` + doneBar;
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
  if (ub) ub.onclick = () => showModal(`<div class="big-seal square" style="font-size:2.6rem">封</div><h2>Break the seal?</h2>
      <p>Only open the answers once you've finished the exam on your own. No peeking — your future self will thank you.</p>
      <div class="btn-row"><button class="btn" data-close>Not yet</button><button class="btn btn-primary" id="confirmUnlock">Yes, I'm done</button></div>`,
    box => { $("#confirmUnlock", box).onclick = () => { S.unlock[m.id] = 1; save(); closeModal(); route(); }; });
  if (it.type === "doc") {
    loadDocs().then(D => { const r = $("#reader"); if (r) r.innerHTML = D[iid] || "<p>Document not found.</p>"; })
      .catch(() => { const r = $("#reader"); if (r) r.innerHTML = `<p>Couldn't load the document. <a href="${fileURL(it.src)}" download>Download it instead</a>.</p>`; });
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
  return `<div class="eyebrow">Practice · 練習</div><h1 style="font-size:2rem">Practice dōjō</h1>
  <p class="muted" style="margin-top:4px">Short drills that earn XP and count toward your daily quests.</p>
  <div class="grid grid-2 section">
    <a class="card practice-card" href="#/practice/kana/hiragana"><span class="pk">あ</span><h3>Hiragana challenge</h3>
      <p>20 quick questions. Score 80%+ to clear the path task. Best: ${b.hiragana != null ? b.hiragana + "%" : "—"} ${stars(b.hiragana)}</p>
      ${bar(masteredCount(kanaSet("hiragana", "all")) / kanaSet("hiragana", "all").length * 100, "green")}<span class="small muted">${masteredCount(kanaSet("hiragana", "all"))} kana mastered</span></a>
    <a class="card practice-card" href="#/practice/kana/katakana"><span class="pk">ア</span><h3>Katakana challenge</h3>
      <p>The script for foreign words. Best: ${b.katakana != null ? b.katakana + "%" : "—"} ${stars(b.katakana)}</p>
      ${bar(masteredCount(kanaSet("katakana", "all")) / kanaSet("katakana", "all").length * 100, "green")}<span class="small muted">${masteredCount(kanaSet("katakana", "all"))} kana mastered</span></a>
    <a class="card practice-card" href="#/practice/cards"><span class="pk">札</span><h3>Word flashcards</h3>
      <p>Spanish ⇄ Japanese vocabulary from the pack's dictionary. Words you know come back less often.</p>
      <span class="small muted">${Object.values(S.cards).filter(x => x >= 2).length} words learned · ${S.totals.cards} cards reviewed</span></a>
    <a class="card practice-card" href="#/practice/phrases"><span class="pk">句</span><h3>Phrase quiz</h3>
      <p>Read a real Japanese sentence and pick its meaning. 20,000 sentences to discover.</p>
      <span class="small muted">Best: ${b.phrases != null ? b.phrases + "%" : "—"} ${stars(b.phrases)}</span></a>
    <a class="card practice-card" href="#/practice/chart"><span class="pk">表</span><h3>Kana charts</h3>
      <p>Full hiragana and katakana tables. Tap any character to hear it.</p></a>
  </div>`;
}
const starCount = s => s >= 95 ? 3 : s >= 80 ? 2 : s >= 60 ? 1 : 0;

function resultScreen({ title, score, correct, total, xp, again, extra = "" }) {
  const sc = starCount(score);
  return `<div class="card result">
    <div class="eyebrow">${esc(title)}</div>
    <div class="stars">${[0, 1, 2].map(i => `<i class="${i < sc ? "" : "off"}" style="animation-delay:${.2 + i * .25}s">★</i>`).join("")}</div>
    <div class="score">${score}%</div>
    <p class="muted">${correct} of ${total} correct · <b style="color:var(--kin)">+${xp} XP</b></p>
    <p style="font-family:var(--serif);font-size:1.2rem">${score === 100 ? "完璧！ Perfect!" : score >= 80 ? "すごい！ Great job!" : score >= 60 ? "いいね！ Nice work!" : "がんばって！ Keep at it!"}</p>
    ${extra}
    <div class="btn-row" style="justify-content:center;margin-top:12px"><button class="btn btn-primary" id="again">${again}</button><a class="btn" href="#/practice">Back to practice</a></div>
  </div>`;
}
function celebrate(score) {
  if (score >= 80) { rain(score === 100 ? 120 : 60); SFX.chime(); }
  if (score === 100) S.best.perfect = 1;
}

// ---------------- kana quiz
function vKana(script) {
  if (!["hiragana", "katakana"].includes(script)) return vNotFound();
  return `<div class="crumbs"><a href="#/practice">Practice</a> › ${script === "hiragana" ? "Hiragana" : "Katakana"}</div><div id="quiz"></div>`;
}
function mountKana(script) {
  const host = $("#quiz");
  const setup = () => {
    const o = S.settings;
    host.innerHTML = `<div class="quiz"><div class="card" style="padding:26px 18px">
      <span class="pk" style="font-family:var(--hand);font-size:4rem;color:var(--shu)">${script === "hiragana" ? "ひらがな" : "カタカナ"}</span>
      <h2 style="margin:8px 0 18px">${script === "hiragana" ? "Hiragana" : "Katakana"} challenge</h2>
      <div style="display:grid;gap:14px;justify-items:center">
        <div><div class="eyebrow" style="margin-bottom:6px">Characters</div><div class="seg" data-opt="kanaRows">
          ${[["basic", "Basic 46"], ["dakuten", "+ Dakuten"], ["all", "+ Combos"]].map(([v, l]) => `<button data-v="${v}" class="${o.kanaRows === v ? "on" : ""}">${l}</button>`).join("")}</div></div>
        <div><div class="eyebrow" style="margin-bottom:6px">Mode</div><div class="seg" data-opt="kanaMode">
          ${[["k2r", "Kana → Rōmaji"], ["r2k", "Rōmaji → Kana"]].map(([v, l]) => `<button data-v="${v}" class="${o.kanaMode === v ? "on" : ""}">${l}</button>`).join("")}</div></div>
        <button class="btn btn-primary" id="start" style="min-width:200px;margin-top:6px">Start · 始め</button>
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
          if (combo % 5 === 0) { const c = centerOf(b); burst(c.x, c.y, 18); toast(`${combo} in a row!`, "連"); }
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
      host.innerHTML = `<div class="quiz">${resultScreen({ title: `${script} challenge`, score, correct, total: 20, xp, again: "Play again",
        extra: score >= 80 && !S.done[script === "hiragana" ? "kana-quiz-h" : "kana-quiz-k"] ? `<p class="tag" style="font-size:.85rem">Path task cleared!</p>` : "" })}</div>`;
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
  return `<div class="crumbs"><a href="#/practice">Practice</a> › Kana charts</div>
  <div class="section-head"><h1 style="font-size:1.8rem">Kana charts</h1>
  <div class="seg" id="chartSeg">${["hiragana", "katakana"].map(v => `<button data-v="${v}" class="${s === v ? "on" : ""}">${v === "hiragana" ? "ひらがな" : "カタカナ"}</button>`).join("")}</div></div>
  <p class="small muted">Green = mastered (answered right 3 times in a row). Tap to hear.</p>
  <div class="grid grid-2">
    <div class="card"><h3 style="margin-bottom:10px">Basic · 清音</h3>${grid(s, "basic")}</div>
    <div class="card"><h3 style="margin-bottom:10px">Dakuten · 濁音</h3>${grid(s, "dakuten")}
      <h3 style="margin:18px 0 10px">Combinations · 拗音</h3>${grid(s, "combos")}</div>
  </div>`;
}
function mountChart() {
  const seg = $("#chartSeg");
  seg.onclick = e => { const b = e.target.closest("button"); if (!b) return; S.settings.chart = b.dataset.v; save(); route(); };
}

// ---------------- flashcards
function vCards() {
  return `<div class="crumbs"><a href="#/practice">Practice</a> › Word flashcards</div><div id="quiz"><div class="empty"><div class="ek">札</div>Loading words…</div></div>`;
}
function mountCards() {
  const host = $("#quiz");
  loadWords().then(W => {
    const usable = W.map((w, i) => [i, w]).filter(([, w]) => w[2] && w[0].length < 40 && w[2].length <= 10);
    const setup = () => {
      const dir = S.settings.cardDir;
      host.innerHTML = `<div class="quiz"><div class="card" style="padding:26px 18px">
        <span class="pk" style="font-family:var(--serif);font-size:3.4rem;color:var(--shu);font-weight:800">言葉</span>
        <h2 style="margin:8px 0 6px">Word flashcards</h2>
        <p class="muted">20 cards. Flip, then say whether you knew it.</p>
        <div class="seg" id="dirSeg" style="margin:10px 0 18px">${[["es", "Spanish → Japanese"], ["jp", "Japanese → Spanish"]].map(([v, l]) => `<button data-v="${v}" class="${dir === v ? "on" : ""}">${l}</button>`).join("")}</div><br>
        <button class="btn btn-primary" id="start" style="min-width:200px">Start · 始め</button></div></div>`;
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
            <div class="card flash-face">${front}<span class="hint">Tap to flip</span></div>
            <div class="card flash-face flash-back">${back}</div></div></div>
          <div class="btn-row" id="answer" style="justify-content:center;visibility:hidden">
            <button class="btn" id="again" style="flex:1">Again · もう一度</button>
            <button class="btn btn-primary" id="got" style="flex:1">Got it · 分かった</button></div>
          <div style="margin-top:10px">${speakBtn(w[2])}</div></div>`;
        const fl = $("#flash");
        fl.onclick = () => { fl.classList.toggle("flipped"); $("#answer").style.visibility = "visible"; if (fl.classList.contains("flipped")) speak(w[2]); };
        $("#again").onclick = () => { S.cards[idx] = 1; deck.push(deck.shift()); next(false); };
        $("#got").onclick = () => { S.cards[idx] = (S.cards[idx] || 0) + 1; known++; deck.shift(); next(true); };
      };
      const next = ok => { seen++; S.totals.cards++; save(); bump("cards"); if (ok) SFX.right(); show(); };
      const finish = () => {
        const xp = known + 5, score = Math.round(known / Math.max(seen, 1) * 100);
        host.innerHTML = `<div class="quiz">${resultScreen({ title: "Flashcards", score, correct: known, total: seen, xp, again: "Another deck" })}</div>`;
        $("#again").onclick = run;
        celebrate(score); addXP(xp, centerOf($(".score", host)));
        complete("flash-words", null, { silent: true });
      };
      show();
    };
    setup();
  }).catch(() => { host.innerHTML = `<div class="empty">Couldn't load the word list.</div>`; });
}

// ---------------- phrase quiz
function vPhrases() {
  return `<div class="crumbs"><a href="#/practice">Practice</a> › Phrase quiz</div><div id="quiz"><div class="empty"><div class="ek">句</div>Loading phrases…</div></div>`;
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
        host.innerHTML = `<div class="quiz">${resultScreen({ title: "Phrase quiz", score, correct, total: 10, xp, again: "New phrases" })}</div>`;
        $("#again").onclick = run;
        celebrate(score); addXP(xp, centerOf($(".score", host)));
      };
      ask();
    };
    run();
  }).catch(() => { host.innerHTML = `<div class="empty">Couldn't load phrases.</div>`; });
}

// ---------------- dictionary
let dictTab = "words", dictQ = "";
function vDict() {
  return `<div class="eyebrow">Dictionary · 辞書</div><h1 style="font-size:2rem">Dictionary</h1>
  <p class="muted" style="margin-top:4px">Search in Spanish, rōmaji or Japanese. Built from the dictionaries in the pack.</p>
  <div class="search" style="margin-top:14px"><input id="q" type="search" placeholder="e.g. gato, taberu, 猫…" value="${esc(dictQ)}" autocomplete="off" enterkeyhint="search"></div>
  <div class="seg" id="dictSeg" style="margin-top:12px">${[["words", "Words"], ["phrases", "Phrases"]].map(([v, l]) => `<button data-v="${v}" class="${dictTab === v ? "on" : ""}">${l}</button>`).join("")}</div>
  <div class="card" id="results" style="margin-top:14px"><div class="empty"><div class="ek">辞</div>Loading…</div></div>`;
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
    if (!data) { out.innerHTML = `<div class="empty">Loading…</div>`; return; }
    if (!q) {
      const sample = shuffle(data.filter(x => x[2])).slice(0, 8);
      out.innerHTML = `<div class="eyebrow" style="margin-bottom:6px">Random picks</div>` + sample.map(x => entry(x, "")).join("");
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
    out.innerHTML = all.length ? `<div class="small muted" style="margin-bottom:4px">${all.length >= 60 ? "Top 60" : all.length} results</div>` + all.map(x => entry(x, q)).join("")
      : `<div class="empty"><div class="ek">無</div>No results for “${esc(raw)}”${dictTab === "words" ? " — try the Phrases tab." : "."}</div>`;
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
    if (dictTab === "phrases" && !P) { out.innerHTML = `<div class="empty">Loading 20,000 phrases…</div>`; loadPhrases().then(d => { P = d; render(); }); }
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
  return `<div class="eyebrow">Profile · 私の道場</div><h1 style="font-size:2rem">My dōjō</h1>
  <div class="hero section" style="margin-top:14px">
    <div class="hero-rank" style="margin-top:0">
      <div class="rank-badge">${r.k}</div>
      <div class="rank-info"><b>Level ${li.level} · ${r.jp}</b> <span class="small">${r.name} — ${r.en}</span>
      ${bar(li.into / li.need * 100, "gold")}<div class="small">${li.into} / ${li.need} XP · ${S.xp} XP total</div></div>
    </div>
    <div class="small" style="margin-top:14px;opacity:.8">Ranks: ${RANKS.map(x => `<span style="${x === r ? "color:var(--kin);font-weight:700" : ""}">${x.jp}</span>`).join(" → ")}</div>
  </div>
  <div class="stat-row">
    <div class="card stat"><b>${streak()}</b><span>day streak<br><small>best ${Math.max(S.bestStreak, streak())}</small></span></div>
    <div class="card stat"><b>${daysStudied}</b><span>days studied</span></div>
    <div class="card stat"><b>${doneCount()}</b><span>tasks done</span></div>
  </div>
  <div class="card section"><div class="section-head"><h2>Study calendar<span class="jp">稽古の記録</span></h2></div><div class="heat">${cells.join("")}</div></div>

  <div class="section"><div class="section-head"><h2>Stamp book<span class="jp">御朱印帳</span></h2><span class="small muted">${MODS.filter(modComplete).length}/${MODS.length} seals</span></div>
    <div class="card"><div class="goshuin">${MODS.map(m => `<a class="gs ${modComplete(m) ? "got" : ""}" href="#/m/${m.id}" style="text-decoration:none;--rot:${rot(m.id)}deg"><div class="gs-seal">${esc(m.icon)}</div>${esc(m.title)}</a>`).join("")}</div></div></div>

  <div class="section"><div class="section-head"><h2>Omamori<span class="jp">お守り</span></h2><span class="small muted">${got}/${ACH.length} earned</span></div>
    <div class="omamori">${ACH.map(a => `<div class="om ${S.ach[a.id] ? "got" : ""}"><div class="om-k">${a.k}</div><div><b>${esc(a.t)}</b><span>${esc(a.d)}</span></div></div>`).join("")}</div></div>

  <div class="section"><div class="section-head"><h2>Settings<span class="jp">設定</span></h2></div>
    <div class="card settings">
      <div class="row"><div><b>Daily goal</b><div class="small muted">XP per day to keep your goal ring full</div></div>
        <div class="seg" data-set="goal">${[20, 30, 50, 100].map(v => `<button data-v="${v}" class="${S.settings.goal === v ? "on" : ""}">${v}</button>`).join("")}</div></div>
      <div class="row"><div><b>Theme</b></div>
        <div class="seg" data-set="theme">${[["auto", "Auto"], ["light", "昼 Light"], ["dark", "夜 Dark"]].map(([v, l]) => `<button data-v="${v}" class="${S.settings.theme === v ? "on" : ""}">${l}</button>`).join("")}</div></div>
      <div class="row"><div><b>Sound effects</b></div>
        <div class="seg" data-set="sound">${[["1", "On"], ["0", "Off"]].map(([v, l]) => `<button data-v="${v}" class="${(S.settings.sound ? "1" : "0") === v ? "on" : ""}">${l}</button>`).join("")}</div></div>
      <div class="row"><div><b>Backup</b><div class="small muted">Move your progress to another device</div></div>
        <div class="btn-row"><button class="btn btn-sm" id="exportBtn">Export</button><label class="btn btn-sm">Import<input type="file" id="importFile" accept="application/json" hidden></label></div></div>
      <div class="row"><div><b>Reset progress</b><div class="small muted">Start over from zero</div></div><button class="btn btn-sm" id="resetBtn" style="color:var(--shu)">Reset</button></div>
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
    a.download = `nihongo-dojo-progress-${today()}.json`; a.click();
  };
  $("#importFile").onchange = e => {
    const f = e.target.files[0]; if (!f) return;
    f.text().then(t => {
      const data = JSON.parse(t);
      if (typeof data.xp !== "number" || typeof data.done !== "object") throw new Error();
      S = Object.assign(DEFAULT(), data); S.settings = Object.assign(DEFAULT().settings, data.settings);
      save(); applyTheme(); renderHUD(); route(); toast("Progress imported", "✓");
    }).catch(() => toast("That file isn't a valid backup", "✕"));
  };
  $("#resetBtn").onclick = () => showModal(`<div class="big-seal square">無</div><h2>Reset everything?</h2>
    <p>All XP, streaks, seals and omamori will be erased from this device. Consider exporting a backup first.</p>
    <div class="btn-row"><button class="btn" data-close>Cancel</button><button class="btn btn-primary" id="doReset">Reset</button></div>`,
    box => { $("#doReset", box).onclick = () => { S = DEFAULT(); save(); applyTheme(); closeModal(); renderHUD(); route(); }; });
}

function vNotFound() {
  return `<div class="empty"><div class="ek">迷</div><h2>Lost in the dōjō</h2><p>That page doesn't exist.</p><a class="btn btn-primary" href="#/">Go home</a></div>`;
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
