#!/usr/bin/env python3
"""
Erzeugt die Daten für die LöwenNews-Web-App:
  site/data/news.json      – Meldungen (Google News + dieblaue24)
  site/data/spielplan.json – alle Spiele der Regionalliga Bayern (TheSportsDB, freier Zugang)
Läuft alle 30 Minuten in GitHub Actions. Fehler sind nicht fatal: dann wird der letzte Stand weiterverwendet.
"""
import datetime, email.utils, html, json, os, re, sys, time, urllib.request
import xml.etree.ElementTree as ET

SITE = "https://tomb2804.github.io/LoewenNewsWeb/"
OUT = "site/data"
UA = {"User-Agent": "LoewenNewsWeb/1.0 (private fan web app; github.com/TomB2804)"}
LEAGUE, TEAM = 4748, "134242"
SDB = "https://www.thesportsdb.com/api/v1/json/123/"
FEEDS = [
    ("Google News", "https://news.google.com/rss/search?q=%22TSV%201860%22%20OR%20%221860%20M%C3%BCnchen%22%20when%3A14d&hl=de&gl=DE&ceid=DE%3Ade"),
    ("dieblaue24", "https://dieblaue24.com/feed/"),
]

def fetch(url, timeout=40):
    return urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=timeout).read()

def now_utc():
    return datetime.datetime.now(datetime.timezone.utc)

# ------------------------------------------------------------------ News

TRANSFER = ["transfer", "wechsel", "verpflicht", "vertrag", "neuzugang", "abgang", "leihe", "ausgeliehen",
            "verlänger", "unterschreib", "zugang"]
SPIEL = ["spiel", "sieg", "niederlage", "remis", "unentschieden", " tor", "tore", "derby", "spieltag",
         "aufstellung", "punkt", "tabelle", "pokal", "anpfiff", "liveticker", "elfmeter", "gegen ",
         "auswärts", "heimspiel", "testspiel", "halbzeit"]
VEREIN = ["ismaik", "präsident", "investor", "lizenz", "stadion", "grünwalder", "mitglieder", "trainer",
          "sportdirektor", "geschäftsführ", "fans", "verband", "zwangsabstieg", "insolvenz", "finanz",
          "versammlung", "aufsichtsrat", "verwaltungsrat"]

def plain(s):
    s = re.sub(r"<[^>]+>", " ", s or "")
    return re.sub(r"\s+", " ", html.unescape(s)).strip()

def category(text):
    if any(k in text for k in TRANSFER): return "Transfers"
    if any(k in text for k in SPIEL): return "Spiel"
    if any(k in text for k in VEREIN): return "Verein"
    return "News"

def relevant(text):
    return any(k in text for k in ("1860", "sechzig", "sechzger", "löwen"))

def news():
    items = []
    for name, url in FEEDS:
        try:
            root = ET.fromstring(fetch(url))
        except Exception as ex:
            print("Feed-Fehler", name, ex)
            continue
        for it in root.iter("item"):
            title = plain(it.findtext("title"))
            link = (it.findtext("link") or "").strip()
            src_el = it.find("source")
            src = plain(src_el.text) if src_el is not None and src_el.text else name
            if title.endswith(" - " + src):
                title = title[: -len(" - " + src)]
            desc = plain(it.findtext("description"))
            try:
                ts = int(email.utils.parsedate_to_datetime(it.findtext("pubDate")).timestamp() * 1000)
            except Exception:
                ts = 0
            text = (title + " " + desc).lower()
            if title and link and relevant(text):
                items.append({"t": title, "l": link, "s": src, "d": ts, "c": category(text)})
    limit = (now_utc().timestamp() - 21 * 86400) * 1000
    seen, out = set(), []
    for n in sorted(items, key=lambda x: -x["d"]):
        key = re.sub(r"[^a-z0-9äöüß]", "", n["t"].lower())[:60]
        if (n["d"] == 0 or n["d"] > limit) and key not in seen:
            seen.add(key)
            out.append(n)
    return out[:80]

# ------------------------------------------------------------------ Spielplan

