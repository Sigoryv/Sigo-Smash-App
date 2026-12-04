/* =====================================================================
   Sigo Smash — l'appli téléphone de l'espace Smash du Hub (v28).
   - start.gg en direct (ton jeton), avec repli sur l'instantané envoyé par le Hub ;
   - ton carnet synchronisé avec le Hub via ton dépôt GitHub PRIVÉ, chiffré (AES-256-GCM, PBKDF2) ;
   - tout est gardé sur le téléphone : l'appli marche sans réseau (dernière synchro).
   Rien ne parle au PC : le Hub et l'appli se retrouvent dans le dépôt.
   ===================================================================== */
"use strict";
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const ULT = 1386;
const KEY = "sigo.smash.v1";
const SG = () => localStorage.getItem("sigo.dev.sg") || "https://api.start.gg/gql/alpha";      // (les tests remplacent les adresses)
const GH = () => localStorage.getItem("sigo.dev.gh") || "https://api.github.com";

/* ------------------------------------------------------------ l'état (gardé sur le téléphone) */
const DEF = { cfg: { sgToken: "", profile: "", repo: "", ghToken: "", pass: "" }, player: null, sets: [], chars: {}, upcoming: null, media: { charimg: {}, avatars: {} },
  carnet: { flat: {}, stamps: {} }, lastSg: "", lastCloud: "", source: "", scout: {}, tab: "home" };
let D;
try { D = Object.assign(structuredClone(DEF), JSON.parse(localStorage.getItem(KEY) || "{}")); } catch (_) { D = structuredClone(DEF); }
D.cfg = Object.assign({}, DEF.cfg, D.cfg); D.carnet = Object.assign({ flat: {}, stamps: {} }, D.carnet);
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(D)); } catch (e) { toast("Stockage plein : " + e.message, true); } };
const now = () => Date.now() / 1000;

/* ------------------------------------------------------------ petits outils */
function toast(t, err) { const el = $("#toast"); el.textContent = t; el.className = err ? "err" : ""; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => (el.hidden = true), err ? 5000 : 2600); }
function status(t, err) { const el = $("#status"); el.hidden = !t; el.textContent = t || ""; el.className = err ? "err" : ""; }
const fmtDate = (ts) => ts ? new Date(typeof ts === "number" ? ts * 1000 : ts).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" }) : "";
const fmtDay = (ts) => ts ? new Date(ts * 1000).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "long" }) : "";
const ago = (iso) => { if (!iso) return "jamais"; const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000); return m < 1 ? "à l'instant" : m < 60 ? `il y a ${m} min` : m < 1440 ? `il y a ${Math.round(m / 60)} h` : `il y a ${Math.round(m / 1440)} j`; };
const countdown = (ts) => { const d = Math.ceil((ts * 1000 - Date.now()) / 864e5); return d <= 0 ? "aujourd'hui" : d === 1 ? "demain" : `dans ${d} jours`; };
const ordinal = (n) => n ? (n === 1 ? "1er" : n + "e") : "–";
const wl = (w, l) => `<b class="w">${w}</b>-<b class="l">${l}</b>`;
const initials = (s) => (String(s || "?").replace(/[^\p{L}\p{N} ]/gu, " ").trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join("") || "?").toUpperCase();
const logo = (url, name, cls = "logo") => `<div class="${cls}" ${url ? `style="background-image:url('${esc(url)}')"` : ""}>${url ? "" : esc(initials(name))}</div>`;
const key = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const charName = (v) => v == null || v === "" ? "" : (D.chars[String(v)] || String(v));
/* v33 : les photos de profil et les icônes des persos (adresses start.gg reçues du Hub) */
const ini = (n) => String(n || "?").replace(/[^\p{L}\p{N} ]/gu, " ").trim().split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("") || "?";
const imgOk = (u) => /^https:\/\/images\.start\.gg\//.test(u || "") ? u : "";
function av(pid, name, cls = "") {
  const u = imgOk(((D.media || {}).avatars || {})[String(pid)]);
  return `<span class="av ${cls}"${u ? ` style="background-image:url('${esc(u)}')"` : ""}>${u ? "" : esc(ini(name))}</span>`;
}
function ci(v, cls = "") {
  const name = charName(v); if (!name) return "";
  const id = D.chars[String(v)] ? String(v) : (Object.entries(D.chars).find(([, n]) => key(n) === key(name)) || [])[0];
  const u = imgOk(((D.media || {}).charimg || {})[id]);
  return `<span class="ci ${cls}" title="${esc(name)}"${u ? ` style="background-image:url('${esc(u)}')"` : ""}>${u ? "" : esc(ini(name))}</span>`;
}

/* ------------------------------------------------------------ le carnet (le même format que le Hub, à plat) */
const C = {
  get: (sec, k) => D.carnet.flat[`${sec}/${k}`],
  set(sec, k, v) {
    const kk = `${sec}/${k}`, empty = v == null || v === "" || (typeof v === "object" && !Array.isArray(v) && !Object.keys(v).length);
    if (empty) { if (!(kk in D.carnet.flat)) return; delete D.carnet.flat[kk]; } else { if (JSON.stringify(D.carnet.flat[kk]) === JSON.stringify(v)) return; D.carnet.flat[kk] = v; }
    D.carnet.stamps[kk] = now(); save(); cloudSoon();
  },
  section: (sec) => Object.entries(D.carnet.flat).filter(([k]) => k.startsWith(sec + "/")).map(([k, v]) => [k.slice(sec.length + 1), v]),
};
const notes = (id) => C.get("notes", id) || "";
const allSetsRaw = () => [...D.sets, ...C.section("manual").map(([, v]) => v)].filter((s) => !s.game || s.game === ULT).sort((a, b) => (b.ts || "").localeCompare(a.ts || ""));
/* 🎮 v171 : le filtre Mode (comme sur le Hub) : tes stats, tes adversaires, tes persos… dans un seul mode ; allSetsRaw : tous, pour retrouver un set */
const allSets = () => (D.mode && D.mode !== "all" ? allSetsRaw().filter((s) => modeOf(s) === D.mode) : allSetsRaw());
const games = (s) => C.get("games", s.id) || s.games || [];

/* ------------------------------------------------------------ les stats (comme le Hub) */
const PLACES = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097];
const pIdx = (p) => { let i = 0; while (i + 1 < PLACES.length && PLACES[i + 1] <= p) i++; return i; };
function stats(sets) {
  const play = sets.filter((s) => !s.dq);
  const W = play.filter((s) => s.win).length;
  let gw = 0, gl = 0; play.forEach((s) => { const [a, b] = s.score || []; if (a >= 0 && b >= 0) { gw += a || 0; gl += b || 0; } });
  const T = new Map();
  for (const s of sets) {
    if (s.source === "manual") continue;
    const k = s.eid || s.tid || s.tournament;
    if (!T.has(k)) T.set(k, { key: k, tid: s.tid, src: s.source, url: s.turl || (s.tslug ? "https://www.start.gg/" + s.tslug : ""), name: s.tournament, slug: s.tslug, ts: s.ts, entrants: s.entrants, seed: s.seed, place: s.place, online: s.online, timg: s.timg, tbanner: s.tbanner, sets: [], w: 0, l: 0 });
    const t = T.get(k); t.sets.push(s); if (!s.dq) s.win ? t.w++ : t.l++; if (s.ts && s.ts < t.ts) t.ts = s.ts;
  }
  const tours = [...T.values()].map((t) => ({ ...t, spr: t.seed && t.place ? pIdx(t.seed) - pIdx(t.place) : null })).sort((a, b) => (b.ts || "").localeCompare(a.ts || ""));
  const O = new Map();
  for (const s of play) {
    if (!O.has(s.opp_id)) O.set(s.opp_id, { id: s.opp_id, name: s.opp, w: 0, l: 0, gw: 0, gl: 0, last: s.ts, sets: [] });
    const o = O.get(s.opp_id); o.sets.push(s); s.win ? o.w++ : o.l++; if (s.opp_shobu) o.both = true;
    const [a, b] = s.score || []; if (a >= 0 && b >= 0) { o.gw += a || 0; o.gl += b || 0; }
    if ((s.ts || "") > (o.last || "")) { o.last = s.ts; o.name = s.opp; }
  }
  const opC = new Map(), myC = new Map();
  const bump = (m, k, win) => { if (!k) return; const x = m.get(k) || { k, w: 0, l: 0 }; win ? x.w++ : x.l++; m.set(k, x); };
  for (const s of play) for (const g of games(s)) { if (g.win == null) continue; bump(opC, charName(g.opp), g.win); bump(myC, charName(g.me), g.win); }
  const pct = (w, l) => (w + l ? Math.round((100 * w) / (w + l)) : 0);
  return { W, L: play.length - W, pct: pct(W, play.length - W), gw, gl, gpct: pct(gw, gl), tours, pctOf: pct,
    opps: [...O.values()].sort((a, b) => (b.w + b.l) - (a.w + a.l) || (b.last || "").localeCompare(a.last || "")),
    opC: [...opC.values()].sort((a, b) => (b.w + b.l) - (a.w + a.l)), myC: [...myC.values()].sort((a, b) => (b.w + b.l) - (a.w + a.l)),
    uf: (s) => s.seed && s.opp_seed ? pIdx(s.seed) - pIdx(s.opp_seed) : null };
}

/* ------------------------------------------------------------ start.gg (en direct) */
const SET_FIELDS = `id completedAt startedAt displayScore fullRoundText round winnerId
  event { id name numEntrants isOnline videogame { id } tournament { id name slug startAt isOnline city countryCode lat lng images { url type } } }
  slots { entrant { id name initialSeedNum standing { placement } participants { player { id gamerTag } } } standing { stats { score { value } } } }
  games { orderNum winnerId stage { name } selections { entrant { id } selectionValue } }`;
const Q_SETS = `query Sets($slug: String!, $page: Int!, $per: Int!) { user(slug: $slug) { player { id gamerTag prefix
  sets(page: $page, perPage: $per) { pageInfo { total totalPages } nodes { ${SET_FIELDS} } } } } }`;
const Q_USER = `query U($slug: String!) { user(slug: $slug) { id slug name player { id gamerTag prefix } } }`;
const Q_CHARS = `query C($id: ID!) { videogame(id: $id) { id name characters { id name } } }`;
const TOUR = `id name slug startAt endAt city countryCode isOnline numAttendees lat lng isRegistrationOpen registrationClosesAt images { url type }`;
const Q_UP = `query Up($slug: String!) { user(slug: $slug) { player { id }
  tournaments(query: {perPage: 25, page: 1, filter: {upcoming: true}}) { nodes { ${TOUR} events { id name numEntrants startAt isOnline videogame { id } } } } } }`;
const Q_ENT = `query Ent($id: ID!, $page: Int!) { event(id: $id) { id entrants(query: {page: $page, perPage: 100}) { pageInfo { totalPages }
  nodes { id name initialSeedNum participants { player { id gamerTag prefix } } } } } }`;
const Q_RUN = `query Run($id: ID!, $ent: ID!) { event(id: $id) { id state sets(page: 1, perPage: 30, filters: {entrantIds: [$ent]}) { nodes {
  id state fullRoundText round winnerId displayScore completedAt startedAt phaseGroup { phase { bracketType } }
  slots { prereqId prereqType entrant { id name initialSeedNum participants { player { id gamerTag } } } standing { stats { score { value } } } } } } } }`;
/* 🔥 v57 : le match qui désignera ton prochain adversaire (« tu attends le vainqueur de… ») */
const Q_FEED = `query Feed($id: ID!) { set(id: $id) { id state fullRoundText slots { entrant { name } standing { stats { score { value } } } } } }`;
const Q_SCOUT = `query Scout($id: ID!, $page: Int!, $per: Int!) { player(id: $id) { id gamerTag prefix user { slug location { city country } }
  sets(page: $page, perPage: $per) { pageInfo { totalPages } nodes { ${SET_FIELDS} } } } }`;
async function gql(query, variables) {
  if (!D.cfg.sgToken) throw new Error("Pas de jeton start.gg (⚙ Réglages).");
  let r;
  try { r = await fetch(SG(), { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + D.cfg.sgToken }, body: JSON.stringify({ query, variables }) }); }
  catch (_) { throw new Error("start.gg injoignable depuis le téléphone (réseau, ou start.gg refuse le navigateur)."); }
  if (r.status === 401 || r.status === 403) throw new Error("Jeton start.gg refusé.");
  if (r.status === 429) throw new Error("start.gg : trop de requêtes, réessaie dans une minute.");
  if (!r.ok) throw new Error("start.gg a répondu " + r.status);
  const d = await r.json();
  if (d.errors && !d.data) throw new Error(d.errors.map((e) => e.message).join("; ").slice(0, 200));
  return d.data;
}
const isoOf = (ts) => ts ? new Date(ts * 1000).toISOString().slice(0, 19) : "";
function images(t) {
  const im = (t.images || []).filter((i) => i && i.url);
  const banner = (im.find((i) => i.type === "banner") || {}).url || "";
  return [(im.find((i) => i.type === "profile") || {}).url || (!banner && im[0] ? im[0].url : ""), banner];
}
function normalize(node, me) {
  const slots = (node.slots || []).filter((s) => s && s.entrant);
  if (slots.length !== 2) return null;
  const mine = slots.find((s) => (s.entrant.participants || []).some((p) => String((p.player || {}).id) === String(me)));
  if (!mine) return null;
  const opp = mine === slots[0] ? slots[1] : slots[0];
  const me_e = mine.entrant, op_e = opp.entrant;
  const score = (s) => ((((s.standing || {}).stats || {}).score) || {}).value;
  const ms = score(mine) ?? null, os = score(opp) ?? null;
  const ev = node.event || {}, t = ev.tournament || {}, opPl = (((op_e.participants || [{}])[0] || {}).player) || {};
  const [timg, tbanner] = images(t);
  const gs = (node.games || []).slice().sort((a, b) => (a.orderNum || 0) - (b.orderNum || 0)).map((g) => {
    const sel = Object.fromEntries((g.selections || []).map((x) => [String((x.entrant || {}).id), x.selectionValue]));
    return { n: g.orderNum, stage: (g.stage || {}).name || "", me: sel[String(me_e.id)] ?? null, opp: sel[String(op_e.id)] ?? null, win: g.winnerId ? String(g.winnerId) === String(me_e.id) : null };
  });
  return { id: String(node.id), source: "startgg", ts: isoOf(node.completedAt || node.startedAt || t.startAt), tournament: t.name || "", tslug: t.slug || "", tid: String(t.id || ""),
    event: ev.name || "", eid: String(ev.id || ""), entrants: ev.numEntrants || 0, online: !!(ev.isOnline ?? t.isOnline), game: (ev.videogame || {}).id, city: t.city || "",
    timg, tbanner, lat: t.lat ?? null, lng: t.lng ?? null, round: node.fullRoundText || "", losers: (node.round || 0) < 0,
    seed: me_e.initialSeedNum ?? null, place: (me_e.standing || {}).placement ?? null, opp: op_e.name || opPl.gamerTag || "?", opp_id: String(opPl.id || op_e.name || ""),
    opp_seed: op_e.initialSeedNum ?? null, score: [ms, os], win: String(node.winnerId) === String(me_e.id),
    dq: (ms != null && ms < 0) || (os != null && os < 0) || /DQ/.test(node.displayScore || ""), games: gs };
}
async function syncStartgg() {
  const slug = (D.cfg.profile.match(/user\/([0-9a-zA-Z]{6,12})/) || [])[1];
  if (!slug) throw new Error("Profil start.gg manquant (⚙ Réglages).");
  if (!Object.keys(D.chars).length) { const d = await gql(Q_CHARS, { id: ULT }); D.chars = Object.fromEntries(((d.videogame || {}).characters || []).map((c) => [String(c.id), c.name])); }
  const known = new Map(D.sets.map((s) => [s.id, s])), had = known.size;
  let added = 0;
  for (let page = 1; page <= 60; page++) {
    const d = await gql(Q_SETS, { slug: "user/" + slug, page, per: 10 });
    const pl = (d.user || {}).player; if (!pl) throw new Error("Profil introuvable sur start.gg.");
    D.player = { id: String(pl.id), tag: pl.gamerTag || "", prefix: pl.prefix || "" };
    const nodes = (pl.sets || {}).nodes || []; let fresh = 0;
    for (const n of nodes) { const x = normalize(n, pl.id); if (!x) continue; if (!known.has(x.id)) { added++; fresh++; } known.set(x.id, x); }
    status(`start.gg : page ${page}…`);
    if (!nodes.length || page >= ((pl.sets.pageInfo || {}).totalPages || 0) || (had && !fresh && page > 1)) break;
    await new Promise((r) => setTimeout(r, 800));
  }
  D.sets = [...known.values()].sort((a, b) => (b.ts || "").localeCompare(a.ts || ""));
  // les tournois à venir
  const u = (await gql(Q_UP, { slug: "user/" + slug })).user || {};
  const me = String((u.player || {}).id || (D.player || {}).id || ""), out = [];
  for (const t of ((u.tournaments || {}).nodes || [])) {
    const ult = (t.events || []).filter((e) => String((e.videogame || {}).id) === String(ULT)), evs = [];
    for (const e of ult) {
      const list = await entrants(e.id), mine = list.find((x) => x.pid === me);
      if (!mine && ult.length > 1) continue;
      evs.push({ eid: String(e.id), name: e.name || "", entrants: e.numEntrants || list.length, me: mine || null, seeded: list.some((x) => x.seed), list });
    }
    const [timg, tbanner] = images(t);
    if (evs.length) out.push({ tid: String(t.id), name: t.name, slug: t.slug, start: t.startAt, end: t.endAt || 0, city: t.city || "", online: !!t.isOnline, attendees: t.numAttendees || 0, timg, tbanner, events: evs });
  }
  const shobu = (D.upcoming?.tournaments || []).filter((t) => t.src === "shobu");      // (les tournois Shobu viennent du Hub : on les garde)
  await shobuUpRefresh(shobu);                                                          // (v131 : et le téléphone relit leurs inscrits, avec sa clé)
  D.upcoming = { at: now(), me, tournaments: [...out, ...shobu].sort((a, b) => (a.start || 0) - (b.start || 0)) };
  D.lastSg = new Date().toISOString(); D.source = "phone"; save();
  prefetchScouts();
  return added;
}
async function entrants(eid) {
  const out = [];
  for (let page = 1; page <= 10; page++) {
    const e = ((await gql(Q_ENT, { id: eid, page })).event || {}).entrants || {};
    for (const n of e.nodes || []) { const pl = (((n.participants || [{}])[0]) || {}).player || {}; out.push({ id: String(n.id), name: n.name || pl.gamerTag || "?", seed: n.initialSeedNum ?? null, pid: String(pl.id || ""), tag: pl.gamerTag || "" }); }
    if (page >= ((e.pageInfo || {}).totalPages || 0)) break;
  }
  return out;
}
async function scout(pid, refresh) {
  const c = D.scout[pid];
  if (c && !refresh && now() - c.at < 12 * 3600) return c;
  let sets = [], info = null;
  for (const page of [1, 2]) {
    const pl = (await gql(Q_SCOUT, { id: pid, page, per: 15 })).player;
    if (!pl) throw new Error("Joueur introuvable sur start.gg.");
    const loc = (pl.user || {}).location || {};
    info = { id: String(pl.id), tag: pl.gamerTag || "", prefix: pl.prefix || "", slug: (pl.user || {}).slug || "", where: [loc.city, loc.country].filter(Boolean).join(", ") };
    sets.push(...((pl.sets || {}).nodes || []).map((n) => normalize(n, pl.id)).filter((x) => x && (!x.game || String(x.game) === String(ULT))));
    if (page >= (((pl.sets || {}).pageInfo || {}).totalPages || 0)) break;
  }
  const play = sets.filter((s) => !s.dq), T = new Map(), CH = new Map();
  for (const s of sets) { const k = s.eid || s.tid; const t = T.get(k) || { name: s.tournament, ts: s.ts, entrants: s.entrants, place: s.place, timg: s.timg, w: 0, l: 0 }; if (!s.dq) s.win ? t.w++ : t.l++; T.set(k, t); }
  for (const s of play) for (const g of s.games || []) if (g.me != null) { const n = charName(g.me), x = CH.get(n) || { k: n, n: 0, w: 0 }; x.n++; if (g.win) x.w++; CH.set(n, x); }
  const res = { at: now(), player: info, w: play.filter((s) => s.win).length, l: play.filter((s) => !s.win).length,
    tours: [...T.values()].sort((a, b) => (b.ts || "").localeCompare(a.ts || "")).slice(0, 10), chars: [...CH.values()].sort((a, b) => b.n - a.n).slice(0, 5),
    wins: play.filter((s) => s.win).slice(0, 8).map((s) => ({ opp: s.opp, score: s.score, t: s.tournament })), losses: play.filter((s) => !s.win).slice(0, 8).map((s) => ({ opp: s.opp, score: s.score, t: s.tournament })) };
  D.scout[pid] = res;
  const ids = Object.keys(D.scout); if (ids.length > 30) delete D.scout[ids.sort((a, b) => D.scout[a].at - D.scout[b].at)[0]];
  save(); return res;
}

/* les tournois à venir ; « en cours » depuis plus d'une semaine = l'orga a oublié de le clore : il passe dans les Passés */
const ups = () => (D.upcoming?.tournaments || []).filter((u) => (u.start || 0) * 1000 >= Date.now() - 7 * 864e5);
const liveOk = (ev) => !!ev.me?.id && (String(ev.eid).startsWith("shobu:") ? hubOk() : !!D.cfg.sgToken);

/* ------------------------------------------------------------ 🥋 Shobu, via le Hub (v135)
   L'API de Shobu n'autorise pas les pages web (pas de CORS) : l'appli ne peut pas la lire, même avec une clé. Le Hub
   (allumé) relit les brackets Shobu utiles et les dépose, chiffrés, dans le dépôt de la synchro (shobu.enc.json) :
   chaque minute pendant un tournoi en cours. L'appli les lit là (gardés 30 s). */
const hubOk = () => !!(D.cfg.repo && D.cfg.ghToken && D.cfg.pass);
let SBH = { at: 0, d: null };
async function sbHub(force) {
  if (!hubOk()) throw new Error("Shobu passe par le Hub : règle d'abord la synchro avec le Hub (⚙).");
  if (!force && SBH.d && Date.now() - SBH.at < 30e3) return SBH.d;
  const { obj } = await ghGet("shobu.enc.json");
  SBH = { at: Date.now(), d: obj ? await decrypt(obj) : { brackets: {} } };
  return SBH.d;
}
/* le bracket Shobu d'une épreuve (format de l'API), tel que le Hub l'a lu ; null s'il ne l'a pas */
async function sbRaw(eid) {
  const d = await sbHub(), b = (d.brackets || {})[String(eid).replace(/^shobu:/, "")];
  return b ? { ...b, hubAt: d.at } : null;
}
const SB_MISSING = "Bracket Shobu pas encore reçu du Hub. Shobu ne laisse pas l'appli le lire directement : le Hub (allumé) l'envoie pour tes tournois Shobu suivis (📺) ou où tu es inscrit, chaque minute pendant le tournoi.";
const norm = (x) => String(x || "").replace(/\s+/g, " ").trim().toLowerCase();
function isMe(e, user) {
  if (!e || !user) return false;
  const u = norm(user), p = e.player || {}, n = norm(e.name);
  return norm(p.username) === u || norm(p.name) === u || n === u || n.split(" | ").pop() === u;
}
function sgIdForTag(pid, name) {          // 🔗 même pseudo sur start.gg : sa fiche start.gg (s'il est unique)
  const tags = [String(pid || "").replace(/^shobu:/, ""), norm(name).split(" | ").pop()].filter(Boolean), hits = new Set();
  for (const s of D.sets) if (s.source === "startgg" && tags.includes(norm(s.opp).split(" | ").pop())) hits.add(String(s.opp_id));
  return hits.size === 1 ? [...hits][0] : "";
}
async function shobuLive(ev) {
  const d = await sbRaw(ev.eid); if (!d) throw new Error(SB_MISSING);
  const user = D.cfg.shobuUser, rows = [];
  for (const s of d.sets || []) {
    const slots = (s.slots || []).filter(Boolean), mine = slots.find((x) => isMe(x.entrant, user)); if (!mine) continue;
    const opp = slots.find((x) => x !== mine) || {}; if (opp.isBye) continue;
    const oe = opp.entrant, p = oe?.player || {}, st = String(s.status || "").toUpperCase(), done = st === "COMPLETED";
    const spid = oe ? "shobu:" + norm(p.username || oe.name) : "";
    rows.push({ order: (done ? 0 : 1e6) + (s.number || 0), name: oe ? (oe.name || p.username) : "À déterminer", pid: spid ? (sgIdForTag(spid, oe.name) || spid) : "", seed: oe?.seed ?? null,
      label: s.roundName || "", res: done ? (mine.isWinner ? "w" : "l") : !oe ? "wait" : ["IN_PROGRESS", "ONGOING", "STARTED"].includes(st) ? "live" : "next",
      score: done ? `${mine.score ?? "?"}-${opp.score ?? "?"}` : st.startsWith("IN") ? "en cours" : !oe ? "adversaire pas encore connu" : "à jouer" });
  }
  rows.sort((a, b) => a.order - b.order);
  const losses = rows.filter((x) => x.res === "l").length, state = String((d.event || {}).status || "").toUpperCase();
  const res = { at: now(), state: state === "COMPLETED" ? "COMPLETED" : "ACTIVE", sets: rows, out: losses >= 2 || (losses >= 1 && state === "COMPLETED") };
  D.live = D.live || {}; D.live[ev.eid] = res; save();
  return res;
}

