// 1860 News – Web-App (iPhone & alle Browser). Inoffizielle Fan-App, programmiert mit Claude.
"use strict";

const APP = { version: "1.0 (Web)", date: "30.11.2026", author: "Tom (TomB2804)" };
const TEAM = "134242";
const TZ = "Europe/Berlin";
const CAT_COLOR = { Spiel: "#4CAF50", Transfers: "#FFB300", Verein: "#6CC4F0", News: "#9FB3C8" };

const S = { tab: "news", plan: "next", filter: "Alle", round: -1, news: [], newsAt: 0, events: [], planAt: 0, loading: true };
const $main = document.getElementById("main");

// ------------------------------------------------------------------ Hilfen

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmt = (t, o) => new Intl.DateTimeFormat("de-DE", { timeZone: TZ, ...o }).format(new Date(t));
const dayKey = t => fmt(t, { year: "numeric", month: "2-digit", day: "2-digit" });
const name = n => n === "1860 Munich" ? "TSV 1860 München" : n === "Bayern Munich II" ? "FC Bayern München II"
  : String(n).replace("Munich", "München").replace("Nuremberg", "Nürnberg");
const enc = encodeURIComponent;

function ago(t) {
  if (!t) return "";
  const m = Math.floor((Date.now() - t) / 60000);
  if (m < 1) return "gerade eben";
  if (m < 60) return `vor ${m} Min.`;
  if (m < 1440) return `vor ${Math.floor(m / 60)} Std.`;
  if (m < 2880) return "gestern";
  return `vor ${Math.floor(m / 1440)} Tagen`;
}

const finished = m => ["FT", "AET", "PEN", "AP", "Match Finished"].includes(m.st) && m.hs != null && m.as != null;
const isLive = m => ["1H", "HT", "2H", "ET", "BT", "P", "LIVE"].includes(m.st);
const postponed = m => ["PST", "CANC", "ABD", "SUSP"].includes(m.st);
const ours = m => m.hid === TEAM || m.aid === TEAM;
function result(m) {
  if (!finished(m) || !ours(m)) return null;
  const own = m.hid === TEAM ? m.hs : m.as, other = m.hid === TEAM ? m.as : m.hs;
  return own > other ? "S" : own < other ? "N" : "U";
}
const RES_COLOR = { S: "#22C55E", U: "#F59E0B", N: "#EF4444" };

// ------------------------------------------------------------------ Laden

async function getJSON(url) {
  const r = await fetch(url + "?t=" + Date.now(), { cache: "no-store" });
  if (!r.ok) throw new Error(r.status);
  return r.json();
}

async function load() {
  S.loading = true; render();
  const [n, p] = await Promise.allSettled([getJSON("data/news.json"), getJSON("data/spielplan.json")]);
  if (n.status === "fulfilled") { S.news = n.value.items || []; S.newsAt = n.value.updated || 0; }
  if (p.status === "fulfilled") { S.events = p.value.events || []; S.planAt = p.value.updated || 0; }
  S.loading = false; render();
}

// ------------------------------------------------------------------ Navigation

document.getElementById("tabs").addEventListener("click", e => {
  const b = e.target.closest("button[data-tab]");
  if (b) go(b.dataset.tab);
});
document.querySelectorAll("[data-go]").forEach(el => el.addEventListener("click", () => go(el.dataset.go)));

function go(tab) {
  S.tab = tab;
  document.querySelectorAll("#tabs button").forEach(b => b.classList.toggle("sel", b.dataset.tab === tab));
  render();
  window.scrollTo({ top: 0 });
  history.replaceState(null, "", "#" + tab);
}

$main.addEventListener("click", e => {
  const a = e.target.closest("[data-act]");
  if (!a) return;
  const v = a.dataset.v;
  switch (a.dataset.act) {
    case "filter": S.filter = v; render(); break;
    case "plan": S.plan = v; render(); break;
    case "round": S.round = +v; render(); break;
    case "reload": load(); break;
    case "share": e.preventDefault(); share(a.dataset.t, a.dataset.l); break;
  }
});

