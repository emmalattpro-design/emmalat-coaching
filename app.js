/* Emmalat Coaching — appli coach + athlètes (PWA)
   Mode démo si config.js n'a pas les clés Supabase. */
(() => {
"use strict";
const CFG = window.APP_CONFIG || {};
const DEMO = !CFG.SUPABASE_URL || !CFG.SUPABASE_ANON_KEY;
const STEP = Number(CFG.LOAD_STEP_KG) || 2.5;

/* ───────────── Outils ───────────── */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : "id-" + Math.random().toString(36).slice(2) + Date.now().toString(36));
const pad = n => String(n).padStart(2, "0");
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => iso(new Date());
const parseDay = s => new Date(s + "T12:00:00");
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const weekStart = (d = new Date()) => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
const num = v => { if (v === null || v === undefined || v === "") return null; const n = Number(String(v).replace(",", ".")); return isNaN(n) ? null : n; };
const fmt = (n, dec = 0) => (n === null || n === undefined || isNaN(n)) ? "–" : Number(n).toLocaleString("fr-FR", { maximumFractionDigits: dec, minimumFractionDigits: dec });
const fmtW = n => (n === null || n === undefined) ? "–" : Number(n).toLocaleString("fr-FR", { maximumFractionDigits: 2 });
const fmtDay = s => parseDay(s).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short" });
const fmtShort = s => parseDay(s).toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
const restTxt = s => s >= 60 ? `${Math.floor(s / 60)} min${s % 60 ? " " + pad(s % 60) : ""}` : `${s} s`;
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
  del(k) { try { localStorage.removeItem(k); } catch (e) {} },
};
function toast(msg) {
  const t = $("#toast"); t.textContent = msg; t.hidden = false;
  clearTimeout(toast.h); toast.h = setTimeout(() => (t.hidden = true), 2600);
}


/* Petites fenêtres maison (confirm/prompt ne marchent pas partout) */
function modal(html) {
  return new Promise(res => {
    const w = document.createElement("div");
    w.style.cssText = "position:fixed;inset:0;background:rgba(0,0,0,.6);display:grid;place-items:center;z-index:40;padding:20px";
    w.innerHTML = `<div class="card" style="max-width:420px;width:100%">${html}<div class="row" style="margin-top:14px;justify-content:flex-end"><button class="btn ghost sm" data-m="0">Annuler</button><button class="btn sm" data-m="1">OK</button></div></div>`;
    document.body.appendChild(w);
    const inp = $("input", w); if (inp) { inp.focus(); inp.addEventListener("keydown", e => { if (e.key === "Enter") done(true); }); }
    const done = okk => { w.remove(); res(okk ? (inp ? inp.value : true) : null); };
    w.addEventListener("click", e => { const b = e.target.closest("[data-m]"); if (b) { e.stopPropagation(); done(b.dataset.m === "1"); } });
  });
}
const askOk = msg => modal(`<p>${esc(msg)}</p>`);
const askText = (label, val) => modal(`<label>${esc(label)}</label><input value="${esc(val)}">`);

const DAILY = [
  ["steps", "Pas", 0, ""], ["calories", "Calories", 0, "kcal"], ["protein", "Protéines", 0, "g"],
  ["carbs", "Glucides", 0, "g"], ["fat", "Lipides", 0, "g"], ["water_l", "Eau", 1, "L"],
  ["sleep_h", "Sommeil", 1, "h"], ["weight", "Poids à jeun", 1, "kg"],
];
function averages(rows) {
  const out = { days: rows.filter(r => DAILY.some(([k]) => r[k] !== null && r[k] !== undefined && r[k] !== "")).length };
  for (const [k] of DAILY) {
    const v = rows.map(r => r[k]).filter(x => x !== null && x !== undefined && x !== "" && !isNaN(x)).map(Number);
    out[k] = v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  }
  return out;
}