/* 🥋 (v131) les inscrits et les seeds d'un tournoi Shobu à venir, relus par le téléphone : le bracket, sinon les
   inscriptions si l'API Shobu les donne (une adresse absente est ignorée). Le Hub ne les relit que de temps en temps. */
async function shobuUpRefresh(tours) {          // (v131 → v135 : les inscrits et seeds d'un tournoi Shobu, depuis le bracket relu par le Hub)
  if (!hubOk() || !D.cfg.shobuUser) return;
  for (const t of tours) {
    if ((t.start || 0) * 1000 < Date.now() - 86400e3 || (t.start || 0) * 1000 > Date.now() + 14 * 86400e3) continue;
    for (const ev of t.events || []) {
      const br = await sbRaw(ev.eid); if (!br) continue;
      const raw = [], seen = new Set();
      for (const s of br.sets || []) for (const x of s.slots || []) { const e = x?.entrant; if (e && !x.isBye && !seen.has(String(e.id))) { seen.add(String(e.id)); raw.push(e); } }
      if (!raw.length) continue;
      const list = raw.map((e) => { const p = e.player || {}, spid = "shobu:" + norm(p.username || e.name);
        return { id: String(e.id || ""), name: e.name || p.username || "?", seed: e.seed ?? null, pid: sgIdForTag(spid, e.name) || spid, tag: String(e.name || p.username || "").split(" | ").pop(), _me: isMe(e, D.cfg.shobuUser) }; })
        .sort((a, b) => (a.seed || 9999) - (b.seed || 9999));
      const me = list.find((x) => x._me) || null; list.forEach((x) => delete x._me);
      Object.assign(ev, { list, me, entrants: list.length, seeded: list.some((x) => x.seed) });
      if (me) t.auto = true;
    }
  }
}

/* ------------------------------------------------------------ 🏆 le bracket d'une épreuve (v42 : le même que dans le Hub) */
const Q_BR = `query Br($id: ID!, $page: Int!, $per: Int!) { event(id: $id) { id name numEntrants state tournament { name events(filter: {videogameId: [1386]}) { id name numEntrants } }
  phases { id name phaseOrder bracketType numSeeds groupCount }
  sets(page: $page, perPage: $per, sortType: ROUND) { pageInfo { totalPages } nodes { id round fullRoundText identifier state winnerId displayScore
    phaseGroup { id displayIdentifier phase { id } }
    slots { prereqId prereqType entrant { id name initialSeedNum participants { player { id } } } standing { stats { score { value } } } }
    games { selections { entrant { id } selectionValue } } } } } }`;
let BK = null;
/* un set start.gg → le format du bracket */
function sgNode(n) {
  const chars = {};
  for (const g of n.games || []) for (const x of g.selections || []) { const k = String(x.entrant?.id || ""); if (k && x.selectionValue != null) (chars[k] = chars[k] || []).includes(x.selectionValue) || chars[k].push(x.selectionValue); }
  return { id: String(n.id), round: n.round || 0, label: n.fullRoundText || "", ident: n.identifier || "", state: { 1: "next", 2: "live", 3: "done" }[n.state] || "next",
    winner: String(n.winnerId || ""), chars, phase: String(n.phaseGroup?.phase?.id || ""), group: String(n.phaseGroup?.id || ""), gname: n.phaseGroup?.displayIdentifier || "",
    slots: [0, 1].map((i) => { const x = (n.slots || [])[i], e = x?.entrant; return e ? { id: String(e.id), name: e.name || "?", seed: e.initialSeedNum, pid: String(e.participants?.[0]?.player?.id || ""), score: x.standing?.stats?.score?.value } : null; }),
    pre: [0, 1].map((i) => { const x = (n.slots || [])[i]; return x?.prereqType === "set" && x.prereqId != null ? String(x.prereqId) : null; }) };
}
/* 🧩 v144 : un gros tournoi (trop de sets pour tout lire) : la liste de ses poules, puis la poule ouverte lue en entier */
const Q_PGROUPS = `query PG($id: ID!) { event(id: $id) { phases { id phaseGroups(query: {page: 1, perPage: 256}) { nodes { id displayIdentifier } } } } }`;
const Q_GROUP = `query G($id: ID!, $page: Int!, $per: Int!) { phaseGroup(id: $id) { id sets(page: $page, perPage: $per, sortType: ROUND) { pageInfo { totalPages } nodes { id round fullRoundText identifier state winnerId displayScore
    phaseGroup { id displayIdentifier phase { id } }
    slots { prereqId prereqType entrant { id name initialSeedNum participants { player { id } } } standing { stats { score { value } } } }
    games { selections { entrant { id } selectionValue } } } } } }`;
/* 🎯 v150 : les poules où tu joues, pour ouvrir le bracket directement dessus */
const Q_FOCUS = `query F($id: ID!, $p: [ID]) { event(id: $id) { sets(page: 1, perPage: 60, filters: {playerIds: $p}) { nodes { phaseGroup { id } slots { entrant { participants { player { id } } } } } } } }`;
async function bkFocusGroups(eid, pids) {
  const foc = {}; if (!pids.length) return foc;
  try { for (const n of (await gql(Q_FOCUS, { id: eid, p: pids })).event?.sets?.nodes || []) for (const sl of n.slots || []) for (const pa of sl?.entrant?.participants || []) {
    const pid = String(pa?.player?.id || ""), gid = String(n.phaseGroup?.id || ""); if (gid && pids.includes(pid)) (foc[gid] ||= new Set()).add(pid); } } catch (_) {}
  return foc;
}
async function loadGroup(gid) {
  for (const per of [16, 8, 4]) {
    try {
      const sets = []; let page = 1, total = 1;
      while (page <= Math.min(total, Math.ceil(600 / per))) {
        const d = (await gql(Q_GROUP, { id: gid, page, per })).phaseGroup || {};
        total = d.sets?.pageInfo?.totalPages || 1;
        for (const n of d.sets?.nodes || []) sets.push(sgNode(n));
        page++;
      }
      const u = new Map(); for (const x of sets) u.set(x.id, x);
      return [...u.values()];
    } catch (e) { if (!/complexity/i.test(e.message) || per === 4) throw e; }
  }
}
function bkGroupFill(r, g) {                   // (true tant que la poule n'est pas là)
  const k = `${r.eid}|${g.id}`; BK.gsets ||= {}; BK.gload ||= {};
  const have = BK.gsets[k];
  if (have && !g.full) { g.sets = have.sets; g.full = true; BK.projOf = null; }
  if (BK.gload[k] || (have && (have.done || Date.now() - have.t < 120e3))) return !have;
  BK.gload[k] = true;
  loadGroup(g.id).then((sets) => {
    BK.gsets[k] = { sets, done: sets.length > 0 && sets.every((x) => x.state === "done"), t: Date.now() };
    g.sets = sets; g.full = true; BK.projOf = null;
  }).catch((e) => { if (!have) toast("Poule : " + e.message, true); })
    .finally(() => { BK.gload[k] = false; if (BK && !$("#sheet-back").hidden && $("#sheet .bk-direct, #sheet .bk-wrap")) drawBracket(); });
  return !have;
}
async function loadBracket(eid) {
  if (String(eid).startsWith("shobu:")) return shobuBracket(eid);
  let q = Q_BR;
  for (const per of [16, 8, 4]) {
    try {
      const sets = []; let ev = null, page = 1, total = 1;
      while (page <= Math.min(total, Math.ceil(1800 / per))) {
        const d = (await gql(q, { id: eid, page, per })).event; if (!d) throw new Error("Épreuve introuvable sur start.gg.");
        ev = ev || d; total = d.sets?.pageInfo?.totalPages || 1;
        for (const n of d.sets?.nodes || []) sets.push(sgNode(n));
        page++;
      }
      { const u = new Map(); for (const x of sets) u.set(x.id, x); sets.length = 0; sets.push(...u.values()); }   // (v90 : un set lu deux fois pendant une mise à jour : sa dernière version)
      const partial = total * per > 1800, extra = {};                                      // (🧩 v144 : toutes les poules d'un gros tournoi)
      if (partial) try { for (const p of (await gql(Q_PGROUPS, { id: eid })).event?.phases || []) extra[String(p.id)] = p.phaseGroups?.nodes || []; } catch (_) {}
      const foc = partial ? await bkFocusGroups(eid, D.player?.id ? [String(D.player.id)] : []) : {};
      const phases = (ev.phases || []).slice().sort((a, b) => (a.phaseOrder || 0) - (b.phaseOrder || 0)).map((p) => {
        const gs = new Map(); for (const st of sets.filter((x) => x.phase === String(p.id))) { if (!gs.has(st.group)) gs.set(st.group, { id: st.group, name: st.gname, sets: [] }); gs.get(st.group).sets.push(st); }
        for (const n of extra[String(p.id)] || []) if (!gs.has(String(n.id))) gs.set(String(n.id), { id: String(n.id), name: n.displayIdentifier || "", sets: [] });
        if (partial) for (const x of gs.values()) { x.lazy = true; if (foc[x.id]) x.focus = [...foc[x.id]]; }
        return { id: String(p.id), name: p.name, type: p.bracketType || "", seeds: p.numSeeds || 0, ngroups: p.groupCount || 0, groups: [...gs.values()].sort((a, b) => a.name.length - b.name.length || a.name.localeCompare(b.name)) };
      }).filter((p) => p.groups.length);
      return { eid, partial, name: ev.name, tournament: ev.tournament?.name || "", events: (ev.tournament?.events || []).map((x) => ({ id: String(x.id), name: x.name || "", n: x.numEntrants || 0 })), state: ev.state === "COMPLETED" ? "done" : ev.state === "ACTIVE" ? "live" : "next", me: String(D.player?.id || ""), phases, at: now() };
    } catch (e) {
      if (/numSeeds|groupCount/i.test(e.message) && q === Q_BR) { q = Q_BR.replace(" numSeeds groupCount", ""); continue; }   // (🔁 v84 : si start.gg refuse ces champs, sans eux)
      if (!/complexity/i.test(e.message) || per === 4) throw e; }
  }
}
async function shobuBracket(eid) {
  const d = await sbRaw(eid); if (!d) throw new Error(SB_MISSING);
  const me = norm(D.cfg.shobuUser || "");
  const rd = (name) => { const n = String(name || "").toLowerCase(), m = n.match(/round\s*(\d+)/); let k = m ? +m[1] : n.includes("quarter") ? 90 : n.includes("semi") ? 91 : n.includes("final") ? 92 : 50; if (n.includes("grand")) k = 99 + (n.includes("reset") ? 1 : 0); return n.includes("loser") ? -k : k; };
  const sets = (d.sets || []).map((x) => {
    const slots = [0, 1].map((i) => { const y = (x.slots || [])[i], e = y?.entrant; return e ? { id: "shobu:" + norm(e.player?.username || e.name), name: e.name || e.player?.username || "?", seed: e.seed, pid: "", score: y.score } : null; });
    const w = (x.slots || []).findIndex((y) => y?.isWinner), st = String(x.status || "").toUpperCase();
    return { id: String(x.id), round: rd(x.roundName), label: x.roundName || "", ident: "", order: x.number || 0, state: st === "COMPLETED" ? "done" : st.startsWith("IN") || st === "ONGOING" || st === "STARTED" ? "live" : "next", winner: w >= 0 && slots[w] ? slots[w].id : "", chars: x.chars || {}, slots,
             bye: (x.slots || []).some((y) => y?.isBye), bslot: [0, 1].map((i) => !!(x.slots || [])[i]?.isBye), g: sbGroupKey(x) };
  });
  const phases = sbLayout(sets), all = phases.flatMap((p) => p.groups.flatMap((g) => g.sets));
  return { eid, name: d.event?.name || "Bracket", tournament: "", state: all.length && all.every((x) => x.state === "done") ? "done" : "live", me: me ? "shobu:" + me : "", phases, mains: d.mains || {}, at: d.hubAt || now() };
}
/* 🧩 v132 : un bracket Shobu en plusieurs tableaux (poules, puis phase finale…) : chaque tableau recommence à
   « Winners Round 1 ». On les sépare (champ de poule s'il existe, sinon dès qu'un tableau repart au 1er tour), on
   regroupe en phases les tableaux de même forme (les poules) et on relie chaque set à ceux qui le nourrissent (« pre »,
   pour l'arbre) : les sets d'un tour, dans l'ordre, nourrissent deux à deux ceux du suivant (byes compris, puis retirés). */
function sbGroupKey(x) {
  for (const k of ["phaseGroupId", "poolId", "groupId", "bracketId", "phaseGroup", "pool", "group", "bracket"]) {
    let v = x[k]; if (v && typeof v === "object") v = v.id || v.name;
    if (v !== undefined && v !== null && v !== "") return String(v);
  }
  return null;
}
function sbLayout(sets) {
  sets = sets.slice().sort((a, b) => (+a.id || 0) - (+b.id || 0));
  const segs = [];
  for (const s of sets) {
    const cur = segs[segs.length - 1];
    if (cur && s.g !== null && cur.k === s.g) { cur.sets.push(s); continue; }
    if (cur && s.g === null) {
      const top = Math.max(0, ...cur.sets.filter((x) => x.round > 0 && x.round < 99).map((x) => x.round));
      if (!(s.round > 0 && s.round < top && cur.sets[cur.sets.length - 1].round !== s.round)) { cur.sets.push(s); continue; }
    }
    segs.push({ k: s.g, sets: [s] });
  }
  for (const g of segs) sbPre(g.sets);
  const shape = (g) => { const w = g.sets.filter((x) => x.round > 0 && x.round < 99), l = g.sets.filter((x) => x.round < 0);
    const tw = Math.max(0, ...w.map((x) => x.round)), tl = Math.min(0, ...l.map((x) => x.round));
    return `${w.filter((x) => x.round === tw).length}|${l.filter((x) => x.round === tl).length}|${g.sets.some((x) => x.round >= 99)}`; };
  const phs = [];
  for (const g of segs) { const p = phs[phs.length - 1]; if (p && shape(p[p.length - 1]) === shape(g) && !shape(g).endsWith("true")) p.push(g); else phs.push([g]); }
  return phs.map((segsOf, i) => {
    const many = phs.length > 1, pid = many ? "p" + (i + 1) : "";
    const groups = segsOf.map((g, j) => {
      const keep = g.sets.filter((s) => !s.bye), byes = g.sets.filter((s) => s.bye), name = segsOf.length > 1 ? "Poule " + String.fromCharCode(65 + j) : "";
      byes.forEach((s) => { delete s.g; });
      keep.forEach((s) => { delete s.bye; delete s.g; s.phase = pid; s.group = many || segsOf.length > 1 ? `${pid || "p1"}g${j + 1}` : ""; s.group_name = name; });
      return { id: keep[0]?.group ?? "", name, sets: keep, byes };       // (byes : cachés, pour 🔮 la run prévue)
    }).filter((g) => g.sets.length);
    return { id: pid, name: !many ? "Bracket" : i === phs.length - 1 ? "Phase finale" : `Phase ${i + 1}`, type: "", groups };
  }).filter((p) => p.groups.length);
}
/* v134 : l'ordre où tombent les perdants d'un tour winners : celui qui évite les revanches (smash_bracket.py : _drop_order) */
function sbDropOrder(prev, q, by, d = 0) {
  const desc = (id, acc) => { const s = by.get(id); if (id && s && s.round > 0 && !acc.has(id)) { acc.add(id); for (const p of s.pre || []) desc(p, acc); } return acc; };
  const orig = (id, acc) => { const s = by.get(id); if (!s || acc.has(id)) return acc; acc.add(id);
    for (const p of s.pre || []) { const c = by.get(p); if (c) { if (c.round > 0) desc(p, acc); else orig(p, acc); } } return acc; };
  const n = q.length, J = [...Array(n).keys()];
  const rev = J.map((j) => n - 1 - j), hrev = J.map((j) => (n - 1 - j + (n >> 1)) % n);       // (v139 : chutes paires inversées, impaires inversées + moitiés échangées)
  const cands = [...(d % 2 ? [hrev, rev] : [rev, hrev]), J.map((j) => (j + (n >> 1)) % n), J];
  const og = prev.map((x) => orig(x.id, new Set())), dq = q.map((x) => desc(x.id, new Set()));
  const cost = (c) => J.filter((j) => [...og[j]].some((v) => dq[c[j]].has(v))).length;
  return cands.reduce((a, c) => (cost(c) < cost(a) ? c : a));
}
function sbPre(sets) {                                         // (v133 : + les perdants qui tombent en losers, et la grande finale : smash_bracket.py)
  const R = { 1: new Map(), "-1": new Map() };
  for (const s of sets) { s.order = 0; s.pre = [null, null]; if (s.round && Math.abs(s.round) < 99) { const m = R[s.round > 0 ? 1 : -1], k = Math.abs(s.round); if (!m.has(k)) m.set(k, []); m.get(k).push(s); } }
  for (const m of Object.values(R)) for (const l of m.values()) l.forEach((s, j) => { s.order = j + 1; });
  const by = new Map(sets.map((s) => [s.id, s]));
  const W = R[1], Lo = R["-1"], wk = [...W.keys()].sort((a, b) => a - b), lk = [...Lo.keys()].sort((a, b) => a - b);
  const pairs = (cur, q) => cur.forEach((s, j) => { s.pre = [q[2 * j].id, q[2 * j + 1].id]; });
  wk.forEach((k, i) => { if (!i || wk[i - 1] !== k - 1) return; const prev = W.get(wk[i - 1]), cur = W.get(k);
    if (prev.length === 2 * cur.length) pairs(cur, prev); else if (prev.length === cur.length) cur.forEach((s, j) => { s.pre = [prev[j].id, null]; }); });
  // v139 : chaque tour losers « un pour un » reçoit les perdants d'un tour winners de même taille, appariés depuis la fin ;
  // le 1er tour losers : les perdants du 1er tour winners deux par deux s'il en reste un, sinon la phase d'avant (smash_bracket.py)
  const kind = new Map(), drops = new Map();
  lk.forEach((k, i) => { const prev = i && lk[i - 1] === k - 1 ? Lo.get(lk[i - 1]) : null, cur = Lo.get(k);
    kind.set(k, !prev ? "first" : prev.length === 2 * cur.length ? "half" : prev.length === cur.length ? "eq" : "?");
    if (kind.get(k) === "half") pairs(cur, prev); });
  let wi = wk.length - 1;
  for (const k of lk.slice().reverse()) if (kind.get(k) === "eq" && wi >= 0 && W.get(wk[wi]).length === Lo.get(k).length) { drops.set(k, W.get(wk[wi])); wi--; }
  [...drops.keys()].sort((a, b) => a - b).forEach((k, d) => { const cur = Lo.get(k), prev = Lo.get(k - 1), q = drops.get(k), perm = sbDropOrder(prev, q, by, d);
    cur.forEach((s, j) => { s.pre = [prev[j].id, q[perm[j]].id]; }); });
  for (const k of lk) if (kind.get(k) === "eq" && !drops.has(k)) Lo.get(k).forEach((s, j) => { s.pre = [Lo.get(k - 1)[j].id, null]; });
  if (lk.length && kind.get(lk[0]) === "first" && wi >= 0) { const q = W.get(wk[wi]), cur = Lo.get(lk[0]);
    if (q.length === 2 * cur.length) pairs(cur, q); else if (q.length === cur.length) cur.forEach((s, j) => { s.pre = [q[j].id, null]; }); }
  const gf = sets.filter((s) => s.round >= 99 && !/reset/i.test(s.label || ""));
  if (gf.length && wk.length && lk.length && W.get(wk[wk.length - 1]).length === 1 && Lo.get(lk[lk.length - 1]).length === 1) gf[0].pre = [W.get(wk[wk.length - 1])[0].id, Lo.get(lk[lk.length - 1])[0].id];
}
/* 📡 en direct (v44) : tant que le bracket est ouvert et le tournoi en cours, il se relit seul (60 s, ou dès que
   l'appli revient au premier plan) sans perdre la phase, la poule, le joueur suivi ni la position ; les sets
   qui viennent de finir clignotent, et le joueur suivi (toi, ou celui que tu as touché) a son bandeau :
   set en cours, prochain adversaire (🔭 scouting), en attente, éliminé. Une alerte quand son set change. */