function share(title, url) {
  if (navigator.share) navigator.share({ title, url }).catch(() => {});
  else navigator.clipboard?.writeText(url);
}

// ------------------------------------------------------------------ Darstellung

function render() {
  const views = { news: viewNews, plan: viewPlan, round: viewRound, table: viewTable, info: viewInfo };
  $main.innerHTML = (views[S.tab] || viewNews)();
  if (S.tab === "plan") tickCountdown();
}

const spinner = () => `<div class="spin"></div>`;

function statusRow(text) {
  return `<div class="row" style="margin:8px 2px 0"><div class="grow status">${text}</div>
    <button class="pill" data-act="reload">↻ Aktualisieren</button></div>`;
}

// ---------- News

function viewNews() {
  if (S.loading && !S.news.length) return statusRow("Lade Meldungen …") + spinner();
  const all = S.news;
  let h = statusRow(all.length ? `${all.length} Meldungen · Stand ${fmt(S.newsAt, { hour: "2-digit", minute: "2-digit" })} Uhr` : "Keine Meldungen geladen");
  if (!all.length) return h + `<div class="empty">Keine Meldungen geladen.<br>Internet prüfen und „Aktualisieren“ tippen.</div>`;
  const t = all[0];
  h += `<a class="top" href="${esc(t.l)}" target="_blank" rel="noopener">
    <span class="badge" style="background:#6CC4F0">TOP-MELDUNG</span>
    <h2>${esc(t.t)}</h2><div class="meta">${esc(t.s)} · ${ago(t.d)}</div></a>`;
  h += `<div class="chips">` + ["Alle", "Spiel", "Transfers", "Verein", "News"].map(c => {
    const n = c === "Alle" ? all.length : all.filter(x => x.c === c).length;
    return `<button class="chip ${S.filter === c ? "sel" : ""}" data-act="filter" data-v="${c}">${c}${n ? "  " + n : ""}</button>`;
  }).join("") + `</div>`;
  const list = all.slice(1).filter(x => S.filter === "Alle" || x.c === S.filter);
  if (!list.length) h += `<div class="empty">Keine weiteren Meldungen in dieser Kategorie.</div>`;
  for (const n of list) {
    const col = CAT_COLOR[n.c] || "#9FB3C8";
    h += `<a class="card news" href="${esc(n.l)}" target="_blank" rel="noopener">
      <div class="bar" style="background:${col}"></div>
      <div class="body"><h3>${esc(n.t)}</h3>
      <div class="meta"><span class="badge" style="background:${col}">${n.c.toUpperCase()}</span>
      <span>${esc(n.s)} · ${ago(n.d)}</span></div></div></a>`;
  }
  return h;
}

// ---------- Spielplan

function games() { return S.events.filter(ours).sort((a, b) => (a.t || 0) - (b.t || 0)); }

function viewPlan() {
  if (S.loading && !S.events.length) return spinner();
  let h = `<div class="chips" style="padding-top:8px">
    <button class="chip ${S.plan === "next" ? "sel" : ""}" data-act="plan" data-v="next">📅 Nächste Spiele</button>
    <button class="chip ${S.plan === "past" ? "sel" : ""}" data-act="plan" data-v="past">⏮ Vergangene</button></div>`;
  h += `<div class="status" style="margin:0 2px 8px">Regionalliga Bayern ${seasonLabel()} · Stand ${S.planAt ? fmt(S.planAt, { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) + " Uhr" : "–"}</div>`;
  return h + (S.plan === "next" ? viewNext() : viewPast());
}

function seasonLabel() {
  const ys = S.events.map(e => e.t).filter(Boolean);
  if (!ys.length) return "";
  const y = +fmt(Math.min(...ys), { year: "numeric" });
  return `${y}/${String(y + 1).slice(2)}`;
}