/* ───────────── Vidéo ───────────── */
function ytId(url) {
  const m = String(url || "").match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([\w-]{11})/);
  return m ? m[1] : null;
}
function videoHtml(url) {
  const id = ytId(url);
  if (id) return `<div class="video"><iframe src="https://www.youtube-nocookie.com/embed/${id}?rel=0&playsinline=1&modestbranding=1" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen loading="lazy" title="Vidéo"></iframe></div>`;
  if (/^https:\/\//i.test(url || "")) return `<p><a class="btn ghost sm" href="${esc(url)}" target="_blank" rel="noopener">Ouvrir la vidéo ↗</a></p>`;
  return `<p class="muted small">Pas encore de vidéo pour cet exercice.</p>`;
}

/* ───────────── Logique de progression ───────────── */
function lastSets(logs, exId) {
  const ex = logs.filter(l => l.exercise_id === exId);
  if (!ex.length) return null;
  const d = ex.reduce((m, l) => (l.performed_on > m ? l.performed_on : m), "");
  return { date: d, sets: ex.filter(l => l.performed_on === d).sort((a, b) => a.set_index - b.set_index) };
}
function bestSet(logs, exId) {
  let b = null;
  for (const l of logs) if (l.exercise_id === exId && l.weight !== null && l.weight !== undefined) {
    if (!b || +l.weight > +b.weight || (+l.weight === +b.weight && +l.reps > +b.reps)) b = l;
  }
  return b;
}
function suggestion(item, last) {
  if (item.target_weight !== null && item.target_weight !== undefined && item.target_weight !== "")
    return { w: +item.target_weight, why: "charge fixée par ta coach" };
  if (!last) return { w: null, why: "première fois : trouve une charge où tu finis dans la fourchette" };
  const w = Math.max(...last.sets.map(s => +s.weight || 0));
  const top = last.sets.length >= item.sets && last.sets.every(s => +s.reps >= +item.rep_max);
  return top
    ? { w: Math.round((w + STEP) * 100) / 100, why: `haut de fourchette atteint la dernière fois → +${fmtW(STEP)} kg` }
    : { w, why: "même charge, vise plus de reps qu'avant" };
}
const setsTxt = sets => sets.map(s => `${fmtW(s.weight)}×${s.reps}`).join(" · ");

/* ───────────── Données : mode démo (stockées sur le téléphone) ───────────── */
const DEMO_KEY = "coachapp-demo-v1";
function seed() {
  let s = 11; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const between = (a, b) => a + rnd() * (b - a);
  const exercises = [
    ["bench", "Développé couché", 60], ["pull", "Tirage vertical", 55], ["ohp", "Développé militaire haltères", 22],
    ["row", "Rowing barre", 60], ["lat", "Élévations latérales", 10], ["curl", "Curl biceps haltères", 14],
    ["squat", "Squat", 80], ["rdl", "Soulevé de terre roumain", 70], ["press", "Presse à cuisses", 160],
    ["lcurl", "Leg curl assis", 45], ["calf", "Mollets debout", 60], ["tri", "Extension triceps poulie", 25],
  ];
  const base = Object.fromEntries(exercises.map(e => [e[0], e[2]]));
  const db = {
    demoUser: null,
    profiles: [
      { id: "coach", role: "coach", name: CFG.COACH_NAME || "Coach" },
      { id: "a1", role: "athlete", name: "Lucas" },
      { id: "a2", role: "athlete", name: "Yanis" },
    ],
    exercises: exercises.map(([id, name]) => ({ id, name, video_url: "", notes: "" })),
    sessions: [], session_items: [], set_logs: [], daily_logs: [], checkins: [],
  };
  const mk = (aid, id, name, pos, list) => {
    db.sessions.push({ id, athlete_id: aid, name, position: pos });
    list.forEach(([e, sets, mn, mx, rest], i) => db.session_items.push({ id: `${id}-${i}`, session_id: id, exercise_id: e, position: i, sets, rep_min: mn, rep_max: mx, rest_sec: rest, target_weight: null, note: "" }));
  };
  for (const a of ["a1", "a2"]) {
    mk(a, a + "-up", "Haut du corps", 0, [["bench", 3, 6, 8, 150], ["pull", 3, 8, 10, 120], ["ohp", 3, 8, 10, 120], ["row", 3, 8, 10, 120], ["lat", 3, 12, 15, 60], ["curl", 2, 10, 12, 60]]);
    mk(a, a + "-low", "Bas du corps", 1, [["squat", 3, 6, 8, 180], ["rdl", 3, 8, 10, 150], ["press", 3, 10, 12, 120], ["lcurl", 3, 10, 12, 90], ["calf", 3, 12, 15, 60]]);
  }
  db.session_items.find(i => i.id === "a1-low-0").note = "Descends sous la parallèle, contrôle 2 s.";
  const start = addDays(weekStart(), -7);
  const end = new Date();
  for (const [aid, mult, w0] of [["a1", 1, 78.6], ["a2", 0.82, 71.9]]) {
    let i = 0;
    for (let d = new Date(start); iso(d) < iso(end); d = addDays(d, 1), i++) {
      const day = iso(d), dow = (d.getDay() + 6) % 7;
      let sid = (dow === 0 || dow === 3) ? aid + "-up" : (dow === 1 || dow === 4) ? aid + "-low" : null;
      if (sid && sid.endsWith("-low") && day >= iso(weekStart())) sid = null; // laisse une séance à faire dans la démo
      if (sid) {
        db.session_items.filter(it => it.session_id === sid).forEach(it => {
          const w = Math.round((base[it.exercise_id] * mult * (1 + 0.025 * Math.floor(i / 7))) / 2.5) * 2.5;
          for (let k = 0; k < it.sets; k++)
            db.set_logs.push({ id: uid(), athlete_id: aid, session_id: sid, exercise_id: it.exercise_id, performed_on: day, set_index: k, weight: w, reps: Math.max(it.rep_min, it.rep_max - Math.floor(rnd() * 3) - (k === it.sets - 1 ? 1 : 0)) });
        });
      }
      if (rnd() < 0.88) db.daily_logs.push({
        athlete_id: aid, date: day, steps: Math.round(between(6500, 13500) / 10) * 10, calories: Math.round(between(2350, 2900)),
        protein: Math.round(between(155, 195)), carbs: Math.round(between(240, 330)), fat: Math.round(between(60, 85)),
        water_l: Math.round(between(2, 3.6) * 10) / 10, sleep_h: Math.round(between(6.2, 8.6) * 2) / 2,
        weight: Math.round((w0 - i * 0.04 + between(-0.3, 0.3)) * 10) / 10,
      });
    }
  }
  db.checkins.push({ athlete_id: "a1", week_start: iso(addDays(weekStart(), -7)), remarks: "Bonne semaine, un peu fatigué jeudi. Le squat passe mieux.", coach_reply: "Top ! On garde le cap, je monte la fourchette du squat la semaine pro 💪" });
  return db;
}
const Demo = {
  db: null,
  init() { this.db = store.get(DEMO_KEY) || seed(); this.save(); },
  save() { store.set(DEMO_KEY, this.db); },
  reset() { store.del(DEMO_KEY); this.db = seed(); this.save(); },
  async currentUserId() { return this.db.demoUser; },
  async signInDemo(id) { this.db.demoUser = id; this.save(); },
  async signOut() { this.db.demoUser = null; this.save(); },
  async changePassword() { toast("Mode démo : rien à changer"); },
  async pending() { return []; },
  async approve() {},
  async profile(id) { return this.db.profiles.find(p => p.id === id) || null; },
  async athletes() { return this.db.profiles.filter(p => p.role === "athlete").sort((a, b) => a.name.localeCompare(b.name)); },
  async renameAthlete(id, name) { const p = this.db.profiles.find(x => x.id === id); if (p) p.name = name; this.save(); },
  async exercises() { return [...this.db.exercises].sort((a, b) => a.name.localeCompare(b.name)); },
  async saveExercise(ex) { const i = this.db.exercises.findIndex(e => e.id === ex.id); if (i >= 0) this.db.exercises[i] = ex; else this.db.exercises.push(ex); this.save(); },
  async deleteExercise(id) {
    this.db.exercises = this.db.exercises.filter(e => e.id !== id);
    this.db.session_items = this.db.session_items.filter(i => i.exercise_id !== id);
    this.db.set_logs = this.db.set_logs.filter(l => l.exercise_id !== id); this.save();
  },
  async sessions(aid) {
    return this.db.sessions.filter(s => s.athlete_id === aid).sort((a, b) => a.position - b.position)
      .map(s => ({ ...s, items: this.db.session_items.filter(i => i.session_id === s.id).sort((a, b) => a.position - b.position) }));
  },
  async saveSession(s) {
    const { items, ...row } = s;
    const i = this.db.sessions.findIndex(x => x.id === row.id); if (i >= 0) this.db.sessions[i] = row; else this.db.sessions.push(row);
    this.db.session_items = this.db.session_items.filter(it => it.session_id !== row.id).concat(items.map((it, k) => ({ ...it, session_id: row.id, position: k })));
    this.save();
  },
  async deleteSession(id) { this.db.sessions = this.db.sessions.filter(s => s.id !== id); this.db.session_items = this.db.session_items.filter(i => i.session_id !== id); this.save(); },
  async setLogs(aid) { return this.db.set_logs.filter(l => l.athlete_id === aid); },
  async addSetLogs(rows) { this.db.set_logs.push(...rows); this.save(); },
  async dailies(aid, from, to) { return this.db.daily_logs.filter(d => d.athlete_id === aid && d.date >= from && d.date <= to).sort((a, b) => a.date.localeCompare(b.date)); },
  async saveDaily(row) { const i = this.db.daily_logs.findIndex(d => d.athlete_id === row.athlete_id && d.date === row.date); if (i >= 0) this.db.daily_logs[i] = row; else this.db.daily_logs.push(row); this.save(); },
  async checkins(aid) { return this.db.checkins.filter(c => c.athlete_id === aid).sort((a, b) => b.week_start.localeCompare(a.week_start)); },
  async saveCheckin(row) { const i = this.db.checkins.findIndex(c => c.athlete_id === row.athlete_id && c.week_start === row.week_start); if (i >= 0) this.db.checkins[i] = { ...this.db.checkins[i], ...row }; else this.db.checkins.push(row); this.save(); },
};

/* ───────────── Données : Supabase (version réelle) ───────────── */
const ok = ({ data, error }) => { if (error) throw error; return data; };
const Remote = {
  sb: null,
  async init() {
    await new Promise((res, rej) => {
      const s = document.createElement("script");
      s.src = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.js";
      s.onload = res; s.onerror = () => rej(new Error("Connexion impossible. Vérifie ton réseau."));
      document.head.appendChild(s);
    });
    this.sb = window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
    this.sb.auth.onAuthStateChange(ev => { if (ev === "PASSWORD_RECOVERY") { S.recovery = true; render(); } });
  },
  async currentUserId() { const { data } = await this.sb.auth.getSession(); return data.session ? data.session.user.id : null; },
  async signIn(email, password) { ok(await this.sb.auth.signInWithPassword({ email, password })); },
  async signUp(name, email, password) { ok(await this.sb.auth.signUp({ email, password, options: { data: { name }, emailRedirectTo: location.origin + location.pathname } })); },
  async resetPassword(email) { ok(await this.sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname })); },
  async pending() { return ok(await this.sb.from("profiles").select("*").eq("role", "pending").order("created_at")); },
  async approve(id) { ok(await this.sb.from("profiles").update({ role: "athlete" }).eq("id", id)); },
  async signOut() { await this.sb.auth.signOut(); },
  async changePassword(pw) { ok(await this.sb.auth.updateUser({ password: pw })); },
  async profile(id) { return ok(await this.sb.from("profiles").select("*").eq("id", id).maybeSingle()); },
  async athletes() { return ok(await this.sb.from("profiles").select("*").eq("role", "athlete").order("name")); },
  async renameAthlete(id, name) { ok(await this.sb.from("profiles").update({ name }).eq("id", id)); },
  async exercises() { return ok(await this.sb.from("exercises").select("*").order("name")); },
  async saveExercise(ex) { ok(await this.sb.from("exercises").upsert(ex)); },
  async deleteExercise(id) { ok(await this.sb.from("exercises").delete().eq("id", id)); },
  async sessions(aid) {
    const rows = ok(await this.sb.from("sessions").select("*, items:session_items(*)").eq("athlete_id", aid).order("position"));
    rows.forEach(r => r.items.sort((a, b) => a.position - b.position)); return rows;
  },
  async saveSession(s) {
    const { items, ...row } = s;
    ok(await this.sb.from("sessions").upsert(row));
    ok(await this.sb.from("session_items").delete().eq("session_id", row.id));
    if (items.length) ok(await this.sb.from("session_items").insert(items.map((it, k) => ({ ...it, session_id: row.id, position: k }))));
  },
  async deleteSession(id) { ok(await this.sb.from("sessions").delete().eq("id", id)); },
  async setLogs(aid) { return ok(await this.sb.from("set_logs").select("*").eq("athlete_id", aid).order("performed_on").limit(5000)); },
  async addSetLogs(rows) { ok(await this.sb.from("set_logs").insert(rows)); },
  async dailies(aid, from, to) { return ok(await this.sb.from("daily_logs").select("*").eq("athlete_id", aid).gte("date", from).lte("date", to).order("date")); },
  async saveDaily(row) { ok(await this.sb.from("daily_logs").upsert(row, { onConflict: "athlete_id,date" })); },
  async checkins(aid) { return ok(await this.sb.from("checkins").select("*").eq("athlete_id", aid).order("week_start", { ascending: false })); },
  async saveCheckin(row) { ok(await this.sb.from("checkins").upsert(row, { onConflict: "athlete_id,week_start" })); },
};
const api = DEMO ? Demo : Remote;