const BK_EVERY = () => +localStorage.getItem("sigo.dev.bkpoll") || 60000;
const BKDRAW = () => drawBracket();
async function sheetBracket(eid, title) {
  BK = { eid, title, data: (D.brackets || {})[eid] || null, phase: null, group: null, hl: null, live: true, fresh: new Set(), next: 0, z: 1 };
  if (CUR && CUR !== BKDRAW) BACK = CUR; CUR = BKDRAW;
  drawBracket();
  await refreshBracket(false);
}
const bkFocus = (r) => BK.hl ? (x) => x.id === BK.hl : (x) => isMeBk(x, r);
const bkAll = (r) => r.phases.flatMap((p) => { const pool = bkpIsPool(p), pk = bkpKind(p); return p.groups.flatMap((g) => g.sets.map((s) => ({ ...s, pname: p.name, gid: g.id, pid0: p.id, pool, pk }))); });
function bkStatus(r) {          // (où en est le joueur suivi)
  const f = bkFocus(r), mine = bkAll(r).filter((s) => s.slots.some((x) => x && f(x)));
  if (!mine.length) return null;
  const who = mine[0].slots.find((x) => x && f(x)), opp = (s) => s.slots.find((x) => x && !f(x));
  const live = mine.find((s) => s.state === "live"), next = mine.filter((s) => s.state === "next").sort((a, b) => !!opp(b) - !!opp(a) || Math.abs(a.round) - Math.abs(b.round))[0];
  const done = mine.filter((s) => s.state === "done"), lost = done.filter((s) => s.winner && s.winner !== who.id), lostE = lost.filter((s) => !s.pool);
  const dbl = bkAll(r).some((s) => s.round < 0 && !s.pool);            // (double élimination : il faut perdre en losers, ou deux fois ; 🔁 v84 : une défaite de poule n'élimine pas)
  const out = !live && !next && (lostE.some((s) => s.round < 0) || lostE.length >= 2 || (lostE.length > 0 && !dbl) || (r.state === "done" && mine.every((s) => s.pool)));
  return { who, set: live || next || null, kind: live ? "live" : next ? "next" : out ? "out" : done.length ? "wait" : "none", opp: (live || next) ? opp(live || next) : null, w: done.length - lost.length, l: lost.length };
}
const bkKey = (st) => st ? `${st.kind}:${st.set?.id || ""}:${st.opp?.id || ""}` : "";
async function refreshBracket(auto) {
  if (!BK || BK.busy) return;
  const eid = BK.eid, old = BK.data, before = old ? bkKey(bkStatus(old)) : null;
  BK.busy = true; const cd = $("#bk-cd"); if (cd) cd.textContent = "lecture…";
  try {
    const r = await loadBracket(eid);
    if (BK?.eid !== eid) return;
    if (old) { const o = new Map(bkAll(old).map((s) => [s.id, s.state])); BK.fresh = new Set(bkAll(r).filter((s) => s.state === "done" && o.has(s.id) && o.get(s.id) !== "done").map((s) => s.id)); }
    BK.data = r; D.brackets = Object.fromEntries(Object.entries({ ...(D.brackets || {}), [eid]: r }).slice(-5)); save();
    const st = bkStatus(r);
    if (old && before !== null && bkKey(st) !== before && st) {
      const nm = BK.hl ? st.who.name : "Toi", o = st.opp?.name;
      const msg = st.kind === "live" ? `${nm} : ${st.set.pool ? "match de poule lancé" : "set lancé"}${o ? " contre " + o : ""} (${bkLab(st.set.label)})` : st.kind === "next" ? (o ? `${nm} : prochain adversaire ${o} (${bkLab(st.set.label)})` : `${nm} : en attente du prochain set`)
        : st.kind === "out" ? `${nm} : éliminé·e (${st.w}–${st.l} en sets)` : `${nm} : set terminé`;
      alertMe(r.name, msg);
    }
    if (BK.fresh.size && auto) toast(`📡 ${BK.fresh.size} nouveau(x) résultat(s)`);
  } catch (e) {
    if (BK?.eid !== eid) return;
    if (!BK.data) { BK.busy = false; return sheet(`<h2>🏆 ${esc(BK.title)}</h2><div class="card">⚠ ${esc(e.message)}</div><div class="btns">${closeBtn()}</div>`); }
    if (!auto) toast(e.message + " (dernière version gardée)", true);
  } finally { if (BK?.eid === eid) { BK.busy = false; BK.next = Date.now() + BK_EVERY(); } }
  if (BK?.eid === eid && CUR === BKDRAW && !$("#sheet-back").hidden) { const w = $(".bk-wrap")?.scrollLeft, wt = $(".bk-wrap")?.scrollTop, t = $("#sheet").scrollTop; drawBracket(); if ($(".bk-wrap") && w != null) { $(".bk-wrap").scrollLeft = w; $(".bk-wrap").scrollTop = wt; } $("#sheet").scrollTop = t; }
}
setInterval(() => {
  if (!BK || CUR !== BKDRAW || $("#sheet-back").hidden || !BK.data || BK.data.state === "done") return;
  const cd = $("#bk-cd"); if (!BK.live) { if (cd) cd.textContent = "en pause"; return; }
  const left = Math.max(0, Math.ceil((BK.next - Date.now()) / 1000));
  if (cd && !BK.busy) cd.textContent = `maj dans ${left} s`;
  if (!left && !document.hidden) refreshBracket(true);
}, 1000);
document.addEventListener("visibilitychange", () => { if (!document.hidden && BK && CUR === BKDRAW && BK.live && BK.data?.state !== "done" && !$("#sheet-back").hidden) refreshBracket(true); });
function bkBanner(r) {
  if (r.state === "done" && !BK.hl) return "";
  const st = bkStatus(r); if (!st) return "";
  const nm = BK.hl ? esc(st.who.name) : "Toi", s = st.set, o = st.opp;
  const sc = (x) => x?.score == null ? "" : x.score;
  const go = s ? ` <button class="btn small" data-act="bk-go" data-id="${esc(s.id)}">🎯 Voir</button>` : "";
  const scoutB = o && /^\d+$/.test(o.pid || "") ? `<button class="btn small" data-scout="${esc(o.pid)}" data-name="${esc(o.name)}">🔭 Scouter</button>` : "";
  const body = st.kind === "live" ? `<b>🔴 ${s.pk === "swiss" ? "Ronde suisse en cours" : s.pool ? "Match de poule en cours" : "Set en cours"}</b> · ${esc(bkLab(s.label))}<div class="bk-vs">${nm} <b>${sc(s.slots.find((x) => x && x !== o))}–${sc(o)}</b> ${esc(o?.name || "?")}</div>`
    : st.kind === "next" ? `<b>⏭ ${s.pk === "swiss" ? "Prochaine ronde suisse" : s.pool ? "Prochain match de poule" : "Prochain set"}</b> · ${esc(bkLab(s.label))}${s.pname && r.phases.length > 1 ? " · " + esc(s.pname) : ""}<div class="bk-vs">${nm} vs ${o ? `<b>${esc(o.name)}</b>${o.seed ? ` <span class="muted">(seed ${o.seed})</span>` : ""}` : '<span class="muted">adversaire pas encore connu</span>'}</div>`
    : st.kind === "out" ? `<b>${BK.hl ? "Éliminé·e" : "Run terminée"}</b> · ${st.w}–${st.l} en sets` : st.kind === "wait" ? `<b>⏳ En attente</b> · ${st.w}–${st.l} en sets pour l'instant` : `<b>${nm}</b> : pas encore de set`;
  return `<div class="card bk-live ${st.kind}">${BK.hl ? `<div class="muted small">⭐ Suivi : ${esc(st.who.name)} · <a href="#" data-act="bk-me">revenir à moi</a></div>` : ""}${body}${go || scoutB ? `<div class="btns" style="margin-top:6px">${go}${scoutB}</div>` : ""}</div>`;
}
/* 🎭 v141 : les persos d'un joueur dans un set : ceux joués s'ils sont notés, sinon ses mains (estompés) envoyés par le Hub */
function bkChars(s, x, r) {
  const real = (s.chars || {})[x.id] || [];
  if (real.length) return `<span class="bk-ch">${real.slice(0, 2).map((c) => ci(c, "xs")).join("")}</span>`;
  const m = (r.mains || {})[x.id] || (r.mains || {})[x.pid] || (D.mains || {})[x.pid] || [];
  return m.length ? `<span class="bk-ch bk-mn">${m.slice(0, 2).map((c) => ci(c, "xs")).join("")}</span>` : "";
}
const isMeBk = (x, r) => !!r.me && (x.pid === r.me || x.id === r.me);
/* 🌳 v46 : chaque set à sa vraie place dans l'arbre. Avec 25 joueurs (pas une puissance de 2), le 1er tour a des trous :
   on suit les liens « ce slot vient de tel set » (start.gg : prereqId ; sinon on les déduit des vainqueurs) et chaque set
   se met en face de ceux qui le nourrissent. Renvoie null si ce n'est pas un arbre (round robin…) : ancien rendu. */
function bkTreeLayout(list, keys, cmp) {
  const byId = new Map(list.map((s) => [s.id, s])), kids = new Map(list.map((s) => [s.id, []])), parent = new Map();
  const hasPre = list.some((s) => (s.pre || []).some(Boolean)), A = (s) => Math.abs(s.round);
  for (const s of list) for (let i = 0; i < 2; i++) {
    let c = null;
    if (hasPre) c = s.pre?.[i] ? byId.get(String(s.pre[i])) || null : null;
    else { const x = s.slots[i]; if (x) c = list.filter((o) => A(o) < A(s) && o.winner === x.id && o.slots.some((y) => y && y.id === x.id)).sort((a, b) => A(b) - A(a))[0] || null; }
    if (c && A(c) < A(s) && !parent.has(c.id)) { parent.set(c.id, s.id); kids.get(s.id).push(c); }
  }
  const last = keys[keys.length - 1], roots = list.filter((s) => !parent.has(s.id));
  if (keys.length < 2 || !parent.size || roots.some((s) => s.round !== last)) return null;
  let n = 0; const y = new Map();
  const walk = (s) => { const k = kids.get(s.id); if (!k.length) { y.set(s.id, n++ + 0.5); return; } k.forEach(walk); y.set(s.id, k.reduce((a, c) => a + y.get(c.id), 0) / k.length); };
  roots.sort(cmp).forEach(walk);
  /* v90 : un arbre incohérent (lu en plein milieu d'une mise à jour de start.gg) : pas de placement en arbre plutôt
     qu'un set dessiné hors de sa colonne ; la lecture suivante remet l'arbre */
  const ok = list.every((s) => { const v = y.get(s.id); return Number.isFinite(v) && v > 0 && v < n; })
    && keys.every((k) => { const ys = list.filter((s) => s.round === k).map((s) => y.get(s.id)).sort((a, b) => a - b); return ys.every((v, i) => !i || v - ys[i - 1] > 0.99); });
  if (!ok) return null;
  return { units: n, y, kids, roots };
}
/* une colonne placée : chaque set centré sur sa hauteur dans l'arbre, et les traits vers ceux de la colonne d'avant */
function bkPlaced(sets, L, U, gap, prev, draw) {
  const H = L.units * U, lines = [];
  for (const s of sets) for (const c of L.kids.get(s.id) || []) if (prev.has(c.id)) { const a = L.y.get(c.id) * U, b = L.y.get(s.id) * U; lines.push(`M0 ${a} H${gap / 2} V${b} H${gap}`); }
  const svg = lines.length ? `<svg class="bk-lines" width="${gap}" height="${H}" style="left:-${gap}px"><path d="${lines.join(" ")}"/></svg>` : "";
  return `<div class="bk-sets bk-abs" style="height:${H}px">${svg}${sets.map((s) => `<div class="bk-slot" style="top:${(L.y.get(s.id) - 0.5) * U}px;height:${U}px">${draw(s)}</div>`).join("")}</div>`;
}
function drawBracket() {
  const r = BK?.data, dk = `${BK?.eid}|${BK?.phase}|${BK?.group}`;
  SHEET_KEEP = !!r && !$("#sheet-back").hidden && BK.drawn === dk && CUR === BKDRAW; if (r) BK.drawn = dk;
  if (!r) return sheet(`<h2>🏆 ${esc(BK.title)}</h2><div class="card muted">Lecture du bracket…</div><div class="btns">${closeBtn()}</div>`);
  CUR = BKDRAW;
  const meIn = (g) => g.sets.some((s) => s.slots.some((x) => x && isMeBk(x, r))) || (!!r.me && (g.focus || []).includes(String(r.me)));
  if (!r.phases.some((p) => p.id === BK.phase)) { const ph = r.phases.slice().reverse().find((p) => p.groups.some(meIn)) || r.phases[r.phases.length - 1]; BK.phase = ph?.id; BK.group = (ph?.groups.find(meIn) || ph?.groups[0])?.id; }
  const ph = r.phases.find((p) => p.id === BK.phase), g = ph?.groups.find((x) => x.id === BK.group) || ph?.groups[0];
  const gWait = g && g.lazy && bkGroupFill(r, g);             // (🧩 v144 : la poule lue en entier)
  const isGF = (s) => s.round > 0 && /grand/i.test(s.label);
  /* 🔮 v133 : la run prévue (bk_proj.js) de toi ou du joueur suivi, dans ce tableau : winners, puis losers */
  const projOn = D.cfg.bkProj !== false, pool0 = ph && g && bkpIsPool(ph);
  if (projOn && BK.projOf !== r) { BK.projOf = r; BK.projAll = bkjMulti(r.phases, bkpIsPool); }      // (v137 : la prévision continue de phase en phase)
  const pr = projOn && g && !pool0 ? BK.projAll.get(`${ph.id}|${g.id}`) || bkjAll(g.sets, g.byes || []) : null;
  const steps = projOn && g && !pool0 && (BK.hl || r.me) ? bkjRun(g.sets, bkFocus(r), g.byes || [], pr) : null;
  const who = BK.hl ? (g?.sets.flatMap((s) => s.slots).find((x) => x && x.id === BK.hl)?.name || "Joueur suivi") : "Toi";
  const sk = `${r.at}|${BK.hl || "me"}|${Object.keys(BK.gsets || {}).length}`;      // (🎲 v145 : les probabilités, une fois par lecture)
  if (steps?.length && BK.simKey !== sk) { BK.simKey = sk; BK.sim = bkjSim(r, bkpIsPool, bkFocus(r), { n: 250, youMe: (x) => isMeBk(x, r), h2h: bkjH2H(D.sets) }); }
  const fin = r.phases.filter((p) => !bkpIsPool(p)).length <= 1 || (ph?.groups || []).some((x) => x.sets.some((s) => s.round >= 99));
  const strip = !projOn || !g || pool0 ? "" : steps?.length ? bkjHTML(steps, { who, goAttr: "data-bkjgo", planAttr: "data-plan", sim: BK.sim, simLine: bkjSimLine(BK.sim, `${ph.id}|${g.id}`, fin) }) : `<div class="bkj"><div class="bkj-h">🔮 <b>Run prévue</b> : tout le tableau est rempli (🔮), la meilleure seed gagnant chaque set à venir (↗ = vainqueur prévu). ${steps ? (BK.hl ? esc(who) + " n'est pas dans ce tableau." : "Tu n'es pas dans ce tableau.") : "Touche un joueur pour voir sa run."}</div></div>`;
  const col = (lab, l) => `<div class="bk-col"><div class="bk-rd">${esc(lab)}</div><div class="bk-sets">${l.map(bkSet).join("")}</div></div>`;
  const cmp = (a, b) => a.ident.length - b.ident.length || a.ident.localeCompare(b.ident) || (a.order || 0) - (b.order || 0);
  const side = (pos) => { const m = new Map(); for (const s of (g?.sets || [])) if ((pos ? s.round > 0 : s.round < 0) && !isGF(s)) { if (!m.has(s.round)) m.set(s.round, []); m.get(s.round).push(s); }
    const keys = [...m.keys()].sort((a, b) => Math.abs(a) - Math.abs(b)), L = bkTreeLayout([...m.values()].flat(), keys, cmp), U = 70, GAP = 14;
    let prev = new Set();
    const cols = keys.map((k) => { const l = m.get(k).sort(cmp);
      if (!L) return col(bkLab(l[0].label), l);
      const html = `<div class="bk-col"><div class="bk-rd">${esc(bkLab(l[0].label))}</div>${bkPlaced(l, L, U, GAP, prev, bkSet)}</div>`; prev = new Set(l.map((x) => x.id)); return html; });
    if (pos) (g?.sets || []).filter(isGF).sort((a, b) => /reset/i.test(a.label) - /reset/i.test(b.label) || a.id.localeCompare(b.id, undefined, { numeric: true })).forEach((s, i) => {
      const lab = i ? "Grande finale (reset)" : "Grande finale";
      if (!L) return cols.push(col(lab, [s]));
      const yy = L.roots.reduce((a, r) => a + L.y.get(r.id), 0) / L.roots.length, G = { units: L.units, y: new Map([[s.id, yy]]), kids: new Map() };
      cols.push(`<div class="bk-col"><div class="bk-rd">${esc(lab)}</div>${bkPlaced([s], G, U, GAP, new Set(), bkSet)}</div>`); });
    return cols.join(""); };
  const bkSet = (s) => {
    const me = s.slots.some((x) => x && isMeBk(x, r)), on = BK.hl && s.slots.some((x) => x && x.id === BK.hl), inRun = !!steps && steps.some((t) => t.s.id === s.id);
    const pw = bkjWin(pr, s), filled = !!pr && [0, 1].some((i) => bkjSlot(pr, s, i));
    const row = (x, i) => { const pj = !x && bkjSlot(pr, s, i);
      if (pj) return `<div class="bk-p pj ${isMeBk(pj, r) ? "me" : ""}" data-bkp="${esc(pj.id)}"><span class="bk-seed">${pj.seed ?? ""}</span><span class="bk-pjm">🔮</span><span class="bk-name">${esc(pj.name)}</span>${bkChars(s, pj, r)}<b class="bk-sc">${pw === pj.id ? "↗" : ""}</b></div>`;
      if (!x) return '<div class="bk-p empty"><span class="bk-seed"></span><span class="bk-name">—</span></div>';
      const done = s.state === "done", win = done && s.winner === x.id, lose = done && s.winner && !win, sc = x.score == null ? (win ? "✓" : pw === x.id ? "↗" : "") : x.score < 0 ? "DQ" : x.score;
      return `<div class="bk-p ${win ? "win" : ""} ${pw === x.id ? "pw" : ""} ${lose ? "lose" : ""} ${isMeBk(x, r) ? "me" : ""}" data-bkp="${esc(x.id)}"><span class="bk-seed">${x.seed ?? ""}</span><span class="bk-name">${esc(x.name)}</span>${bkChars(s, x, r)}<b class="bk-sc">${sc}</b></div>`; };
    return `<div class="bk-set ${me ? "me" : ""} ${on ? "on" : ""} ${inRun && !on && !me ? "run" : ""} ${filled ? "proj" : ""} ${s.state} ${BK.hl && !on && !inRun ? "dim" : ""} ${BK.fresh?.has(s.id) ? "fresh" : ""}" data-bks="${esc(s.id)}">${s.state === "live" ? '<span class="bk-dot">● en cours</span>' : ""}${row(s.slots[0], 0)}${row(s.slots[1], 1)}</div>`; };
  const pool = ph && g && bkpIsPool(ph), kind = pool ? bkpKind(ph) : "";
  const w = pool ? "" : side(true), l = pool ? "" : side(false), st = { done: "terminé", live: "en cours", next: "à venir" }[r.state];
  let pv = "";
  if (pool) {                                   // 🔁 v84 : poule / suisse : ton point, le classement, la grille, puis les sets par tour
    const m = new Map(); for (const s of g.sets) { const k = Math.abs(s.round) || 1; if (!m.has(k)) m.set(k, []); m.get(k).push(s); }
    const cols = [...m.keys()].sort((a, b) => a - b).map((k) => col(bkpRoundLabel(kind, k), m.get(k).sort(cmp))).join("");
    pv = `<div class="card bkp-wrap">${bkpHTML(r, ph, g, { isMe: (x) => isMeBk(x, r), hl: BK.hl, kind })}</div>`
      + (kind === "rr" ? `<details class="bkp-sets" ${BK.poolOpen ? "open" : ""}><summary>Les sets, tour par tour</summary><div class="bk-wrap"><div class="bk-cols">${cols}</div></div></details>`
        : `<div class="bk-sname">Rondes</div><div class="bk-wrap"><div class="bk-cols">${cols}</div></div>`);
  }
  sheet(`<h2 style="margin-bottom:2px">🏆 ${esc(r.name)}</h2><div class="muted small">${esc(r.tournament || BK.title)} · <b>${st}</b> · lu ${ago(new Date(r.at * 1000).toISOString())} · <a href="#" data-act="bk-refresh">actualiser</a></div>
    ${r.state !== "done" ? `<div class="bk-direct small"><button class="stage ${BK.live ? "on" : ""}" data-act="bk-live">📡 Direct ${BK.live ? "activé" : "en pause"}</button> <span class="muted" id="bk-cd">${BK.busy ? "lecture…" : BK.live ? "" : "en pause"}</span></div>` : ""}
    ${bkBanner(r)}
    ${(r.events || []).length > 1 ? `<div class="chips bk-evs"><span class="muted small">Brackets :</span>${r.events.map((x) => `<button class="stage ${x.id === String(BK.eid) ? "on" : ""}" data-act="bk-ev" data-id="${esc(x.id)}" data-name="${esc(x.name)}">${esc(x.name)}</button>`).join("")}</div>` : ""}
    ${r.phases.length > 1 || pool ? `<div class="chips">${r.phases.map((p) => `<button class="stage ${p.id === ph.id ? "on" : ""}" data-act="bk-ph" data-id="${esc(p.id)}">${esc(p.name)}${bkpPill(p) ? ` <span class="bkp-pill ${bkpKind(p)}">${bkpPill(p)}</span>` : ""}${p.groups.some(meIn) ? " ★" : ""}</button>`).join("")}</div>` : ""}
    ${ph && ph.groups.length > 1 ? `<div class="chips">${ph.groups.map((x) => `<button class="stage ${x.id === g.id ? "on" : ""}" data-act="bk-g" data-id="${esc(x.id)}">${esc(x.name || "Poule")}${meIn(x) ? " ★" : ""}</button>`).join("")}</div>` : ""}
    ${w || l ? `<div class="bk-tools"><button class="btn small" data-act="bk-mine" ${bkTarget(r) ? "" : "disabled"}>🎯 ${BK.hl ? "Suivi" : "Moi"}</button><button class="btn small bk-pj ${projOn ? "on" : ""}" data-act="bk-proj">🔮 Run prévue</button><span class="grow"></span>
      <button class="btn small" data-act="bk-z" data-z="-1" aria-label="Dézoomer">－</button><span class="bk-zv muted small" id="bk-zv">${Math.round((BK.z || 1) * 100)} %</span><button class="btn small" data-act="bk-z" data-z="1" aria-label="Zoomer">＋</button><button class="btn small" data-act="bk-fit">⤢ Tout voir</button></div>` : ""}
    ${strip}${pv}${pool ? "" : `<div class="bk-wrap ${(g?.sets.length || 0) > 120 ? "bk-big" : ""}"><div class="bk-zoom" style="zoom:${BK.z || 1}">${w ? `<div class="bk-sname">Winners</div><div class="bk-cols">${w}</div>` : ""}${l ? `<div class="bk-sname">Losers</div><div class="bk-cols">${l}</div>` : ""}</div>${!w && !l ? `<div class="muted small">${gWait ? "⏳ Lecture de cette poule en entier sur start.gg (gros tournoi)…" : "Pas encore de sets."}</div>` : ""}</div>`}
    <div class="muted small">Touche un joueur pour suivre son parcours. Glisse pour te déplacer, pince pour zoomer.</div><div class="btns">${closeBtn()}</div>`);
  bkPinch();
}
/* 🎯 v47 : centrer sur mon set (celui en cours / à venir, sinon le dernier joué), ou sur celui du joueur suivi */
function bkTarget(r) {
  const st = bkStatus(r); if (st?.set) return st.set;
  const f = bkFocus(r), mine = bkAll(r).filter((s) => s.slots.some((x) => x && f(x)));
  return mine.sort((a, b) => (b.round < 0) - (a.round < 0) || Math.abs(b.round) - Math.abs(a.round))[0] || null;   // (le dernier joué : en losers d'abord, c'est toujours après le winners)
}
function bkCenter(id, smooth = true) {
  const s = bkAll(BK.data).find((x) => x.id === id); if (!s) return;
  if (BK.phase !== s.pid0 || BK.group !== s.gid) { BK.phase = s.pid0; BK.group = s.gid; drawBracket(); }
  const pm = s.pool && $("#sheet .bkp-me");                                // (🔁 v84 : en poule, ton point en haut)
  if (pm) { pm.scrollIntoView({ block: "center", behavior: smooth ? "smooth" : "auto" }); pm.classList.add("pulse"); return setTimeout(() => pm.classList.remove("pulse"), 1600); }
  const n = $(`#sheet [data-bks="${CSS.escape(s.id)}"]`); if (!n) return;
  n.scrollIntoView({ block: "center", inline: "center", behavior: smooth ? "smooth" : "auto" }); n.classList.add("pulse"); setTimeout(() => n.classList.remove("pulse"), 1600);
}
/* 🔍 v47 : zoom du bracket (pincer à deux doigts, ou － / ＋ / ⤢ Tout voir), gardé tant que le bracket est ouvert */
document.addEventListener("toggle", (e) => { if (BK && e.target.matches?.(".bkp-sets")) BK.poolOpen = e.target.open; }, true);
const BK_ZMIN = 0.2, BK_ZMAX = 1.6;
function bkZoom(z, cx) {
  const wrap = $(".bk-wrap"), box = $(".bk-zoom"); if (!wrap || !box) return;
  const old = BK.z || 1; z = Math.min(BK_ZMAX, Math.max(BK_ZMIN, Math.round(z * 100) / 100)); if (z === old) return;
  cx = cx ?? wrap.clientWidth / 2;
  const x = (wrap.scrollLeft + cx) / old;
  BK.z = z; box.style.zoom = z; wrap.scrollLeft = x * z - cx;
  const v = $("#bk-zv"); if (v) v.textContent = Math.round(z * 100) + " %";
}
function bkFit() {
  const wrap = $(".bk-wrap"), box = $(".bk-zoom"); if (!wrap || !box) return;
  const natural = Math.max(...[...box.querySelectorAll(".bk-cols")].map((c) => c.getBoundingClientRect().width)) / (BK.z || 1);   // (largeur à 100 %)
  bkZoom(Math.floor(100 * Math.min(1, (wrap.clientWidth - 4) / natural)) / 100); wrap.scrollLeft = 0;
}
function bkPinch() {
  const wrap = $(".bk-wrap"); if (!wrap || wrap.dataset.pinch) return; wrap.dataset.pinch = "1";
  let p = null;
  const dist = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  wrap.addEventListener("touchstart", (e) => { if (e.touches.length === 2) { p = { d: dist(e.touches), z: BK.z || 1 }; e.preventDefault(); } }, { passive: false });
  wrap.addEventListener("touchmove", (e) => {
    if (!p || e.touches.length !== 2) return; e.preventDefault();
    const r = wrap.getBoundingClientRect(), cx = (e.touches[0].clientX + e.touches[1].clientX) / 2 - r.left;
    bkZoom(p.z * dist(e.touches) / p.d, cx);
  }, { passive: false });
  const end = (e) => { if (p && e.touches.length < 2) p = null; };
  wrap.addEventListener("touchend", end); wrap.addEventListener("touchcancel", end);
}
const bkLab = (s) => String(s || "").replace(/^(Winners|Losers) /, "").replace("Round", "Tour").replace("Quarter-Final", "Quart").replace("Semi-Final", "Demie").replace("Final", "Finale");