function viewNext() {
  const up = games().filter(m => !finished(m));
  if (!up.length) return `<div class="empty">Keine weiteren Spiele in dieser Saison.</div>`;
  const m = up[0];
  const home = m.hid === TEAM;
  let h = `<div class="hero">
    <span class="badge" style="background:#6CC4F0">${isLive(m) ? "LIVE" : "NÄCHSTES SPIEL"} · ${m.r}. SPIELTAG</span>
    <div class="teams" style="margin-top:10px">${esc(name(m.home))}\n–\n${esc(name(m.away))}</div>
    ${isLive(m) && m.hs != null ? `<div class="res live" style="font-size:26px;margin-top:6px">${m.hs} : ${m.as}</div>` : ""}
    <div class="when">${m.t ? fmt(m.t, { weekday: "short", day: "2-digit", month: "2-digit", year: "numeric" }) + " · " + fmt(m.t, { hour: "2-digit", minute: "2-digit" }) + " Uhr" : "Termin noch offen"}
    · ${home ? "🏠 Heimspiel" : "🚌 Auswärts"}</div>
    ${m.venue ? `<div class="when">📍 ${esc(m.venue)}</div>` : ""}
    ${m.t && m.t > Date.now() ? `<div class="count" id="countdown" data-t="${m.t}"></div>` : ""}
  </div>`;
  const q = `${name(m.home)} ${name(m.away)}`;
  h += `<div class="card tv"><div class="section" style="margin:0">📺 Wo läuft das Spiel?</div>
    <p>Der BR zeigt die Spiele der Löwen in der Regel kostenlos im Livestream – bei BR24Sport, in der ARD Mediathek,
    bei Joyn und auf YouTube. Ausgewählte Spiele laufen zusätzlich live im BR Fernsehen. Kurzfristige Änderungen sind
    möglich – im Zweifel auf „Übertragung prüfen“ tippen.</p>
    <div class="btns">
      <a style="background:#1E40AF" target="_blank" rel="noopener" href="https://www.ardmediathek.de/suche/${enc("1860 München live")}">▶ ARD Mediathek</a>
      <a style="background:#B91C1C" target="_blank" rel="noopener" href="https://www.youtube.com/results?search_query=${enc("BR24Sport 1860 live")}">▶ YouTube BR24Sport</a>
      <a style="background:#0F766E" target="_blank" rel="noopener" href="https://www.joyn.de/suche?q=1860">▶ Joyn</a>
      <a style="background:#334155" target="_blank" rel="noopener" href="https://www.google.com/search?q=${enc(q + " live TV Stream")}">🔎 Übertragung prüfen</a>
    </div></div>`;
  h += `<div class="section">Weitere Spiele</div>`;
  // spielfreie Spieltage zwischen den Spielen einfügen
  const byes = byeRounds();
  const rows = up.slice(1).map(g => ({ t: g.t || 9e15, html: gameRow(g) }))
    .concat(byes.filter(b => b.from > (m.t || 0)).map(b => ({ t: b.from, html: `<div class="card bye">☕ ${b.r}. Spieltag · spielfrei (${fmt(b.from, { day: "2-digit", month: "2-digit" })}${b.to !== b.from && dayKey(b.to) !== dayKey(b.from) ? "–" + fmt(b.to, { day: "2-digit", month: "2-digit" }) : ""})</div>` })))
    .sort((a, b) => a.t - b.t);
  h += rows.map(r => r.html).join("") || `<div class="note">Keine weiteren Spiele.</div>`;
  return h;
}

function byeRounds() {
  const rounds = {};
  for (const e of S.events) if (e.r > 0) (rounds[e.r] ||= []).push(e);
  const out = [];
  for (const [r, list] of Object.entries(rounds)) {
    if (list.some(ours)) continue;
    const ts = list.map(e => e.t).filter(Boolean);
    if (ts.length) out.push({ r: +r, from: Math.min(...ts), to: Math.max(...ts) });
  }
  return out;
}