/* ───────────── État + navigation ───────────── */
const S = { me: null, exMap: {}, editing: null };
async function loadExercises() { const ex = await api.exercises(); S.exMap = Object.fromEntries(ex.map(e => [e.id, e])); return ex; }
const exName = id => (S.exMap[id] && S.exMap[id].name) || "Exercice supprimé";
function go(...parts) { const h = "#/" + parts.map(encodeURIComponent).join("/"); if (location.hash === h) render(); else location.hash = h; }
function swap(...parts) { const h = "#/" + parts.map(encodeURIComponent).join("/"); if (location.hash === h) render(); else location.replace(h); }
function route() { const p = location.hash.replace(/^#\/?/, "").split("/").filter(Boolean).map(decodeURIComponent); return { view: p[0] || "", args: p.slice(1) }; }
window.addEventListener("hashchange", render);

function nav(active) {
  const n = $("#nav");
  const items = S.me.role === "coach"
    ? [["athletes", "👥", "Athlètes"], ["library", "🎬", "Exercices"], ["account", "⚙️", "Compte"]]
    : [["home", "🏠", "Semaine"], ["journal", "📝", "Journal"], ["progress", "📈", "Progrès"], ["bilan", "💬", "Bilan"], ["account", "⚙️", "Compte"]];
  n.innerHTML = `<div class="in">${items.map(([v, i, l]) => `<button data-act="nav" data-v="${v}" class="${v === active ? "on" : ""}"><span class="i">${i}</span>${l}</button>`).join("")}</div>`;
  n.hidden = false; document.body.classList.remove("nonav");
}
function hideNav() { $("#nav").hidden = true; document.body.classList.add("nonav"); }
const demoBanner = () => DEMO ? `<div class="demo-banner">Mode démo · données fictives enregistrées sur ce téléphone</div>` : "";
const back = (label = "‹ Retour", to = "") => `<button class="back" data-act="back" data-to="${esc(to)}">${label}</button>`;

async function render() {
  const app = $("#app");
  try {
    const id = await api.currentUserId();
    S.me = id ? await api.profile(id) : null;
    if (!S.me) { hideNav(); app.innerHTML = viewLogin(); return; }
    if (S.recovery) { hideNav(); app.innerHTML = viewNewPassword(); return; }
    if (S.me.role === "pending") { hideNav(); app.innerHTML = viewPending(); return; }
    if (!Object.keys(S.exMap).length) await loadExercises();
    const { view, args } = route();
    const coach = S.me.role === "coach";
    const V = coach ? COACH_VIEWS : ATHLETE_VIEWS;
    const fn = V[view] || V[coach ? "athletes" : "home"];
    const html = await fn(...args);
    app.innerHTML = html;
    window.scrollTo(0, 0);
    afterRender();
  } catch (e) {
    console.error(e);
    app.innerHTML = `<div class="card"><h3>Oups</h3><p class="muted">${esc(e.message || e)}</p><button class="btn" data-act="reload">Réessayer</button></div>`;
  }
}
let afterHooks = [];
function afterRender() { const h = afterHooks; afterHooks = []; h.forEach(f => f()); }

/* ───────────── Connexion ───────────── */
function viewLogin() {
  const logo = `<img class="logo" src="icons/icon-192.png" alt="">`;
  if (DEMO) return `${logo}<h1 class="center">${esc(CFG.APP_NAME)}</h1><p class="muted center">Mode démo — choisis un rôle pour tester.</p>
    <div class="card"><button class="btn block" data-act="demo-login" data-id="coach">Entrer en tant que coach (${esc(CFG.COACH_NAME)})</button>
    <div style="height:10px"></div><button class="btn ghost block" data-act="demo-login" data-id="a1">Entrer en tant qu'athlète (Lucas)</button></div>
    <p class="muted small center">Tes modifications restent sur ce téléphone. Tu peux tout remettre à zéro depuis « Compte ».</p>`;
  const mode = S.authMode || "login";
  const tabs = `<div class="tabs" style="justify-content:center"><button class="tab ${mode === "login" ? "on" : ""}" data-act="auth-mode" data-m="login">Se connecter</button><button class="tab ${mode === "signup" ? "on" : ""}" data-act="auth-mode" data-m="signup">Créer mon compte</button></div>`;
  if (mode === "signup") return `${logo}<h1 class="center">${esc(CFG.APP_NAME)}</h1>${tabs}
    <form class="card" data-form="signup"><label>Prénom</label><input name="name" autocomplete="given-name" required>
    <label>Email</label><input name="email" type="email" autocomplete="username" required>
    <label>Choisis un mot de passe (8 caractères min.)</label><input name="password" type="password" autocomplete="new-password" minlength="8" required>
    <p class="small muted">En créant ton compte, tu acceptes que ta coach stocke tes données d'entraînement, de nutrition, de poids et de sommeil pour ton suivi. Tu peux demander leur suppression à tout moment.</p>
    <div style="height:8px"></div><button class="btn block">Créer mon compte</button></form>`;
  if (mode === "reset") return `${logo}<h1 class="center">Mot de passe oublié</h1>
    <form class="card" data-form="reset"><label>Ton email</label><input name="email" type="email" autocomplete="username" required>
    <div style="height:12px"></div><button class="btn block">Recevoir un lien</button></form>
    <p class="center"><button class="back" data-act="auth-mode" data-m="login">‹ Retour à la connexion</button></p>`;
  return `${logo}<h1 class="center">${esc(CFG.APP_NAME)}</h1>${tabs}
    <form class="card" data-form="login"><label>Email</label><input name="email" type="email" autocomplete="username" required>
    <label>Mot de passe</label><input name="password" type="password" autocomplete="current-password" required>
    <div style="height:14px"></div><button class="btn block">Se connecter</button></form>
    <p class="center"><button class="back" data-act="auth-mode" data-m="reset">Mot de passe oublié ?</button></p>`;
}

function viewPending() {
  return `<img class="logo" src="icons/icon-192.png" alt=""><h1 class="center">Compte créé ✅</h1>
    <div class="card center"><p>Salut ${esc(S.me.name)} ! Ta coach doit valider ton accès.</p><p class="muted small">Dès que c'est fait, rouvre l'appli : ton programme s'affichera ici.</p>
    <div style="height:10px"></div><button class="btn ghost" data-act="reload">Actualiser</button></div>
    <p class="center"><button class="back" data-act="logout">Se déconnecter</button></p>`;
}
function viewNewPassword() {
  return `<h1>Nouveau mot de passe</h1><form class="card" data-form="newpw"><input name="pw" type="password" autocomplete="new-password" minlength="8" placeholder="8 caractères min." required>
    <div style="height:12px"></div><button class="btn block">Enregistrer</button></form>`;
}

/* ───────────── Blocs partagés ───────────── */
async function weekSummary(aid, ws) {
  const we = addDays(ws, 6), pws = addDays(ws, -7);
  const [cur, prev] = await Promise.all([api.dailies(aid, iso(ws), iso(we)), api.dailies(aid, iso(pws), iso(addDays(ws, -1)))]);
  return { cur: averages(cur), prev: averages(prev), rows: cur };
}
function delta(c, p, dec, goodUp = true) {
  if (c === null || p === null) return "";
  const d = c - p; if (Math.abs(d) < (dec ? 0.05 : 0.5)) return `<div class="d muted">= sem. passée</div>`;
  const cls = (d > 0) === goodUp ? "up" : "down";
  return `<div class="d ${cls}">${d > 0 ? "▲" : "▼"} ${fmt(Math.abs(d), dec)} vs sem. passée</div>`;
}
function statsGrid(sum) {
  const c = sum.cur, p = sum.prev;
  const st = (v, l, dec, unit, goodUp = true, k) => `<div class="stat"><div class="v">${fmt(v, dec)}<span class="small muted"> ${unit}</span></div><div class="l">${l}</div>${k ? delta(c[k], p[k], dec, goodUp) : ""}</div>`;
  return `<div class="grid">
    ${st(c.steps, "Pas / jour", 0, "", true, "steps")}
    ${st(c.calories, "Calories / jour", 0, "kcal", true, "calories")}
    ${st(c.weight, "Poids moyen", 1, "kg", false, "weight")}
    ${st(c.sleep_h, "Sommeil / nuit", 1, "h", true, "sleep_h")}
  </div>
  <div class="grid three" style="margin-top:10px">
    ${st(c.protein, "Protéines", 0, "g")}${st(c.carbs, "Glucides", 0, "g")}${st(c.fat, "Lipides", 0, "g")}
  </div>
  <div class="grid" style="margin-top:10px">${st(c.water_l, "Eau / jour", 1, "L")}<div class="stat"><div class="v">${c.days}<span class="small muted">/7</span></div><div class="l">jours remplis</div></div></div>`;
}
function sparkline(points, unit = "") {
  if (points.length < 2) return `<p class="muted small">Pas encore assez de données pour la courbe.</p>`;
  const W = 320, H = 70, P = 6;
  const ys = points.map(p => p.y), min = Math.min(...ys), max = Math.max(...ys), span = max - min || 1;
  const xy = points.map((p, i) => [P + (i * (W - 2 * P)) / (points.length - 1), H - P - ((p.y - min) / span) * (H - 2 * P)]);
  const d = xy.map((q, i) => (i ? "L" : "M") + q[0].toFixed(1) + " " + q[1].toFixed(1)).join(" ");
  const last = xy[xy.length - 1];
  return `<svg class="spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><path d="${d}" fill="none" stroke="var(--accent)" stroke-width="2.5" vector-effect="non-scaling-stroke" stroke-linejoin="round"/><circle cx="${last[0]}" cy="${last[1]}" r="4" fill="var(--accent)"/></svg>
  <div class="row between small muted"><span>${fmtShort(points[0].x)} · ${fmtW(points[0].y)} ${unit}</span><span>${fmtShort(points[points.length - 1].x)} · ${fmtW(points[points.length - 1].y)} ${unit}</span></div>`;
}
function dailyTable(rows, ws) {
  const by = Object.fromEntries(rows.map(r => [r.date, r]));
  const days = [...Array(7)].map((_, i) => iso(addDays(ws, i)));
  const avg = averages(rows);
  const cell = (r, k, dec) => r && r[k] !== null && r[k] !== undefined && r[k] !== "" ? fmt(r[k], dec) : `<span class="muted">·</span>`;
  return `<div class="scroll"><table><tr><th>Jour</th>${DAILY.map(([, l]) => `<th>${l.split(" ")[0]}</th>`).join("")}</tr>
    ${days.map(d => `<tr><td>${fmtDay(d)}</td>${DAILY.map(([k, , dec]) => `<td>${cell(by[d], k, dec)}</td>`).join("")}</tr>`).join("")}
    <tr><td><b>Moyenne</b></td>${DAILY.map(([k, , dec]) => `<td><b>${fmt(avg[k], dec)}</b></td>`).join("")}</tr></table></div>`;
}
function weekNav(ws, act, extra = "") {
  const label = `Semaine du ${fmtShort(iso(ws))}`;
  const isCur = iso(ws) === iso(weekStart());
  return `<div class="row between" style="margin:8px 0"><button class="iconbtn" data-act="${act}" data-ws="${iso(addDays(ws, -7))}" ${extra}>‹</button>
    <b>${label}${isCur ? " · en cours" : ""}</b><button class="iconbtn" data-act="${act}" data-ws="${iso(addDays(ws, 7))}" ${extra} ${isCur ? "disabled" : ""}>›</button></div>`;
}
function sessionHistory(logs, sessions) {
  const sname = Object.fromEntries(sessions.map(s => [s.id, s.name]));
  const groups = {};
  for (const l of logs) { const k = l.performed_on + "|" + (l.session_id || ""); (groups[k] = groups[k] || []).push(l); }
  const keys = Object.keys(groups).sort().reverse().slice(0, 20);
  if (!keys.length) return `<div class="empty">Aucune séance enregistrée.</div>`;
  return keys.map(k => {
    const [d, sid] = k.split("|"); const ls = groups[k];
    const byEx = {}; ls.forEach(l => (byEx[l.exercise_id] = byEx[l.exercise_id] || []).push(l));
    return `<div class="card"><div class="row between"><h3>${esc(sname[sid] || "Séance")}</h3><span class="pill">${fmtDay(d)}</span></div>
      ${Object.entries(byEx).map(([e, sets]) => `<p class="small"><b>${esc(exName(e))}</b> <span class="muted">${setsTxt(sets.sort((a, b) => a.set_index - b.set_index))}</span></p>`).join("")}</div>`;
  }).join("");
}

/* ───────────── Vues ATHLÈTE ───────────── */
const ATHLETE_VIEWS = {
  async home() {
    nav("home");
    const me = S.me, ws = weekStart();
    const [sessions, logs, sum] = await Promise.all([api.sessions(me.id), api.setLogs(me.id), weekSummary(me.id, ws)]);
    const doneIds = new Set(logs.filter(l => l.performed_on >= iso(ws)).map(l => l.session_id));
    const todayRow = sum.rows.find(r => r.date === today());
    const next = sessions.find(s => !doneIds.has(s.id));
    return `${demoBanner()}<p class="muted">Semaine du ${fmtShort(iso(ws))}</p><h1>Salut ${esc(me.name)} 👋</h1>
      ${next ? `<div class="card hero tap" data-act="open-workout" data-id="${esc(next.id)}"><div class="kicker">Ta prochaine séance</div>
        <h2 style="margin:6px 0">${esc(next.name)}</h2><p class="muted small">${next.items.length} exercices · ~${Math.round(next.items.reduce((a, i) => a + i.sets * (i.rest_sec + 45), 0) / 60)} min</p>
        <div style="height:10px"></div><span class="btn">C'est parti →</span></div>`
        : sessions.length ? `<div class="card hero"><div class="kicker">Bravo</div><h2 style="margin:6px 0">Toutes tes séances de la semaine sont faites ✅</h2></div>` : ""}
      <h2>Tes séances <span class="pill">${sessions.filter(s => doneIds.has(s.id)).length}/${sessions.length} faites</span></h2>
      <div class="card list">${sessions.length ? sessions.map(s => `<div class="item tap" data-act="open-workout" data-id="${esc(s.id)}" style="cursor:pointer">
        <div class="check ${doneIds.has(s.id) ? "on" : ""}">${doneIds.has(s.id) ? "✓" : ""}</div>
        <div class="grow"><b>${esc(s.name)}</b><div class="small muted">${s.items.map(i => esc(exName(i.exercise_id))).slice(0, 3).join(", ")}${s.items.length > 3 ? "…" : ""}</div></div><span class="muted">›</span></div>`).join("")
        : `<div class="empty">Ta coach prépare ton programme 🙂</div>`}</div>
      <h2>Ta semaine en moyenne</h2>${statsGrid(sum)}
      <div style="height:12px"></div>
      <button class="btn block ${todayRow ? "ghost" : ""}" data-act="nav" data-v="journal">${todayRow ? "Modifier mon journal du jour" : "Remplir mon journal du jour"}</button>`;
  },

  async workout(sid) {
    hideNav();
    const me = S.me;
    const [sessions, logs] = await Promise.all([api.sessions(me.id), api.setLogs(me.id)]);
    const s = sessions.find(x => x.id === sid);
    if (!s) return `${back()}<div class="empty">Séance introuvable.</div>`;
    const dkey = `draft-${me.id}-${sid}`;
    const draft = store.get(dkey) || {};
    const blocks = s.items.map((it, idx) => {
      const last = lastSets(logs, it.exercise_id), best = bestSet(logs, it.exercise_id), sug = suggestion(it, last);
      const ex = S.exMap[it.exercise_id] || {};
      const rows = [...Array(it.sets)].map((_, k) => {
        const d = (draft[it.id] || [])[k] || {};
        const w = d.w ?? (sug.w ?? ""), r = d.r ?? "";
        return `<div class="set ${d.done ? "done" : ""}" data-item="${esc(it.id)}" data-k="${k}" data-rest="${it.rest_sec}">
          <span class="n">Série ${k + 1}</span>
          <input inputmode="decimal" placeholder="kg" value="${esc(w)}" data-f="w" aria-label="Charge série ${k + 1}">
          <input inputmode="numeric" placeholder="${it.rep_min}–${it.rep_max}" value="${esc(r)}" data-f="r" aria-label="Reps série ${k + 1}">
          <button class="done-btn" data-act="toggle-set" aria-label="Valider la série">✓</button></div>`;
      }).join("");
      return `<div class="card"><div class="kicker">Exo ${idx + 1} sur ${s.items.length}</div>
        <h2 style="margin:4px 0 2px">${esc(ex.name || exName(it.exercise_id))}</h2>
        <p><span class="pill acc">${it.sets} × ${it.rep_min}–${it.rep_max} reps</span> <span class="pill">repos ${restTxt(it.rest_sec)}</span></p>
        ${it.note ? `<p class="small">📝 ${esc(it.note)}</p>` : ""}${ex.notes ? `<p class="small muted">${esc(ex.notes)}</p>` : ""}
        <details><summary>▶ Voir la vidéo</summary>${videoHtml(ex.video_url)}</details>
        <div class="row wrap small" style="margin:10px 0 2px;gap:6px">
          ${last ? `<span class="pill">Dernière fois : ${setsTxt(last.sets)}</span>` : ""}
          ${best ? `<span class="pill ok">Record : ${fmtW(best.weight)} kg × ${best.reps}</span>` : ""}
        </div>
        <p class="small muted">💡 ${sug.w !== null ? `Charge conseillée <b style="color:var(--text)">${fmtW(sug.w)} kg</b> — ` : ""}${esc(sug.why)}</p>
        <div class="set small muted" style="margin-bottom:-4px"><span></span><span class="center">Charge (kg)</span><span class="center">Reps</span><span></span></div>
        ${rows}</div>`;
    }).join("");
    afterHooks.push(() => {
      $$(".set input").forEach(inp => inp.addEventListener("input", () => saveDraft(dkey)));
    });
    return `${back("‹ Quitter")}<h1>${esc(s.name)}</h1><p class="muted small">Note tes charges et reps, valide chaque série ✓ — le repos démarre tout seul.</p>
      ${blocks}<button class="btn block" data-act="finish-workout" data-id="${esc(sid)}">Terminer la séance</button>
      <p class="muted small center" style="margin-top:10px">Seules les séries validées ✓ sont enregistrées.</p>`;
  },

  async journal(date) {
    nav("journal");
    const me = S.me, d = date || today();
    const ws = weekStart(parseDay(d));
    const rows = await api.dailies(me.id, iso(ws), iso(addDays(ws, 6)));
    const r = rows.find(x => x.date === d) || {};
    const field = (k, l, dec, unit) => `<div><label>${l}${unit ? ` (${unit})` : ""}</label><input name="${k}" inputmode="${dec ? "decimal" : "numeric"}" value="${esc(r[k] ?? "")}"></div>`;
    return `${demoBanner()}<h1>Journal</h1>
      <div class="row between" style="margin:8px 0"><button class="iconbtn" data-act="journal-day" data-d="${iso(addDays(parseDay(d), -1))}">‹</button>
      <b>${d === today() ? "Aujourd'hui" : fmtDay(d)}</b><button class="iconbtn" data-act="journal-day" data-d="${iso(addDays(parseDay(d), 1))}" ${d >= today() ? "disabled" : ""}>›</button></div>
      <form class="card" data-form="daily" data-date="${d}"><div class="grid">${DAILY.map(([k, l, dec, u]) => field(k, l, dec, u)).join("")}</div>
      <p class="small muted">Recopie tes pas depuis Santé / Google Fit et tes macros depuis ton appli de tracking.</p>
      <div style="height:6px"></div><button class="btn block">Enregistrer</button></form>
      <h2>Cette semaine</h2><div class="card">${dailyTable(rows, ws)}</div>`;
  },

  async progress() {
    nav("progress");
    const me = S.me;
    const logs = await api.setLogs(me.id);
    const from = iso(addDays(new Date(), -90));
    const dailies = await api.dailies(me.id, from, today());
    const exIds = [...new Set(logs.map(l => l.exercise_id))].sort((a, b) => exName(a).localeCompare(exName(b)));
    const wPts = dailies.filter(d => d.weight).map(d => ({ x: d.date, y: +d.weight }));
    return `${demoBanner()}<h1>Progrès</h1>
      <div class="card"><h3>Poids à jeun (90 jours)</h3>${sparkline(wPts, "kg")}</div>
      <h2>Tes records</h2><div class="card list">${exIds.length ? exIds.map(e => {
        const b = bestSet(logs, e), l = lastSets(logs, e);
        return `<div class="item" data-act="open-exercise" data-id="${esc(e)}" style="cursor:pointer"><div class="grow"><b>${esc(exName(e))}</b>
          <div class="small muted">Dernière fois : ${setsTxt(l.sets)}</div></div><span class="pill ok">${fmtW(b.weight)} kg × ${b.reps}</span><span class="muted">›</span></div>`;
      }).join("") : `<div class="empty">Fais ta première séance pour voir tes records.</div>`}</div>`;
  },

  async exercise(eid) { hideNav(); return exerciseDetail(S.me.id, eid); },

  async bilan() {
    nav("bilan");
    const me = S.me, ws = weekStart();
    const [sum, list] = await Promise.all([weekSummary(me.id, ws), api.checkins(me.id)]);
    const cur = list.find(c => c.week_start === iso(ws)) || {};
    return `${demoBanner()}<h1>Bilan de la semaine</h1><p class="muted">À remplir le dimanche. Tes moyennes sont calculées automatiquement depuis ton journal.</p>
      <div class="card"><div class="grid three">
        <div class="stat"><div class="v">${fmt(sum.cur.weight, 1)}</div><div class="l">Poids moy. (kg)</div></div>
        <div class="stat"><div class="v">${fmt(sum.cur.steps)}</div><div class="l">Pas / jour</div></div>
        <div class="stat"><div class="v">${fmt(sum.cur.calories)}</div><div class="l">kcal / jour</div></div></div>
        <p class="small muted" style="margin-top:10px">Macros moy. : P ${fmt(sum.cur.protein)} g · G ${fmt(sum.cur.carbs)} g · L ${fmt(sum.cur.fat)} g</p></div>
      <form class="card" data-form="checkin" data-ws="${iso(ws)}"><label>Comment s'est passée ta semaine ? (énergie, faim, séances, douleurs…)</label>
        <textarea name="remarks">${esc(cur.remarks || "")}</textarea><div style="height:10px"></div><button class="btn block">Envoyer mon bilan</button></form>
      ${cur.coach_reply ? `<div class="card hero"><div class="kicker">Réponse de ta coach</div><p>${esc(cur.coach_reply)}</p></div>` : ""}
      <h2>Bilans précédents</h2>${list.filter(c => c.week_start !== iso(ws)).map(c => `<div class="card"><div class="pill">Semaine du ${fmtShort(c.week_start)}</div>
        <p>${esc(c.remarks || "—")}</p>${c.coach_reply ? `<p class="small" style="color:var(--accent)">↳ ${esc(c.coach_reply)}</p>` : ""}</div>`).join("") || `<div class="empty">Aucun bilan pour l'instant.</div>`}`;
  },

  async account() { nav("account"); return accountView(); },
};

async function exerciseDetail(aid, eid) {
  const logs = (await api.setLogs(aid)).filter(l => l.exercise_id === eid);
  const byDate = {}; logs.forEach(l => (byDate[l.performed_on] = byDate[l.performed_on] || []).push(l));
  const dates = Object.keys(byDate).sort();
  const pts = dates.map(d => ({ x: d, y: Math.max(...byDate[d].map(l => +l.weight || 0)) }));
  const b = bestSet(logs, eid), ex = S.exMap[eid] || {};
  return `${back()}<h1>${esc(ex.name || exName(eid))}</h1>${b ? `<p><span class="pill ok">Record : ${fmtW(b.weight)} kg × ${b.reps}</span></p>` : ""}
    <div class="card"><h3>Charge max par séance</h3>${sparkline(pts, "kg")}</div>
    <details class="card"><summary>▶ Vidéo de l'exercice</summary>${videoHtml(ex.video_url)}</details>
    <h2>Historique</h2><div class="card list">${dates.reverse().map(d => `<div class="item"><div class="grow"><b>${fmtDay(d)}</b></div><span class="small">${setsTxt(byDate[d].sort((a, c) => a.set_index - c.set_index))}</span></div>`).join("") || `<div class="empty">Rien pour l'instant.</div>`}</div>`;
}

function accountView() {
  const me = S.me;
  return `${demoBanner()}<h1>Compte</h1>
    <div class="card"><b>${esc(me.name)}</b><p class="muted small">${me.role === "coach" ? "Coach" : "Athlète"}</p></div>
    <div class="card"><h3>Installer l'appli sur l'écran d'accueil</h3>
      <p class="small"><b>iPhone (Safari)</b> : bouton Partager ⬆️ → « Sur l'écran d'accueil ».</p>
      <p class="small"><b>Android (Chrome)</b> : menu ⋮ → « Installer l'application ».</p></div>
    ${DEMO ? "" : `<form class="card" data-form="password"><h3>Changer mon mot de passe</h3><input name="pw" type="password" autocomplete="new-password" minlength="8" placeholder="Nouveau mot de passe (8 caractères min.)" required><div style="height:10px"></div><button class="btn ghost block">Mettre à jour</button></form>`}
    <button class="btn ghost block" data-act="logout">Se déconnecter</button>
    ${DEMO ? `<div style="height:10px"></div><button class="btn danger block" data-act="demo-reset">Remettre la démo à zéro</button>` : ""}
    <p class="muted small center" style="margin-top:20px">${esc(CFG.APP_NAME)}</p>`;
}

/* ───────────── Vues COACH ───────────── */
const COACH_VIEWS = {
  async athletes() {
    nav("athletes");
    const ws = weekStart();
    const list = await api.athletes();
    const cards = await Promise.all(list.map(async a => {
      const [sessions, logs, sum, ck] = await Promise.all([api.sessions(a.id), api.setLogs(a.id), weekSummary(a.id, ws), api.checkins(a.id)]);
      const done = new Set(logs.filter(l => l.performed_on >= iso(ws)).map(l => l.session_id)).size;
      const pending = ck.find(c => c.remarks && !c.coach_reply);
      return `<div class="card tap" data-act="open-athlete" data-id="${esc(a.id)}"><div class="row between"><h3>${esc(a.name)}</h3>
        <div class="row" style="gap:6px">${pending ? `<span class="pill acc">Bilan à lire</span>` : ""}<span class="pill ${done >= sessions.length && sessions.length ? "ok" : ""}">${done}/${sessions.length} séances</span></div></div>
        <div class="grid three" style="margin-top:10px">
          <div class="stat"><div class="v">${fmt(sum.cur.steps)}</div><div class="l">pas / jour</div></div>
          <div class="stat"><div class="v">${fmt(sum.cur.calories)}</div><div class="l">kcal / jour</div></div>
          <div class="stat"><div class="v">${fmt(sum.cur.weight, 1)}</div><div class="l">kg moy.</div></div></div></div>`;
    }));
    const pend = await api.pending();
    const pendHtml = pend.length ? `<h2>En attente de validation</h2>${pend.map(p => `<div class="card row between"><div><b>${esc(p.name)}</b><div class="small muted">vient de créer son compte</div></div><button class="btn sm" data-act="approve" data-id="${esc(p.id)}">Accepter</button></div>`).join("")}<h2>Actifs</h2>` : "";
    return `${demoBanner()}<p class="muted">Semaine du ${fmtShort(iso(ws))}</p><h1>Tes athlètes</h1>${pendHtml}
      ${cards.join("") || `<div class="empty">Aucun athlète pour l'instant.${DEMO ? "" : "<br>Envoie le lien de l'appli à tes athlètes : ils créent leur compte, puis tu les acceptes ici."}</div>`}`;
  },

  async athlete(aid, tab = "apercu", wsArg) {
    hideNav();
    const a = await api.profile(aid);
    if (!a) return `${back()}<div class="empty">Athlète introuvable.</div>`;
    const ws = wsArg ? weekStart(parseDay(wsArg)) : weekStart();
    const tabs = [["apercu", "Aperçu"], ["programme", "Programme"], ["seances", "Séances faites"], ["journal", "Journal"], ["bilans", "Bilans"]];
    const head = `${back("‹ Athlètes", "athletes")}<div class="row between"><h1>${esc(a.name)}</h1><button class="iconbtn" data-act="rename" data-id="${esc(aid)}" data-name="${esc(a.name)}" aria-label="Renommer">✎</button></div>
      <div class="tabs">${tabs.map(([k, l]) => `<button class="tab ${k === tab ? "on" : ""}" data-act="athlete-tab" data-id="${esc(aid)}" data-tab="${k}">${l}</button>`).join("")}</div>`;
    if (tab === "programme") {
      const sessions = await api.sessions(aid);
      return head + sessions.map(s => `<div class="card"><div class="row between"><h3>${esc(s.name)}</h3>
          <button class="btn sm" data-act="edit-session" data-a="${esc(aid)}" data-id="${esc(s.id)}">Modifier</button></div>
          ${s.items.map(i => `<p class="small"><b>${esc(exName(i.exercise_id))}</b> <span class="muted">${i.sets} × ${i.rep_min}–${i.rep_max} · repos ${restTxt(i.rest_sec)}${i.target_weight ? ` · ${fmtW(i.target_weight)} kg imposé` : ""}</span></p>`).join("")}</div>`).join("")
        + `<button class="btn block" data-act="edit-session" data-a="${esc(aid)}" data-id="new">+ Nouvelle séance</button>
        <p class="small muted center" style="margin-top:10px">Change les fourchettes de reps ici : elles s'appliquent dès la prochaine séance.</p>`;
    }
    if (tab === "seances") {
      const [logs, sessions] = await Promise.all([api.setLogs(aid), api.sessions(aid)]);
      const exIds = [...new Set(logs.map(l => l.exercise_id))].sort((x, y) => exName(x).localeCompare(exName(y)));
      return head + `<details class="card"><summary>▶ Records par exercice</summary><div class="list">${exIds.map(e => { const b = bestSet(logs, e); return `<div class="item" data-act="coach-exercise" data-a="${esc(aid)}" data-id="${esc(e)}" style="cursor:pointer"><div class="grow">${esc(exName(e))}</div><span class="pill ok">${fmtW(b.weight)} × ${b.reps}</span><span class="muted">›</span></div>`; }).join("") || "<p class='muted small'>Rien encore.</p>"}</div></details>`
        + sessionHistory(logs, sessions);
    }
    if (tab === "journal") {
      const rows = await api.dailies(aid, iso(ws), iso(addDays(ws, 6)));
      return head + weekNav(ws, "athlete-week", `data-id="${esc(aid)}"`) + `<div class="card">${dailyTable(rows, ws)}</div>`;
    }
    if (tab === "bilans") {
      const list = await api.checkins(aid);
      return head + (list.map(c => `<form class="card" data-form="reply" data-a="${esc(aid)}" data-ws="${esc(c.week_start)}"><div class="pill">Semaine du ${fmtShort(c.week_start)}</div>
        <p>${esc(c.remarks || "—")}</p><label>Ta réponse</label><textarea name="reply">${esc(c.coach_reply || "")}</textarea>
        <div style="height:8px"></div><button class="btn sm">${c.coach_reply ? "Mettre à jour" : "Répondre"}</button></form>`).join("") || `<div class="empty">Pas encore de bilan.</div>`);
    }
    // Aperçu
    const [sum, sessions, logs, wts] = await Promise.all([weekSummary(aid, ws), api.sessions(aid), api.setLogs(aid), api.dailies(aid, iso(addDays(new Date(), -90)), today())]);
    const doneIds = new Set(logs.filter(l => l.performed_on >= iso(ws) && l.performed_on <= iso(addDays(ws, 6))).map(l => l.session_id));
    return head + weekNav(ws, "athlete-week", `data-id="${esc(aid)}" data-tab="apercu"`)
      + `<div class="card list">${sessions.map(s => `<div class="item"><div class="check ${doneIds.has(s.id) ? "on" : ""}">${doneIds.has(s.id) ? "✓" : ""}</div><div class="grow">${esc(s.name)}</div></div>`).join("") || `<p class="muted small">Pas de programme.</p>`}</div>
      <h2>Moyennes de la semaine</h2>${statsGrid(sum)}
      <div class="card" style="margin-top:12px"><h3>Poids à jeun (90 jours)</h3>${sparkline(wts.filter(d => d.weight).map(d => ({ x: d.date, y: +d.weight })), "kg")}</div>`;
  },

  async coachex(aid, eid) { hideNav(); return exerciseDetail(aid, eid); },

  async session(aid, sid) {
    hideNav();
    const ex = await loadExercises();
    if (!S.editing || S.editing.id !== sid && !(sid === "new" && S.editing.isNew)) {
      if (sid === "new") S.editing = { id: uid(), isNew: true, athlete_id: aid, name: "", position: (await api.sessions(aid)).length, items: [] };
      else { const s = (await api.sessions(aid)).find(x => x.id === sid); if (!s) return `${back()}<div class="empty">Séance introuvable.</div>`; S.editing = JSON.parse(JSON.stringify(s)); }
    }
    return editorHtml(ex);
  },

  async library() {
    nav("library");
    const ex = await loadExercises();
    return `${demoBanner()}<div class="row between"><h1>Exercices</h1><button class="btn sm" data-act="edit-ex" data-id="new">+ Ajouter</button></div>
      <p class="muted small">Ta bibliothèque : une vidéo par exercice, réutilisée dans tous les programmes.</p>
      <div class="card list">${ex.map(e => `<div class="item" data-act="edit-ex" data-id="${esc(e.id)}" style="cursor:pointer"><div class="grow"><b>${esc(e.name)}</b>
        <div class="small muted">${ytId(e.video_url) || e.video_url ? "🎬 vidéo ajoutée" : "Pas de vidéo"}</div></div><span class="muted">›</span></div>`).join("") || `<div class="empty">Ajoute ton premier exercice.</div>`}</div>`;
  },

  async exedit(id) {
    hideNav();
    const e = id === "new" ? { id: uid(), name: "", video_url: "", notes: "" } : (S.exMap[id] || null);
    if (!e) return `${back()}<div class="empty">Exercice introuvable.</div>`;
    return `${back()}<h1>${id === "new" ? "Nouvel exercice" : "Modifier l'exercice"}</h1>
      <form class="card" data-form="exercise" data-id="${esc(e.id)}"><label>Nom</label><input name="name" value="${esc(e.name)}" required>
      <label>Lien de la vidéo (YouTube, idéalement « non répertoriée »)</label><input name="video_url" type="url" inputmode="url" placeholder="https://youtu.be/…" value="${esc(e.video_url)}">
      <label>Consignes techniques (affichées à l'athlète)</label><textarea name="notes">${esc(e.notes)}</textarea>
      <div style="height:12px"></div><button class="btn block">Enregistrer</button></form>
      ${e.video_url ? `<div class="card">${videoHtml(e.video_url)}</div>` : ""}
      ${id !== "new" ? `<button class="btn danger block" data-act="delete-ex" data-id="${esc(e.id)}">Supprimer l'exercice</button>` : ""}`;
  },

  async account() { nav("account"); return accountView(); },
};