/* ------------------------------------------------------------ 🏟 mode tournoi : la run se met à jour seule, avec des alertes */
/* (v201) la fin d'un tournoi : sa date de fin (start.gg, Shobu) + 6 h, sinon le lendemain du début. Avant, il restait « en cours » 3 jours. */
const tourEnd = (u) => (((u.end || 0) > (u.start || 0) ? u.end : (u.start || 0) + 86400) * 1000) + 6 * 3600e3;
const runDone = (u) => { const rs = u.events.filter(liveOk).map((ev) => (D.live || {})[ev.eid]); return rs.length > 0 && rs.every((r) => r && r.state === "COMPLETED"); };
function liveTournaments() {
  const t = Date.now();
  return ups().filter((u) => (u.start || 0) * 1000 <= t && t < tourEnd(u) && u.events.some(liveOk) && !runDone(u));
}
const nextKey = (r) => (r?.sets || []).filter((x) => x.res === "next" || x.res === "live" || x.res === "called").map((x) => x.res + ":" + (x.pid || x.name)).join("|");
/* 🔥 v57 : ce qui a changé depuis la dernière lecture, en une alerte : le set fini, puis la suite (appelé, lancé, prochain, éliminé) */
function runNews(before, r) {
  const k = (x) => x.id || x.label + "|" + x.name, was = new Map((before.sets || []).map((x) => [k(x), x])), parts = [];
  for (const x of r.sets) { const b = was.get(k(x)); if ((x.res === "w" || x.res === "l") && b && b.res !== x.res) parts.push(`${x.res === "w" ? "✅ Victoire" : "❌ Défaite"} ${x.score} contre ${x.name}`); }
  const nx = r.sets.find((x) => x.res === "called") || r.sets.find((x) => x.res === "live") || r.sets.find((x) => x.res === "next" && x.name !== "À déterminer"), lab = (x) => dayLab(x.label);
  let pid = "";
  if (r.out && !before.out) { const W = r.sets.filter((x) => x.res === "w").length, L = r.sets.filter((x) => x.res === "l").length; parts.push(`🏁 Éliminé · ${W}–${L} en sets : ton bilan est prêt`); }
  else if (nx && nx.res === "called" && was.get(k(nx))?.res !== "called") { parts.push(`📣 Ton set contre ${nx.name} est appelé (${lab(nx)})`); pid = nx.pid; }
  else if (nx && nextKey(before) !== nextKey(r)) { parts.push(nx.res === "live" ? `Ton set contre ${nx.name} est lancé (${lab(nx)})` : `Prochain adversaire : ${nx.name} (${lab(nx)})`); pid = nx.pid; }
  return { text: parts.join(" → "), pid };
}
async function pollLive() {
  if (document.hidden || (!D.cfg.sgToken && !hubOk())) return;
  const lt = liveTournaments(); if (!lt.length) return;
  for (const u of lt) for (const ev of u.events) {
    if (!liveOk(ev)) continue;
    const before = (D.live || {})[ev.eid];
    let r; try { r = await liveRun(ev); } catch (_) { continue; }
    if (before) { const m = runNews(before, r); if (m.text) { alertMe(u.name, m.text); if (m.pid) scout(m.pid).catch(() => {}); } }
    const el = $(`#live-${CSS.escape(ev.eid)}`); if (el) el.innerHTML = liveHTML(r, stats(allSets()));
    if (CUR === DAYDRAW && DAY === u.tid && !$("#sheet-back").hidden) { sheetDay(u.tid, true); dayFetch(u, u.events.filter((x) => x.me), false); }
  }
  if (D.tab === "home" && $("#sheet-back").hidden) render();
}
function alertMe(title, body) {
  try { navigator.vibrate?.([200, 100, 200]); } catch (_) {}
  toast("🏟 " + body);
  window.__alerts = (window.__alerts || []).concat(body);
  if ("Notification" in window && Notification.permission === "granted" && navigator.serviceWorker?.controller)
    navigator.serviceWorker.ready.then((reg) => reg.showNotification(title, { body, icon: "icon-v2-192.png", badge: "icon-v2-192.png", tag: "sigo-run", renotify: true })).catch(() => {});
}
/* ⏱ v57 : toutes les 20 s quand un de tes sets approche (appelé, en cours, prochain, en attente), sinon chaque minute */
const runHot = () => liveTournaments().some((u) => u.events.some((ev) => { const r = (D.live || {})[ev.eid]; return r && !r.out && r.state !== "COMPLETED" && r.sets.some((x) => ["live", "next", "called", "wait"].includes(x.res)); }));
const pollDelay = () => +localStorage.getItem("sigo.dev.poll") || (runHot() ? 20000 : 60000);
(function pollLoop() { setTimeout(async () => { try { await pollLive(); } catch (_) {} pollLoop(); }, pollDelay()); })();
document.addEventListener("visibilitychange", () => { if (!document.hidden) pollLive(); });

/* ------------------------------------------------------------ 📥 le scouting préparé d'avance (lisible hors ligne) */
let prefetching = false;
async function prefetchScouts() {
  if (prefetching || !D.cfg.sgToken) return;
  prefetching = true;
  const want = new Map();
  for (const u of ups()) for (const ev of u.events) {
    if ((u.start || 0) * 1000 > Date.now()) (bracketPath(ev) || []).forEach((r) => /^\d+$/.test(r.e?.pid || "") && want.set(r.e.pid, r.e.tag || r.e.name));
    const r = (D.live || {})[ev.eid]; (r?.sets || []).filter((x) => (x.res === "next" || x.res === "live") && x.pid).forEach((x) => want.set(x.pid, x.name));
  }
  for (const p of Object.values(D.prep || {})) for (const o of p.opps || []) if (/^\d+$/.test(o.pid || "")) want.set(o.pid, o.name);     // (🎯 v157 : la prépa du Hub)
  let n = 0;
  for (const [pid] of [...want].slice(0, 14)) {
    if (D.scout[pid] && now() - D.scout[pid].at < 24 * 3600) continue;
    try { await scout(pid, true); n++; } catch (_) { break; }
    await new Promise((r) => setTimeout(r, 700));
  }
  prefetching = false;
  if (n) { status(`📥 Scouting préparé : ${n} fiche(s), lisible(s) sans réseau.`); setTimeout(() => status(""), 4000); }
}

/* ------------------------------------------------------------ 🗺 l'assistant de stages */
const DEF_STARTERS = ["Battlefield", "Final Destination", "Pokémon Stadium 2", "Smashville", "Town and City"];
const DEF_CPS = ["Small Battlefield", "Kalos Pokémon League", "Hollow Bastion", "Yoshi's Story"];
const starters = () => D.cfg.starters?.length ? D.cfg.starters : DEF_STARTERS;
const counterpicks = () => D.cfg.cps?.length ? D.cfg.cps : DEF_CPS;
function stageStats(char) {
  const all = new Map(), vs = new Map();
  const add = (m, k, w) => { const x = m.get(k) || { w: 0, l: 0 }; w ? x.w++ : x.l++; m.set(k, x); };
  for (const s of allSets()) if (!s.dq) for (const g of games(s)) {
    if (!g.stage || g.win == null) continue;
    add(all, g.stage, g.win); if (char && charName(g.opp) === char) add(vs, g.stage, g.win);
  }
  return { all, vs };
}
function stageScore(name, ss) {   // (lissé : 1 victoire sur 1 ne vaut pas 100 %)
  const v = ss.vs.get(name), a = ss.all.get(name);
  if (v && v.w + v.l >= 2) return { s: (v.w + 1) / (v.w + v.l + 2), src: "vs", x: v };
  if (a && a.w + a.l >= 2) return { s: (a.w + 1) / (a.w + a.l + 2), src: "all", x: a };
  return { s: null };
}
function stageBlock(char) {
  const chars = [...new Set(Object.values(D.chars))].sort();
  const ss = stageStats(char), pool = [...new Set([...starters(), ...counterpicks()])];
  const scored = pool.map((n) => ({ n, ...stageScore(n, ss) })).filter((x) => x.s != null);
  const asc = scored.slice().sort((a, b) => a.s - b.s), half = Math.ceil(asc.length / 2);
  const bans = asc.slice(0, Math.min(2, half)).filter((x) => x.s < .5 || asc.length > 1);                     // (les plus faibles…
  const picks = asc.slice().reverse().filter((x) => !bans.includes(x) && x.s >= .5).slice(0, 2);            //  …et les meilleures, jamais les mêmes)
  const line = (x) => `<b>${esc(x.n)}</b> <span class="muted small">${x.x.w}-${x.x.l}${x.src === "all" ? " (tous persos)" : ""}</span>`;
  return `<div class="card stages" data-char="${esc(char)}"><h3>🗺 Stages ${char ? `contre ${esc(char)}` : ""}</h3>
    <select class="stage-char" aria-label="Personnage adverse"><option value="">(tous les persos)</option>${chars.map((c) => `<option ${c === char ? "selected" : ""}>${esc(c)}</option>`).join("")}</select>
    ${scored.length ? `${bans.length ? `<div class="small" style="margin-top:8px">🚫 À bannir : ${bans.map(line).join(" · ")}</div>` : ""}${picks.length ? `<div class="small" style="margin-top:4px">✅ Counterpick : ${picks.map(line).join(" · ")}</div>` : ""}`
      : '<div class="muted small" style="margin-top:8px">Pas assez de games avec le stage renseigné pour conseiller (2 games par stage au moins). Le strike marche quand même.</div>'}
    <div class="small muted" style="margin-top:10px">Strike des starters : touche un stage pour le barrer.</div>
    <div class="chips">${starters().map((n) => `<button class="stage" data-act="strike" data-stage="${esc(n)}">${esc(n)}</button>`).join("")}</div>
    <div class="small strike-hint"></div></div>`;
}
function strikeHint(box) {
  if (!box) return;
  const ss = stageStats(box.dataset.char), left = $$(".stage:not(.struck)", box).map((b) => b.dataset.stage);
  const h = $(".strike-hint", box);
  if (left.length <= 1) { h.innerHTML = left.length ? `➡ On joue sur <b>${esc(left[0])}</b>.` : ""; return; }
  const sc = left.map((n) => ({ n, ...stageScore(n, ss) })).filter((x) => x.s != null).sort((a, b) => a.s - b.s);
  h.innerHTML = sc.length ? `À barrer en priorité : <b>${esc(sc[0].n)}</b> <span class="muted">(${Math.round(sc[0].s * 100)} % estimé)</span> · ta meilleure : <b>${esc(sc[sc.length - 1].n)}</b>` : "";
}
document.addEventListener("change", (e) => {
  if (!e.target.matches(".stage-char")) return;
  const old = e.target.closest(".stages"); old.outerHTML = stageBlock(e.target.value);
});

/* ------------------------------------------------------------ 📤 partager la carte de résultat */
async function cardImage(t, st) {
  const W = 1080, H = 1080, c = document.createElement("canvas"); c.width = W; c.height = H; const x = c.getContext("2d");
  const img = (src) => new Promise((res) => { if (!src) return res(null); const i = new Image(); i.crossOrigin = "anonymous"; i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });
  const [banner, lg] = await Promise.all([img(t.tbanner), img(t.timg)]);
  const g = x.createLinearGradient(0, 0, W, H); g.addColorStop(0, "#12141c"); g.addColorStop(1, "#262b48"); x.fillStyle = g; x.fillRect(0, 0, W, H);
  const T = (s, X, Y, f, col = "#fff", al = "left") => { x.font = f; x.fillStyle = col; x.textAlign = al; x.fillText(s, X, Y); x.textAlign = "left"; };
  try {
    if (banner) { const r = Math.max(W / banner.width, 300 / banner.height); x.globalAlpha = .5; x.drawImage(banner, (W - banner.width * r) / 2, (300 - banner.height * r) / 2, banner.width * r, banner.height * r); x.globalAlpha = 1; }
    if (lg) { x.save(); x.beginPath(); x.roundRect(70, 220, 150, 150, 24); x.clip(); x.drawImage(lg, 70, 220, 150, 150); x.restore(); }
    c.toDataURL();                                                   // (une image sans CORS « tache » le canvas : on la retire)
  } catch (_) { x.fillStyle = g; x.fillRect(0, 0, W, H); }
  const fade = x.createLinearGradient(0, 200, 0, 330); fade.addColorStop(0, "rgba(18,20,28,0)"); fade.addColorStop(1, "#171a2a"); x.fillStyle = fade; x.fillRect(0, 200, W, 130);
  x.font = "800 52px system-ui, sans-serif"; let name = t.name; while (x.measureText(name).width > 760 && name.length > 8) name = name.slice(0, -2);
  T(name + (name !== t.name ? "…" : ""), 250, 300, "800 52px system-ui, sans-serif");
  T(`${fmtDate(t.ts)} · ${t.entrants || "?"} joueurs`, 252, 350, "400 30px system-ui, sans-serif", "#aab0c8");
  T(ordinal(t.place), 70, 580, "800 190px system-ui, sans-serif", "#e8a33d");
  T(`seed ${t.seed || "?"}${t.spr != null ? ` · ${t.spr > 0 ? "+" : ""}${t.spr} palier(s)` : ""} · ${t.w}-${t.l} en sets`, 76, 650, "500 32px system-ui, sans-serif", "#cfd4ea");
  let y = 740;
  for (const s of t.sets.slice().sort((a, b) => (a.ts || "").localeCompare(b.ts || "")).slice(0, 6)) {
    x.fillStyle = s.win ? "#4cc38a" : "#e5646e"; x.beginPath(); x.roundRect(70, y - 30, 48, 40, 8); x.fill();
    T(s.win ? "V" : "D", 94, y, "800 24px system-ui, sans-serif", "#12141c", "center");
    T(s.opp.slice(0, 26), 140, y, "600 32px system-ui, sans-serif"); T(`${s.score?.[0] ?? "?"}-${s.score?.[1] ?? "?"}`, 760, y, "400 30px system-ui, sans-serif", "#aab0c8");
    if (s.win && st.uf(s) > 0) T("UPSET", 1010, y, "700 24px system-ui, sans-serif", "#e8a33d", "right");
    y += 52;
  }
  const p = D.player; T(p ? (p.prefix ? p.prefix + " | " : "") + p.tag : "", 70, H - 50, "700 32px system-ui, sans-serif", "#cfd4ea");
  T("Smash Ultimate · start.gg", W - 70, H - 50, "400 24px system-ui, sans-serif", "#7c8199", "right");
  return new Promise((res) => c.toBlob(res, "image/png"));
}
async function shareCard(k) {
  const st = stats(allSets()), t = st.tours.find((x) => x.key === k); if (!t) return;
  toast("🖼 Préparation de l'image…");
  const blob = await cardImage(t, st), file = new File([blob], `Smash - ${t.name.replace(/[^\w\- ]+/g, "")}.png`, { type: "image/png" });
  window.__lastCard = blob.size;
  if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file], title: t.name, text: `${ordinal(t.place)} à ${t.name}` }); } catch (_) {} return; }
  const a = document.createElement("a"); a.href = URL.createObjectURL(file); a.download = file.name; document.body.appendChild(a); a.click(); a.remove();
  toast("💾 Image enregistrée dans tes téléchargements.");
}