def season():
    d = datetime.date.today()
    y = d.year if d.month >= 7 else d.year - 1
    return f"{y}-{y + 1}"

def sdb(path):
    for attempt in range(6):
        try:
            return json.loads(fetch(SDB + path)) or {}
        except urllib.error.HTTPError as e:
            if e.code == 429:
                time.sleep(20 + attempt * 10)
                continue
            raise
    raise RuntimeError("zu viele Anfragen")

def slim(e):
    ts = e.get("strTimestamp") or ""
    t = 0
    if ts:
        try:
            t = int(datetime.datetime.fromisoformat(ts.replace("Z", "")[:19]).replace(tzinfo=datetime.timezone.utc).timestamp() * 1000)
        except Exception:
            t = 0
    def sc(v):
        try: return int(v)
        except Exception: return None
    return {"id": e.get("idEvent"), "r": int(e.get("intRound") or 0), "t": t,
            "home": e.get("strHomeTeam") or "", "away": e.get("strAwayTeam") or "",
            "hid": e.get("idHomeTeam") or "", "aid": e.get("idAwayTeam") or "",
            "hs": sc(e.get("intHomeScore")), "as": sc(e.get("intAwayScore")),
            "st": e.get("strStatus") or "", "venue": e.get("strVenue") or ""}

def fetch_round(s, r):
    evs = (sdb(f"eventsround.php?id={LEAGUE}&r={r}&s={s}") or {}).get("events") or []
    time.sleep(2.2)
    return [slim(e) for e in evs]

def spielplan():
    s = season()
    old = None
    try:
        old = json.loads(fetch(SITE + "data/spielplan.json?x=%d" % time.time()))
        if old.get("season") != s:
            old = None
    except Exception:
        old = None
    hour = datetime.datetime.now().hour
    full = old is None or not old.get("events") or (hour == 4 and os.environ.get("GITHUB_EVENT_NAME") == "schedule") \
        or os.environ.get("FULL") == "1"
    if full:
        events, empty = [], 0
        for r in range(1, 45):
            evs = fetch_round(s, r)
            print("Spieltag", r, len(evs), flush=True)
            if not evs:
                empty += 1
                if r > 30 and empty >= 3: break
            else:
                empty = 0
            events += evs
        if not events and old: return old
    else:
        events = old["events"]
        now = now_utc().timestamp() * 1000
        # nur Spieltage mit Spielen von vor 4 Tagen bis in 3 Tagen nachladen
        rounds = sorted({e["r"] for e in events if e["r"] > 0 and now - 4 * 86400000 < (e["t"] or 0) < now + 3 * 86400000})
        for r in rounds[:4]:
            fresh = fetch_round(s, r)
            print("Aktualisiere Spieltag", r, len(fresh), flush=True)
            if fresh:
                events = [e for e in events if e["r"] != r] + fresh
    events.sort(key=lambda e: (e["r"], e["t"] or 0))
    return {"season": s, "team": TEAM, "updated": int(now_utc().timestamp() * 1000), "events": events}

def main():
    os.makedirs(OUT, exist_ok=True)
    stamp = int(now_utc().timestamp() * 1000)
    try:
        n = news()
        json.dump({"updated": stamp, "items": n}, open(f"{OUT}/news.json", "w"), ensure_ascii=False, separators=(",", ":"))
        print("Meldungen:", len(n))
    except Exception as ex:
        print("News-Fehler:", ex)
    try:
        sp = spielplan()
        json.dump(sp, open(f"{OUT}/spielplan.json", "w"), ensure_ascii=False, separators=(",", ":"))
        print("Spiele:", len(sp["events"]), "1860:", sum(1 for e in sp["events"] if TEAM in (e["hid"], e["aid"])))
    except Exception as ex:
        print("Spielplan-Fehler:", ex)
        try:
            open(f"{OUT}/spielplan.json", "wb").write(fetch(SITE + "data/spielplan.json"))
        except Exception:
            pass

if __name__ == "__main__":
    main()
    sys.exit(0)