function editorHtml(exList) {
  const s = S.editing;
  const opts = sel => exList.map(e => `<option value="${esc(e.id)}" ${e.id === sel ? "selected" : ""}>${esc(e.name)}</option>`).join("");
  return `${back("‹ Annuler", "athlete/" + s.athlete_id + "/programme")}<h1>${s.isNew ? "Nouvelle séance" : "Modifier la séance"}</h1>
    <div class="card"><label>Nom de la séance</label><input id="ed-name" value="${esc(s.name)}" placeholder="ex. Haut du corps"></div>
    ${s.items.map((it, i) => `<div class="editor-item" data-i="${i}">
      <div class="row"><b class="grow">${i + 1}.</b>
        <button class="iconbtn" data-act="ed-move" data-i="${i}" data-dir="-1" ${i === 0 ? "disabled" : ""}>↑</button>
        <button class="iconbtn" data-act="ed-move" data-i="${i}" data-dir="1" ${i === s.items.length - 1 ? "disabled" : ""}>↓</button>
        <button class="iconbtn" data-act="ed-del" data-i="${i}">✕</button></div>
      <select data-f="exercise_id" style="margin-top:8px">${opts(it.exercise_id)}</select>
      <div class="mini">
        <div><label>Séries</label><input data-f="sets" inputmode="numeric" value="${esc(it.sets)}"></div>
        <div><label>Reps min</label><input data-f="rep_min" inputmode="numeric" value="${esc(it.rep_min)}"></div>
        <div><label>Reps max</label><input data-f="rep_max" inputmode="numeric" value="${esc(it.rep_max)}"></div>
        <div><label>Repos (s)</label><input data-f="rest_sec" inputmode="numeric" value="${esc(it.rest_sec)}"></div>
      </div>
      <div class="grid"><div><label>Charge imposée (kg, optionnel)</label><input data-f="target_weight" inputmode="decimal" value="${esc(it.target_weight ?? "")}"></div>
      <div><label>Note pour l'athlète</label><input data-f="note" value="${esc(it.note || "")}"></div></div></div>`).join("")}
    ${exList.length ? `<button class="btn ghost block" data-act="ed-add">+ Ajouter un exercice</button>` : `<p class="muted small">Crée d'abord tes exercices dans l'onglet Exercices.</p>`}
    <div style="height:12px"></div><button class="btn block" data-act="ed-save">Enregistrer la séance</button>
    ${s.isNew ? "" : `<div style="height:10px"></div><button class="btn danger block" data-act="ed-remove">Supprimer cette séance</button>`}`;
}
function syncEditor() {
  const s = S.editing; if (!s) return;
  const n = $("#ed-name"); if (n) s.name = n.value;
  $$(".editor-item").forEach(el => {
    const it = s.items[+el.dataset.i]; if (!it) return;
    $$("[data-f]", el).forEach(inp => {
      const f = inp.dataset.f;
      it[f] = ["sets", "rep_min", "rep_max", "rest_sec"].includes(f) ? (parseInt(inp.value, 10) || 0) : f === "target_weight" ? num(inp.value) : inp.value;
    });
  });
}
async function rerenderEditor() { const ex = await api.exercises(); $("#app").innerHTML = editorHtml(ex); }

/* ───────────── Séance en cours : brouillon + minuteur ───────────── */
function saveDraft(key) {
  const d = {};
  $$(".set[data-item]").forEach(el => {
    const it = el.dataset.item, k = +el.dataset.k;
    (d[it] = d[it] || [])[k] = { w: $('[data-f="w"]', el).value, r: $('[data-f="r"]', el).value, done: el.classList.contains("done") };
  });
  store.set(key, d);
}
let restInt = null;
function startRest(sec) {
  clearInterval(restInt);
  const el = $("#rest"), sp = $("span", el), end = Date.now() + sec * 1000;
  el.hidden = false; el.classList.remove("done");
  const tick = () => {
    const r = Math.max(0, Math.round((end - Date.now()) / 1000));
    if (r > 0) sp.textContent = `⏱ Repos ${Math.floor(r / 60)}:${pad(r % 60)} · passer`;
    else { clearInterval(restInt); el.classList.add("done"); sp.textContent = "Repos terminé 💪"; try { navigator.vibrate && navigator.vibrate([200, 100, 200]); } catch (e) {} setTimeout(() => (el.hidden = true), 4000); }
  };
  tick(); restInt = setInterval(tick, 500);
}
$("#rest").addEventListener("click", () => { clearInterval(restInt); $("#rest").hidden = true; });

/* ───────────── Actions (clics) ───────────── */
const ACTS = {
  nav: d => go(d.v),
  back: d => { S.editing = null; if (d.to) go(...d.to.split("/")); else if (history.length > 1) history.back(); else go(""); },
  reload: () => location.reload(),
  "demo-login": async d => { await Demo.signInDemo(d.id); go(d.id === "coach" ? "athletes" : "home"); },
  "demo-reset": async () => { if (await askOk("Remettre toutes les données de démo à zéro ?")) { Demo.reset(); S.exMap = {}; toast("Démo réinitialisée"); go(""); } },
  logout: async () => { await api.signOut(); S.me = null; S.exMap = {}; go(""); },
  "open-workout": d => go("workout", d.id),
  "open-exercise": d => go("exercise", d.id),
  "journal-day": d => swap("journal", d.d),
  "toggle-set": (d, t) => {
    const row = t.closest(".set");
    const r = $('[data-f="r"]', row), w = $('[data-f="w"]', row);
    if (!row.classList.contains("done")) {
      if (!r.value) { r.value = r.placeholder.split("–").pop(); }
      if (num(w.value) === null && w.value !== "") { toast("Charge invalide"); return; }
      row.classList.add("done"); startRest(+row.dataset.rest || 90);
    } else row.classList.remove("done");
    saveDraft(`draft-${S.me.id}-${route().args[0]}`);
  },
  "finish-workout": async d => {
    const rows = $$(".set.done[data-item]");
    if (!rows.length) { toast("Valide au moins une série ✓"); return; }
    const s = (await api.sessions(S.me.id)).find(x => x.id === d.id);
    const items = Object.fromEntries(s.items.map(i => [i.id, i]));
    const date = today();
    const logs = rows.map(el => ({
      id: uid(), athlete_id: S.me.id, session_id: d.id, exercise_id: items[el.dataset.item].exercise_id, performed_on: date,
      set_index: +el.dataset.k, weight: num($('[data-f="w"]', el).value) ?? 0, reps: parseInt($('[data-f="r"]', el).value, 10) || 0,
    }));
    await api.addSetLogs(logs);
    store.del(`draft-${S.me.id}-${d.id}`);
    clearInterval(restInt); $("#rest").hidden = true;
    toast(`Séance enregistrée 🔥 ${logs.length} séries`);
    go("home");
  },
  "open-athlete": d => go("athlete", d.id),
  "auth-mode": d => { S.authMode = d.m; render(); },
  approve: async d => { await api.approve(d.id); toast("Athlète accepté ✓"); render(); },
  "athlete-tab": d => swap("athlete", d.id, d.tab),
  "athlete-week": (d) => swap("athlete", d.id, d.tab || route().args[1] || "apercu", d.ws),
  "coach-exercise": d => go("coachex", d.a, d.id),
  rename: async d => { const n = await askText("Nom de l'athlète", d.name); if (n && n.trim()) { await api.renameAthlete(d.id, n.trim()); render(); } },
  "edit-session": d => { S.editing = null; go("session", d.a, d.id); },
  "ed-add": async () => { syncEditor(); const ex = await api.exercises(); S.editing.items.push({ id: uid(), exercise_id: ex[0].id, sets: 3, rep_min: 8, rep_max: 10, rest_sec: 120, target_weight: null, note: "" }); await rerenderEditor(); window.scrollTo(0, document.body.scrollHeight); },
  "ed-del": async d => { syncEditor(); S.editing.items.splice(+d.i, 1); await rerenderEditor(); },
  "ed-move": async d => { syncEditor(); const i = +d.i, j = i + +d.dir, a = S.editing.items; [a[i], a[j]] = [a[j], a[i]]; await rerenderEditor(); },
  "ed-save": async () => {
    syncEditor(); const s = S.editing;
    if (!s.name.trim()) { toast("Donne un nom à la séance"); return; }
    if (s.items.some(i => i.rep_min > i.rep_max || i.sets < 1)) { toast("Vérifie séries et fourchettes de reps"); return; }
    const { isNew, ...clean } = s;
    clean.items = s.items.map(({ session_id, ...it }) => it);
    await api.saveSession(clean); const aid = s.athlete_id; S.editing = null; toast("Séance enregistrée");
    go("athlete", aid, "programme");
  },
  "ed-remove": async () => { if (!(await askOk("Supprimer cette séance ? L'historique des séries reste."))) return; const aid = S.editing.athlete_id; await api.deleteSession(S.editing.id); S.editing = null; go("athlete", aid, "programme"); },
  "edit-ex": d => go("exedit", d.id),
  "delete-ex": async d => { if (!(await askOk("Supprimer cet exercice ? Il disparaît aussi des programmes ET de l'historique des athlètes."))) return; await api.deleteExercise(d.id); await loadExercises(); toast("Exercice supprimé"); go("library"); },
};
document.addEventListener("click", e => {
  const t = e.target.closest("[data-act]"); if (!t || t.disabled) return;
  const fn = ACTS[t.dataset.act]; if (!fn) return;
  e.preventDefault();
  Promise.resolve(fn(t.dataset, t, e)).catch(err => { console.error(err); toast(err.message || "Erreur"); });
});

/* ───────────── Formulaires ───────────── */
const FORMS = {
  async login(fd) { await api.signIn(fd.get("email").trim(), fd.get("password")); S.exMap = {}; go(""); },
  async daily(fd, f) {
    const row = { athlete_id: S.me.id, date: f.dataset.date };
    DAILY.forEach(([k, , dec]) => { const v = num(fd.get(k)); row[k] = v === null ? null : (dec ? v : Math.round(v)); });
    await api.saveDaily(row); toast("Journal enregistré ✓"); render();
  },
  async checkin(fd, f) { await api.saveCheckin({ athlete_id: S.me.id, week_start: f.dataset.ws, remarks: fd.get("remarks").trim() }); toast("Bilan envoyé à ta coach ✓"); render(); },
  async reply(fd, f) { await api.saveCheckin({ athlete_id: f.dataset.a, week_start: f.dataset.ws, coach_reply: fd.get("reply").trim() }); toast("Réponse enregistrée ✓"); render(); },
  async exercise(fd, f) {
    const name = fd.get("name").trim(); if (!name) return;
    await api.saveExercise({ id: f.dataset.id, name, video_url: fd.get("video_url").trim(), notes: fd.get("notes").trim() });
    await loadExercises(); toast("Exercice enregistré"); go("library");
  },
  async signup(fd) { await api.signUp(fd.get("name").trim(), fd.get("email").trim(), fd.get("password")); S.authMode = "login"; toast("Compte créé ✓"); render(); },
  async reset(fd) { await api.resetPassword(fd.get("email").trim()); S.authMode = "login"; toast("Si ce compte existe, un email vient de partir ✉️"); render(); },
  async newpw(fd) { await api.changePassword(fd.get("pw")); S.recovery = false; toast("Mot de passe mis à jour ✓"); history.replaceState(null, "", location.pathname); render(); },
  async password(fd, f) { await api.changePassword(fd.get("pw")); f.reset(); toast("Mot de passe mis à jour ✓"); },
};
document.addEventListener("submit", e => {
  const f = e.target.closest("form[data-form]"); if (!f) return;
  e.preventDefault();
  const btn = $("button:not([type=button])", f); if (btn) btn.disabled = true;
  Promise.resolve(FORMS[f.dataset.form](new FormData(f), f))
    .catch(err => { console.error(err); toast(err.message === "Invalid login credentials" ? "Email ou mot de passe incorrect" : (err.message || "Erreur")); })
    .finally(() => { if (btn && document.body.contains(btn)) btn.disabled = false; });
});

/* ───────────── Démarrage ───────────── */
(async () => {
  document.title = CFG.APP_NAME || document.title;
  try { if (DEMO) Demo.init(); else await Remote.init(); }
  catch (e) { $("#app").innerHTML = `<div class="card"><h3>Connexion impossible</h3><p class="muted">${esc(e.message)}</p><button class="btn" data-act="reload">Réessayer</button></div>`; return; }
  if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});
  render();
})();
})();