/* ------------------------------------------------------------ le casier : GitHub privé, chiffré */
const enc = new TextEncoder(), dec = new TextDecoder();
const b64 = (bytes) => { let s = ""; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = (s) => Uint8Array.from(atob(String(s).replace(/\s+/g, "")), (c) => c.charCodeAt(0));
async function aesKey(pw, salt, iter) {
  const base = await crypto.subtle.importKey("raw", enc.encode(pw), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", salt, iterations: iter, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
async function encrypt(obj) {
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12)), iter = 150000;
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await aesKey(D.cfg.pass, salt, iter), enc.encode(JSON.stringify(obj))));
  return { sigo: 1, enc: "AES-256-GCM", kdf: "PBKDF2-SHA256", iter, salt: b64(salt), iv: b64(iv), data: b64(ct) };
}
async function decrypt(env) {
  try {
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(env.iv) }, await aesKey(D.cfg.pass, unb64(env.salt), env.iter || 150000), unb64(env.data));
    return JSON.parse(dec.decode(plain));
  } catch (_) { throw new Error("Déchiffrement impossible : le mot de passe n'est pas le même que dans le Hub."); }
}
async function gh(method, name, body) {
  let r;
  try {
    r = await fetch(`${GH()}/repos/${D.cfg.repo}/contents/${name}`, { method, cache: "no-store",
      headers: { Authorization: "Bearer " + D.cfg.ghToken, Accept: "application/vnd.github+json", ...(body ? { "Content-Type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
  } catch (_) { throw new Error("GitHub injoignable (réseau)."); }
  if (method === "GET" && r.status === 404) return null;
  if (method === "PUT" && (r.status === 409 || r.status === 422)) return { conflict: true };
  if (r.status === 401) throw new Error("Jeton GitHub refusé (⚙ Réglages).");
  if (r.status === 403 || r.status === 404) throw new Error("GitHub refuse l'accès au dépôt : vérifie son nom et les droits du jeton (Contents : lecture et écriture).");
  if (!r.ok) throw new Error("GitHub a répondu " + r.status);
  return r.json();
}
async function ghGet(name) { const d = await gh("GET", name); return d ? { obj: JSON.parse(dec.decode(unb64(d.content))), sha: d.sha } : { obj: null, sha: null }; }
const ghPut = (name, obj, sha, message) => gh("PUT", name, { message, content: b64(enc.encode(JSON.stringify(obj))), ...(sha ? { sha } : {}) });
function merge(flat, stamps, remote) {
  const out = {}, st = {}, doc = {}, t0 = now();
  for (const k of new Set([...Object.keys(flat), ...Object.keys(stamps), ...Object.keys(remote)])) {
    const lt = stamps[k] ?? (k in flat ? 1 : 0), r = remote[k];
    let t, v;
    if (r && +r.t > lt) { t = +r.t; v = r.v ?? null; } else { t = lt; v = k in flat ? flat[k] : null; }
    if (v == null && t0 - t > 180 * 86400) continue;
    st[k] = t; doc[k] = { t, v }; if (v != null) out[k] = v;
  }
  return [out, st, doc];
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
async function syncCloud() {
  const c = D.cfg;
  if (!c.repo || !c.ghToken || !c.pass) throw new Error("Synchro avec le Hub pas réglée (⚙ Réglages).");
  let got = 0, sent = 0;
  for (let attempt = 0; attempt < 3; attempt++) {
    const { obj, sha } = await ghGet("carnet.enc.json");
    const remote = obj ? ((await decrypt(obj)).entries || {}) : {};
    const [flat, st, doc] = merge(D.carnet.flat, D.carnet.stamps, remote);
    got = Object.keys({ ...flat, ...D.carnet.flat }).filter((k) => !same(flat[k], D.carnet.flat[k])).length;
    D.carnet = { flat, stamps: st }; save();
    sent = Object.keys(doc).filter((k) => !same(remote[k], doc[k])).length;
    if (!sent && obj) break;
    const r = await ghPut("carnet.enc.json", await encrypt({ v: 1, entries: doc }), sha, "Carnet Smash (depuis le téléphone)");
    if (!r.conflict) break;
    if (attempt === 2) throw new Error("Le Hub écrivait en même temps : réessaie.");
  }
  // l'instantané start.gg du Hub : pris s'il est plus récent que le nôtre
  const snap = await ghGet("hub.enc.json");
  let snapUsed = false;
  let snapShobu = null;
  if (snap.obj) {
    const s = await decrypt(snap.obj); snapShobu = s;
    if (s.watch && (s.watch.at || 0) >= (D.watch?.at || 0)) D.watch = s.watch;          // (📺 v116 : les tournois à suivre du Hub)
    if (s.prep) D.prep = s.prep;
    if (Array.isArray(s.wh_news)) D.whNews = s.wh_news;
    if (s.ultrank?.rows) D.ultrank = s.ultrank;                                            // (🌍 v184 : le classement mondial, lu par le Hub)                                   // (📰 v183 : les actus 40k lues par le Hub)                                                          // (🎯 v157 : tes adversaires probables, préparés par le Hub)
    if (typeof luSyncFrames === "function") await luSyncFrames(s).catch((e) => localStorage.setItem("sigo.frames.err", "Frame data : " + e.message));   // (v65 : la frame data gardée par le Hub)
    if (typeof sceneSync === "function") await sceneSync(s).catch(() => {});        // (🏅🎬 v156 : le classement local et les VODs du Hub)
    if (s.last_sync && (!D.lastSg || new Date(s.last_sync) > new Date(D.lastSg))) {
      D.sets = s.sets || D.sets; D.chars = Object.keys(s.chars || {}).length ? s.chars : D.chars; D.player = s.player || D.player; D.mains = s.mains || D.mains || {};
      if (s.charimg || s.avatars) D.media = { charimg: s.charimg || {}, avatars: s.avatars || {} };
      if (s.upcoming && s.upcoming.tournaments && (!D.upcoming || (s.upcoming.at || 0) > (D.upcoming.at || 0))) D.upcoming = s.upcoming;
      if (!c.profile && s.profile) c.profile = "https://www.start.gg/" + s.profile;
      if (!c.shobuUser && s.shobu_user) c.shobuUser = s.shobu_user;
      D.lastSg = new Date(s.last_sync).toISOString(); D.source = "hub"; snapUsed = true;
    }
  }
  if (snap.obj) {                                   // 🥋 les tournois Shobu (trouvés ou cochés dans le Hub) : toujours ceux du Hub
    const s = snapShobu;
    if (s?.upcoming?.tournaments) {
      const sh = s.upcoming.tournaments.filter((t) => t.src === "shobu");
      const mine = (D.upcoming?.tournaments || []).filter((t) => t.src !== "shobu");
      D.upcoming = { ...(D.upcoming || { at: s.upcoming.at, me: s.upcoming.me }), tournaments: [...mine, ...sh].sort((a, b) => (a.start || 0) - (b.start || 0)) };
    }
  }
  D.lastCloud = new Date().toISOString(); SBH.at = 0; save();      // (🥋 v135 : les brackets Shobu du Hub, relus à la prochaine demande)
  return { got, sent, snapUsed };
}
let cloudT = null;
function cloudSoon() { if (!D.cfg.repo || !D.cfg.ghToken || !D.cfg.pass) return; clearTimeout(cloudT); cloudT = setTimeout(() => syncCloud().then(() => render()).catch((e) => status("☁ " + e.message, true)), 4000); }
async function syncAll() {
  if ($("#sync").classList.contains("spin")) return;
  $("#sync").classList.add("spin"); status("Synchronisation…");
  const msgs = []; let err = false;
  if (D.cfg.repo && D.cfg.ghToken && D.cfg.pass) {
    try { const r = await syncCloud(); msgs.push(`☁ Hub : ${r.got} reçue(s), ${r.sent} envoyée(s)${r.snapUsed ? ", données start.gg du PC" : ""}`); }
    catch (e) { msgs.push("☁ " + e.message); err = true; }
  }
  if (D.cfg.sgToken && D.cfg.profile) {
    try { const n = await syncStartgg(); msgs.push(`start.gg : ${n} nouveau(x) set(s)`); }
    catch (e) { msgs.push(e.message + (D.lastSg ? ` · données du ${fmtDate(D.lastSg)}` : "")); err = true; }
  }
  if (!msgs.length) { msgs.push("Rien à synchroniser : ⚙ Réglages."); err = true; }
  $("#sync").classList.remove("spin");
  status(msgs.join(" · "), err); if (!err) setTimeout(() => status(""), 4000);
  render();
  pollLive(); prefetchScouts();
}

/* ------------------------------------------------------------ les écrans */
const TABS = { home: viewHome, tours: viewTours, players: viewPlayers, mu: viewMatchups, carnet: viewCarnet };
const SCROLL = {};                                         // (v69) la position de chaque onglet
let lastTab = null;
function render() {
  const y = window.scrollY, key = D.tab === "mu" ? "mu:" + (D.luSeg || "mine") : D.tab;     // (🗂 v163 : chaque partie de Persos garde sa position)
  if (lastTab && lastTab !== key) SCROLL[lastTab] = y;
  const back = lastTab === key ? y : (SCROLL[key] || 0);
  lastTab = key;
  renderView();
  requestAnimationFrame(() => window.scrollTo(0, back));
}
function renderView() {
  $$("#tabs [data-tab]").forEach((b) => b.classList.toggle("on", b.dataset.tab === D.tab));
  const p = D.player;
  $("#title").textContent = p ? (p.prefix ? p.prefix + " | " : "") + p.tag : "Sigo Hub";
  const v = $("#view");
  if (!D.cfg.sgToken && !D.cfg.repo) { v.innerHTML = viewWelcome(); return; }
  v.innerHTML = modeBar() + (TABS[D.tab] || viewHome)();
  bindView();
}
function viewWelcome() {
  return `<div class="card setup"><h2>🎮 Sigo Hub</h2><p>L'espace Smash du Hub, dans ta poche : tes stats start.gg, tes prochains tournois et ton chemin dans le bracket, le scouting, ton carnet.</p>
    <ol><li>Dans le Hub : 🎮 Smash → 📱 Téléphone, pour créer ton dépôt privé et tes jetons.</li><li>Ici : ⚙ Réglages, colle les mêmes informations.</li><li>⟳ pour tout récupérer.</li></ol>
    <button class="btn accent" data-act="settings" style="width:100%">⚙ Réglages</button></div>`;
}
/* 🎯 v157 : la prépa de tes adversaires (poule : sûrs ; ensuite : probables), faite par le Hub, lisible sans réseau */
/* (v188) plus sur l'accueil : dans 🏆 Tournois → À venir et dans la fiche du tournoi ; cachée dès que le tournoi est terminé */
function prepEnd(p) {
  const u = (D.upcoming?.tournaments || []).find((t) => (t.events || []).some((e) => String(e.eid) === String(p.eid)));
  const w = (D.watch?.tours || []).find((t) => (t.events || []).some((e) => String(e.eid) === String(p.eid)) || (p.name && t.name === p.name));
  if (w?.status === "done") return 0;                                                   // (suivi dans 📺 : start.gg le dit terminé)
  return u?.end || w?.end || (p.start || u?.start || 0) + 18 * 3600;                   // (sinon sa date de fin, ou 18 h après le début)
}
const prepLive = () => Object.values(D.prep || {}).filter((p) => (p.opps || []).length && Date.now() / 1000 < prepEnd(p)).sort((a, b) => a.start - b.start);
function prepCards(eids) {
  const st = stats(allSets());
  return prepLive().filter((p) => !eids || eids.includes(String(p.eid))).map((p) => {
    const row = (o) => { const m = st.opps.find((x) => x.id === o.pid || key(x.name) === key(o.name));
      return `<div class="row" data-plan-home="${esc(o.pid || o.name)}" data-name="${esc(o.name)}"><span class="prep-pct">${o.pool ? "poule" : o.pct + " %"}</span><div class="grow"><b>${esc(o.name)}</b>${o.seed ? ` <span class="muted small">seed ${o.seed}</span>` : ""}
        <div class="small">${(o.chars || []).map((c) => ci(c, "xs")).join("")} ${m ? wl(m.w, m.l) : '<span class="muted">jamais joué</span>'}</div></div>›</div>`; };
    const pool = p.opps.filter((o) => o.pool), pr = p.opps.filter((o) => !o.pool);
    return `<div class="card prep"><h3>🎯 Ta prépa · ${esc(p.name)}</h3><div class="muted small">${esc(p.event || "")} · ${fmtDate(new Date(p.start * 1000).toISOString())} · touche un joueur : son plan de match et ses VODs</div>
      ${pool.length ? `<div class="muted small prep-h">Ta poule</div>${pool.map(row).join("")}` : ""}${pr.length ? `<div class="muted small prep-h">Tes adversaires probables ${pool.length ? "ensuite" : ""}</div>${pr.map(row).join("")}` : ""}</div>`;
  }).join("");
}
function viewHome() {
  const sets = allSets(), st = stats(sets), t = st.tours[0];
  const up = ups().filter((x) => (x.start || 0) * 1000 > Date.now() - 864e5).slice(0, 3);
  const goals = C.section("goals").map(([, g]) => g);
  const live = liveTournaments();
  const ask = live.length && "Notification" in window && Notification.permission === "default";
  return `${live.map((u) => { const r = u.events.map((ev) => (D.live || {})[ev.eid]).find(Boolean), nx = r && (r.sets.find((x) => x.res === "live") || r.sets.find((x) => x.res === "next"));
      return `<div class="card tmode" data-act="day" data-tid="${esc(u.tid)}"><div class="small tmode-h">🏟 MODE TOURNOI · ${runHot() ? "actualisé toutes les 20 s" : "actualisé chaque minute"} · touche pour le Jour J</div><b>${esc(u.name)}</b>
        <div class="small">${r ? (r.out ? "Éliminé · " : "") + (nx ? (nx.res === "live" ? `● En cours contre <b>${esc(nx.name)}</b>` : `Prochain : <b>${esc(nx.name)}</b> · ${esc(nx.label)}`) : r.out ? "" : "En attente du prochain set") : "Lecture de ta run…"}</div></div>`; }).join("")}
    ${ups().filter((u) => dayOf(u) && (u.start || 0) * 1000 > Date.now() && u.events.some((ev) => ev.me)).map((u) => `<div class="card tmode" data-act="day" data-tid="${esc(u.tid)}"><div class="small tmode-h">🔥 JOUR J · ${esc(countdown(u.start))}</div><b>${esc(u.name)}</b>
      <div class="small">Ton 1er set, tes adversaires probables et leur scouting : touche pour ouvrir.</div></div>`).join("")}
    ${ask ? '<button class="btn" data-act="notif" style="width:100%;margin-bottom:10px">🔔 Activer les alertes (prochain adversaire, set lancé)</button>' : ""}
    ${typeof wtpHome === "function" ? wtpHome() : ""}
    ${(() => { const n = fillTodo(sets, games).length; return n ? `<button class="card fill-nudge" data-act="fill" style="width:100%;text-align:left">🎭 <b>${n} set${n > 1 ? "s" : ""} sans persos</b> <span class="muted small">· touche pour les compléter (2 appuis par set) : tes stats par perso et par matchup en tiennent compte</span></button>` : ""; })()}
    <div class="kpis"><div class="kpi"><b>${st.pct} %</b><span>sets ${st.W}-${st.L}</span></div><div class="kpi"><b>${st.gpct} %</b><span>games ${st.gw}-${st.gl}</span></div><div class="kpi"><b>${st.tours.length}</b><span>tournois</span></div></div>
    ${up.length ? `<h2>🗓 À venir</h2>${up.map((u) => `<div class="card row" data-up="${esc(u.tid)}">${logo(u.timg, u.name)}<div class="grow"><div><b>${esc(u.name)}</b></div><div class="muted small">${esc(fmtDay(u.start))} · <b>${countdown(u.start)}</b>${u.events[0]?.me?.seed ? ` · seed ${u.events[0].me.seed}` : ""}</div></div>›</div>`).join("")}` : ""}
    ${t ? `<h2>🏆 Dernier tournoi</h2><div class="card" data-tour="${esc(t.key)}"><div class="banner" ${t.tbanner ? `style="background-image:url('${esc(t.tbanner)}')"` : ""}></div>
      <div class="row" style="border:none;padding:0">${logo(t.timg, t.name)}<div class="grow"><div><b>${esc(t.name)}</b></div><div class="muted small">${fmtDate(t.ts)} · ${t.entrants || "?"} joueurs</div></div>
      <div style="text-align:right"><div class="big">${ordinal(t.place)}</div><div class="small">${wl(t.w, t.l)}</div></div></div></div>` : ""}
    ${goals.length ? `<h2>🎯 Objectifs</h2>${goals.map((g) => goalCard(g, sets)).join("")}` : ""}
    <div class="muted small" style="text-align:center;margin-top:14px">start.gg : ${D.lastSg ? fmtDate(D.lastSg) + (D.source === "hub" ? " (via le Hub)" : "") : "jamais"} · Hub : ${ago(D.lastCloud)}</div>`;
}
function goalTitle(g) { return g.title || { place: `Top ${g.n || "?"}${g.filter ? " à « " + g.filter + " »" : ""}`, beat: `Battre ${g.opp || "?"}`, winrate: `${g.n || "?"} % de victoires`, count: `Faire ${g.n || "?"} tournois`, free: "Objectif" }[g.kind]; }
function goalCard(g, sets) {
  const end = g.until || new Date().toISOString().slice(0, 10);
  const st = stats(sets.filter((s) => (s.ts || "").slice(0, 10) >= g.since && (s.ts || "").slice(0, 10) <= end));
  let pct = 0, done = false, txt = "";
  if (g.kind === "place") { const b = st.tours.filter((t) => t.place && (!g.filter || key(t.name).includes(key(g.filter)))).sort((a, c) => a.place - c.place)[0]; done = !!b && b.place <= g.n; pct = done ? 100 : b ? Math.max(5, Math.round(100 * (1 - (pIdx(b.place) - pIdx(g.n || 1)) / 6))) : 0; txt = b ? "meilleur : " + ordinal(b.place) : "pas encore de tournoi"; }
  else if (g.kind === "beat") { const o = st.opps.find((x) => x.id === g.opp_id); done = !!o && o.w > 0; pct = done ? 100 : 0; txt = o ? `${o.w}-${o.l} sur la période` : "pas encore joué"; }
  else if (g.kind === "winrate") { done = st.W + st.L >= 5 && st.pct >= g.n; pct = Math.min(100, Math.round(100 * st.pct / (g.n || 100))); txt = `${st.pct} % (${st.W}-${st.L})`; }
  else if (g.kind === "count") { done = st.tours.length >= g.n; pct = Math.min(100, Math.round(100 * st.tours.length / (g.n || 1))); txt = `${st.tours.length} / ${g.n}`; }
  else { done = !!g.done; pct = done ? 100 : 0; txt = done ? "fait" : "touche pour cocher"; }
  return `<div class="card" ${g.kind === "free" ? `data-goal="${esc(g.id)}"` : ""}><div class="row" style="border:none;padding:0;min-height:0"><div class="grow"><b>${esc(goalTitle(g))}</b></div><span class="small">${done ? "✅" : "⏳"}</span></div>
    <div class="bar ${done ? "done" : ""}"><span style="width:${pct}%"></span></div><div class="muted small">${txt}</div></div>`;
}
let tourSeg = "up";
function viewTours() {
  const st = stats(allSets()), up = ups();
  return `<div class="seg"><button data-seg="up" class="${tourSeg === "up" ? "on" : ""}">À venir (${up.length})</button><button data-seg="past" class="${tourSeg === "past" ? "on" : ""}">Passés (${st.tours.length})</button><button data-seg="watch" class="${tourSeg === "watch" ? "on" : ""}">📺 Suivis (${(D.watch?.tours || []).length})</button><button data-seg="find" class="${tourSeg === "find" ? "on" : ""}">🔎 Chercher</button></div>
    ${tourSeg === "watch" ? viewWatch() : tourSeg === "find" ? viewFind() : tourSeg === "up" ? prepCards() + (up.map((u) => `<div class="card row" data-up="${esc(u.tid)}">${logo(u.timg, u.name)}<div class="grow"><div><b>${esc(u.name)}</b></div>
        <div class="muted small">${esc(fmtDay(u.start))} · ${countdown(u.start)}${u.city ? " · " + esc(u.city) : ""}</div></div>›</div>`).join("") || '<div class="empty">Aucun tournoi à venir où tu es inscrit.</div>')
    : `<div class="card">${st.tours.map((t) => `<div class="row" data-tour="${esc(t.key)}">${logo(t.timg, t.name)}<div class="grow"><div><b>${esc(t.name)}</b>${t.src === "shobu" ? ' <span class="chip shobu">Shobu</span>' : ""}</div>
        <div class="muted small">${fmtDate(t.ts)} · ${t.entrants || "?"} j. · ${wl(t.w, t.l)}</div></div><b>${ordinal(t.place)}</b></div>`).join("") || '<div class="empty">Pas encore de tournoi.</div>'}</div>`}`;
}
/* 🔎 chercher n'importe quel tournoi start.gg par son nom (une requête) ou son lien, pour voir son bracket ;
   la dernière recherche et les 12 derniers consultés restent sur le téléphone */
const T_F = `id name slug startAt city numAttendees isOnline images { url type } events(filter: {videogameId: [${ULT}]}) { id name numEntrants state }`;
const Q_TSEARCH = `query TS($q: String!) { tournaments(query: {perPage: 12, sortBy: "startAt desc", filter: {name: $q, videogameIds: [${ULT}]}}) { nodes { ${T_F} } } }`;
const Q_TSLUG = `query TSlug($slug: String!) { tournament(slug: $slug) { ${T_F} } }`;
const tView = (t) => ({ id: String(t.id), name: t.name || "", slug: t.slug || "", start: t.startAt || 0, city: t.city || "", online: !!t.isOnline, attendees: t.numAttendees || 0,
  logo: images(t)[0] || "", events: (t.events || []).map((e) => ({ eid: String(e.id), name: e.name || "", entrants: e.numEntrants || 0, state: e.state === "ACTIVE" ? "live" : e.state === "COMPLETED" ? "done" : "next" })) });
function findCard(t) {
  return `<div class="card"><div class="row" style="border:0;padding:0 0 6px">${logo(t.logo, t.name)}<div class="grow"><div><b>${esc(t.name)}</b></div>
      <div class="muted small">${t.start ? fmtDay(t.start) : ""}${t.online ? " · en ligne" : t.city ? " · " + esc(t.city) : ""}${t.attendees ? ` · ${t.attendees} j.` : ""}</div></div></div>
    <div class="chips">${t.events.map((e) => `<button class="stage" data-act="find-ev" data-tid="${esc(t.id)}" data-eid="${esc(e.eid)}">🏆 ${esc(e.name)} <span class="muted">${e.entrants || ""}</span>${e.state === "live" ? ' <span class="chip warn">● en cours</span>' : ""}</button>`).join("") || '<span class="muted small">Pas d\'épreuve Ultimate.</span>'}</div></div>`;
}
function viewFind() {
  const F = D.find || {};
  return `<div class="card"><div class="find"><input type="search" id="find-q" placeholder="Nom du tournoi (ou lien start.gg)…" value="${esc(F.q || "")}" enterkeyhint="search"><button class="btn accent" data-act="find-go">Chercher</button></div></div>
    <div id="find-res">${F.busy ? '<div class="muted small" style="padding:8px">Recherche sur start.gg…</div>' : F.error ? `<div class="card">⚠ ${esc(F.error)}</div>`
      : F.q ? `<h3 class="find-h">${/tournament\//.test(F.q) ? "Lien start.gg" : `Résultats pour « ${esc(F.q)} »`}</h3>${(F.results || []).map(findCard).join("") || '<div class="empty">Aucun tournoi Ultimate à ce nom.</div>'}` : ""}</div>
    ${(() => { const shown = new Set((F.q && !F.busy ? F.results || [] : []).map((t) => t.id)), rec = (F.recent || []).filter((t) => !shown.has(t.id));
      return rec.length ? `<h3 class="find-h">🕘 Derniers consultés</h3>${rec.map(findCard).join("")}` : ""; })()}`;
}
async function findGo() {
  const q = ($("#find-q")?.value || "").trim().replace(/\s+/g, " ").slice(0, 80);
  if (q.length < 2) return toast("Tape au moins 2 lettres du nom du tournoi.", true);
  D.find = { ...(D.find || {}), q, busy: true, error: "" }; render();
  try {
    const m = q.match(/tournament\/([\w-]+)/);
    const nodes = m ? [(await gql(Q_TSLUG, { slug: m[1] })).tournament].filter(Boolean) : ((await gql(Q_TSEARCH, { q })).tournaments || {}).nodes || [];
    D.find = { ...D.find, busy: false, results: nodes.map(tView) };
  } catch (e) { D.find = { ...D.find, busy: false, error: e.message }; }
  save(); render();
}
let pq = "";
function viewPlayers() {
  const st = stats(allSets()), list = st.opps.filter((o) => !pq || key(o.name).includes(key(pq)));
  return `<div class="sc-links"><button class="btn" data-act="sc-rank">🏅 Classement local</button><button class="btn" data-act="ur-open">🌍 UltRank</button><button class="btn" data-act="sc-vods">🎬 VODs</button></div>
    <input type="search" id="pq" placeholder="Chercher un joueur…" value="${esc(pq)}" style="margin-bottom:10px">
    <div class="card">${list.slice(0, 150).map((o) => `<div class="row" data-opp="${esc(o.id)}">${av(o.id, o.name)}<div class="grow"><div><b>${esc(o.name)}</b>${o.both ? ' <span class="chip shobu">🔗 Shobu</span>' : ""}${C.get("opp_notes", o.id) ? " 📝" : ""}</div>
      <div class="muted small">games ${o.gw}-${o.gl} · ${fmtDate(o.last)}</div></div><span>${wl(o.w, o.l)}</span></div>`).join("") || '<div class="empty">Personne.</div>'}</div>`;
}
function viewMatchups() {
  const st = stats(allSets()), M = new Map(st.opC.map((r) => [r.k, r]));
  const ks = [...new Set([...C.section("matchups").map(([k]) => k), ...st.opC.map((r) => r.k)])];
  return `<div class="card">${ks.map((k) => { const r = M.get(k); return `<div class="row" data-mu="${esc(k)}">${ci(k)}<div class="grow"><div><b>${esc(k)}</b>${C.get("matchups", k) ? " 📝" : ""}</div>
      <div class="muted small">${r ? `${st.pctOf(r.w, r.l)} % · games ${r.w}-${r.l}` : "pas de game renseigné"}</div></div>›</div>`; }).join("") || '<div class="empty">Aucun matchup : complète tes games, ou crée une fiche.</div>'}</div>
    <button class="fab" data-act="mu-new" aria-label="Nouvelle fiche">＋</button>`;
}
function viewCarnet() {
  const sets = allSets().slice(0, 250);
  return `<div class="card">${sets.map((s) => `<div class="row" data-set="${esc(s.id)}"><span class="res ${s.dq ? "" : s.win ? "w" : "l"}">${s.dq ? "DQ" : s.win ? "V" : "D"}</span>
      ${av(s.opp_id, s.opp, "sm")}<div class="grow"><div><b>${esc(s.opp)}</b> <span class="muted small">${s.score?.[0] ?? "?"}-${s.score?.[1] ?? "?"}</span>${[...new Set(games(s).map((g) => charName(g.opp)).filter(Boolean))].slice(0, 3).map((c) => ci(c, "xs")).join("")} ${modeChip(modeOf(s))}</div><div class="muted small">${fmtDate(s.ts)} · ${esc(s.tournament)}</div></div>
      <span class="small">${C.get("vods", s.id) ? "🎬" : ""}${notes(s.id) ? "📝" : ""}${s.source === "manual" ? "✍" : ""}</span></div>`).join("") || '<div class="empty">Aucun set : ⟳ pour synchroniser.</div>'}</div>
    <button class="fab" data-act="set-new" aria-label="Ajouter un set">＋</button>`;
}

/* ------------------------------------------------------------ les fiches (en bas de l'écran) */
let CUR = null, BACK = null;                 // (la fiche ouverte, et celle où revenir depuis la fiche d'un joueur)
let SHEET_KEEP = false;                 // (v90 : un redessin du même bracket garde la position, sans passer par « tout en haut »)
function sheet(html, keep) { const t = $("#sheet").scrollTop, k = keep || SHEET_KEEP; SHEET_KEEP = false; $("#sheet").innerHTML = html; $("#sheet-back").hidden = false; $("#sheet").scrollTop = k ? t : 0; }
function closeSheet() { $("#sheet-back").hidden = true; CUR = BACK = null; render(); }
const sgLink = (url) => url ? `<a class="sglink" href="${esc(url)}" target="_blank" rel="noopener">${url.includes("shobuapp") ? "Shobu" : "start.gg"} ↗</a>` : "";
const closeBtn = () => BACK ? `<button class="btn" data-act="back">‹ Retour</button>` : `<button class="btn" data-act="close">Fermer</button>`;
function tourHead(name, banner, sub, slug) {
  return `<div class="card">${banner ? `<div class="banner" style="background-image:url('${esc(banner)}')"></div>` : ""}
    <div class="thead"><h2 style="margin:0;flex:1">${esc(name)}</h2>${sgLink(slug)}</div><div class="muted small">${sub}</div></div>`;
}
/* une ligne de « ma run » : un clic ouvre la fiche du joueur */
/* « le vainqueur de Leon contre Kawa · en cours 1-0 » */
function feedText(f) {
  const sc = f.sa != null && f.sb != null && f.sa >= 0 && f.sb >= 0 ? ` ${f.sa}-${f.sb}` : "";
  return `le vainqueur de <b>${esc(f.a)}</b> contre <b>${esc(f.b)}</b> · ${f.state === 2 ? "en cours" + sc : f.state === 6 ? "appelé" : f.state === 3 ? "terminé" + sc : "pas commencé"}`;
}
/* v90 : dans une run réelle, à droite : le résultat de CE set et ses games (et, si tu l'as joué plusieurs fois dans
   ce tournoi, le total ici) ; le face-à-face de toujours ne reste que pour les sets pas encore joués */
const runSc = (x) => { const m = /^(-?\d+)-(-?\d+)$/.exec(String(x.score || "")); return m ? [+m[1], +m[2]] : null; };
function runHere(r, all) {
  if (!["w", "l"].includes(r.res)) return "";
  const sc = runSc(r), same = (all || []).filter((x) => x.pid && x.pid === r.pid && ["w", "l"].includes(x.res));
  let h = `<b class="${r.res === "w" ? "good-t" : "warn-t"}">${r.res === "w" ? "Gagné" : "Perdu"}</b>${sc && sc[0] >= 0 && sc[1] >= 0 ? ` <span class="muted">${sc[0]}–${sc[1]}</span>` : r.score === "DQ" || (sc && (sc[0] < 0 || sc[1] < 0)) ? ' <span class="muted">DQ</span>' : ""}`;
  if (same.length > 1 && same[same.length - 1] === r) {
    const w = same.filter((x) => x.res === "w").length, g = same.map(runSc).filter((x) => x && x[0] >= 0 && x[1] >= 0);
    h += `<div class="muted small">ici : ${w}–${same.length - w}${g.length ? ` · games ${g.reduce((a, x) => a + x[0], 0)}–${g.reduce((a, x) => a + x[1], 0)}` : ""}</div>`;
  }
  return h;
}
function runRow(r, st, all) {
  const o = r.pid && st.opps.find((x) => x.id === r.pid), here = runHere(r, all);
  const tap = r.pid ? (/^\d+$/.test(r.pid) ? `data-scout="${esc(r.pid)}" data-name="${esc(r.name)}"` : `data-opp="${esc(r.pid)}"`) : "";
  const res = { w: ["w", "V"], l: ["l", "D"], live: ["live", "●"], called: ["called", "📣"], next: ["", "…"], bye: ["", "–"], wait: ["", "?"] }[r.res] || ["", "·"];
  return `<div class="row run" ${tap}><span class="res ${res[0]}">${res[1]}</span>${r.pid ? av(r.pid, r.name, "sm") : ""}
    <div class="grow"><div><b>${esc(r.name || "?")}</b>${r.seed ? ` <span class="muted small">(seed ${r.seed})</span>` : ""}${r.fav === false ? ' <span class="chip warn">favori</span>' : ""}${r.upset ? ' <span class="chip warn">upset</span>' : ""}${r.pid && C.get("opp_notes", r.pid) ? " 📝" : ""}${r.pid && D.scout[r.pid] ? ' <span title="Fiche de scouting disponible hors ligne">📥</span>' : ""}</div>
      <div class="muted small">${esc(dayLab(r.label))}${r.score && !r.feedInfo ? " · " + esc(r.score) : ""}</div>${r.feedInfo ? `<div class="small feed">⏳ ${feedText(r.feedInfo)}</div>` : ""}</div>
    ${r.pid ? `<span class="small run-r">${here || (o ? `<span class="muted">toi contre lui</span> ${wl(o.w, o.l)}` : '<span class="muted">1er set</span>')}</span><span class="muted">›</span>` : here ? `<span class="small run-r">${here}</span>` : ""}</div>`;
}
function sheetTour(k) {
  const st = stats(allSets()), t = st.tours.find((x) => x.key === k); if (!t) return;
  CUR = () => sheetTour(k);
  const run = t.sets.slice().sort((a, b) => (a.ts || "").localeCompare(b.ts || "")).map((s) => ({ name: s.opp, pid: s.opp_id, seed: s.opp_seed, label: s.round || "",
    res: s.dq ? "wait" : s.win ? "w" : "l", score: s.dq ? "DQ" : `${s.score?.[0] ?? "?"}-${s.score?.[1] ?? "?"}`, upset: s.win && st.uf(s) > 0 }));
  sheet(`${tourHead(t.name, t.tbanner, `${fmtDate(t.ts)} · ${t.entrants || "?"} joueurs · seed ${t.seed || "?"} → <b>${ordinal(t.place)}</b> · ${wl(t.w, t.l)}`, t.url)}
    <div class="card"><h3>🏁 Ma run</h3>${run.map((r) => runRow(r, st, run)).join("")}</div>
    ${recapCard(t, st)}
    ${t.sets[0]?.eid ? `<button class="btn" data-act="bracket" data-eid="${esc(t.sets[0].eid)}" data-title="${esc(t.name)}" style="width:100%">🏆 Voir le bracket</button>` : ""}
    <div class="btns">${closeBtn()}<button class="btn accent" data-act="share" data-k="${esc(k)}">📤 Partager</button></div>`);
}
/* 🏆 v148 : le récap du tournoi (le même calcul que le bilan du Hub, plan.js) et « Ce que je retiens » */
function recapCard(t, st) {
  const f = recapFacts(t, st.uf), li = (c, h) => `<div class="small rc-f ${c}">${h}</div>`;
  const facts = [
    f.won ? li("ok", "🏆 Tournoi gagné !") : "",
    f.best ? li("ok", `🏅 Meilleure victoire : <b>${esc(f.best.opp)}</b> (seed ${f.best.opp_seed})`) : "",
    f.exploits.length ? li("ok", `🔥 Exploit${f.exploits.length > 1 ? "s" : ""} : ${f.exploits.map((s) => `<b>${esc(s.opp)}</b>`).join(", ")}`) : "",
    f.contre.length ? li("warn", `⚠ Contre-perf : ${f.contre.map((s) => `<b>${esc(s.opp)}</b>`).join(", ")}`) : "",
    f.close.length ? li("", `⚖ ${f.close.length} set${f.close.length > 1 ? "s" : ""} serré${f.close.length > 1 ? "s" : ""} (dernière game) : ${f.closeW} V – ${f.closeL} D`) : "",
    f.out ? li("", `🚪 Sorti par <b>${esc(f.out.opp)}</b> · ${esc(dayLab(f.out.round || ""))} · ${esc(f.out.score?.join("-") || "")}`) : "",
  ].filter(Boolean).join("");
  return `<div class="card recap"><h3>🔎 À retenir</h3>${facts || '<div class="muted small">Rien de marquant.</div>'}
    <label style="margin-top:8px">📝 Ce que je retiens</label><textarea id="tnote" placeholder="Ce qui a marché, ce qui n'a pas marché, à travailler…">${esc(C.get("tour_notes", t.key) || "")}</textarea>
    <div class="btns"><button class="btn" data-act="tnote-draft" data-k="${esc(t.key)}">✍ Brouillon</button><button class="btn accent" data-act="save-tnote" data-eid="${esc(t.key)}">Enregistrer</button></div></div>`;
}
function bracketPath(ev) {
  const seeded = ev.list.filter((e) => e.seed), N = seeded.length, s = ev.me?.seed;
  if (!s || N < 2) return null;
  const by = new Map(seeded.map((e) => [e.seed, e])); let size = 1; while (size < N) size *= 2;
  const out = [];
  for (let m = size; m >= 2; m /= 2) {
    const o = m + 1 - s, label = m === 2 ? "Finale winners" : m === 4 ? "Demi-finale winners" : m === 8 ? "Quart de finale winners" : `Winners · top ${m}`;
    out.push(o > N ? { label, bye: true } : { label, seed: o, e: by.get(o), fav: s < o });
    if (o < s) break;
  }
  return out;
}
/* la run réelle d'un tournoi commencé : mes sets de l'event, lus en direct */
async function liveRun(ev) {
  if (String(ev.eid).startsWith("shobu:")) return shobuLive(ev);
  const d = (await gql(Q_RUN, { id: ev.eid, ent: ev.me.id })).event || {};
  const sets = ((d.sets || {}).nodes || []).map((n) => {
    const slots = (n.slots || []), mine = slots.find((x) => x.entrant && String(x.entrant.id) === String(ev.me.id)), opp = slots.find((x) => x !== mine);
    const oe = opp?.entrant, pl = (((oe?.participants || [])[0]) || {}).player || {};
    const sc = (x) => ((((x || {}).standing || {}).stats || {}).score || {}).value;
    const done = n.state === 3 || !!n.winnerId;
    return { id: String(n.id), feed: !oe && opp?.prereqType === "set" && opp.prereqId ? String(opp.prereqId) : "",
      order: n.completedAt || n.startedAt || (done ? 0 : 9e12) + (n.round < 0 ? 1e6 : 0) + Math.abs(n.round || 0), name: oe ? (oe.name || pl.gamerTag) : "À déterminer", pid: String(pl.id || ""),
      seed: oe?.initialSeedNum ?? null, label: n.fullRoundText || "", pool: ["ROUND_ROBIN", "SWISS"].includes(n.phaseGroup?.phase?.bracketType || ""), res: done ? (String(n.winnerId) === String(ev.me.id) ? "w" : "l") : !oe ? "wait" : n.state === 2 ? "live" : n.state === 6 ? "called" : "next",
      score: done ? `${sc(mine) ?? "?"}-${sc(opp) ?? "?"}` : n.state === 2 ? "en cours" : n.state === 6 ? "📣 appelé !" : !oe ? "adversaire pas encore connu" : "à jouer", upset: false };
  }).sort((a, b) => a.order - b.order);
  const w = sets.find((x) => x.res === "wait" && x.feed);                    // (le prochain set sans adversaire : le match qui le désignera)
  if (w) try {
    const f = (await gql(Q_FEED, { id: w.feed })).set;
    if (f) { const sl = f.slots || [], sc2 = (x) => x?.standing?.stats?.score?.value;
      w.feedInfo = { a: sl[0]?.entrant?.name || "?", b: sl[1]?.entrant?.name || "?", sa: sc2(sl[0]), sb: sc2(sl[1]), state: f.state, label: f.fullRoundText || "" }; }
  } catch (_) {}
  const losses = sets.filter((x) => x.res === "l" && !x.pool).length;       // (🔁 v84 : une défaite de poule n'élimine pas)
  const r = { at: now(), state: d.state, sets, out: losses >= 2 || (d.state === "COMPLETED" && (losses >= 1 || (sets.length > 0 && sets.every((x) => x.pool)))) };
  D.live = D.live || {}; D.live[ev.eid] = r; save();
  return r;
}
function liveHTML(r, st) {
  if (!r) return '<div class="muted small">Lecture de start.gg…</div>';
  const head = r.out ? "Éliminé" : r.state === "COMPLETED" ? "Tournoi terminé" : "En cours";
  return `${r.sets.map((x) => runRow(x, st, r.sets)).join("") || '<div class="muted small">Aucun set pour l\'instant.</div>'}
    <div class="muted small" style="margin-top:6px">${head} · lu ${ago(new Date(r.at * 1000).toISOString())} · <a href="#" data-act="live-refresh">actualiser</a></div>`;
}
/* 🔥 v47 : la fiche « Jour J » — tout le tournoi du jour sur un écran : ton set (en cours / prochain) en gros,
   les adversaires probables avec leur scouting en une ligne, les stages à bannir, ta run. Elle se relit seule
   (avec le mode tournoi, chaque minute) et prépare le scouting des prochains adversaires. */
const dayLab = (s) => (/^Losers/.test(s || "") ? "Losers · " : /^Winners/.test(s || "") ? "Winners · " : "") + bkLab(s);
const dayOf = (u) => { const t = (u.start || 0) * 1000, n = Date.now(); return t <= n + 18 * 3600e3 && n < tourEnd(u); };
function dayHero(ev, r, path, st) {
  const nx = r && (r.sets.find((x) => x.res === "called") || r.sets.find((x) => x.res === "live") || r.sets.find((x) => x.res === "next" || x.res === "wait"));
  const W = r ? r.sets.filter((x) => x.res === "w").length : 0, L = r ? r.sets.filter((x) => x.res === "l").length : 0;
  const first = !r && (path || []).find((x) => !x.bye);
  const o = nx ? (nx.res !== "wait" && (nx.res === "live" || nx.res === "called" || nx.name !== "À déterminer") ? { name: nx.name, pid: nx.pid, seed: nx.seed, label: nx.label } : null)
    : first ? { name: first.e?.tag || first.e?.name || "?", pid: first.e?.pid || "", seed: first.seed, label: first.label } : null;
  const kind = r && (r.out || r.state === "COMPLETED") ? "out" : nx ? (nx.res === "live" ? "live" : nx.res === "called" ? "called" : o ? "next" : "wait") : r ? "wait" : first ? "plan" : "none";
  const pl = nx?.pool;
  const h = { live: pl ? "🔴 MATCH DE POULE EN COURS" : "🔴 SET EN COURS", called: pl ? "📣 TON MATCH DE POULE EST APPELÉ" : "📣 TON SET EST APPELÉ", next: pl ? "⏭ TON PROCHAIN MATCH DE POULE" : "⏭ PROCHAIN SET", wait: "⏳ EN ATTENTE DE TON ADVERSAIRE", out: "🏁 RUN TERMINÉE", plan: "🔮 1ER SET PRÉVU", none: "📋 PAS ENCORE DE SEEDS" }[kind];
  const h2h = o?.pid && st.opps.find((x) => x.id === o.pid);
  const scoutB = o && /^\d+$/.test(o.pid || "") ? `<button class="btn" data-scout="${esc(o.pid)}" data-name="${esc(o.name)}">🔭 Scouter</button>` : "";
  return `<div class="card day-hero ${kind}"><div class="day-k">${h}</div>
    ${o ? `<div class="day-opp">${o.pid ? av(o.pid, o.name, "") : ""}<div class="grow"><div class="day-name">${esc(o.name)}</div>
      <div class="small">${o.seed ? `seed ${o.seed} · ` : ""}${pl ? "Poule · " : ""}${esc(dayLab(o.label || nx?.label || ""))}${h2h ? ` · toi contre lui : <b>${wl(h2h.w, h2h.l)}</b>` : " · 1er set contre lui"}</div></div></div>`
      : kind === "out" ? `<div class="day-name">${W}–${L} en sets</div>` : `<div class="muted small">${kind === "wait" ? (nx?.feedInfo ? `<div class="day-feed">Tu attends ${feedText(nx.feedInfo)}${nx.label ? ` <span class="muted">(${esc(dayLab(nx.label))})</span>` : ""}</div>` : "Ton set précédent est fini ; l'adversaire du suivant n'est pas encore connu.") : "Ta run apparaîtra quand les seeds seront publiées."}</div>`}
    <div class="btns" style="margin-top:8px">${scoutB}<button class="btn" data-act="bracket" data-eid="${esc(ev.eid)}" data-title="${esc(ev.name)}">🏆 Bracket</button></div></div>
    ${o?.pid ? stageBlock(D.scout[o.pid]?.chars?.[0]?.k || "") : ""}`;
}
/* les adversaires probables : celui du prochain set, puis ceux de la projection (seeds), sans ceux déjà joués */
function dayOpps(ev, r, path) {
  const seen = new Set((r?.sets || []).filter((x) => x.res === "w" || x.res === "l").map((x) => x.pid || x.name)), out = [];
  for (const x of (r?.sets || []).filter((x) => (x.res === "live" || x.res === "next") && x.name !== "À déterminer")) out.push({ name: x.name, pid: x.pid, seed: x.seed, why: x.res === "live" ? "en cours" : "prochain set" });
  for (const x of path || []) if (!x.bye && x.e) out.push({ name: x.e.tag || x.e.name, pid: x.e.pid || "", seed: x.seed, why: dayLab(x.label) + " (projection)" });
  const u = new Set();
  return out.filter((x) => { const k = x.pid || x.name; if (seen.has(k) || u.has(k)) return false; u.add(k); return true; }).slice(0, 3);
}
function dayScoutLine(x, st) {
  const c = x.pid && D.scout[x.pid], h2h = x.pid && st.opps.find((o) => o.id === x.pid);
  const best = c?.tours?.filter((t) => t.place).sort((a, b) => a.place - b.place)[0];
  return c ? `${(c.chars || []).slice(0, 2).map((k) => ci(k.k, "xs")).join("")} <b>${esc(c.chars?.[0]?.k || "?")}</b> · ${c.w}–${c.l} récemment${best ? ` · ${ordinal(best.place)} à ${esc(best.name)}` : ""} · toi : ${h2h ? wl(h2h.w, h2h.l) : "jamais joué"}`
    : /^\d+$/.test(x.pid || "") ? '<span class="muted">scouting en préparation…</span>' : `<span class="muted">pas de fiche start.gg${h2h ? " · toi : " + wl(h2h.w, h2h.l) : ""}</span>`;
}
/* 🏆 v57 : le bilan de la run, dès qu'elle est finie (le bilan complet est dans le Hub après sa synchro) */
function dayBilan(ev, r) {
  const done = r.sets.filter((x) => x.res === "w" || x.res === "l"), W = done.filter((x) => x.res === "w").length, L = done.length - W;
  let gw = 0, gl = 0; for (const x of done) { const m = /^(-?\d+)-(-?\d+)$/.exec(x.score || ""); if (m && +m[1] >= 0 && +m[2] >= 0) { gw += +m[1]; gl += +m[2]; } }
  const my = ev.me?.seed, uf = (x) => my && x.seed ? pIdx(my) - pIdx(x.seed) : 0;
  const ex = done.filter((x) => x.res === "w" && uf(x) > 0), cp = done.filter((x) => x.res === "l" && uf(x) < 0), out = done.filter((x) => x.res === "l").slice(-1)[0];
  return `<div class="card day-bilan"><h3>🏆 Ton bilan</h3>
    <div class="kpis"><div class="kpi"><b>${W}–${L}</b><span>sets</span></div><div class="kpi"><b>${gw}–${gl}</b><span>games</span></div><div class="kpi"><b>${ex.length}</b><span>exploit${ex.length > 1 ? "s" : ""}</span></div></div>
    ${ex.length ? `<div class="small">🔥 Exploit${ex.length > 1 ? "s" : ""} : ${ex.map((x) => `<b>${esc(x.name)}</b> (seed ${x.seed})`).join(", ")}</div>` : ""}
    ${cp.length ? `<div class="small">⚠ Contre-perf : ${cp.map((x) => `<b>${esc(x.name)}</b> (seed ${x.seed})`).join(", ")}</div>` : ""}
    ${out ? `<div class="small">🚪 Sorti par <b>${esc(out.name)}</b> · ${esc(dayLab(out.label))} · ${esc(out.score)}</div>` : r.state === "COMPLETED" ? '<div class="small">🏆 Pas une défaite : bravo !</div>' : ""}
    <label style="margin-top:8px">📝 Ce que je retiens</label><textarea id="tnote" placeholder="Ce qui a marché, ce qui n'a pas marché, à travailler…">${esc(C.get("tour_notes", ev.eid) || "")}</textarea>
    <button class="btn" data-act="save-tnote" data-eid="${esc(ev.eid)}" style="width:100%;margin-top:6px">Enregistrer</button>
    <div class="muted small" style="margin-top:6px">Le bilan complet (forme, persos, édition précédente) est dans le Hub après sa synchro.</div></div>`;
}
/* 🔆 v57 : garder l'écran allumé pendant le tournoi (les alertes n'arrivent que si l'appli est ouverte) */
let WAKE = null;
const wakePref = () => localStorage.getItem("sigo.wake") === "1";
async function wakeSync() {
  const want = wakePref() && !document.hidden && liveTournaments().length && "wakeLock" in navigator;
  if (want && !WAKE) { try { WAKE = await navigator.wakeLock.request("screen"); WAKE.addEventListener?.("release", () => { WAKE = null; }); } catch (_) { WAKE = null; } }
  else if (!want && WAKE) { try { await WAKE.release(); } catch (_) {} WAKE = null; }
}
document.addEventListener("visibilitychange", wakeSync);
let DAY = null;
const DAYDRAW = () => DAY && sheetDay(DAY, true);
function sheetDay(tid, redraw) {
  const u = ups().find((x) => x.tid === tid); if (!u) return;
  if (!redraw && CUR && CUR !== DAYDRAW) BACK = CUR;
  DAY = tid; CUR = DAYDRAW;
  const st = stats(allSets()), started = (u.start || 0) * 1000 <= Date.now(), keep = $("#sheet").scrollTop;
  const tn = redraw && $("#tnote"), tnV = tn ? tn.value : null, tnF = tn && document.activeElement === tn;   // (la note en cours de saisie survit aux relectures)
  const evs = u.events.filter((ev) => ev.me);
  sheet(`<div class="day-top"><div class="small tmode-h">🔥 JOUR J · ${started ? `en cours · actualisé ${runHot() ? "toutes les 20 s" : "chaque minute"}` : esc(countdown(u.start))}${"wakeLock" in navigator ? ` <button class="chip wake ${wakePref() ? "on" : ""}" data-act="wake" title="Empêche le téléphone de se mettre en veille pendant le tournoi : les alertes arrivent tant que l'appli est ouverte">🔆 ${wakePref() ? "écran allumé" : "garder l'écran allumé"}</button>` : ""}</div><h2 style="margin:2px 0 0">${esc(u.name)}</h2>
      <div class="muted small">${esc(fmtDay(u.start))}${u.city ? " · " + esc(u.city) : ""}${u.attendees ? ` · ${u.attendees} inscrits` : ""}</div></div>
    ${evs.map((ev) => { const r = (D.live || {})[ev.eid], path = bracketPath(ev), ops = dayOpps(ev, r, path);
      return `${u.events.length > 1 ? `<h3>${esc(ev.name)}${ev.me?.seed ? ` · <span class="chip">ta seed ${ev.me.seed}</span>` : ""}</h3>` : ""}
        ${dayHero(ev, r, path, st)}
        ${r && (r.out || r.state === "COMPLETED") ? dayBilan(ev, r) : ""}
        ${ops.length ? `<div class="card"><h3>👀 Adversaires probables</h3>${ops.map((x) => `<div class="row day-o" ${/^\d+$/.test(x.pid || "") ? `data-scout="${esc(x.pid)}" data-name="${esc(x.name)}"` : x.pid ? `data-opp="${esc(x.pid)}"` : ""}>${x.pid ? av(x.pid, x.name, "sm") : ""}
          <div class="grow"><div><b>${esc(x.name)}</b>${x.seed ? ` <span class="muted small">seed ${x.seed}</span>` : ""} <span class="chip">${esc(x.why)}</span></div><div class="small">${dayScoutLine(x, st)}</div></div>›</div>`).join("")}</div>` : ""}
        <div class="card"><h3>🏁 Ma run</h3>${r ? liveHTML(r, st) : path ? path.map((x) => x.bye ? "" : runRow({ label: x.label, name: x.e?.tag || x.e?.name, pid: x.e?.pid, seed: x.seed, fav: x.fav, res: "next" }, st)).join("") : '<div class="muted small">Seeds pas encore publiées.</div>'}</div>`; }).join("") || '<div class="card muted">Tu n\'es inscrit à aucune épreuve de ce tournoi.</div>'}
    <div class="btns">${closeBtn()}</div>`);
  if (redraw) $("#sheet").scrollTop = keep;
  if (tnV != null && $("#tnote")) { $("#tnote").value = tnV; if (tnF) $("#tnote").focus(); }
  if (!redraw) { dayFetch(u, evs, started); wakeSync(); }
}
async function dayFetch(u, evs, started) {
  if (started) { await loadLive(u); if (CUR === DAYDRAW && DAY === u.tid) sheetDay(u.tid, true); }
  for (const ev of evs) for (const x of dayOpps(ev, (D.live || {})[ev.eid], bracketPath(ev))) {
    if (!/^\d+$/.test(x.pid || "") || (D.scout[x.pid] && now() - D.scout[x.pid].at < 12 * 3600)) continue;
    try { await scout(x.pid); } catch (_) { break; }
    if (CUR === DAYDRAW && DAY === u.tid && !$("#sheet-back").hidden) sheetDay(u.tid, true);
  }
}
function sheetUp(tid) {
  const u = ups().find((x) => x.tid === tid); if (!u) return;
  CUR = () => sheetUp(tid);
  // 🥋 (v131) un tournoi Shobu : ses inscrits relus à l'ouverture (au plus toutes les 5 min), puis la fiche redessinée
  if (u.src === "shobu" && hubOk() && now() - (u._sb_at || 0) > 60) {
    u._sb_at = now();
    shobuUpRefresh([u]).then(() => { save(); if (CUR && !$("#sheet-back").hidden) sheetUp(tid); }).catch((e) => toast(e.message, true));
  }
  const st = stats(allSets()), started = (u.start || 0) * 1000 <= Date.now();
  upBrackets(u, tid);                                        // (🔮 v140 : le bracket de chaque épreuve, pour la run prévue complète)
  sheet(`${tourHead(u.name, u.tbanner, `${esc(fmtDay(u.start))} · <b>${started ? "commencé" : countdown(u.start)}</b>${u.city ? " · " + esc(u.city) : ""}${u.attendees ? ` · ${u.attendees} inscrits` : ""}`, u.url || (u.slug ? "https://www.start.gg/" + u.slug : ""))}
    ${dayOf(u) && u.events.some((ev) => ev.me) ? `<button class="btn accent" data-act="day" data-tid="${esc(u.tid)}" style="width:100%;margin-bottom:10px">🔥 Mode Jour J</button>` : ""}
    ${prepCards(u.events.map((ev) => String(ev.eid)))}
    ${u.events.map((ev) => { const path = bracketPath(ev);
      let body;
      const shobu = String(ev.eid).startsWith("shobu:");
      const full = upRunHTML(ev, st);
      if (started && shobu && !liveOk(ev)) body = `<h3>🏁 Ma run</h3><div class="muted small">Tournoi Shobu : ta run en direct passe par le Hub (allumé) et la synchro avec lui (⚙).</div>${full}`;
      else if (started && ev.me?.id) body = `<h3>🏁 Ma run (réelle)</h3><div id="live-${esc(ev.eid)}" data-eid="${esc(ev.eid)}">${liveHTML((D.live || {})[ev.eid], st)}</div>`;
      else if (full) body = `<h3>🔮 Ma run (prévue)</h3>${full}`;
      else if (path) body = `<h3>🔮 Ma run (prévue)</h3>${path.map((r) => r.bye ? runRow({ label: r.label, res: "bye", name: "bye (personne à cette seed)" }, st)
          : runRow({ label: r.label, name: r.e?.tag || r.e?.name, pid: r.e?.pid, seed: r.seed, fav: r.fav, res: "next" }, st)).join("")}
        <div class="muted small" style="margin-top:6px">Projection : bracket unique où la meilleure seed gagne toujours (côté winners). Avec des poules, l'ordre réel diffère.</div>`;
      else body = `<div class="muted small">${ev.seeded ? "Tu n'es pas dans la liste seedée." : shobu && !ev.me ? "Inscrit (coché dans le Hub) : ta run prévue apparaîtra quand le bracket Shobu sera publié." : "Seeds pas encore publiées : ta run prévue apparaîtra ici."}</div>`;
      return `<div class="card"><h3>${esc(ev.name)} · ${ev.entrants} inscrits ${ev.me?.seed ? `· <span class="chip">ta seed ${ev.me.seed}</span>` : ""}</h3>${body}
        <button class="btn" data-act="bracket" data-eid="${esc(ev.eid)}" data-title="${esc(u.name + " · " + ev.name)}" style="width:100%;margin-top:8px">🏆 Voir le bracket</button></div>`; }).join("")}
    <div class="btns" data-up-sheet="${esc(tid)}">${closeBtn()}</div>`);
  if (started) loadLive(u);
}
/* 🔮 v140 : la run prévue d'une épreuve dans son vrai bracket (poules, winners, losers, phases suivantes : bk_proj.js),
   comme dans la vue bracket ; sinon (bracket pas encore là), l'ancienne projection par les seeds. */
function upRunHTML(ev, st) {
  const r = (D.brackets || {})[ev.eid]; if (!r || !r.me) return "";
  const blocks = bkjRunAll(r, (x) => isMeBk(x, r), bkpIsPool); if (!blocks.length) return "";
  const sim = bkjSim(r, bkpIsPool, (x) => isMeBk(x, r), { n: 250, h2h: bkjH2H(D.sets) });      // (🎲 v145)
  const seen = new Set(), opps = blocks.flatMap((b) => b.steps).filter((t) => t.opp && !seen.has(t.opp.id) && seen.add(t.opp.id));   // (un adversaire prévu → son scouting)
  return opps.map((t) => runRow({ label: t.s.label || (t.side === "l" ? "Losers " : "") + "Tour " + Math.abs(t.s.round), name: t.opp.name, pid: t.opp.pid, seed: t.opp.seed, res: t.done ? t.res : "next" }, st)).join("")
    + blocks.map((b) => `${r.phases.length > 1 ? `<div class="muted small" style="margin-top:6px"><b>${esc(b.ph.name)}${b.ph.groups.length > 1 && b.g.name ? " · " + esc(b.g.name) : ""}</b></div>` : ""}${bkjHTML(b.steps, { who: "Toi", sim, simLine: bkjSimLine(sim, `${b.ph.id}|${b.g.id}`, b === blocks[blocks.length - 1] && !blocks.slice(0, -1).length ? true : b.g.sets.some((x) => x.round >= 99)), goAttr: `data-eid="${esc(ev.eid)}" data-act="bracket" data-title="${esc(r.name || "Bracket")}" data-set` })}`).join("");
}
const UPB = {};                                  // (la dernière tentative de lecture, par épreuve : une seule à la fois, au plus toutes les 10 min)
async function upBrackets(u, tid) {
  for (const ev of u.events || []) {
    const r = (D.brackets || {})[ev.eid];
    if (r && now() - (r.got || r.at || 0) < 600) continue;
    if (now() - (UPB[ev.eid] || 0) < 600) continue;
    UPB[ev.eid] = now();          // (relu au plus toutes les 10 min)
    if (String(ev.eid).startsWith("shobu:") ? !hubOk() : !D.cfg.sgToken) continue;
    try { const b = await loadBracket(ev.eid); b.got = now(); D.brackets = Object.fromEntries(Object.entries({ ...(D.brackets || {}), [ev.eid]: b }).slice(-5)); save(); }
    catch (_) { continue; }
    if (CUR && !$("#sheet-back").hidden && document.querySelector(`#sheet [data-up-sheet="${CSS.escape(tid)}"]`)) sheetUp(tid);
  }
}
async function loadLive(u) {
  const st = stats(allSets());
  for (const ev of u.events) {
    if (!liveOk(ev)) continue;
    try { await liveRun(ev); } catch (e) { const el = $(`#live-${CSS.escape(ev.eid)}`); if (el) el.insertAdjacentHTML("beforeend", `<div class="muted small">⚠ ${esc(e.message)}</div>`); continue; }
    const el = $(`#live-${CSS.escape(ev.eid)}`); if (el) el.innerHTML = liveHTML(D.live[ev.eid], st);
  }
}
/* 🗺 v146 : le plan de match (plan.js) : ses persos (scouting start.gg, sinon ses mains), ton counterpick (ta line up,
   tes notes de MU), les stages d'après tes games, ton face-à-face, tes notes */
async function sheetPlan(pid, name) {
  const me = () => sheetPlan(pid, name); if (CUR && CUR !== me) BACK = CUR; CUR = me;
  sheet(`<h2>🗺 Plan de match · ${esc(name)}</h2><div class="muted small">Ses persos…</div>`);
  let chars = [];
  if (/^\d+$/.test(String(pid)) && D.cfg.sgToken) {
    try { const r = await scout(pid); const tot = r.chars.reduce((a, c) => a + c.n, 0) || 1; chars = r.chars.map((c) => ({ name: c.k, pct: Math.round((100 * c.n) / tot) })); } catch (_) {}
  }
  if (!chars.length) chars = (Object.values(D.prep || {}).flatMap((p) => p.opps || []).find((o) => o.pid === String(pid) || o.name === name)?.chars || []).map((n) => ({ name: n }));   // (🎯 v157)
  if (!chars.length) chars = ((BK?.data?.mains || {})[pid] || Object.values(D.brackets || {}).find((b) => (b.mains || {})[pid])?.mains[pid] || (D.mains || {})[pid] || []).map((c) => ({ name: charName(c) }));
  const lu = Object.fromEntries(C.section("lineup")), mu = Object.fromEntries(C.section("mu_rate"));
  const p = planBuild({ oppChars: chars, sets: allSets(), games, lineup: lu, mu, charName, pid });
  const myName = (sl) => Object.values(D.chars || {}).find((n) => planSlug(n) === sl) || sl.replace(/_/g, " ");
  if (typeof sceneLoad === "function") await sceneLoad();
  const vds = typeof scVodsFor === "function" ? scVodsFor(name, chars.map((c) => c.name), Object.entries(lu).filter(([, v]) => v && v.cat && v.cat !== "learn").map(([k]) => myName(k))) : "";
  const rvp = typeof rvForPlan === "function" ? rvForPlan(rvMarks(allSets(), (x) => C.get("games", x.id) || x.games || [], Object.fromEntries(C.section("vods"))), chars.map((c) => c.name)) : null;   // (🎬 v158)
  const rvh = rvp ? `<div class="card rv-plan"><h3>🎬 Tes erreurs fréquentes dans ce matchup <span class="muted small">${rvp.n} · ${rvp.sets} set(s) revu(s)</span></h3>${rvp.top.map((x) => `<div class="small">${rvCatIcon(x.c)} <b>${esc(rvCatName(x.c))}</b> ×${x.n}${x.ex?.text ? ` · « ${esc(x.ex.text)} »` : ""}${x.ex?.url ? ` · <a href="${esc(x.ex.url + (x.ex.url.includes("?") ? "&" : "?") + "t=" + x.ex.secs + "s")}" target="_blank" rel="noopener">${esc(x.ex.set.opp)} ${esc(x.ex.t)} ▶</a>` : ""}</div>`).join("")}</div>` : "";
  sheet(`<h2>🗺 Plan de match · ${esc(name)}</h2>${planHTML(p, { icon: (n) => ci(n, "xs"), myName, note: C.get("opp_notes", pid) || "" })}${srPhone(name)}${rvh}${vds}
    <div class="btns">${/^\d+$/.test(String(pid)) ? `<button class="btn" data-scout="${esc(pid)}" data-name="${esc(name)}">🔭 Scouting</button>` : ""}${closeBtn()}</div>`);
}
async function sheetScout(pid, name, refresh) {
  const st = stats(allSets()), mine = st.opps.find((o) => o.id === pid);
  sheet(`<h2>🔭 ${esc(name || "…")}</h2><div class="muted">Lecture de start.gg…</div>`);
  let r;
  try { r = await scout(pid, refresh); }
  catch (e) { sheet(`<h2>🔭 ${esc(name)}</h2><div class="card">${esc(e.message)}</div>${oppBlock(pid, name, mine)}<div class="btns">${closeBtn()}<button class="btn accent" data-act="save-opp" data-pid="${esc(pid)}">Enregistrer</button></div>`); return; }
  const p = r.player;
  sheet(`<h2>🔭 ${p.prefix ? `<span class="muted">${esc(p.prefix)} | </span>` : ""}${esc(p.tag)}</h2>
    <div class="muted small">${p.where ? esc(p.where) + " · " : ""}${r.w}-${r.l} sur ses ${r.w + r.l} derniers sets · <a href="#" data-act="rescout" data-pid="${esc(pid)}" data-name="${esc(name)}">actualiser</a></div>
    <div class="kpis" style="margin-top:10px"><div class="kpi"><b>${mine ? wl(mine.w, mine.l) : "–"}</b><span>toi contre lui</span></div><div class="kpi"><b>${r.chars[0] ? esc(r.chars[0].k) : "?"}</b><span>son perso</span></div><div class="kpi"><b>${r.tours[0] ? ordinal(r.tours[0].place) : "–"}</b><span>dernier tournoi</span></div></div>
    <div class="card"><h3>Ses derniers tournois</h3>${r.tours.map((t) => `<div class="row">${logo(t.timg, t.name)}<div class="grow"><div>${esc(t.name)}</div><div class="muted small">${fmtDate(t.ts)} · ${t.entrants || "?"} j.</div></div><b>${ordinal(t.place)}</b></div>`).join("") || '<div class="muted small">–</div>'}</div>
    ${r.chars.length ? `<div class="card"><h3>Ses persos</h3>${r.chars.map((c) => `<div class="row">${ci(c.k)}<div class="grow">${esc(c.k)}</div><span class="muted small">${c.n} games · ${Math.round(100 * c.w / c.n)} %</span></div>`).join("")}</div>` : ""}
    <div class="card"><h3>Victoires / défaites récentes</h3>${r.wins.slice(0, 5).map((x) => `<div class="small"><span class="w">V</span> ${esc(x.opp)} ${x.score?.join("-")} · <span class="muted">${esc(x.t)}</span></div>`).join("")}
      ${r.losses.slice(0, 5).map((x) => `<div class="small"><span class="l">D</span> ${esc(x.opp)} ${x.score?.join("-")} · <span class="muted">${esc(x.t)}</span></div>`).join("")}</div>
    ${stageBlock(r.chars[0]?.k || "")}
    ${oppBlock(pid, p.tag, mine)}<div class="btns">${closeBtn()}<button class="btn accent" data-act="save-opp" data-pid="${esc(pid)}">Enregistrer</button></div>`);
}
function oppBlock(pid, name, o) {
  return `${o ? `<div class="card"><h3>Vos sets</h3>${o.sets.map((s) => `<div class="small"><span class="${s.win ? "w" : "l"}">${s.win ? "V" : "D"}</span> ${s.score?.join("-")} · ${esc(s.tournament)} <span class="muted">${fmtDate(s.ts)}</span></div>`).join("")}</div>` : ""}
    <label>📝 Ta note sur ${esc(name)}</label><textarea id="opp-note" placeholder="Ses habitudes, ce qui marche contre lui…">${esc(C.get("opp_notes", pid) || "")}</textarea>`;
}
function sheetOpp(pid) {
  const o = stats(allSets()).opps.find((x) => x.id === pid); if (!o) return;
  sheet(`<h2>🆚 ${esc(o.name)} <span class="small">${wl(o.w, o.l)}</span></h2><div class="muted small">games ${o.gw}-${o.gl}</div>
    ${srPhone(o.name)}${oppBlock(pid, o.name, o)}<div class="btns">${BACK ? closeBtn() : ""}${/^\d+$/.test(pid) ? `<button class="btn" data-scout="${esc(pid)}" data-name="${esc(o.name)}">🔭 Scouter</button>` : ""}<button class="btn accent" data-act="save-opp" data-pid="${esc(pid)}">Enregistrer</button></div>`);
}
/* 🎭 v147 : compléter les persos des sets, un par un : ton perso, puis le sien → enregistré, le suivant */
function sheetFill(skip = []) {
  const todo = fillTodo(allSets(), games).filter((s) => !skip.includes(s.id));
  CUR = () => sheetFill(skip);
  if (!todo.length) { sheet(`<h2>🎭 Persos</h2><div class="card">Tous tes sets récents ont leurs persos. 👍</div><div class="btns">${closeBtn()}</div>`); return; }
  const s = todo[0], F = (window.FILL ||= {});
  if (F.id !== s.id) { F.id = s.id; F.me = ""; F.opp = ""; }
  const lu = C.section("lineup").filter(([, v]) => v && v.cat !== "learn").sort((a, b) => (a[1].ord || 0) - (b[1].ord || 0)).map(([sl]) => Object.values(D.chars || {}).find((n) => planSlug(n) === sl) || "");
  const oppMains = (D.mains || {})[s.opp_id] || Object.values(D.brackets || {}).map((b) => (b.mains || {})[s.opp_id]).find(Boolean) || (D.scout?.[s.opp_id]?.chars || []).map((c) => c.k);
  const ch = fillChoices({ sets: allSets(), games, charName, set: s, lineupNames: lu, oppMains });
  const all = [...new Set(Object.values(D.chars || {}))].sort();
  const pick = (who, list, cur) => `<div class="fill-row">${list.map((n) => `<button class="fill-c ${cur === n ? "on" : ""}" data-act="fill-pick" data-who="${who}" data-v="${esc(n)}">${ci(n, "")}<span>${esc(n)}</span></button>`).join("")}
      <select class="fill-other" data-who="${who}"><option value="">Autre…</option>${all.map((n) => `<option ${cur === n && !list.includes(n) ? "selected" : ""}>${esc(n)}</option>`).join("")}</select></div>`;
  sheet(`<h2>🎭 ${esc(s.opp)} <span class="muted small">${s.score?.[0] ?? "?"}-${s.score?.[1] ?? "?"} ${s.win ? "✅" : "❌"}</span></h2>
    <div class="muted small">${fmtDate(s.ts)} · ${esc(s.tournament)}${s.round ? " · " + esc(s.round) : ""} · encore ${todo.length} set${todo.length > 1 ? "s" : ""}</div>
    <h3>Toi</h3>${pick("me", ch.me, F.me)}
    <h3>${esc(s.opp)}</h3>${pick("opp", ch.him, F.opp)}
    <div class="muted small">Un perso pour tout le set ; pour le détail game par game, ouvre le set dans le Hub.</div>
    <div class="btns"><button class="btn" data-act="fill-skip" data-id="${esc(s.id)}">Passer</button>${closeBtn()}</div>`);
  document.querySelectorAll("#sheet .fill-other").forEach((el) => { el.onchange = () => fillPick(el.dataset.who, el.value); });
}
function fillPick(who, v) {
  const skip = window.FILLSKIP || [];
  const F = window.FILL; if (!F || !v) return;
  F[who] = v;
  if (F.me && F.opp) {
    const s = allSetsRaw().find((x) => x.id === F.id);
    if (s) { C.set("games", s.id, fillGames(s, F.me, F.opp)); toast(`🎭 ${F.me} vs ${F.opp} : enregistré.`); }
    F.id = null;
  }
  sheetFill(skip);
}
/* 🎮 v171 : la barre du filtre Mode, en haut des onglets Smash (dès que tu as un set qui n'est pas en 1v1, ou un filtre choisi) */
function modeBar() {
  const m = D.mode || "all";
  if (m === "all" && !allSetsRaw().some((s) => modeOf(s) !== "1v1")) return "";
  return `<div class="seg mode-bar">${[["all", "Tous"], ...MODES.map(([k, n, i]) => [k, `${i} ${n}`])].map(([k, n]) => `<button data-act="mode-flt" data-mode="${k}" class="${m === k ? "on" : ""}">${esc(n)}</button>`).join("")}</div>`;
}
/* 🎮 v170 : le mode d'un set (ta correction, celui du Hub, sinon deviné) */
const modeAuto = (s) => s.mode_auto || s.mode || (s.source === "manual" ? "1v1" : guessMode(s.event));
const modeOf = (s) => C.get("modes", s.id) || modeAuto(s);
function sheetSet(id) {
  const s = allSetsRaw().find((x) => x.id === id); if (!s) return;
  const md = modeOf(s);
  const v = C.get("vods", id) || { url: "", marks: [] }, gs = games(s);
  sheet(`<h2>${s.win ? "✅" : "❌"} ${esc(s.opp)} <span class="muted small">${s.score?.[0] ?? "?"}-${s.score?.[1] ?? "?"}</span></h2>
    <div class="muted small">${fmtDate(s.ts)} · ${esc(s.tournament)}${s.round ? " · " + esc(s.round) : ""}</div>
    <div class="seg" id="set-mode" style="margin-top:8px">${MODES.map(([m, n, i]) => `<button data-act="set-mode" data-mode="${m}" class="${md === m ? "on" : ""}">${i} ${esc(n)}</button>`).join("")}</div>
    ${gs.length ? `<div class="card" style="margin-top:10px">${gs.map((g, i) => `<div class="small">G${i + 1} · ${esc(charName(g.me) || "?")} vs ${esc(charName(g.opp) || "?")}${g.stage ? " · " + esc(g.stage) : ""} · ${g.win == null ? "?" : g.win ? '<span class="w">V</span>' : '<span class="l">D</span>'}</div>`).join("")}</div>` : ""}
    <label>📝 Note</label><textarea id="set-note" placeholder="Ce qui a marché, ce qui n'a pas marché…">${esc(notes(id))}</textarea>
    <label>🎬 VOD</label><input type="url" id="vod-url" placeholder="https://youtu.be/…" value="${esc(v.url)}">
    <div id="marks" style="margin-top:6px">${(v.marks || []).map(markRow).join("")}</div><button class="btn" data-act="mark-add" style="width:100%">＋ un moment</button>
    <div class="btns">${s.source === "manual" ? `<button class="btn danger" data-act="set-del" data-id="${esc(id)}">Supprimer</button>` : ""}<button class="btn" data-act="close">Annuler</button><button class="btn accent" data-act="save-set" data-id="${esc(id)}">Enregistrer</button></div>`);
}
const markRow = (m = {}) => `<div class="mark"><input type="text" class="mk-t" inputmode="numeric" placeholder="2:14" value="${esc(m.t || "")}"><input type="text" class="mk-x" placeholder="Ce qui se passe" value="${esc(m.text || "")}"><button class="btn" data-act="mark-go">▶</button></div>`;
const secs = (t) => { t = String(t || "").trim(); if (/^\d+$/.test(t)) return +t; const m = t.match(/^(?:(\d+):)?(\d{1,2}):(\d{2})$/); return m ? (+m[1] || 0) * 3600 + +m[2] * 60 + +m[3] : null; };
const fmtT = (s) => { const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = String(s % 60).padStart(2, "0"); return h ? `${h}:${String(m).padStart(2, "0")}:${x}` : `${m}:${x}`; };
function vodAt(url, s) { if (!s) return url; const base = url.replace(/[?&]t=[^&]*/, ""), j = base.includes("?") ? "&" : "?"; return /twitch\.tv/.test(url) ? `${base}${j}t=${Math.floor(s / 3600)}h${Math.floor(s % 3600 / 60)}m${s % 60}s` : `${base}${j}t=${s}s`; }
async function sheetMu(k) {
  const me = () => sheetMu(k); if (CUR && CUR !== me && CUR.k !== k) BACK = CUR; CUR = me; me.k = k;
  const r = stats(allSets()).opC.find((x) => x.k === k);
  if (typeof sceneLoad === "function") await sceneLoad().catch(() => {});
  sheet(`<h2>📒 ${esc(k)}</h2><div class="muted small">${r ? `games ${r.w}-${r.l}` : "pas de game renseigné"}</div>
    <textarea id="mu-text" style="min-height:220px;margin-top:10px" placeholder="Ses options dangereuses, comment le punir, tes stages…">${esc(C.get("matchups", k) || "")}</textarea>
    ${muBookPhone(k)}
    ${stageBlock(k)}
    <div class="btns"><button class="btn" data-act="close">Fermer</button><button class="btn accent" data-act="save-mu" data-k="${esc(k)}">Enregistrer</button></div>`);
}
/* 🔭 v168 : ses habitudes (tes revues de ses VODs, faites sur le Hub) */
function srPhone(name) {
  const h = typeof srFor === "function" ? srHTML(srFor(Object.fromEntries(C.section("sreviews")), name), (x) => `href="${esc(x.url + (x.url.includes("?") ? "&" : "?") + "t=" + x.secs + "s")}" target="_blank" rel="noopener"`) : "";
  return h ? `<div class="card">${h}</div>` : "";
}
/* 🏆 v161 : comment les meilleurs le jouent (tes persos contre lui, d'après les VODs reçues du Hub ; le round pèse) */
function muRoundW(r) {
  r = String(r || "").toLowerCase();
  if (!r) return 1; if (/grand|\bgf\b/.test(r)) return 6; if (/(winners?|losers?) ?finals?|\b[wl]f\b/.test(r)) return 5; if (/semi|\b[wl]?sf\b/.test(r)) return 4;
  if (/quarter|\b[wl]?qf\b|top ?8\b/.test(r)) return 3; if (/top ?(12|16|24|32|48|64)\b/.test(r)) return 2; if (/\bfinals?\b/.test(r)) return 5; if (/pool/.test(r)) return 1; return 1.5;
}
function muMastersPhone(k, M) {
  const K = scSlug(k), me = scSlug(String(D.player?.tag || "")), has = (l, S) => (l || []).some((x) => S.includes(scSlug(x)) || S.includes(scSlug(scCharName(x))));
  const tagOf = (n) => scSlug(String(n || "").split("|").pop());
  const out = [];
  for (const m of M) {
    const P = new Map();
    for (const v of scVods()) {
      if (!v.p1) continue;
      for (const [pl, pc, oc, op] of [[v.p1, v.c1, v.c2, v.p2], [v.p2, v.c2, v.c1, v.p1]]) {
        if (!has(pc, [m]) || !has(oc, [K]) || (me && tagOf(pl) === me)) continue;
        const t = tagOf(pl), e = P.get(t) || { name: pl, vs: [] }; e.vs.push({ ...v, w: muRoundW(v.round), op, pc, oc }); P.set(t, e);
      }
    }
    const L = [...P.values()].map((e) => { const vs = e.vs.sort((a, b) => b.w - a.w || b.at.localeCompare(a.at)); return { ...e, vs, s: vs.slice(0, 5).reduce((a, x) => a + x.w, 0) }; })
      .sort((a, b) => b.s - a.s).slice(0, 4);
    if (L.length) out.push(`<h4 class="muted small" style="margin:8px 0 2px">Ton ${esc((typeof LU_ROSTER !== "undefined" && LU_ROSTER.find(([sl]) => scSlug(sl) === m)?.[1]) || scCharName(m))} contre ${esc(k)}</h4>${L.map((e) => `<a class="row" href="${esc(e.vs[0].url)}" target="_blank" rel="noopener">▶<div class="grow small"><b>${esc(e.name)}</b> ${scChars(e.vs[0].pc)} vs ${esc(e.vs[0].op)} ${scChars(e.vs[0].oc)}
      <div class="muted">${e.vs.length} VOD(s)${e.vs[0].round ? " · " + esc(e.vs[0].round) : ""} · ${esc(e.vs[0].event || e.vs[0].ch)}</div></div></a>`).join("")}`);
  }
  return out.length ? `<div class="card mu-best"><h3>🏆 Comment les meilleurs le jouent</h3>${out.join("")}</div>` : "";
}
/* 📒 v159 : le carnet du matchup (le calcul est partagé avec le Hub : plan.js, muBook) */
function muBookPhone(k) {
  const vods = Object.fromEntries(C.section("vods")), b = muBook({ k, sets: allSets(), games, vods, charName });
  const pc = (w, l) => (w + l ? Math.round((100 * w) / (w + l)) : 0), yt = (u, t) => u + (u.includes("?") ? "&" : "?") + "t=" + t + "s";
  let h = "";
  if (b.w + b.l) h += `<div class="card mu-bk"><h3>📈 Ton bilan <span class="muted small">${pc(b.w, b.l)} % · ${b.sets} set(s)</span></h3>
    <div class="mu-form">${b.form.map((w) => `<span class="${w ? "w" : "l"}"></span>`).join("")}</div>
    ${b.trend ? `<div class="small">${b.trend.r >= b.trend.o ? "📈" : "📉"} <b>${b.trend.r} %</b> ces 6 mois, contre ${b.trend.o} % avant</div>` : ""}
    ${b.byMe.map((x) => `<div class="row small">${ci(x.k, "xs")}<div class="grow">${esc(x.k)}</div>${wl(x.w, x.l)}</div>`).join("")}
    ${b.byStage.length ? `<div class="small" style="margin-top:6px">${b.byStage.map((x) => `<span class="chip ${pc(x.w, x.l) >= 60 ? "good-t" : pc(x.w, x.l) <= 40 ? "warn-t" : ""}">${esc(x.k)} ${x.w}-${x.l}</span>`).join(" ")}</div>` : ""}</div>`;
  if (b.players.length) h += `<div class="card"><h3>👥 Ils te l'ont joué</h3>${b.players.slice(0, 10).map((p) => `<div class="row" data-opp="${esc(p.id)}">${av(p.id, p.name, "sm")}<div class="grow"><b>${esc(p.name)}</b><div class="muted small">${fmtDate(p.last)}</div></div>${wl(p.w, p.l)}</div>`).join("")}</div>`;
  if (b.review || b.nx || b.stk || b.marks.length || b.vodSets.length) h += `<div class="card"><h3>🎬 Tes revues</h3>${b.stk ? `<div class="small">💀 Tes stocks partent surtout par <b>${esc(stkName(b.stk.top).toLowerCase())}</b>${b.stk.avg != null ? `, à ${b.stk.avg} % en moyenne` : ""}</div>` : ""}${b.nx ? `<div class="small">⚔ Ton neutral contre lui : <b>${b.nx.pct} %</b> <span class="muted">(${b.nx.w}/${b.nx.n})</span></div>` : ""}
    ${b.review ? b.review.top.map((x) => `<div class="small">${rvCatIcon(x.c)} <b>${esc(rvCatName(x.c))}</b> ×${x.n}</div>`).join("") : ""}${b.good ? `<div class="small">✅ ${b.good} bon(s) moment(s)</div>` : ""}
    ${b.marks.slice(0, 5).map((m) => `<a class="row small mu-mk ${m.kind}" href="${esc(yt(m.url, m.secs))}" target="_blank" rel="noopener">${rvKindIcon(m.kind)}${rvCatIcon(m.cat)}<div class="grow">${esc(m.set.opp)} ${esc(m.t)}${m.text ? ` · ${esc(m.text)}` : ""}</div>▶</a>`).join("")}
    ${b.vodSets.filter((x) => !x.n).slice(0, 4).map((x) => `<a class="row small" href="${esc(x.url)}" target="_blank" rel="noopener">🎬<div class="grow">${esc(x.set.opp)} · ${fmtDate(x.set.ts)} <span class="muted">à revoir (sur le Hub)</span></div>▶</a>`).join("")}</div>`;
  if (typeof scVods === "function") {
    const K = scSlug(k), M = C.section("lineup").filter(([, v]) => v && v.cat && v.cat !== "learn").map(([s]) => scSlug(s));
    const has = (l, S) => (l || []).some((x) => S.includes(scSlug(x)) || S.includes(scSlug(scCharName(x))));
    const vs = scVods().filter((v) => v.p1 && ((has(v.c1, [K]) && (!M.length || has(v.c2, M))) || (has(v.c2, [K]) && (!M.length || has(v.c1, M)))));
    const best = muMastersPhone(k, M);
    if (best) h += best;
    if (vs.length) h += `<div class="card"><h3>📺 VODs du matchup <span class="muted small">${vs.length}</span></h3>${vs.slice(0, 5).map((v) => `<a class="row" href="${esc(v.url)}" target="_blank" rel="noopener">▶<div class="grow small">${esc(v.p1)} ${scChars(v.c1)} vs ${esc(v.p2)} ${scChars(v.c2)}<div class="muted">${esc(v.event || v.ch)} · ${esc(v.at.split("-").reverse().join("/"))}</div></div></a>`).join("")}</div>`;
  }
  return h;
}
function sheetNewSet() {
  sheet(`<h2>＋ Un set hors start.gg</h2><label>Adversaire</label><input type="text" id="ns-opp">
    <label>Score (toi – lui)</label><div class="mark"><input type="number" id="ns-a" value="2" min="0" max="9"><input type="number" id="ns-b" value="0" min="0" max="9"></div>
    <label>Date</label><input type="date" id="ns-d" value="${new Date().toISOString().slice(0, 10)}"><label>Tournoi</label><input type="text" id="ns-t" placeholder="(facultatif)">
    <div class="btns"><button class="btn" data-act="close">Annuler</button><button class="btn accent" data-act="ns-save">Ajouter</button></div>`);
}
function sheetSettings() {
  const c = D.cfg;
  sheet(`<h2>⚙ Réglages</h2>
    <div class="card"><h3>start.gg</h3><label>Ton profil</label><input type="url" id="s-prof" placeholder="https://www.start.gg/user/…" value="${esc(c.profile)}">
      <label>Jeton start.gg</label><input type="password" id="s-sg" autocomplete="off" placeholder="${c.sgToken ? "•••••• (enregistré)" : "Developer Settings → Personal Access Tokens"}"></div>
    <div class="card"><h3>☁ Synchro avec le Hub</h3><label>Dépôt GitHub privé</label><input type="text" id="s-repo" placeholder="ton-pseudo/sigo-smash-data" value="${esc(c.repo)}" autocapitalize="off">
      <label>Jeton GitHub (ce dépôt seulement)</label><input type="password" id="s-gh" autocomplete="off" placeholder="${c.ghToken ? "•••••• (enregistré)" : "github_pat_…"}">
      <label>Mot de passe de synchro (le même que dans le Hub)</label><input type="password" id="s-pw" autocomplete="off" placeholder="${c.pass ? "•••••• (enregistré)" : "8 caractères au moins"}"></div>
    <div class="card"><h3>🗺 Stages</h3><label>Starters de ton ruleset (séparés par des virgules)</label><input type="text" id="s-starters" value="${esc(starters().join(", "))}">
      <label>Counterpicks</label><input type="text" id="s-cps" value="${esc(counterpicks().join(", "))}"></div>
    <div class="card"><h3>🥋 Shobu</h3><label>Ton pseudo Shobu</label><input type="text" id="s-sbu" autocapitalize="off" value="${esc(c.shobuUser || "")}">
      <div class="muted small">Shobu ne laisse pas une appli web lire son API : c'est le Hub (allumé) qui relit les brackets Shobu et te les envoie par la synchro chiffrée. Pas de clé Shobu sur le téléphone.</div></div>
    <div class="muted small">Tout reste sur ce téléphone. Les jetons ne quittent l'appli que vers start.gg et GitHub. En cas de perte du téléphone : révoque-les (start.gg, GitHub).</div>
    <div class="btns"><button class="btn danger" data-act="reset">Tout effacer</button><button class="btn accent" data-act="save-settings">Enregistrer</button></div>`);
}

/* ------------------------------------------------------------ les gestes */
function bindView() {
  const fq = $("#find-q"); if (fq) fq.onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); findGo(); } };
  const q = $("#pq"); if (q) q.oninput = () => { pq = q.value; clearTimeout(q.t); q.t = setTimeout(() => { render(); const n = $("#pq"); n.focus(); n.setSelectionRange(pq.length, pq.length); }, 200); }; }
document.addEventListener("click", async (e) => {
  const tab = e.target.closest("#tabs [data-tab]"); if (tab) { if (tab.dataset.tab === D.tab) { SCROLL[lastTab] = 0; window.scrollTo({ top: 0, behavior: "smooth" }); return; } D.tab = tab.dataset.tab; save(); render(); return; }
  if (e.target.closest("#gear")) return sheetSettings();
  if (e.target.closest("#sync")) return syncAll();
  if (e.target.id === "sheet-back") return closeSheet();
  const seg = e.target.closest("[data-seg]"); if (seg) { tourSeg = seg.dataset.seg; return render(); }
  const sc = e.target.closest("[data-scout]"); if (sc && sc.dataset.scout) { if (CUR && sc.closest("#sheet")) BACK = CUR; CUR = null; return sheetScout(sc.dataset.scout, sc.dataset.name); }
  const pln = e.target.closest("#sheet [data-plan]"); if (pln) return sheetPlan(pln.dataset.plan, pln.dataset.pn);     // (🗺 v146)
  const plh = e.target.closest("[data-plan-home]"); if (plh) { BACK = $("#sheet-back").hidden ? null : CUR; CUR = null; return sheetPlan(plh.dataset.planHome, plh.dataset.name); }     // (🎯 v157 ; v188 : depuis la fiche du tournoi, ← y revient)
  const bkj = e.target.closest("#sheet [data-bkjgo]"); if (bkj && BK) return bkCenter(bkj.dataset.bkjgo);
  const bkp = e.target.closest("#sheet [data-bkp]"); if (bkp && BK) { BK.hl = BK.hl === bkp.dataset.bkp ? null : bkp.dataset.bkp; const sc = $(".bk-wrap")?.scrollLeft; drawBracket(); if ($(".bk-wrap")) $(".bk-wrap").scrollLeft = sc || 0; return; }
  const op0 = e.target.closest("#sheet [data-opp]"); if (op0) { if (CUR) BACK = CUR; CUR = null; return sheetOpp(op0.dataset.opp); }
  const el = e.target.closest("[data-act]"), act = el?.dataset.act;
  if (act) e.preventDefault();
  if (act === "close") return closeSheet();
  if (act === "notif") { try { await Notification.requestPermission(); } catch (_) {} return render(); }
  if (act === "share") return shareCard(el.dataset.k);
  if (act === "bracket") return sheetBracket(el.dataset.eid, el.dataset.title);
  if (act === "find-go") return findGo();
  if (act === "find-ev") {
    const F = D.find || {}, t = [...(F.results || []), ...(F.recent || [])].find((x) => x.id === el.dataset.tid), ev = t?.events.find((x) => x.eid === el.dataset.eid);
    if (t) { F.recent = [t, ...(F.recent || []).filter((x) => x.id !== t.id)].slice(0, 12); D.find = F; save(); render(); }
    return sheetBracket(el.dataset.eid, `${t?.name || ""}${ev ? " · " + ev.name : ""}`);
  }
  if (act === "bk-refresh") return refreshBracket(false);
  if (act === "bk-live") { BK.live = !BK.live; BK.next = Date.now() + BK_EVERY(); return drawBracket(); }
  if (act === "bk-me") { BK.hl = null; return drawBracket(); }
  if (act === "bk-proj") { D.cfg.bkProj = D.cfg.bkProj === false; save(); return drawBracket(); }
  if (act === "bk-go") { BK.phase = null; return bkCenter(el.dataset.id); }      // (ouvre la phase / poule du set, et le centre)
  if (act === "day") return sheetDay(el.dataset.tid);
  if (act === "bk-mine") { const t = bkTarget(BK.data); return t ? bkCenter(t.id) : toast("Pas de set à toi dans ce bracket.", true); }
  if (act === "bk-z") return bkZoom((BK.z || 1) * (+el.dataset.z > 0 ? 1.25 : 0.8));
  if (act === "bk-fit") return bkFit();
  if (act === "bk-ev") { if (el.dataset.id !== String(BK.eid)) sheetBracket(el.dataset.id, (BK.data?.tournament ? BK.data.tournament + " · " : "") + el.dataset.name); return; }
  if (act === "bk-ph") { BK.phase = el.dataset.id; BK.group = null; BK.hl = null; return drawBracket(); }
  if (act === "bk-g") { BK.group = el.dataset.id; return drawBracket(); }
  if (act === "strike") { el.classList.toggle("struck"); return strikeHint(el.closest(".stages")); }
  if (act === "stage-char") return;
  if (act === "back") { const b = BACK; BACK = null; return b ? b() : closeSheet(); }
  if (act === "live-refresh") { const u = ups().find((t) => t.events.some((ev) => ev.eid === el.closest("[data-eid]")?.dataset.eid)); if (u) loadLive(u); return; }
  if (act === "settings") return sheetSettings();
  if (act === "rescout") return sheetScout(el.dataset.pid, el.dataset.name, true);
  if (act === "save-opp") { C.set("opp_notes", el.dataset.pid, $("#opp-note").value.trim()); toast("📝 Note enregistrée."); if (BACK) { const b = BACK; BACK = null; return b(); } return closeSheet(); }
  if (act === "tnote-draft") { const st = stats(allSets()), t = st.tours.find((x) => x.key === el.dataset.k), n = $("#tnote"); if (!t || !n) return;
    const d = recapNote(t, recapFacts(t, st.uf), (r) => dayLab(r || "")); n.value = n.value.trim() ? n.value.trimEnd() + "\n\n" + d : d; return n.focus(); }
  if (act === "save-tnote") { C.set("tour_notes", el.dataset.eid, $("#tnote").value.trim()); return toast("📝 Enregistré."); }
  if (act === "wake") { localStorage.setItem("sigo.wake", wakePref() ? "0" : "1"); await wakeSync(); toast(wakePref() ? "🔆 L'écran reste allumé pendant le tournoi." : "Écran : veille normale."); return CUR === DAYDRAW ? sheetDay(DAY, true) : render(); }
  if (act === "save-mu") { C.set("matchups", el.dataset.k, $("#mu-text").value.trim()); toast("📒 Fiche enregistrée."); return closeSheet(); }
  if (act === "mu-new") { const k = prompt("Fiche matchup : quel personnage ?"); if (k && k.trim()) sheetMu(k.trim()); return; }
  if (act === "mark-add") { $("#marks").insertAdjacentHTML("beforeend", markRow()); $("#marks .mark:last-child .mk-t").focus(); return; }
  if (act === "mark-go") { const u = $("#vod-url").value.trim(); if (!/^https?:\/\//.test(u)) return toast("Mets d'abord le lien de la VOD.", true); window.open(vodAt(u, secs(el.parentElement.querySelector(".mk-t").value) || 0), "_blank", "noopener"); return; }
  if (act === "fill") { BACK = null; window.FILLSKIP = []; return sheetFill([]); }   // (🎭 v147)
  if (act === "fill-pick") return fillPick(el.dataset.who, el.dataset.v);
  if (act === "fill-skip") { (window.FILLSKIP ||= []).push(el.dataset.id); return sheetFill(window.FILLSKIP); }
  if (act === "mode-flt") { D.mode = el.dataset.mode === "all" ? "" : el.dataset.mode; save(); render(); return; }
  if (act === "set-mode") { $$("#set-mode [data-mode]").forEach((b) => b.classList.toggle("on", b === el)); return; }
  if (act === "save-set") {
    const id = el.dataset.id;
    C.set("notes", id, $("#set-note").value.trim());
    const ss = allSetsRaw().find((x) => x.id === id), mo = $("#set-mode .on")?.dataset.mode;        // (🎮 v170)
    if (ss && mo && mo !== modeOf(ss)) C.set("modes", id, mo === modeAuto(ss) ? null : mo);
    const url = $("#vod-url").value.trim();
    if (url && !/^https?:\/\//.test(url)) return toast("Le lien de la VOD doit commencer par https://", true);
    const marks = $$("#marks .mark").map((m) => ({ t: m.querySelector(".mk-t").value.trim(), text: m.querySelector(".mk-x").value.trim().slice(0, 200) }))
      .filter((m) => m.text && secs(m.t) != null).map((m) => ({ t: fmtT(secs(m.t)), text: m.text })).sort((a, b) => secs(a.t) - secs(b.t));
    const was = C.get("vods", id) || {}, keep = Object.fromEntries(["nx", "stk"].filter((k) => was[k]?.length).map((k) => [k, was[k]]));   // (⚔ v164 : la revue faite sur le Hub est gardée)
    C.set("vods", id, url || marks.length || Object.keys(keep).length ? { ...keep, url, marks } : null);
    toast("📓 Enregistré."); return closeSheet();
  }
  if (act === "set-del") { if (confirm("Supprimer ce set ajouté à la main ?")) { const id = el.dataset.id; C.set("manual", id, null); C.set("notes", id, null); C.set("vods", id, null); closeSheet(); } return; }
  if (act === "set-new") return sheetNewSet();
  if (act === "ns-save") {
    const opp = $("#ns-opp").value.trim().slice(0, 60); if (!opp) return toast("Indique l'adversaire.", true);
    const a = +$("#ns-a").value || 0, b = +$("#ns-b").value || 0, id = "m" + new Date().toISOString().replace(/\D/g, "").slice(0, 17) + "p";
    C.set("manual", id, { id, source: "manual", ts: ($("#ns-d").value || new Date().toISOString().slice(0, 10)) + "T12:00:00", tournament: $("#ns-t").value.trim().slice(0, 80) || "Hors tournoi",
      event: "", entrants: 0, online: false, game: ULT, round: "", losers: false, seed: null, place: null, opp, opp_id: "m:" + opp.toLowerCase(), opp_seed: null, score: [a, b], win: a > b, dq: false, games: [] });
    toast("✍ Set ajouté."); return closeSheet();
  }
  if (act === "save-settings") {
    const c = D.cfg, prof = $("#s-prof").value.trim(), repo = $("#s-repo").value.trim().replace(/^https?:\/\/github\.com\//, "").replace(/\.git$|\/$/g, "");
    if (prof && !/user\/[0-9a-zA-Z]{6,12}/.test(prof)) return toast("Profil : https://www.start.gg/user/…", true);
    if (repo && !/^[\w.-]+\/[\w.-]+$/.test(repo)) return toast("Dépôt : ton-pseudo/sigo-smash-data", true);
    const pw = $("#s-pw").value; if (pw && pw.length < 8) return toast("Mot de passe : 8 caractères au moins.", true);
    const list = (id) => $(id).value.split(",").map((x) => x.trim()).filter(Boolean).slice(0, 12);
    c.starters = list("#s-starters"); c.cps = list("#s-cps");
    c.shobuUser = $("#s-sbu").value.trim().replace(/^@/, "").slice(0, 40); delete c.shobuKey;
    Object.assign(c, { profile: prof, repo, sgToken: $("#s-sg").value.trim() || c.sgToken, ghToken: $("#s-gh").value.trim() || c.ghToken, pass: pw || c.pass });
    save(); closeSheet(); toast("Enregistré : synchronisation…"); return syncAll();
  }
  if (act === "reset") { if (confirm("Effacer toutes les données de l'appli sur ce téléphone ? (Le Hub et le dépôt ne sont pas touchés.)")) { localStorage.removeItem(KEY); location.reload(); } return; }
  const goal = e.target.closest("[data-goal]");
  if (goal) { const g = C.get("goals", goal.dataset.goal); if (g) { C.set("goals", g.id, { ...g, done: !g.done }); render(); } return; }
  const up = e.target.closest("[data-up]"); if (up) return sheetUp(up.dataset.up);
  const tr = e.target.closest("[data-tour]"); if (tr) return sheetTour(tr.dataset.tour);
  const st = e.target.closest("[data-set]"); if (st) return sheetSet(st.dataset.set);
  const op = e.target.closest("[data-opp]"); if (op) return sheetOpp(op.dataset.opp);
  const mu = e.target.closest("[data-mu]"); if (mu) return sheetMu(mu.dataset.mu);
});

/* ------------------------------------------------------------ démarrage */
if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});
render();
if (navigator.onLine && (D.cfg.sgToken || D.cfg.repo) && (!D.lastCloud || Date.now() - new Date(D.lastCloud).getTime() > 10 * 60000)) syncAll();
/* (v201) l'appli rouverte depuis l'arrière-plan, ou laissée ouverte : relue toutes les 5 min (avant : seulement au lancement) */
let AUTO_AT = Date.now();
function autoSync() {
  if (document.hidden || !navigator.onLine || !(D.cfg.sgToken || D.cfg.repo)) return;
  if (Date.now() - AUTO_AT < (+localStorage.getItem("sigo.dev.autosync") || 5 * 60000)) return;
  AUTO_AT = Date.now(); syncAll();
}
document.addEventListener("visibilitychange", autoSync); setInterval(autoSync, 30000);
window.addEventListener("online", () => cloudSoon());

/* ------------------------------------------------------------ (v69) tirer vers le bas pour synchroniser */
(() => {
  let y0 = null, pull = 0;
  const ind = document.body.appendChild(Object.assign(document.createElement("div"), { id: "ptr", innerHTML: "⟳" }));
  document.addEventListener("touchstart", (e) => { y0 = window.scrollY <= 0 && $("#sheet-back").hidden ? e.touches[0]?.clientY ?? null : null; pull = 0; }, { passive: true });
  document.addEventListener("touchmove", (e) => {
    if (y0 == null || !e.touches[0]) return; pull = Math.max(0, e.touches[0].clientY - y0);
    if (window.scrollY > 0) { y0 = null; pull = 0; }
    ind.style.transform = `translate(-50%, ${Math.min(pull, 110) - 50}px) rotate(${pull * 3}deg)`; ind.classList.toggle("go", pull > 80); ind.style.opacity = Math.min(1, pull / 80);
  }, { passive: true });
  document.addEventListener("touchend", () => {
    if (y0 != null && pull > 80 && !$("#sync").classList.contains("spin")) $("#sync").click();
    y0 = null; pull = 0; ind.style.transform = "translate(-50%, -50px)"; ind.style.opacity = 0; ind.classList.remove("go");
  });
})();