function gameRow(m) {
  const home = m.hid === TEAM;
  const res = result(m);
  const right = finished(m)
    ? `<span class="res">${home ? m.hs + ":" + m.as : m.as + ":" + m.hs}</span> <span class="res-badge" style="background:${RES_COLOR[res]}">${res}</span>`
    : isLive(m) ? `<span class="res live">${m.hs ?? 0}:${m.as ?? 0} LIVE</span>`
    : postponed(m) ? `<span class="status">verlegt</span>`
    : `<span class="status">${m.t ? fmt(m.t, { hour: "2-digit", minute: "2-digit" }) : ""}</span>`;
  const href = finished(m) ? `https://www.youtube.com/results?search_query=${enc(name(m.home) + " " + name(m.away) + " Highlights BR24Sport")}` : "";
  const inner = `<div class="game">
    <div class="date"><span>${m.t ? fmt(m.t, { weekday: "short" }) : "–"}</span><b>${m.t ? fmt(m.t, { day: "2-digit", month: "2-digit" }) : "offen"}</b></div>
    <div class="grow"><div class="opp">${home ? "🏠" : "🚌"} ${esc(name(home ? m.away : m.home))}</div>
    <div class="sub">${m.r}. Spieltag${m.venue ? " · " + esc(m.venue) : ""}</div></div>
    <div>${right}</div></div>`;
  return href ? `<a class="card" target="_blank" rel="noopener" href="${href}">${inner}</a>` : `<div class="card">${inner}</div>`;
}

function viewPast() {
  const past = games().filter(finished).reverse();
  if (!past.length) return `<div class="empty">Noch keine Spiele gespielt.</div>`;
  const c = { S: 0, U: 0, N: 0 }; let goals = 0, against = 0;
  for (const m of past) {
    c[result(m)]++;
    goals += m.hid === TEAM ? m.hs : m.as; against += m.hid === TEAM ? m.as : m.hs;
  }
  const form = past.slice(0, 5).reverse().map(m => `<span class="res-badge" style="background:${RES_COLOR[result(m)]}">${result(m)}</span>`).join("");
  return `<div class="card"><div class="section" style="margin:0 0 6px">Bilanz der Saison</div>
    <div style="font-size:15px;color:#fff">${past.length} Spiele · ${c.S} S · ${c.U} U · ${c.N} N<br>
    Tore ${goals}:${against} · ${c.S * 3 + c.U} Punkte</div>
    <div class="form"><span class="status">Form:</span>${form}</div></div>
    <div class="section">Ergebnisse · antippen = Highlights</div>` + past.map(gameRow).join("");
}

let cdTimer = 0;
function tickCountdown() {
  clearInterval(cdTimer);
  const el = document.getElementById("countdown");
  if (!el) return;
  const upd = () => {
    const d = +el.dataset.t - Date.now();
    if (d <= 0) { el.textContent = "Anpfiff!"; return; }
    const dd = Math.floor(d / 864e5), hh = Math.floor(d / 36e5) % 24, mm = Math.floor(d / 6e4) % 60;
    el.textContent = `⏱ noch ${dd ? dd + " T " : ""}${hh} Std ${mm} Min`;
  };
  upd(); cdTimer = setInterval(upd, 30000);
}

// ---------- Spieltag

function currentRound(rounds) {
  const now = Date.now();
  const started = S.events.filter(e => e.t && e.t <= now + 6 * 36e5 && !postponed(e)).sort((a, b) => a.t - b.t).slice(-9);
  if (!started.length) return rounds[0];
  const cnt = {};
  for (const e of started) cnt[e.r] = (cnt[e.r] || 0) + 1;
  return +Object.entries(cnt).sort((a, b) => (b[1] * 1000 + +b[0]) - (a[1] * 1000 + +a[0]))[0][0];
}

function viewRound() {
  if (S.loading && !S.events.length) return spinner();
  const rounds = [...new Set(S.events.map(e => e.r).filter(r => r > 0))].sort((a, b) => a - b);
  if (!rounds.length) return `<div class="empty">Noch keine Spieltage geladen.</div>`;
  const cur = currentRound(rounds);
  if (!rounds.includes(S.round)) S.round = cur;
  const i = rounds.indexOf(S.round);
  const gs = S.events.filter(e => e.r === S.round).sort((a, b) => (a.t || 9e15) - (b.t || 9e15) || a.home.localeCompare(b.home));
  const ts = gs.map(g => g.t).filter(Boolean);
  let when = "Termine noch offen";
  if (ts.length) {
    const a = Math.min(...ts), b = Math.max(...ts);
    when = dayKey(a) === dayKey(b) ? fmt(a, { weekday: "short", day: "2-digit", month: "2-digit", year: "numeric" })
      : fmt(a, { weekday: "short", day: "2-digit", month: "2-digit" }) + " – " + fmt(b, { weekday: "short", day: "2-digit", month: "2-digit", year: "numeric" });
  }
  const done = gs.filter(finished).length;
  let h = `<div class="nav" style="margin-top:8px">
    <button class="arrow" data-act="round" data-v="${rounds[i - 1] ?? S.round}" ${i > 0 ? "" : "disabled"}>◀</button>
    <div class="mid"><b>${S.round}. Spieltag</b><span>${when}</span>
    <small>${S.round === cur ? "aktueller Spieltag · " : ""}${done} von ${gs.length} Spielen beendet</small></div>
    <button class="arrow" data-act="round" data-v="${rounds[i + 1] ?? S.round}" ${i < rounds.length - 1 ? "" : "disabled"}>▶</button></div>`;
  if (S.round !== cur) h += `<button class="back" data-act="round" data-v="${cur}">↩ Zum aktuellen Spieltag (${cur}.)</button>`;
  h += `<div class="card" style="padding:4px 8px 8px">`;
  let last = "";
  for (const m of gs) {
    const d = m.t ? fmt(m.t, { weekday: "long", day: "2-digit", month: "2-digit", year: "numeric" }) : "Termin offen";
    if (d !== last) { h += `<div class="day">${d}</div>`; last = d; }
    const f = finished(m), hw = f && m.hs > m.as, aw = f && m.as > m.hs;
    const score = f ? `${m.hs}:${m.as}` : isLive(m) && m.hs != null ? `${m.hs}:${m.as}` : postponed(m) ? "–:–"
      : m.t ? fmt(m.t, { hour: "2-digit", minute: "2-digit" }) : "–:–";
    const tag = isLive(m) ? "LIVE" : postponed(m) ? "verlegt" : "";
    const color = isLive(m) ? "var(--red)" : f ? "#fff" : "var(--sky)";
    const inner = `<div class="t h ${hw || m.hid === TEAM ? "win" : ""}">${esc(name(m.home))}</div>
      <div class="s" style="color:${color};font-size:${f || isLive(m) ? 17 : 14}px">${score}${tag ? `<small${isLive(m) ? ' class="live"' : ""}>${tag}</small>` : ""}</div>
      <div class="t ${aw || m.aid === TEAM ? "win" : ""}">${esc(name(m.away))}</div>`;
    h += f ? `<a class="pair ${ours(m) ? "us" : ""}" target="_blank" rel="noopener" href="https://www.youtube.com/results?search_query=${enc(name(m.home) + " " + name(m.away) + " Highlights BR24Sport")}">${inner}</a>`
      : `<div class="pair ${ours(m) ? "us" : ""}">${inner}</div>`;
  }
  h += `</div><div class="note">Mit ◀ und ▶ durch alle ${rounds.length} Spieltage blättern. Ergebnis antippen → Highlights suchen.
    Spielfreie Mannschaften sind nicht aufgeführt. Zeiten in deutscher Zeit.</div>`;
  return h;
}

// ---------- Tabelle

function table() {
  const rows = {};
  const row = (n, id) => rows[id] ||= { team: n, id, sp: 0, s: 0, u: 0, n: 0, g: 0, a: 0 };
  for (const m of S.events) {
    row(m.home, m.hid); row(m.away, m.aid);
    if (!finished(m)) continue;
    const h = rows[m.hid], a = rows[m.aid];
    h.sp++; a.sp++; h.g += m.hs; h.a += m.as; a.g += m.as; a.a += m.hs;
    if (m.hs > m.as) { h.s++; a.n++; } else if (m.hs < m.as) { a.s++; h.n++; } else { h.u++; a.u++; }
  }
  return Object.values(rows).filter(r => r.id).map(r => ({ ...r, p: r.s * 3 + r.u, d: r.g - r.a }))
    .sort((x, y) => y.p - x.p || y.d - x.d || y.g - x.g || x.team.localeCompare(y.team));
}

function viewTable() {
  if (S.loading && !S.events.length) return spinner();
  const t = table();
  if (!t.length) return `<div class="empty">Noch keine Tabelle verfügbar.</div>`;
  const usIdx = t.findIndex(r => r.id === TEAM);
  let h = `<div class="status" style="margin:10px 2px 8px">Regionalliga Bayern ${seasonLabel()}</div>`;
  if (usIdx >= 0) {
    const gap = t[0].p - t[usIdx].p;
    h += `<div class="hero" style="padding:12px"><b style="color:#fff">🦁 Die Löwen stehen auf Platz ${usIdx + 1}${usIdx === 0 ? " – Tabellenführer!" : ` · ${gap} Punkte hinter Platz 1`}</b></div>`;
  }
  h += `<div class="card" style="padding:8px 6px"><table class="tab"><thead><tr>
    <th>#</th><th class="team">Verein</th><th>Sp</th><th>S-U-N</th><th>Tore</th><th>Diff</th><th>Pkt</th></tr></thead><tbody>`;
  t.forEach((r, i) => {
    const zone = i === 0 ? "#22C55E" : i >= t.length - 4 && t.length > 10 ? "#EF4444" : "transparent";
    h += `<tr class="${r.id === TEAM ? "us" : ""}"><td><span class="zone" style="background:${zone}"></span>${i + 1}</td>
      <td class="team">${esc(name(r.team))}</td><td>${r.sp}</td><td>${r.s}-${r.u}-${r.n}</td>
      <td>${r.g}:${r.a}</td><td>${r.d > 0 ? "+" : ""}${r.d}</td><td class="pts">${r.p}</td></tr>`;
  });
  h += `</tbody></table></div><div class="note">Grün = Tabellenführer (Aufstiegsrunde zur 3. Liga), Rot = Abstiegszone.
    Die Tabelle wird aus allen Ergebnissen berechnet (Punkte, Tordifferenz, Tore). Nachholspiele, Punktabzüge oder
    Sonderwertungen des Verbands können abweichen.</div>`;
  return h;
}

// ---------- Info & Wiki

function viewInfo() {
  const card = t => `<div class="card">${t}</div>`;
  const sec = t => `<div class="section">${t}</div>`;
  const standalone = navigator.standalone || matchMedia("(display-mode: standalone)").matches;
  return `<div class="info">` +
    sec("Über die App") + `<div class="card"><pre>App:          1860 News (Web-App)
Version:      ${APP.version}
Stand:        ${APP.date}
Ersteller:    ${APP.author}
Programmiert: mit Claude (Anthropic)
Quellcode:    github.com/TomB2804/LoewenNewsWeb</pre></div>` +
    card("Inoffizielle Fan-App. Kein Angebot des TSV München von 1860 e.V. Alle Meldungen stammen von den jeweiligen Nachrichtenseiten und werden nur verlinkt. Das Emblem oben rechts ist ein eigenes, neutrales Symbol.") +
    sec("Aufs iPhone holen") +
    card(standalone ? "✅ Läuft bereits als App vom Home-Bildschirm."
      : "1. Diese Seite in Safari öffnen.\n2. Unten auf ⬆︎ „Teilen“ tippen.\n3. „Zum Home-Bildschirm“ wählen → „Hinzufügen“.\n\nDanach startet 1860 News wie eine App – im Vollbild, mit eigenem Icon. Funktioniert genauso auf Android (Chrome → ⋮ → „Zum Startbildschirm hinzufügen“).") +
    sec("So funktioniert's") +
    card("• Die Daten werden automatisch alle 30 Minuten aktualisiert.\n• „↻ Aktualisieren“ lädt den neuesten Stand.\n• Meldung antippen → öffnet den Artikel.\n• Ohne Internet zeigt die App den zuletzt geladenen Stand.") +
    sec("Spielplan, Spieltag & Tabelle") +
    card("• Spielplan → Nächste: das nächste Spiel groß mit Datum, Anstoß, Heim/Auswärts, Countdown und „Wo läuft das Spiel?“, darunter alle weiteren Spiele und spielfreie Spieltage.\n• Spielplan → Vergangene: Saisonbilanz, Form der letzten 5 Spiele und alle Ergebnisse. Ergebnis antippen → Highlights auf YouTube suchen.\n• Spieltag: alle Paarungen und Ergebnisse eines Spieltags; mit ◀ und ▶ blättern, „↩“ springt zum aktuellen Spieltag.\n• Tabelle: die komplette Regionalliga Bayern, die Löwen sind blau markiert.\n\nDaten: TheSportsDB. Anstoßzeiten in deutscher Zeit.") +
    sec("Wo kann ich live zuschauen?") +
    card("Der Bayerische Rundfunk zeigt die Spiele der Löwen in der Regel kostenlos:\n• Livestream bei BR24Sport\n• ARD Mediathek\n• Joyn\n• YouTube-Kanal von BR24Sport\n• ausgewählte Spiele zusätzlich live im BR Fernsehen\n\nKurzfristige Änderungen sind möglich.") +
    sec("Kategorien & Quellen") +
    card("SPIEL – Ergebnisse, Spieltage, Aufstellung, Pokal\nTRANSFERS – Wechsel, Verträge, Neuzugänge\nVEREIN – Trainer, Gremien, Finanzen, Stadion\nNEWS – alles andere\n\nQuellen: Google News (u. a. tz, Abendzeitung, Süddeutsche, kicker, BR, Bild – letzte 14 Tage) und dieblaue24. Doppelte Meldungen werden zusammengefasst, Meldungen älter als 3 Wochen ausgeblendet.") +
    sec("Löwen-Wiki") + `<div class="card"><pre>Name:        TSV München von 1860 e.V.
Gegründet:   17. Mai 1860
Spitznamen:  Die Löwen, Sechzger
Farben:      Weiß und Blau
Stadion:     Städtisches Stadion an der
             Grünwalder Straße („Grünwalder“)
Saison 26/27: Regionalliga Bayern</pre></div>` +
    sec("Größte Erfolge") +
    card("🏆 Deutscher Meister 1966\n🏆 DFB-Pokalsieger 1942 und 1964\n🥈 Finale Europapokal der Pokalsieger 1965 (London, Wembley)\n⭐ Gründungsmitglied der Bundesliga 1963") +
    sec("Begriffe kurz erklärt") +
    card("Regionalliga Bayern – vierthöchste Spielklasse in Deutschland.\n\n3. Liga – dritthöchste Spielklasse, die erste eingleisige Profiliga unter der 2. Bundesliga.\n\nZwangsabstieg – Abstieg aus der Liga, der nicht sportlich, sondern z. B. durch eine Lizenz- oder Verbandsentscheidung zustande kommt.\n\nLizenzierung – Prüfung durch den DFB vor jeder Saison, ob ein Verein wirtschaftlich und organisatorisch spielen darf.\n\nDerby – Spiel gegen einen Lokalrivalen.") +
    `<div class="note">${esc(navigator.userAgent.replace(/\) .*/, ")"))}</div></div>`;
}

// ------------------------------------------------------------------ Start

(function start() {
  const tab = location.hash.slice(1);
  if (["news", "plan", "round", "table", "info"].includes(tab)) go(tab); else render();
  load();
  // Daten beim Zurückkehren in die App auffrischen (höchstens einmal pro Minute)
  let last = Date.now();
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && Date.now() - last > 60000) { last = Date.now(); load(); }
  });
  window.addEventListener("hashchange", () => {
    const t = location.hash.slice(1);
    if (t !== S.tab && ["news", "plan", "round", "table", "info"].includes(t)) go(t);
  });
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
  // Hinweis „Zum Home-Bildschirm“ für iPhone-Safari
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const standalone = navigator.standalone || matchMedia("(display-mode: standalone)").matches;
  let dismissed = false;
  try { dismissed = localStorage.getItem("installHint") === "1"; } catch (e) {}
  if (ios && !standalone && !dismissed) {
    const box = document.getElementById("install");
    box.classList.remove("hidden");
    document.getElementById("install-close").onclick = () => {
      box.classList.add("hidden");
      try { localStorage.setItem("installHint", "1"); } catch (e) {}
    };
  }
})();
