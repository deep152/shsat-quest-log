// Guri's Quest Log
// A daily tracker app I built for my younger brother. It started as SHSAT prep
// (that version still opens, hidden, as "Legacy"); since the test it's just
// homework, reading, and a short practice set now and then.
// It tracks what he studied and for how long (Kaplan Math / ELA, school homework,
// Khan's homework), how long he was on his phone, and a few simple checkboxes for
// the rest of his day. His PS5 unlocks once he hits his Kaplan goal and checks
// everything off.
//
// Built with React (hooks only, no class components). Styled with plain JS style
// objects instead of a CSS file, since that's what runs cleanly as a single file.
//
// Timers never "count" - they save timestamps (start, break, back, stop) and work
// out the totals from the clock whenever they draw. That's what lets the phone
// sleep or the app close without losing any time.

import { useState, useEffect } from "react";

// ---- what he can study ------------------------------------------------
const CATEGORIES = {
  math:   { label: "Kaplan Math", short: "Math",      emoji: "📐", kaplan: true },
  ela:    { label: "Kaplan ELA",  short: "ELA",       emoji: "📖", kaplan: true },
  school: { label: "School HW",   short: "School HW", emoji: "🏫" },
  khans:  { label: "Khan's HW",   short: "Khan's HW", emoji: "📝" },
};
const CAT_ORDER = ["math", "ela", "school", "khans"];

const KAPLAN_GOAL_MIN = 120; // needed for the PS5
const KAPLAN_AIM_MIN = 150;  // what to actually aim for
const PHONE_AIM_MIN = 120;   // try to stay under this
const PHONE_CAP_MIN = 150;   // hard max

// ---- the green check-off items ------------------------------------------
// Each day's checks are split by where they show on screen, so they sit next to
// the thing they're about:
//   top     - before the work boxes (home from school, Khan's class...)
//   school  - inside the School work box
//   kaplan  - inside the Kaplan box
//   bottom  - after the work boxes (Kindle, dinner)
const C = {
  home:     { id: "home",     title: "Home from school",       desc: "Snack, relax, decompress." },
  schoolhw: { id: "schoolhw", title: "Homework done",          desc: "Whatever's due tomorrow." },
  schoolmon:{ id: "schoolhw", title: "Homework for Monday done", desc: "Get it out of the way." },
  checked:  { id: "checked",  title: "Checked my answers",     desc: "Wrong ones circled or highlighted, and in the app." },
  tutor:    { id: "tutor",    title: "Tutor 4:00–5:30",        desc: "Math. Start the 📐 Math timer: tutor time counts." },
  postit:   { id: "postit",   title: "Went over my notes",     desc: "Anything in Lessons still hard? Bring it to the tutor." },
  kindle:   { id: "kindle",   title: "Kindle 1hr+",            desc: "No cap on this one." },
  dinner:   { id: "dinner",   title: "Dinner",                 desc: "Whenever it's ready." },
  nophone:  { id: "nophone",  title: "No phone before Khan's", desc: "Kindle in the morning is fine." },
  homeeat:  { id: "homeeat",  title: "Home, eat, relax",       desc: "No set length." },
  handin:   { id: "handin",   title: "Handed in Khan's HW",    desc: "Last week's set. New one starts today." },
};
const DAY_PLANS = {
  weekday: {
    label: "SCHOOL DAY · TUTOR 4–5:30",
    top: [C.home], school: [C.schoolhw], tutor: [C.tutor], kaplan: [C.checked], bottom: [C.kindle, C.dinner],
  },
  khans_sat: {
    label: "KHAN'S DAY · 10:00–1:30",
    top: [C.nophone, { id: "class", title: "Khan's class", desc: "10:00–1:30. Lock in." }, C.handin, C.homeeat],
    school: [], kaplan: [C.checked], bottom: [C.kindle, C.dinner],
  },
  khans_sun: {
    label: "KHAN'S DAY · 11:00–2:00",
    top: [C.nophone, { id: "class", title: "Khan's class", desc: "11:00–2:00. Lock in." }, C.homeeat],
    school: [C.schoolmon], kaplan: [C.checked, C.postit], bottom: [C.kindle, C.dinner],
  },
};
const allChecks = (plan) => [...plan.top, ...plan.school, ...(plan.tutor || []), ...plan.kaplan, ...plan.bottom];

const KHANS_DEFAULT_TOTAL = 30; // questions per weekly set - editable in the app

// getDay() returns 0-6 for Sunday-Saturday, so this is a lookup table for which plan to use.
const DAY_TYPES = { 0: "khans_sun", 1: "weekday", 2: "weekday", 3: "weekday", 4: "weekday", 5: "weekday", 6: "khans_sat" };
const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const DAY_SHORT = ["S", "M", "T", "W", "T", "F", "S"];

// "2026-09-15" style key. Built by hand instead of .toISOString() because that
// converts to UTC first, which can roll the date over late at night.
function dateKeyFor(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// ---- time math -----------------------------------------------------------
// The study log is a list of events like:
//   { type: "start", cat: "math", at }  { type: "break", at }  { type: "resume", at }  { type: "stop", at }
// This walks it in order and adds up time per category, plus break time.
function readStudy(log, now) {
  const byCat = { math: 0, ela: 0, school: 0, khans: 0 };
  let breakMs = 0, breakCount = 0;
  let mode = null, cat = null, since = 0;
  for (const e of log) {
    if (mode === "work" && cat) byCat[cat] += e.at - since;
    if (mode === "break") breakMs += e.at - since;
    if (e.type === "start") { cat = e.cat; mode = "work"; }
    else if (e.type === "resume") mode = "work";
    else if (e.type === "break") { mode = "break"; breakCount++; }
    else if (e.type === "stop") mode = null;
    since = e.at;
  }
  if (mode === "work" && cat) byCat[cat] += now - since;
  if (mode === "break") breakMs += now - since;
  const status = mode === "work" ? "working" : mode === "break" ? "break" : "idle";
  return { byCat, breakMs, breakCount, status, cat: mode ? cat : null, sinceMs: mode ? now - since : 0 };
}
// Time of the last thing that happened in a log. Used as "now" for past days,
// so a session he forgot to stop doesn't count as running forever.
function lastAt(log) { return log.length ? log[log.length - 1].at : 0; }
// Phone is simpler - just start/stop.
function isPhoneOn(log) { return log.length > 0 && log[log.length - 1].type === "start"; }
function phoneTotal(log, now) {
  let total = 0, startedAt = null;
  for (const e of log) {
    if (e.type === "start") startedAt = e.at;
    else if (e.type === "stop" && startedAt !== null) { total += e.at - startedAt; startedAt = null; }
  }
  if (startedAt !== null) total += now - startedAt;
  return total;
}
// Turns the logs into rows like { kind: "math", start, end } for the time log at the bottom.
function toRows(times) {
  const rows = [];
  let cur = null, cat = null;
  const close = (at) => { if (cur) { cur.end = at; rows.push(cur); cur = null; } };
  for (const e of times.study) {
    if (e.type === "start") { close(e.at); cat = e.cat; cur = { kind: cat, start: e.at, end: null }; }
    else if (e.type === "resume") { close(e.at); cur = { kind: cat, start: e.at, end: null }; }
    else if (e.type === "break") { close(e.at); cur = { kind: "break", start: e.at, end: null }; }
    else if (e.type === "stop") close(e.at);
  }
  if (cur) rows.push(cur);
  let ps = null;
  for (const e of times.phone) {
    if (e.type === "start") ps = e.at;
    else if (e.type === "stop" && ps !== null) { rows.push({ kind: "phone", start: ps, end: e.at }); ps = null; }
  }
  if (ps !== null) rows.push({ kind: "phone", start: ps, end: null });
  return rows.sort((a, b) => a.start - b.start);
}
function formatDuration(ms) {
  const total = Math.floor(Math.max(0, ms) / 1000);
  const h = Math.floor(total / 3600), m = Math.floor((total % 3600) / 60), s = total % 60;
  const pad = (n) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}
// Shorter version for summaries: 7800000 -> "2h 10m"
function formatShort(ms) {
  const totalMin = Math.floor(ms / 60000);
  const h = Math.floor(totalMin / 60), m = totalMin % 60;
  if (h === 0) return `${m}m`;
  return m ? `${h}h ${m}m` : `${h}h`;
}
function formatClock(ms) {
  return new Date(ms).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

const SPAM_TAPS = 5;        // this many taps...
const SPAM_WINDOW = 60000;  // ...inside one minute = he's just messing with the buttons
const EMPTY_TIMES = { study: [], phone: [] };

// ---- root component --------------------------------------------------
// ---- the app since Dec 26 ----------------------------------------------
// The test is done, so the app is now three short tabs: Home, Practice and
// Progress. Every day is just Homework, Read, and a practice set now and then,
// so it never feels like work to open. Each one is one tap: nothing to type,
// no scores, because typing things in is what makes a kid stop using it.
// All the SHSAT stuff is still saved and still opens as "Legacy": hold the
// word Progress at the top of the Progress tab. It's hidden on purpose.

// Change `book` when he starts the next one (you add it to his Kindle).
const READING_NOW = { title: "Harry Potter", book: 1, of: 7 };

// New storage keys (never reuse the old ones, see CLAUDE.md):
const DAILY_KEY = (k) => `guri-daily:${k}`; // { hw: at, read: at } for that day
const PRACTICE_KEY = "guri-practice";       // { "<Monday>": { readDo, readCheck, mathDo, mathCheck } } each the day it was done
const ACTIVE_KEY = "guri-active-days";      // days he checked off at least one thing, for the streak

// Two short Tutorverse sets a week. Just "do it" and "check it": a score to
// type in would make it feel like a test again.
const SETS = [
  { id: "read", name: "Reading set", where: "Tutorverse: one reading section", min: 15 },
  { id: "math", name: "Math set", where: "Tutorverse: one math section", min: 20 },
];

const N = {
  bg: "#F6F5F1", card: "#FFFFFF", line: "#E4E2DB", soft: "#ECEAE3", row: "#EFEDE7",
  ink: "#1C1C1A", sub: "#5F5E59", faint: "#8A8983", accent: "#2F5BEA", tint: "#EEF2FD",
  fire: "#EA580C", green: "#15803D", gold: "#E0B25A", book: "#7F1D1D",
};
const NEW_FONTS = `
@import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap');
* { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
body { margin: 0; background: ${N.bg}; }
`;

// Weeks start Monday for practice sets.
function mondayOf(key) {
  const [y, m, d] = key.split("-").map(Number);
  const day = new Date(y, m - 1, d).getDay();
  return addDays(key, -((day + 6) % 7));
}
// Days in a row, counting back from today. If he hasn't done anything yet
// today, the streak still shows from yesterday: the day isn't over.
function streakOf(days, todayKey) {
  const set = new Set(days);
  let k = set.has(todayKey) ? todayKey : addDays(todayKey, -1);
  let n = 0;
  while (set.has(k)) { n++; k = addDays(k, -1); }
  return n;
}
function bestStreakOf(days) {
  let best = 0, run = 0, prev = null;
  for (const k of [...new Set(days)].sort()) {
    run = prev && addDays(prev, 1) === k ? run + 1 : 1;
    best = Math.max(best, run);
    prev = k;
  }
  return best;
}
const saveJSON = (k, v) => { try { window.storage.set(k, JSON.stringify(v)).catch(() => {}); } catch (e) {} };
async function loadJSON(k, fallback) {
  try { const r = await window.storage.get(k); return r?.value ? JSON.parse(r.value) : fallback; } catch (e) { return fallback; }
}

export default function GuriQuestLog() {
  const [legacy, setLegacy] = useState(false);
  const [tab, setTab] = useState("home");
  const [now, setNow] = useState(Date.now());
  const [day, setDay] = useState({});
  const [practice, setPractice] = useState({});
  const [active, setActive] = useState([]);
  const [oldDays, setOldDays] = useState([]);
  const [loaded, setLoaded] = useState(false);

  const todayKey = dateKeyFor(new Date(now));
  const weekKey = mondayOf(todayKey);
  const week = practice[weekKey] || {};

  // If the app sat open overnight, coming back to it starts the new day.
  useEffect(() => {
    const onShow = () => { if (document.visibilityState === "visible") setNow(Date.now()); };
    document.addEventListener("visibilitychange", onShow);
    return () => document.removeEventListener("visibilitychange", onShow);
  }, []);

  useEffect(() => {
    (async () => {
      setDay(await loadJSON(DAILY_KEY(todayKey), {}));
      setPractice(await loadJSON(PRACTICE_KEY, {}));
      setActive(await loadJSON(ACTIVE_KEY, []));
      setOldDays(await loadJSON("guri-completed-dates", [])); // read only: old cleared days still count on the calendar
      setLoaded(true);
    })();
  }, [todayKey]);

  // Today counts toward the streak if anything at all is checked.
  function syncActive(d, p) {
    const w = p[weekKey] || {};
    const any = !!(d.hw || d.read) || Object.values(w).includes(todayKey);
    if (any === active.includes(todayKey)) return;
    const next = any ? [...active, todayKey] : active.filter((k) => k !== todayKey);
    setActive(next);
    saveJSON(ACTIVE_KEY, next);
  }
  function toggleDay(id) {
    const next = { ...day };
    if (next[id]) delete next[id]; else next[id] = Date.now();
    setDay(next);
    saveJSON(DAILY_KEY(todayKey), next);
    syncActive(next, practice);
  }
  function toggleStep(setId, step) {
    const w = { ...week };
    const k = setId + step;
    if (w[k]) {
      delete w[k];
      if (step === "Do") delete w[setId + "Check"]; // can't have checked it without doing it
    } else {
      w[k] = todayKey;
      if (step === "Check" && !w[setId + "Do"]) w[setId + "Do"] = todayKey;
    }
    const next = { ...practice, [weekKey]: w };
    setPractice(next);
    saveJSON(PRACTICE_KEY, next);
    syncActive(day, next);
  }

  if (legacy) return <LegacyView onBack={() => setLegacy(false)} />;

  if (!loaded) return <div style={{ minHeight: "100vh", background: N.bg }}><style>{NEW_FONTS}</style></div>;

  const allDays = [...active, ...oldDays];
  const streak = streakOf(allDays, todayKey);
  const shared = { todayKey, week, day, practice, toggleDay, toggleStep, setTab, streak, allDays };

  return (
    <div style={NS.shell}>
      <style>{NEW_FONTS}</style>
      <div style={NS.page}>
        {tab === "home" && <HomeTab {...shared} />}
        {tab === "practice" && <PracticeTab {...shared} />}
        {tab === "progress" && <ProgressTab {...shared} openLegacy={() => { window.scrollTo(0, 0); setLegacy(true); }} />}
      </div>
      <NavBar tab={tab} setTab={(t) => { window.scrollTo(0, 0); setTab(t); }} />
    </div>
  );
}

// The SHSAT app exactly as it was, with a way back.
function LegacyView({ onBack }) {
  return (
    <div style={{ background: "#0B0E14", minHeight: "100vh", fontFamily: "Inter, -apple-system, sans-serif" }}>
      <div style={{ maxWidth: 480, margin: "0 auto", display: "flex", alignItems: "center", gap: 12, padding: "14px 18px", borderBottom: "1px solid #1E2530" }}>
        <button onClick={onBack} style={{ height: 36, padding: "0 14px", borderRadius: 10, border: "1px solid #2A3240", background: "#12161F", color: "#E8ECF4", fontSize: 14, fontWeight: 600, cursor: "pointer", fontFamily: "inherit" }}>← Back</button>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: 2, color: N.gold }}>LEGACY</div>
          <div style={{ fontSize: 13, color: "#8A94A8" }}>SHSAT, Dec 12. Results come in the spring.</div>
        </div>
      </div>
      <LegacyApp />
    </div>
  );
}

// ---- Home ----------------------------------------------------------------
function todayItems({ day, week, todayKey }) {
  // The practice set shows until both are done this week. Once one is
  // finished today it stays (checked) so today's list doesn't jump around.
  const doneToday = SETS.find((s) => week[s.id + "Check"] === todayKey);
  const next = SETS.find((s) => !week[s.id + "Check"]);
  const set = doneToday || next;
  return [
    { id: "hw", name: "Homework", sub: "Whatever's due", done: !!day.hw },
    set && { id: "set", name: set.name, sub: "Do it, then check it", done: !!week[set.id + "Check"], set },
    { id: "read", name: "Read", sub: `${READING_NOW.title}, Book ${READING_NOW.book}`, done: !!day.read },
  ].filter(Boolean);
}

function HomeTab(props) {
  const { todayKey, toggleDay, setTab, streak, week } = props;
  const items = todayItems(props);
  const up = items.find((i) => !i.done);
  const doneCount = items.filter((i) => i.done).length;
  const [y, m, d] = todayKey.split("-").map(Number);
  const dateLine = new Date(y, m - 1, d).toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" });
  const tap = (i) => (i.id === "set" ? setTab("practice") : toggleDay(i.id));

  return (
    <>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div>
          <div style={{ fontSize: 14, color: N.sub }}>{dateLine}{DEMO && <span style={{ marginLeft: 8, fontSize: 11, fontWeight: 700, color: N.fire }}>DEMO</span>}</div>
          <h1 style={NS.h1}>Hi Guri</h1>
        </div>
        <StreakBadge n={streak} />
      </div>

      <div style={NS.hero}>
        {up ? (
          <>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div style={NS.kicker}>UP NEXT</div>
              <div style={NS.small}>{doneCount} of {items.length} done today</div>
            </div>
            <div>
              <h2 style={NS.h2}>{up.name}</h2>
              <div style={{ fontSize: 15, color: N.sub, marginTop: 6 }}>
                {up.id === "set" ? `${up.set.where} · about ${up.set.min} min` : up.sub}
              </div>
            </div>
            <button onClick={() => tap(up)} style={NS.primary}>{up.id === "set" ? (week[up.set.id + "Do"] ? "Check it" : "Start") : "Done"}</button>
          </>
        ) : (
          <>
            <div style={NS.kicker}>ALL DONE TODAY</div>
            <h2 style={NS.h2}>Nice work.</h2>
            <div style={{ fontSize: 15, color: N.sub }}>That's everything. See you tomorrow.</div>
          </>
        )}
      </div>

      <div>
        <div style={NS.label}>Today</div>
        <div style={NS.list}>
          {items.map((i, n) => (
            <button key={i.id} onClick={() => tap(i)} style={{ ...NS.listRow, borderBottom: n < items.length - 1 ? `1px solid ${N.row}` : "none" }}>
              <Dot done={i.done} next={up && up.id === i.id} />
              <div style={{ flex: 1, textAlign: "left" }}>
                <div style={{ fontSize: 15, fontWeight: i.done ? 400 : 600, color: i.done ? N.faint : N.ink, textDecoration: i.done ? "line-through" : "none" }}>{i.name}</div>
                <div style={{ ...NS.small, marginTop: 2 }}>{i.sub}</div>
              </div>
              {i.id === "set" && !i.done && <span style={{ color: N.faint, fontSize: 18 }}>›</span>}
            </button>
          ))}
        </div>
      </div>

      <div style={{ ...NS.card, padding: "14px 16px", display: "flex", gap: 14, alignItems: "center" }}>
        <BookTile n={READING_NOW.book} w={36} h={48} />
        <div>
          <div style={{ ...NS.kicker, color: N.sub }}>READING NOW</div>
          <div style={{ fontSize: 15, fontWeight: 600, marginTop: 2 }}>{READING_NOW.title}, Book {READING_NOW.book}</div>
        </div>
      </div>
    </>
  );
}

// ---- Practice ------------------------------------------------------------
function PracticeTab({ week, toggleStep, todayKey }) {
  const doneSets = SETS.filter((s) => week[s.id + "Check"]).length;
  const next = SETS.find((s) => !week[s.id + "Check"]);
  return (
    <>
      <div>
        <h1 style={NS.h1}>Practice</h1>
        <div style={{ fontSize: 14, color: N.sub, marginTop: 4 }}>Two short sets a week so it stays fresh.</div>
      </div>
      <div>
        <div style={{ display: "flex", gap: 8 }}>
          {SETS.map((s, n) => <div key={s.id} style={{ flex: 1, height: 8, borderRadius: 4, background: n < doneSets ? N.accent : N.soft }} />)}
        </div>
        <div style={{ ...NS.small, marginTop: 8 }}>
          {doneSets === SETS.length ? "Both done this week. New ones on Monday." : `This week: ${doneSets} of ${SETS.length} done`}
        </div>
      </div>
      {SETS.map((s) => {
        const isNext = next && next.id === s.id;
        const did = week[s.id + "Do"], checked = week[s.id + "Check"];
        return (
          <div key={s.id} style={isNext ? NS.hero : { ...NS.card, padding: 20, display: "flex", flexDirection: "column", gap: 14 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div style={{ ...NS.kicker, color: isNext ? N.accent : N.sub }}>{s.name.toUpperCase()}</div>
              {checked
                ? <div style={{ fontSize: 13, fontWeight: 600, color: N.green }}>Done {checked === todayKey ? "today" : shortDay(checked)}</div>
                : <div style={NS.small}>about {s.min} min</div>}
            </div>
            <Step n={1} label="Do it" sub={s.where} done={!!did} now={isNext && !did} onTap={() => toggleStep(s.id, "Do")} />
            <Step n={2} label="Check it" sub="Answer key in the back of the book" done={!!checked} now={isNext && !!did && !checked} onTap={() => toggleStep(s.id, "Check")} />
          </div>
        );
      })}
    </>
  );
}
function shortDay(key) {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", { weekday: "short" });
}
function Step({ n, label, sub, done, now, onTap }) {
  return (
    <button onClick={onTap} style={{ display: "flex", gap: 12, alignItems: "flex-start", width: "100%", padding: "4px 0", border: 0, background: "transparent", cursor: "pointer", fontFamily: "inherit", textAlign: "left" }}>
      {done ? <Dot done /> : (
        <div style={{ width: 24, height: 24, flex: "none", borderRadius: 12, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13, fontWeight: 700, background: now ? N.accent : "transparent", color: now ? "#FFF" : N.faint, border: now ? "none" : "2px solid #CFCDC6" }}>{n}</div>
      )}
      <div style={{ flex: 1 }}>
        <div style={{ fontSize: 15, fontWeight: done ? 400 : 600, color: done ? N.faint : N.ink, textDecoration: done ? "line-through" : "none" }}>{label}</div>
        <div style={{ ...NS.small, marginTop: 2 }}>{sub}</div>
      </div>
    </button>
  );
}

// ---- Progress ------------------------------------------------------------
let holdTimer = null;
function ProgressTab({ todayKey, practice, streak, allDays, openLegacy }) {
  const studied = new Set(allDays);
  const cells = Array.from({ length: 28 }, (_, i) => addDays(todayKey, i - 27));
  const counts = SETS.map((s) => Object.values(practice).filter((w) => w && w[s.id + "Check"]).length);
  // Hidden way into Legacy: hold the title for a second and a half.
  const hold = {
    onPointerDown: () => { clearTimeout(holdTimer); holdTimer = setTimeout(openLegacy, 1500); },
    onPointerUp: () => clearTimeout(holdTimer),
    onPointerLeave: () => clearTimeout(holdTimer),
    onPointerCancel: () => clearTimeout(holdTimer),
    onContextMenu: (e) => e.preventDefault(),
  };
  return (
    <>
      <h1 {...hold} style={{ ...NS.h1, userSelect: "none", WebkitUserSelect: "none", WebkitTouchCallout: "none" }}>Progress</h1>

      <div style={{ ...NS.card, padding: 18, display: "flex", flexDirection: "column", gap: 14 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
          <div style={NS.cardTitle}>{READING_NOW.title}</div>
          <div style={{ fontSize: 13, fontWeight: 600, color: N.accent }}>Reading Book {READING_NOW.book}</div>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          {Array.from({ length: READING_NOW.of }, (_, i) => i + 1).map((b) => (
            <div key={b} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
              <div style={{ width: "100%", height: 44, borderRadius: 6, background: b <= READING_NOW.book ? N.book : N.soft, opacity: b < READING_NOW.book ? 0.55 : 1 }} />
              <div style={{ fontSize: 12, color: b === READING_NOW.book ? N.ink : N.faint, fontWeight: b === READING_NOW.book ? 600 : 400 }}>{b}</div>
            </div>
          ))}
        </div>
      </div>

      <div style={{ ...NS.card, padding: 18, display: "flex", flexDirection: "column", gap: 12 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div style={NS.cardTitle}>Days studied</div>
          <div style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 13, fontWeight: 600 }}><Flame />{streak} in a row</div>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(7, minmax(0, 1fr))", gap: 6 }}>
          {cells.map((k) => (
            <div key={k} title={k} style={{ height: 20, borderRadius: 6, background: studied.has(k) ? N.accent : N.soft, boxShadow: k === todayKey ? `0 0 0 2px ${N.bg}, 0 0 0 3px ${N.ink}` : "none" }} />
          ))}
        </div>
        <div style={NS.small}>Last 4 weeks · best streak: {bestStreakOf(allDays)} days</div>
      </div>

      <div style={{ ...NS.card, padding: 18, display: "flex", flexDirection: "column", gap: 12 }}>
        <div style={NS.cardTitle}>Practice sets done</div>
        {SETS.map((s, n) => (
          <div key={s.id} style={{ display: "flex", justifyContent: "space-between", fontSize: 15 }}>
            <div>{s.name.replace(" set", "")}</div>
            <div style={{ fontWeight: 600 }}>{counts[n]}</div>
          </div>
        ))}
      </div>
    </>
  );
}

// ---- small pieces ----------------------------------------------------------
function NavBar({ tab, setTab }) {
  const tabs = [
    { id: "home", label: "Home", icon: <path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z" /> },
    { id: "practice", label: "Practice", icon: <><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" /><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" /></> },
    { id: "progress", label: "Progress", icon: <><line x1="6" y1="20" x2="6" y2="13" /><line x1="12" y1="20" x2="12" y2="8" /><line x1="18" y1="20" x2="18" y2="4" /></> },
  ];
  return (
    <nav style={NS.nav}>
      <div style={{ maxWidth: 480, margin: "0 auto", display: "flex", justifyContent: "space-around" }}>
        {tabs.map((t) => {
          const on = tab === t.id;
          return (
            <button key={t.id} onClick={() => setTab(t.id)} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4, minWidth: 72, padding: "8px 0", border: 0, background: "transparent", color: on ? N.accent : N.sub, fontSize: 12, fontWeight: on ? 600 : 500, cursor: "pointer", fontFamily: "inherit" }}>
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{t.icon}</svg>
              {t.label}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
function Flame() {
  return <svg width="18" height="18" viewBox="0 0 24 24" fill={N.fire} aria-hidden="true"><path d="M12 2c1 3.5 5 5.8 5 10.5A5 5 0 0 1 7 12.5c0-2 1-3.4 2-4.5.2 1.6 1 2.7 2 3 0-3 .3-6 1-9z" /></svg>;
}
function StreakBadge({ n }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 14px", borderRadius: 16, background: N.card, border: `1px solid ${N.line}` }}>
      <Flame />
      <div>
        <div style={{ fontSize: 17, fontWeight: 700, lineHeight: 1 }}>{n} {n === 1 ? "day" : "days"}</div>
        <div style={{ fontSize: 11, color: N.sub, marginTop: 2 }}>in a row</div>
      </div>
    </div>
  );
}
function Dot({ done, next }) {
  if (done) return (
    <div style={{ width: 24, height: 24, flex: "none", borderRadius: 12, background: N.ink, color: "#FFF", display: "flex", alignItems: "center", justifyContent: "center" }}>
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12" /></svg>
    </div>
  );
  return <div style={{ width: 24, height: 24, flex: "none", borderRadius: 12, border: `2px solid ${next ? N.accent : "#CFCDC6"}` }} />;
}
function BookTile({ n, w, h }) {
  return (
    <div style={{ width: w, height: h, flex: "none", borderRadius: 6, background: N.book, color: "#FDE68A", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", fontSize: 9, fontWeight: 600, lineHeight: 1.1 }}>
      <div style={{ fontSize: 16, fontWeight: 700 }}>{n}</div>BOOK
    </div>
  );
}

const NS = {
  shell: { minHeight: "100vh", background: N.bg, color: N.ink, fontFamily: "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" },
  page: { maxWidth: 480, margin: "0 auto", padding: "28px 20px 110px", display: "flex", flexDirection: "column", gap: 18 },
  h1: { margin: 0, fontSize: 26, fontWeight: 700, letterSpacing: "-0.02em" },
  h2: { margin: 0, fontSize: 30, fontWeight: 700, letterSpacing: "-0.02em", lineHeight: 1.1 },
  kicker: { fontSize: 12, fontWeight: 600, letterSpacing: "0.08em", color: N.accent },
  small: { fontSize: 13, color: N.sub },
  label: { fontSize: 15, fontWeight: 600, marginBottom: 10 },
  cardTitle: { fontSize: 15, fontWeight: 600 },
  card: { background: N.card, borderRadius: 22, border: `1px solid ${N.line}` },
  hero: { background: N.card, borderRadius: 24, padding: 22, display: "flex", flexDirection: "column", gap: 16, boxShadow: "0 1px 2px rgba(28,28,26,0.06), 0 8px 24px rgba(28,28,26,0.06)" },
  primary: { height: 50, border: 0, borderRadius: 14, background: N.accent, color: "#FFF", fontSize: 16, fontWeight: 600, cursor: "pointer", fontFamily: "inherit" },
  list: { background: N.card, borderRadius: 18, border: `1px solid ${N.line}`, overflow: "hidden" },
  listRow: { display: "flex", alignItems: "center", gap: 12, width: "100%", padding: "14px 16px", border: 0, background: "transparent", cursor: "pointer", fontFamily: "inherit", color: N.ink },
  nav: { position: "fixed", left: 0, right: 0, bottom: 0, background: N.card, borderTop: `1px solid ${N.line}`, paddingBottom: "calc(6px + env(safe-area-inset-bottom))" },
};

// ---- Legacy: the SHSAT app, unchanged below this line ---------------------

function LegacyApp() {
  const [tab, setTab] = useState("today");
  const [checked, setChecked] = useState({});        // today's green checkboxes
  const [times, setTimes] = useState(EMPTY_TIMES);   // today's timer logs
  const [weekPast, setWeekPast] = useState([]);      // earlier days this week (Sat → yesterday), for the weekly totals
  const [khansQ, setKhansQ] = useState({ done: 0, total: KHANS_DEFAULT_TOTAL }); // this week's Khan's HW questions
  const [weekDone, setWeekDone] = useState({}); // this week's Kaplan plan checks, e.g. { m1: true }
  const [now, setNow] = useState(Date.now());
  const [completedDates, setCompletedDates] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [justUnlocked, setJustUnlocked] = useState(false);
  const [showBackup, setShowBackup] = useState(false);
  const [restoreInput, setRestoreInput] = useState("");
  const [restoreMsg, setRestoreMsg] = useState("");
  const [notes, setNotes] = useState([]);

  const today = new Date();
  const dayIdx = today.getDay();
  const dayType = DAY_TYPES[dayIdx];
  const dayName = DAY_NAMES[dayIdx];
  const dateKey = dateKeyFor(today);
  const plan = DAY_PLANS[dayType];
  const monthName = today.toLocaleString("en-US", { month: "long" }).toUpperCase();
  const daysCleared = completedDates.length;
  const timesKey = (k) => `guri-study:${k}`;
  // The week runs Saturday → Friday, because Khan's HW is handed in and a new set
  // comes out every Saturday. daysIntoWeek: Sat = 0, Sun = 1, ... Fri = 6.
  const daysIntoWeek = (dayIdx + 1) % 7;
  const weekStart = new Date(today.getFullYear(), today.getMonth(), today.getDate() - daysIntoWeek);
  const weekKey = dateKeyFor(weekStart);

  useEffect(() => {
    (async () => {
      try { const r = await window.storage.get(`guri-day:${dateKey}`); if (r?.value) setChecked(JSON.parse(r.value)); } catch (e) {}
      try { const t = await window.storage.get(timesKey(dateKey)); if (t?.value) setTimes(JSON.parse(t.value)); } catch (e) {}
      try { const c = await window.storage.get("guri-completed-dates"); if (c?.value) setCompletedDates(JSON.parse(c.value)); } catch (e) {}
      try { const n = await window.storage.get("guri-notes"); if (n?.value) setNotes(JSON.parse(n.value)); } catch (e) {}
      try { const q = await window.storage.get(`guri-khansq:${weekKey}`); if (q?.value) setKhansQ(JSON.parse(q.value)); } catch (e) {}
      try { const w = await window.storage.get(`guri-kaplanweek:${KAPLAN_PLAN.id}`); if (w?.value) setWeekDone(JSON.parse(w.value)); } catch (e) {}
      // earlier days this week, Saturday up to yesterday
      const past = [];
      for (let i = daysIntoWeek; i >= 1; i--) {
        const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
        try { const t = await window.storage.get(timesKey(dateKeyFor(d))); if (t?.value) past.push(JSON.parse(t.value)); } catch (e) {}
      }
      setWeekPast(past);
      setLoaded(true);
    })();
  }, [dateKey]);

  // ---- numbers, always worked out fresh from the logs ----
  const study = readStudy(times.study, now);
  const kaplanMs = study.byCat.math + study.byCat.ela;
  const phoneMs = phoneTotal(times.phone, now);
  const phoneOn = isPhoneOn(times.phone);
  const kaplanDone = kaplanMs >= KAPLAN_GOAL_MIN * 60000;
  const checksDone = allChecks(plan).every((c) => checked[c.id]);
  const allDone = kaplanDone && checksDone;

  // this week = earlier days + today
  const week = { math: study.byCat.math, ela: study.byCat.ela, khans: study.byCat.khans };
  for (const t of weekPast) {
    const r = readStudy(t.study || [], lastAt(t.study || []));
    week.math += r.byCat.math; week.ela += r.byCat.ela; week.khans += r.byCat.khans;
  }

  const running = study.status !== "idle" || phoneOn;
  const recentTaps = [...times.study, ...times.phone].filter((e) => now - e.at < SPAM_WINDOW).length;
  const spamming = recentTaps >= SPAM_TAPS;

  // redraw once a second while something runs (display only - math uses timestamps)
  useEffect(() => {
    if (!running && !spamming) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [running, spamming]);

  // Quiet progress update (see REPORT_URL): when the app opens, after changes,
  // and when he switches away, which is when today's Kaplan time matters most.
  // Skipped when nothing changed since the last one.
  useEffect(() => {
    if (!loaded || !reportUrl()) return;
    syncReport(weekDone, dateKey, times, notes);
    const onHide = () => { if (document.visibilityState === "hidden") syncReport(weekDone, dateKey, times, notes); };
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
  }, [loaded, weekDone, times, dateKey, notes]);

  // keep the calendar's cleared-days list in sync. An effect instead of a click
  // handler because the Kaplan goal can get hit just by time passing.
  useEffect(() => {
    if (!loaded) return;
    const inList = completedDates.includes(dateKey);
    if (allDone && !inList) {
      const next = [...completedDates, dateKey];
      setCompletedDates(next);
      setJustUnlocked(true);
      setTimeout(() => setJustUnlocked(false), 2400);
      window.storage.set("guri-completed-dates", JSON.stringify(next)).catch(() => {});
    } else if (!allDone && inList) {
      const next = completedDates.filter((d) => d !== dateKey);
      setCompletedDates(next);
      window.storage.set("guri-completed-dates", JSON.stringify(next)).catch(() => {});
    }
  }, [allDone, loaded, dateKey]);

  async function saveTimes(next) {
    setTimes(next);
    setNow(Date.now());
    try { await window.storage.set(timesKey(dateKey), JSON.stringify(next)); } catch (e) {}
  }

  // Tap a subject: starts it. If something else was running (another subject,
  // a break, or phone), that gets stopped first.
  function startCat(cat) {
    if (study.status === "working" && study.cat === cat) return; // already doing it
    const t = Date.now();
    const s = [...times.study];
    const p = [...times.phone];
    if (study.status !== "idle") s.push({ type: "stop", at: t });
    if (phoneOn) p.push({ type: "stop", at: t });
    s.push({ type: "start", cat, at: t });
    saveTimes({ study: s, phone: p });
  }
  function takeBreak() { saveTimes({ ...times, study: [...times.study, { type: "break", at: Date.now() }] }); }
  function backToIt() { saveTimes({ ...times, study: [...times.study, { type: "resume", at: Date.now() }] }); }
  function stopStudy() { saveTimes({ ...times, study: [...times.study, { type: "stop", at: Date.now() }] }); }
  function togglePhone() {
    const t = Date.now();
    if (phoneOn) return saveTimes({ ...times, phone: [...times.phone, { type: "stop", at: t }] });
    const s = study.status !== "idle" ? [...times.study, { type: "stop", at: t }] : times.study;
    saveTimes({ study: s, phone: [...times.phone, { type: "start", at: t }] });
  }

  // Kaplan week checklist: saved under the plan's id, not today's date,
  // so checks carry over from one day to the next.
  // Saves the DATE it was checked (not just true), so the calendar can show
  // what got done on which day. Older checks saved as plain true still count as done.
  async function toggleWeek(id, mode) {
    const next = { ...weekDone };
    const cur = next[id];
    if (mode === "tutor") next[id] = `tutor:${dateKey}`;   // too hard → tutor's list
    else if (mode === "undo") delete next[id];
    else if (cur && !isTutor(cur)) delete next[id];        // tap a done one again = undo
    else next[id] = dateKey;                               // tap an open or tutor one = done
    const item = lessonById(id);
    if (item) lessonReport({ action: mode === "tutor" ? "tutor" : next[id] ? "done" : "undo", subj: item.subj, lesson: item.lesson }, next, dateKey, times, notes);
    setWeekDone(next);
    try { await window.storage.set(`guri-kaplanweek:${KAPLAN_PLAN.id}`, JSON.stringify(next)); } catch (e) {}
  }

  // Khan's HW question counter. Clamped so it can't go below 0 or past the total.
  async function updateKhansQ(changes) {
    const next = { ...khansQ, ...changes };
    next.total = Math.max(1, Math.min(200, Math.round(next.total) || KHANS_DEFAULT_TOTAL));
    next.done = Math.max(0, Math.min(next.total, Math.round(next.done) || 0));
    setKhansQ(next);
    try { await window.storage.set(`guri-khansq:${weekKey}`, JSON.stringify(next)); } catch (e) {}
  }

  // Spread into a brand new object instead of changing the old one, because
  // React only notices a change when it gets a different object.
  async function toggleCheck(id) {
    const next = { ...checked, [id]: !checked[id] };
    setChecked(next);
    try { await window.storage.set(`guri-day:${dateKey}`, JSON.stringify(next)); } catch (e) {}
  }

  async function saveNotes(next) {
    setNotes(next);
    try { await window.storage.set("guri-notes", JSON.stringify(next)); } catch (e) {}
  }
  // A note is either about a lesson (lessonId set: "Guri said this is hard",
  // shown as a to-do for the tutor until it's checked off) or about anything.
  // Old notes are { id, stamp, text } and still show, under "Other notes".
  function addNote(text, lessonId) {
    const t = text.trim();
    if (!t) return;
    const d = new Date();
    const stamp = `${DAY_NAMES[d.getDay()].slice(0, 3)} ${d.getMonth() + 1}/${d.getDate()}`;
    const next = [{ id: Date.now(), stamp, text: t, ...(lessonId ? { lessonId } : {}) }, ...notes];
    saveNotes(next);
    const item = lessonById(lessonId);
    if (item) noteReport({ action: "note", subj: item.subj, lesson: item.lesson, text: t }, weekDone, dateKey, times, next);
  }
  function toggleNoteDone(id) { saveNotes(notes.map((n) => (n.id === id ? { ...n, done: !n.done } : n))); }
  function deleteNote(id) { saveNotes(notes.filter((n) => n.id !== id)); }

  async function restoreFromCode() {
    try {
      const data = JSON.parse(atob(restoreInput.trim()));
      if (data.g !== "guri" || !Array.isArray(data.d)) throw new Error("bad code");
      setCompletedDates(data.d);
      await window.storage.set("guri-completed-dates", JSON.stringify(data.d));
      setRestoreMsg(`✓ Restored — ${data.d.length} days cleared`);
      setRestoreInput("");
    } catch (e) {
      setRestoreMsg("✕ That code isn't right — check for typos");
    }
  }

  if (!loaded) {
    return (
      <div style={S.shell}>
        <style>{FONTS}</style>
        <div style={{ ...S.mono, color: "#7A8598", padding: 40, textAlign: "center" }}>loading…</div>
      </div>
    );
  }

  return (
    <div style={S.shell}>
      <style>{FONTS}</style>
      <Header dayName={dayName} daysCleared={daysCleared} monthName={monthName} />
      <TabBar tab={tab} setTab={setTab} />

      {tab === "today" && (
        <TodayTab {...{ weekDone, toggleWeek, todayKey: dateKey, notes, addNote, plan, dayType, daysIntoWeek, checked, toggleCheck, times, study, kaplanMs, kaplanDone, week, khansQ, updateKhansQ, phoneMs, phoneOn, allDone, spamming, startCat, takeBreak, backToIt, stopStudy, togglePhone, justUnlocked, daysCleared }} />
      )}
      {tab === "plan" && <PlanTab />}
      {tab === "diag" && <DiagTab {...{ weekDone, toggleWeek, notes, addNote, toggleNoteDone }} />}
      {tab === "todo" && <LessonsTab {...{ weekDone, toggleWeek, todayKey: dateKey, notes, addNote, toggleNoteDone, deleteNote }} />}
      {tab === "calendar" && <CalendarTab completedDates={completedDates} todayKey={dateKey} weekDone={weekDone} todayTimes={times} />}

      <BackupPanel {...{ completedDates, showBackup, setShowBackup, restoreInput, setRestoreInput, restoreMsg, restoreFromCode }} />
      <Footer />
    </div>
  );
}

// ---- tab bar -----------------------------------------------------
function TabBar({ tab, setTab }) {
  const tabs = [
    { id: "today", label: "Today" },
    { id: "plan", label: "Plan" },
    { id: "todo", label: "Lessons" },
    { id: "diag", label: "Tests" },
    { id: "calendar", label: "Calendar" },
  ];
  return (
    <div style={S.tabBar}>
      {tabs.map((t) => (
        <button
          key={t.id}
          onClick={() => setTab(t.id)}
          style={{ ...S.tabBtn, color: tab === t.id ? "#0B0E14" : "#8A94A8", background: tab === t.id ? "#6FA8FF" : "transparent" }}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

// ---- TODAY tab -----------------------------------------------------
// Top to bottom in the order his day goes: green "top" checks, then a box for
// each kind of work (school → Kaplan → Khan's HW), then the rest of the green
// list, phone, the PS5 lock, and the time log.
function TodayTab(props) {
  const { plan, checked, toggleCheck, study, phoneOn, allDone, spamming, times, justUnlocked, daysCleared } = props;
  return (
    <>
      <div style={{ padding: "0 16px" }}>
        <div style={{ ...S.mono, fontSize: 10, letterSpacing: 2, color: "#556075", margin: "0 2px 10px" }}>{plan.label} · 🌙 DONE BY 10:30</div>
        {spamming && !DEMO && <div style={S.spamBanner}>lock in lil kid 🔒</div>}

        <TodayCard {...props} />

        {plan.top.map((c) => <CheckRow key={c.id} item={c} on={!!checked[c.id]} onToggle={toggleCheck} />)}

        <SchoolCard {...props} />
        {(plan.tutor || []).map((c) => <CheckRow key={c.id} item={c} on={!!checked[c.id]} onToggle={toggleCheck} />)}
        <KaplanCard {...props} />
        <KhansCard {...props} />

        {plan.bottom.map((c) => <CheckRow key={c.id} item={c} on={!!checked[c.id]} onToggle={toggleCheck} />)}

        <PhoneCard {...props} />
      </div>

      <div style={{ ...S.lockCard, borderColor: allDone ? "#F2C14E" : "#1E2530", background: allDone ? "rgba(242,193,78,0.07)" : "#0F131B" }}>
        <div style={S.psRow}>{["△", "○", "✕", "□"].map((s, i) => (<span key={i} style={{ ...S.psSym, color: allDone ? "#F2C14E" : "#3A4356", transition: "color 0.5s", transitionDelay: `${i * 0.1}s` }}>{s}</span>))}</div>
        <div style={{ ...S.display, fontSize: 22, letterSpacing: 2, marginTop: 10, color: allDone ? "#F2C14E" : "#556075" }}>{allDone ? "PS5 UNLOCKED" : "PS5 LOCKED"}</div>
        <p style={{ ...S.body, fontSize: 12.5, color: allDone ? "#C9B27A" : "#556075", margin: "6px 0 0" }}>
          {allDone ? "Done for the day. It's yours — guilt-free. Nobody says a word." : "It's still locked..."}
        </p>
      </div>

      <TimeLog times={times} />

      {justUnlocked && (
        <div style={S.toast}><span style={{ ...S.display, fontSize: 14, letterSpacing: 1.5, color: "#0B0E14" }}>🏆 DAY CLEARED — {daysCleared} TOTAL</span></div>
      )}
    </>
  );
}

// One green check-off row. Used on its own and inside the work boxes.
function CheckRow({ item, on, onToggle, compact }) {
  return (
    <button onClick={() => onToggle(item.id)} aria-label={`${item.title}${on ? ", done" : ""}`}
      style={{ ...S.checkRow, marginBottom: compact ? 0 : 9, marginTop: compact ? 10 : 0, borderColor: on ? "#3DDC97" : "#17261F", background: on ? "rgba(61,220,151,0.08)" : "#0F1713" }}>
      <span style={{ ...S.checkbox, borderColor: on ? "#3DDC97" : "#2A4A3E", background: on ? "#3DDC97" : "transparent" }}>
        {on && <span style={{ color: "#fff", fontSize: 13, fontWeight: 700 }}>✓</span>}
      </span>
      <span style={{ flex: 1, textAlign: "left" }}>
        <span style={{ ...S.display, fontSize: 14.5, color: on ? "#6FE3B4" : "#E8ECF4", display: "block", textDecorationLine: on ? "line-through" : "none", textDecorationColor: "#2A4A3E" }}>{item.title}</span>
        <span style={{ ...S.body, fontSize: 12, color: on ? "#556075" : "#8A94A8", display: "block", marginTop: 3, lineHeight: 1.45 }}>{item.desc}</span>
      </span>
    </button>
  );
}

// The "what's happening now" line plus Break / Back / Stop. Only shows inside
// whichever box is the one currently running.
function StudyControls({ study, takeBreak, backToIt, stopStudy }) {
  const working = study.status === "working";
  return (
    <>
      <div style={{ ...S.nowLine, color: working ? "#6FA8FF" : "#F2C14E" }}>
        {working
          ? `${CATEGORIES[study.cat].emoji} ${CATEGORIES[study.cat].label} · ${formatDuration(study.sinceMs)} this stretch`
          : `☕ On break · ${formatDuration(study.sinceMs)}${study.sinceMs > 15 * 60000 ? " — long break 👀" : ""}`}
      </div>
      <div style={{ display: "flex", gap: 8 }}>
        {working ? <button onClick={takeBreak} style={S.timerBtnBreak}>☕ Break</button>
                 : <button onClick={backToIt} style={S.timerBtnPrimary}>▶ Back to it</button>}
        <button onClick={stopStudy} style={S.timerBtnGhost}>■ Stop</button>
      </div>
    </>
  );
}

// Is this box the one running right now? (cats = which categories belong to it)
function activeIn(study, cats) {
  return study.status !== "idle" && cats.includes(study.cat);
}
function boxBorder(study, cats, done) {
  if (activeIn(study, cats)) return study.status === "working" ? "#2E6FF2" : "#F2C14E";
  return done ? "#3DDC97" : "#1E2530";
}

// ---- 🏫 school work box ----
function SchoolCard(props) {
  const { plan, checked, toggleCheck, study } = props;
  const active = activeIn(study, ["school"]);
  const doneAll = plan.school.length > 0 && plan.school.every((c) => checked[c.id]);
  // No school timer anymore, just the check. Old time and a session that was
  // already running still show, so saved days keep working and it can be stopped.
  const schoolMs = study.byCat.school;
  if (plan.school.length === 0 && !active && schoolMs === 0) return null; // no homework today
  return (
    <div style={{ ...S.bigCard, borderColor: boxBorder(study, ["school"], doneAll) }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
        <span style={{ ...S.mono, fontSize: 10.5, letterSpacing: 1.5, color: "#7A8598" }}>🏫 SCHOOL WORK</span>
        {schoolMs > 0 && <span style={{ ...S.display, fontSize: 20, color: "#E8ECF4" }}>{formatDuration(schoolMs)}</span>}
      </div>
      {active && <StudyControls {...props} />}
      {plan.school.map((c) => <CheckRow key={c.id} item={c} on={!!checked[c.id]} onToggle={toggleCheck} compact />)}
    </div>
  );
}

// ---- 📚 Kaplan box (Math + ELA together) ----
function KaplanCard(props) {
  const { plan, checked, toggleCheck, study, kaplanMs, kaplanDone, week, startCat } = props;
  const active = activeIn(study, ["math", "ela"]);
  const aimMs = KAPLAN_AIM_MIN * 60000;
  const goalMs = KAPLAN_GOAL_MIN * 60000;
  const aimHit = kaplanMs >= aimMs;
  const pct = Math.min(100, (kaplanMs / aimMs) * 100);

  // He did ELA first and started Math late, so Math gets pushed when it's behind.
  let nudge, nudgeColor = "#F2C14E";
  if (week.math + week.ela === 0) nudge = "Start with Math 📐";
  else if (week.math < week.ela) nudge = "Math is behind this week — start with Math 👉";
  else { nudge = "Math & ELA are balanced this week 👍"; nudgeColor = "#6FE3B4"; }

  return (
    <div style={{ ...S.bigCard, borderColor: boxBorder(study, ["math", "ela"], kaplanDone) }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
        <span style={{ ...S.mono, fontSize: 10.5, letterSpacing: 1.5, color: "#7A8598" }}>📚 KAPLAN</span>
        <span style={{ ...S.mono, fontSize: 10.5, color: "#556075" }}>goal 2h · aim 2h 30m</span>
      </div>
      <div style={{ ...S.display, fontSize: 36, color: kaplanDone ? "#F2C14E" : "#E8ECF4", marginTop: 4 }}>{formatDuration(kaplanMs)}</div>
      <div style={{ position: "relative", marginTop: 8 }}>
        <div style={S.xpTrack}>
          <div style={{ ...S.xpFill, width: `${pct}%`, background: kaplanDone ? "linear-gradient(90deg,#F2C14E,#FFDD87)" : "linear-gradient(90deg,#2E6FF2,#6FA8FF)" }} />
        </div>
        <div style={{ position: "absolute", top: -3, left: `${(KAPLAN_GOAL_MIN / KAPLAN_AIM_MIN) * 100}%`, width: 2, height: 14, background: "#F2C14E", borderRadius: 1 }} />
      </div>
      <div style={{ ...S.body, fontSize: 12, color: "#8A94A8", marginTop: 7 }}>
        {aimHit ? "Aim hit 🔥 That's a full day of Kaplan." : kaplanDone ? "PS5 goal hit ✓ Keep going to 2h 30m if you can." : `${formatDuration(goalMs - kaplanMs)} to the PS5 goal (gold line)`}
      </div>
      <div style={{ ...S.mono, fontSize: 10.5, color: "#7A8598", marginTop: 8 }}>
        today: 📐 Math {formatShort(study.byCat.math)} · 📖 ELA {formatShort(study.byCat.ela)}
      </div>

      <div style={{ ...S.catGrid, marginTop: 10 }}>
        {["math", "ela"].map((c) => {
          const isOn = study.cat === c && study.status !== "idle";
          const working = isOn && study.status === "working";
          return (
            <button key={c} onClick={() => startCat(c)}
              style={{ ...S.catBtn, background: working ? "#2E6FF2" : isOn ? "rgba(242,193,78,0.15)" : "#161B26", borderColor: isOn ? (working ? "#2E6FF2" : "#F2C14E") : "#2A3242", color: working ? "#fff" : "#C9D2E0" }}>
              {CATEGORIES[c].emoji} {CATEGORIES[c].short}
            </button>
          );
        })}
      </div>
      {active && <div style={{ marginTop: 2 }}><StudyControls {...props} /></div>}

      <div style={S.weekBox}>
        <div style={{ ...S.mono, fontSize: 10, color: "#7A8598" }}>THIS WEEK: 📐 Math {formatShort(week.math)} · 📖 ELA {formatShort(week.ela)}</div>
        <div style={{ ...S.body, fontSize: 12, color: nudgeColor, marginTop: 4 }}>{nudge}</div>
      </div>

      {plan.kaplan.map((c) => <CheckRow key={c.id} item={c} on={!!checked[c.id]} onToggle={toggleCheck} compact />)}
    </div>
  );
}

// ---- 📝 Khan's HW box (time + question counter) ----
function KhansCard(props) {
  const { dayType, daysIntoWeek, study, week, khansQ, updateKhansQ, startCat } = props;
  const [editingTotal, setEditingTotal] = useState(false);
  const [totalInput, setTotalInput] = useState(String(khansQ.total));
  const active = activeIn(study, ["khans"]);
  const { done, total } = khansQ;
  const pct = Math.round((done / total) * 100);
  const allDoneQ = done >= total;

  // Pace: the set is due Saturday, so spread it over Sat → Fri (7 days).
  // By tonight he should be at about (days so far / 7) of the total.
  const dayNum = daysIntoWeek + 1; // Sat = 1 ... Fri = 7
  const target = Math.min(total, Math.ceil((total * dayNum) / 7));
  let pace, paceColor;
  if (allDoneQ) { pace = "All done ✓ Hand it in Saturday."; paceColor = "#6FE3B4"; }
  else if (done >= target) { pace = `On pace ✓ (${target} by tonight keeps you on track)`; paceColor = "#6FE3B4"; }
  else { pace = `Behind — try to get to ${target} by tonight`; paceColor = "#F2C14E"; }

  const due = dayType === "khans_sat" ? "new set today · due next Saturday"
            : daysIntoWeek === 6 ? "due tomorrow!" : "due Saturday";

  function commitTotal() {
    const n = parseInt(totalInput, 10);
    if (!isNaN(n)) updateKhansQ({ total: n });
    setEditingTotal(false);
  }

  return (
    <div style={{ ...S.bigCard, borderColor: boxBorder(study, ["khans"], allDoneQ) }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
        <span style={{ ...S.mono, fontSize: 10.5, letterSpacing: 1.5, color: "#7A8598" }}>📝 KHAN'S HW</span>
        <span style={{ ...S.mono, fontSize: 10.5, color: daysIntoWeek === 6 && !allDoneQ ? "#F2C14E" : "#556075" }}>{due}</span>
      </div>

      {/* question counter */}
      <div style={{ display: "flex", alignItems: "baseline", gap: 8, marginTop: 6 }}>
        <span style={{ ...S.display, fontSize: 36, color: allDoneQ ? "#3DDC97" : "#E8ECF4" }}>{done}</span>
        {editingTotal ? (
          <span style={{ ...S.mono, fontSize: 13, color: "#7A8598" }}>
            / <input autoFocus type="number" value={totalInput} onChange={(e) => setTotalInput(e.target.value)}
                onBlur={commitTotal} onKeyDown={(e) => { if (e.key === "Enter") commitTotal(); }}
                style={S.totalInput} aria-label="Total questions this week" />
          </span>
        ) : (
          <button onClick={() => { setTotalInput(String(total)); setEditingTotal(true); }} style={S.totalBtn} aria-label="Change total questions">
            / {total} questions ✎
          </button>
        )}
        <span style={{ ...S.display, fontSize: 16, color: allDoneQ ? "#3DDC97" : "#6FA8FF", marginLeft: "auto" }}>{pct}%</span>
      </div>
      <div style={{ ...S.xpTrack, marginTop: 8 }}>
        <div style={{ ...S.xpFill, width: `${pct}%`, background: allDoneQ ? "#3DDC97" : "linear-gradient(90deg,#2E6FF2,#6FA8FF)" }} />
      </div>
      <div style={{ ...S.body, fontSize: 12, color: paceColor, marginTop: 7 }}>{pace}</div>

      <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
        <button onClick={() => updateKhansQ({ done: done - 1 })} style={S.qBtn} aria-label="One less question">−1</button>
        <button onClick={() => updateKhansQ({ done: done + 1 })} style={{ ...S.qBtn, flex: 2 }} aria-label="One more question">+1</button>
        <button onClick={() => updateKhansQ({ done: done + 5 })} style={S.qBtn} aria-label="Five more questions">+5</button>
      </div>

      <div style={{ ...S.mono, fontSize: 10.5, color: "#7A8598", marginTop: 10 }}>
        time today {formatShort(study.byCat.khans)} · this week {formatShort(week.khans)}
      </div>
      {active ? <StudyControls {...props} /> : (
        <button onClick={() => startCat("khans")} style={{ ...S.bigBtn, background: "#2A3242", color: "#E8ECF4", marginTop: 10 }}>▶ START KHAN'S HW</button>
      )}
    </div>
  );
}

// ---- 📱 phone box ----
function PhoneCard({ phoneMs, phoneOn, togglePhone }) {
  const phoneMin = phoneMs / 60000;
  const pct = Math.min(100, (phoneMs / (PHONE_CAP_MIN * 60000)) * 100);
  const state = phoneMin >= PHONE_CAP_MIN ? "over" : phoneMin >= PHONE_AIM_MIN ? "warn" : "ok";
  const color = state === "over" ? "#E06C6C" : state === "warn" ? "#F2C14E" : "#6FA8FF";
  return (
    <div style={{ ...S.bigCard, borderColor: phoneOn ? color : "#1E2530", marginTop: 4 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
        <span style={{ ...S.mono, fontSize: 10.5, letterSpacing: 1.5, color: "#7A8598" }}>📱 PHONE TODAY</span>
        <span style={{ ...S.mono, fontSize: 10.5, color: "#556075" }}>max 2h 30m</span>
      </div>
      <div style={{ ...S.display, fontSize: 30, color: state === "ok" ? "#E8ECF4" : color, marginTop: 4 }}>{formatDuration(phoneMs)}</div>
      <div style={{ position: "relative", marginTop: 8 }}>
        <div style={S.xpTrack}><div style={{ ...S.xpFill, width: `${pct}%`, background: color }} /></div>
        <div style={{ position: "absolute", top: -3, left: `${(PHONE_AIM_MIN / PHONE_CAP_MIN) * 100}%`, width: 2, height: 14, background: "#F2C14E", borderRadius: 1 }} />
      </div>
      <div style={{ ...S.body, fontSize: 12, color: state === "ok" ? "#8A94A8" : color, marginTop: 7 }}>
        {state === "over" ? "Time's up. That's the 2.5 hr max." : state === "warn" ? "Past 2 hrs. Try to wrap it up." : "Try to stay under 2 hrs (the yellow line)."}
      </div>
      <button onClick={togglePhone} style={{ ...S.bigBtn, background: phoneOn ? "#1E2530" : "#2A3242", color: "#C9D2E0" }}>
        {phoneOn ? "■ DONE WITH PHONE" : "▶ START PHONE TIME"}
      </button>
    </div>
  );
}

// Full history for the day, tucked at the bottom and collapsed. Anything under a
// minute is hidden (button mashing) but counted, so it's still honest.
function TimeLog({ times }) {
  const [open, setOpen] = useState(false);
  const rows = toRows(times);
  const real = rows.filter((r) => r.end === null || r.end - r.start >= 60000);
  const tiny = rows.length - real.length;
  if (rows.length === 0) return null;
  const emojiFor = (k) => (k === "break" ? "☕" : k === "phone" ? "📱" : CATEGORIES[k].emoji);
  const labelFor = (k) => (k === "break" ? "break" : k === "phone" ? "phone" : CATEGORIES[k].short);

  return (
    <div style={{ padding: "14px 16px 0" }}>
      <button onClick={() => setOpen(!open)} style={{ ...S.mono, fontSize: 10, letterSpacing: 1, color: "#556075", background: "none", border: "none", cursor: "pointer", padding: "6px 0", width: "100%", textAlign: "center" }}>
        {open ? "▴ HIDE TIME LOG" : `▾ TIME LOG (${real.length})`}
      </button>
      {open && (
        <div style={{ border: "1px solid #1E2530", borderRadius: 12, background: "#0F131B", padding: "10px 12px", marginTop: 4 }}>
          {real.map((r, i) => (
            <div key={i} style={{ ...S.mono, fontSize: 10.5, color: r.kind === "break" ? "#7A6A3E" : "#8A94A8", lineHeight: 1.9, display: "flex", justifyContent: "space-between", gap: 8 }}>
              <span>{emojiFor(r.kind)} {labelFor(r.kind)} · {formatClock(r.start)} – {r.end ? formatClock(r.end) : "now"}</span>
              <span style={{ color: "#556075" }}>{r.end ? formatDuration(r.end - r.start) : "running"}</span>
            </div>
          ))}
          {tiny > 0 && <div style={{ ...S.mono, fontSize: 10, color: "#556075", marginTop: 6 }}>+ {tiny} tap{tiny === 1 ? "" : "s"} under a minute (hidden)</div>}
        </div>
      )}
    </div>
  );
}

// ---- CALENDAR tab -----------------------------------------------------
// Each day shows Kaplan time and how many items got checked off that day.
// Tap a day to see what got done.
//   green  = 3h+ of Kaplan AND 2+ items done
//   orange = one of the two
//   red    = neither
// (Old "I know it" skips and math sent to the tutor don't count as done here -
// only real work does.)
const CAL_HOURS_GOAL = 3;
const CAL_ITEMS_GOAL = 2;
const ALL_PLAN = () => [...KAPLAN_PLAN.math.map((i) => ({ ...i, subj: "📐" })), ...KAPLAN_PLAN.ela.map((i) => ({ ...i, subj: "📖" }))];
const PLAN_START = "2026-10-12";
// Check-off dates only started being saved Oct 17, so days before that show
// Kaplan time but aren't colored.
const DATES_SAVED_FROM = "2026-10-17";

// 11400000 -> "3h10", 2700000 -> "45m"
function formatCell(ms) {
  const min = Math.floor(ms / 60000);
  if (min === 0) return "0m";
  const h = Math.floor(min / 60), m = min % 60;
  return h ? `${h}h${m ? String(m).padStart(2, "0") : ""}` : `${m}m`;
}

function CalendarTab({ completedDates, todayKey, weekDone, todayTimes }) {
  const [offset, setOffset] = useState(0); // how many months forward/back from today
  const [picked, setPicked] = useState(todayKey);
  const [dayTimes, setDayTimes] = useState({}); // { "2026-10-20": { study: [...], phone: [...] } }
  const base = new Date();
  const viewDate = new Date(base.getFullYear(), base.getMonth() + offset, 1);
  const year = viewDate.getFullYear();
  const month = viewDate.getMonth();
  const monthLabel = viewDate.toLocaleString("en-US", { month: "long", year: "numeric" });
  const firstWeekday = new Date(year, month, 1).getDay(); // blank cells before the 1st
  // "day 0" of next month rolls back to the last day of THIS month = how many days it has
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells = [];
  for (let i = 0; i < firstWeekday; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);
  const keyFor = (d) => `${year}-${String(month + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

  // load the saved timer logs for every past day in the month being shown
  useEffect(() => {
    (async () => {
      const out = {};
      for (let d = 1; d <= daysInMonth; d++) {
        const k = keyFor(d);
        if (k >= todayKey) break;
        try { const r = await window.storage.get(`guri-study:${k}`); if (r?.value) out[k] = JSON.parse(r.value); } catch (e) {}
      }
      setDayTimes(out);
    })();
  }, [year, month, todayKey]);

  const completedSet = new Set(completedDates);
  const plan = ALL_PLAN();

  // everything about one day, worked out from the logs and the plan
  function dayInfo(k) {
    const t = k === todayKey ? todayTimes : dayTimes[k];
    const log = (t && t.study) || [];
    const r = readStudy(log, k === todayKey ? Date.now() : lastAt(log));
    const kaplanMs = r.byCat.math + r.byCat.ela;
    const doneHere = plan.filter((i) => weekDone[i.id] === k);
    const knownHere = plan.filter((i) => weekDone[i.id] === `know:${k}`);
    const tutorHere = plan.filter((i) => weekDone[i.id] === `tutor:${k}`);
    const hoursOK = kaplanMs >= CAL_HOURS_GOAL * 3600000;
    const lessonsOK = doneHere.length >= CAL_ITEMS_GOAL;
    const tracked = k >= PLAN_START && k <= todayKey;
    const judged = k >= DATES_SAVED_FROM;
    let color = null;
    if (tracked && judged && k < todayKey) color = hoursOK && lessonsOK ? "ok" : hoursOK || lessonsOK ? "mid" : "bad";
    if (k === todayKey && hoursOK && lessonsOK) color = "ok";
    return { kaplanMs, byCat: r.byCat, doneHere, knownHere, tutorHere, hoursOK, lessonsOK, tracked, judged, color, cleared: completedSet.has(k) };
  }
  const COLORS = {
    ok:  { bg: "rgba(61,220,151,0.14)",  text: "#3DDC97" },
    mid: { bg: "rgba(242,193,78,0.14)",  text: "#F2C14E" },
    bad: { bg: "rgba(224,108,108,0.14)", text: "#E06C6C" },
  };

  const pickedInfo = picked ? dayInfo(picked) : null;

  return (
    <div style={{ padding: "4px 16px 4px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
        <button onClick={() => setOffset((o) => o - 1)} style={S.navBtn} aria-label="Previous month">‹</button>
        <div style={{ ...S.display, fontSize: 16, color: "#E8ECF4" }}>{monthLabel}</div>
        <button onClick={() => setOffset((o) => o + 1)} style={S.navBtn} aria-label="Next month">›</button>
      </div>

      <div style={S.calGrid}>
        {DAY_SHORT.map((d, i) => (<div key={i} style={S.calDow}>{d}</div>))}
        {cells.map((d, i) => {
          if (!d) return <div key={i} />;
          const k = keyFor(d);
          const info = dayInfo(k);
          const c = info.color ? COLORS[info.color] : null;
          const isToday = k === todayKey;
          const isPicked = k === picked;
          const showNums = info.tracked && (info.kaplanMs > 0 || info.doneHere.length > 0);
          return (
            <button key={i} onClick={() => setPicked(k)} aria-label={`${shortDate(k)}`}
              style={{ ...S.calCell, cursor: "pointer", padding: 0, fontFamily: "inherit",
                borderColor: isPicked ? "#E8ECF4" : isToday ? "#6FA8FF" : "transparent",
                background: c ? c.bg : "transparent" }}>
              <span style={{ ...S.mono, fontSize: 11, color: isToday ? "#6FA8FF" : c ? c.text : "#8A94A8" }}>{d}</span>
              {showNums && (
                <>
                  <span style={{ ...S.mono, fontSize: 8.5, color: "#C9D2E0", lineHeight: 1.2 }}>{formatCell(info.kaplanMs)}</span>
                  <span style={{ ...S.mono, fontSize: 8.5, color: "#8A94A8", lineHeight: 1.2 }}>
                    {info.judged ? `${info.doneHere.length}✓` : ""}
                  </span>
                </>
              )}
            </button>
          );
        })}
      </div>

      <p style={{ ...S.body, fontSize: 11, color: "#556075", textAlign: "center", marginTop: 12, lineHeight: 1.6 }}>
        Each day: Kaplan time · items done.<br />
        <span style={{ color: "#3DDC97" }}>Green</span> = {CAL_HOURS_GOAL}h+ and {CAL_ITEMS_GOAL}+ items · <span style={{ color: "#F2C14E" }}>orange</span> = one · <span style={{ color: "#E06C6C" }}>red</span> = neither
      </p>

      {pickedInfo && <DayDetail k={picked} info={pickedInfo} todayKey={todayKey} />}
    </div>
  );
}

// What got done on the day you tap.
function DayDetail({ k, info, todayKey }) {
  const isFuture = k > todayKey;
  const Row = ({ i, note, color }) => (
    <div style={{ display: "flex", gap: 8, alignItems: "baseline", padding: "6px 0", borderBottom: "1px solid #161B26" }}>
      <span style={{ fontSize: 12, color, width: 14 }}>✓</span>
      <span style={{ ...S.body, fontSize: 13, color: "#C9D2E0", flex: 1 }}>{i.subj} {i.lesson}</span>
      {note && <span style={{ ...S.mono, fontSize: 9.5, color: "#556075", whiteSpace: "nowrap" }}>{note}</span>}
    </div>
  );
  return (
    <div style={{ ...S.bigCard, borderColor: "#1E2530", marginTop: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
        <span style={{ ...S.display, fontSize: 16, color: "#E8ECF4" }}>{shortDate(k)}{k === todayKey ? " · today" : ""}</span>
        {info.cleared && <span style={{ ...S.mono, fontSize: 10, color: "#F2C14E" }}>🎮 PS5 unlocked</span>}
      </div>
      {isFuture ? (
        <div style={{ ...S.body, fontSize: 12.5, color: "#8A94A8", marginTop: 8 }}>Hasn't happened yet.</div>
      ) : (
        <>
          <div style={{ ...S.mono, fontSize: 11, color: info.hoursOK ? "#3DDC97" : "#8A94A8", marginTop: 6 }}>
            📚 Kaplan {formatShort(info.kaplanMs)} (📐 {formatShort(info.byCat.math)} · 📖 {formatShort(info.byCat.ela)}) {info.hoursOK ? "✓" : `· goal ${CAL_HOURS_GOAL}h`}
          </div>
          <div style={{ ...S.mono, fontSize: 10, letterSpacing: 1.5, color: "#7A8598", margin: "12px 0 2px" }}>DONE THIS DAY ({info.doneHere.length})</div>
          {info.doneHere.length === 0
            ? <div style={{ ...S.body, fontSize: 12.5, color: info.judged ? "#E06C6C" : "#8A94A8", padding: "6px 0" }}>{info.judged ? "Nothing checked off." : "Check-off dates weren't saved before Oct 17."}</div>
            : info.doneHere.map((i) => <Row key={i.id} i={i} color="#3DDC97" />)}
          {info.tutorHere.length > 0 && (
            <>
              <div style={{ ...S.mono, fontSize: 10, letterSpacing: 1.5, color: "#7A8598", margin: "12px 0 2px" }}>SENT TO TUTOR ({info.tutorHere.length})</div>
              {info.tutorHere.map((i) => <Row key={i.id} i={i} color={TUTOR_COLOR} note="👨‍🏫" />)}
            </>
          )}
          {info.knownHere.length > 0 && (
            <>
              <div style={{ ...S.mono, fontSize: 10, letterSpacing: 1.5, color: "#7A8598", margin: "12px 0 2px" }}>MARKED "I KNOW IT" ({info.knownHere.length})</div>
              {info.knownHere.map((i) => <Row key={i.id} i={i} color="#6FA8FF" note="skipped" />)}
            </>
          )}
        </>
      )}
    </div>
  );
}

// ---- the lesson plan (updated Oct 25) ------------------------------------
// Everything left for the test, one list per subject, in book order. Math
// starts at Ch 11 (Arithmetic), where his tutor started him, and follows the
// book the way the tutor teaches it. 🎯 tags still mark his weak spots from
// his practice tests. ELA is in book order because the lessons build on each
// other.
//
// NEXT is the first open lesson after the furthest one he's worked on (see
// nextIn), so if his tutor skips ahead or picks something else, the app follows.
//
// Nothing is skipped. He does each lesson's Perform set (the last ~2 pages):
// easy = done, hard = 👨‍🏫 sent to his tutor (Mon-Fri 4:00-5:30). ELA passages
// are long, so he reads them at home and the tutor only goes over what he missed.
// Pages and topic names from the table of contents.
//
// Saved values (in weekDone): "2026-10-21" = done that day, "tutor:2026-10-23" =
// too hard, saved for the tutor, "know:..." = an old "I know it" skip (counts
// as done), true = done before dates were saved.
// Ids match earlier versions of the plan so old checks carry over.
const TEST_DATE = "2026-11-18";
const KAPLAN_PLAN = {
  id: "2026-10-12", // storage key - keep the same so old checks carry over
  math: [
    // ---- Final stretch (Nov 8 – 17) --------------------------------------
    // After the Nov 7 diagnostic (double time, same score as Sept) the plan
    // changed: no new Kaplan lessons. He goes straight through the Tutorverse
    // sections for the basics he keeps missing (whole sets, not half), then
    // Form B. Redoing the diagnostics is its own tab. New ids (t..., d...) so
    // nothing old moves. "day" is the plan, not a lock: he can go faster.
    // Nov 15: ordered by how much each one matters for him (his repeat misses
    // first). No day labels: the test date may move.
    { id: "t1",  lesson: "Numbers", page: "Tutorverse p.180", topic: "Number lines, negatives", text: "", steps: "tvm" },
    { id: "t2",  lesson: "Operations", page: "Tutorverse p.184", topic: "Order of operations (PEMDAS)", text: "", steps: "tvm" },
    { id: "t3",  lesson: "Fractions", page: "Tutorverse p.189", topic: "Fractions, simplify before you multiply", text: "", steps: "tvm" },
    { id: "t4",  lesson: "Word Problems", page: "Tutorverse p.191", topic: "Rates, turning words into math", text: "", steps: "tvm" },
    { id: "t5",  lesson: "Expressions & Equations", page: "Tutorverse p.211", topic: "Solving for x", text: "", steps: "tvm", learn: "Kaplan 12.1 p.382 (you did it Nov 6), or a Khan Academy video on “solving equations”" },
    { id: "t6",  lesson: "Algebra in Context", page: "Tutorverse p.214", topic: "Making the equation from words", text: "", steps: "tvm", learn: "Kaplan 14.3 p.456, or a Khan Academy video on “writing equations from word problems”" },
    { id: "t9",  lesson: "Area & Perimeter", page: "Tutorverse p.238", topic: "Area, perimeter", text: "", steps: "tvm", learn: "Kaplan 13.2 p.416, or a Khan Academy video on “area and perimeter”" },
    { id: "t11", lesson: "Measurements", page: "Tutorverse p.253", topic: "Unit conversion", text: "", steps: "tvm", learn: "a Khan Academy video on “converting units”" },
    { id: "t15", lesson: "Ratios & Proportions", page: "Tutorverse p.193", topic: "Mostly good at it. Tighten it up", text: "", steps: "tvm" },
    { id: "t16", lesson: "Factors, Multiples, Exponents", page: "Tutorverse p.197", topic: "Exponent rules", text: "", steps: "tvm" },
    { id: "t8",  lesson: "Inequalities", page: "Tutorverse p.219", topic: "Inequalities, number lines", text: "", steps: "tvm" },
    { id: "t7",  lesson: "Plugins", page: "Tutorverse p.216", topic: "Plug in numbers (odd/even with letters)", text: "", steps: "tvm" },
    { id: "t10", lesson: "Volume", page: "Tutorverse p.243", topic: "Volume", text: "", steps: "tvm" },
    { id: "t12", lesson: "Numbers & Operations Mixed", page: "Tutorverse p.207", topic: "Mixed practice", text: "", steps: "tvm", group: "end" },
    { id: "t13", lesson: "Geometry & Measurements Mixed", page: "Tutorverse p.260", topic: "Mixed practice", text: "", steps: "tvm", group: "end" },
    { id: "d8",  lesson: "Form B practice test", page: "Tutorverse p.264", topic: "Last full test", text: "Double time, one sitting, morning. Answers p.303.", steps: "test", group: "end" },
    { id: "d9",  lesson: "Form B: wrong math", page: "Tutorverse p.264", topic: "Go over with Khan", text: "Right after Form B.", steps: "redo", group: "end" },
    { id: "t14", lesson: "Algebra Mixed", page: "Tutorverse p.222", topic: "Mixed practice, light", text: "", steps: "tvm", group: "end" },
    // ---- Kaplan: only to reteach a topic ---------------------------------
    // already done
    { id: "m1",  lesson: "Lesson 10.1", page: "page 300", topic: "Basic Terms & Translation", text: "Done.", optional: "kaplan" },
    { id: "m2",  lesson: "Lesson 10.2", page: "page 306", topic: "Order of Operations, Number Properties, Variables", text: "Perform just before page 315.", optional: "kaplan" },
    { id: "m3",  lesson: "Lesson 10.3", page: "page 315", topic: "Picking Numbers", text: "Perform just before page 320.", optional: "kaplan" },
    // Ch 11 onward, in book order - the order his tutor teaches it
    { id: "m5",  lesson: "Lesson 11.1", page: "page 326", topic: "Fractions & Decimals", text: "Perform just before page 334.", tag: "focus", optional: "kaplan" },
    { id: "m6",  lesson: "Lesson 11.2", page: "page 334", topic: "Rounding, Number Lines, Absolute Value, Factors, Multiples", text: "Perform just before page 343.", tag: "focus", optional: "kaplan" },
    { id: "m7",  lesson: "Lesson 11.3", page: "page 343", topic: "Percents", text: "Perform just before page 350.", tag: "strong", optional: "kaplan" },
    { id: "m8",  lesson: "Lesson 11.4", page: "page 350", topic: "Statistics Terms", text: "Perform just before page 356.", optional: "kaplan" },
    { id: "m9",  lesson: "Lesson 11.5", page: "page 356", topic: "Rates", text: "Perform just before page 360.", tag: "focus", optional: "kaplan" },
    { id: "m10", lesson: "Lesson 11.6", page: "page 360", topic: "Ratios & Proportions", text: "Perform just before page 367.", optional: "kaplan" },
    { id: "m11", lesson: "Lesson 11.7", page: "page 367", topic: "Coordinate Plane", text: "Perform just before page 374.", optional: "kaplan" },
    { id: "m12", lesson: "Lesson 11.8", page: "page 374", topic: "Probability, Combinations, Permutations", text: "Perform just before page 381.", optional: "kaplan" },
    // Backsolving is a test trick (plug in the answer choices) used most on
    // equations, so it goes right before Algebra.
    { id: "m4",  lesson: "Lesson 10.4", page: "page 320", topic: "Backsolving", text: "Perform just before page 325.", tag: "focus", optional: "kaplan" },
    { id: "m13", lesson: "Lesson 12.1", page: "page 382", topic: "Expressions & Equations, One Variable", text: "Perform just before page 388.", tag: "focus", optional: "kaplan" },
    { id: "m14", lesson: "Lesson 12.2", page: "page 388", topic: "Two Variables", text: "Perform just before page 396.", tag: "focus", optional: "kaplan" },
    { id: "m15", lesson: "Lesson 12.3", page: "page 396", topic: "Inequalities", text: "Perform just before page 403.", tag: "focus", optional: "kaplan" },
    { id: "m18", lesson: "Lesson 13.1", page: "page 404", topic: "Lines & Angles", text: "Perform just before page 416.", optional: "kaplan" },
    { id: "m19", lesson: "Lesson 13.2", page: "page 416", topic: "Perimeter & Area", text: "Perform just before page 426.", optional: "kaplan" },
    { id: "m20", lesson: "Lesson 13.3", page: "page 426", topic: "Geometric Figures", text: "Perform just before page 436.", optional: "kaplan" },
    { id: "m21", lesson: "Lesson 13.4", page: "page 436", topic: "3-D Shapes", text: "Perform just before page 441.", optional: "kaplan" },
    { id: "m17", lesson: "Lesson 14.1", page: "page 442", topic: "Word Problems: Arithmetic", text: "Perform just before page 450.", tag: "focus", optional: "kaplan" },
    { id: "m23", lesson: "Lesson 14.2", page: "page 450", topic: "Word Problems: Stats & Probability", text: "Perform just before page 456.", optional: "kaplan" },
    { id: "m16", lesson: "Lesson 14.3", page: "page 456", topic: "Word Problems: Algebra", text: "Perform just before page 464.", tag: "focus", optional: "kaplan" },
    { id: "m22", lesson: "Lesson 14.4", page: "page 464", topic: "Word Problems: Geometry", text: "Perform just before page 471.", optional: "kaplan" },
    { id: "m27", lesson: "Lesson 15.1", page: "page 472", topic: "Charts", text: "Perform just before page 479.", optional: "kaplan" },
    { id: "m28", lesson: "Lesson 15.2", page: "page 479", topic: "Data Tables", text: "Perform just before page 487.", optional: "kaplan" },
    { id: "m24", lesson: "Lesson 15.3", page: "page 487", topic: "Surveys with Two Responses", text: "Perform just before page 491.", optional: "kaplan" },
    { id: "m25", lesson: "Chapter 16", page: "sets start page 492", topic: "Mixed Perform Sets", text: "Check each set before starting the next.", optional: "kaplan" },
    { id: "m26", lesson: "Lesson 18.2", page: "page 526", topic: "Math Strategic Review", text: "Answers start page 751.", optional: "kaplan" },
  ],
  ela: [
    // Final stretch: mostly math. ELA is just the grammar rules he missed
    // (short, rule-based, fast points). His reading is getting better with Khan.
    { id: "g2", lesson: "Modifiers", page: "Tutorverse p.50", topic: "Misplaced modifiers", text: "", steps: "tve" },
    { id: "g5", lesson: "Pronoun Clarity", page: "Tutorverse p.49", topic: "Pronouns", text: "", steps: "tve" },
    { id: "g4", lesson: "Tenses, Mood & Number", page: "Tutorverse p.52", topic: "Tense shifts", text: "", steps: "tve" },
    { id: "g1", lesson: "Subordination & Coordination", page: "Tutorverse p.60", topic: "Comma splices", text: "", steps: "tve" },
    { id: "g3", lesson: "Punctuating a Series", page: "Tutorverse p.66", topic: "Commas in a list", text: "", steps: "tve" },
    { id: "g6", lesson: "Subject-Verb Agreement", page: "Tutorverse p.55", topic: "Missed on 2 older tests", text: "", steps: "tve" },
    { id: "g7", lesson: "Within-Sentence Punctuation", page: "Tutorverse p.62", topic: "Commas, colons, semicolons", text: "", steps: "tve" },
    { id: "d22", lesson: "Form B: wrong ELA", page: "Tutorverse p.264", topic: "Grammar ones first", text: "Right after Form B.", steps: "redo" },
    // End review: grammar inside passages, the way the real test asks it. The
    // reading passages are optional extra; Khan already covers reading.
    { id: "g8", lesson: "Passage-Based Revising", page: "Tutorverse p.72", topic: "A couple of passages, not all", text: "Best mixed ELA practice: like the real test.", steps: "tvr", group: "end" },
    { id: "g9", lesson: "Reading: Nonfiction", page: "Tutorverse p.95", topic: "If there's time: 1 passage", text: "", steps: "tvr", group: "end" },
    { id: "g10", lesson: "Reading: Fiction & Poetry", page: "Tutorverse p.139", topic: "If there's time: 1 passage", text: "", steps: "tvr", group: "end" },
    { id: "e1", lesson: "Lesson 4.1", page: "pages 52–63", topic: "Sentence Structure & Modifier Placement", text: "Redo only the questions you got wrong before.", tag: "focus", optional: "kaplan" },
    { id: "e2",  lesson: "Lesson 4.3", page: "pages 78–94", topic: "Usage", text: "Redo only your wrong ones.", tag: "focus", optional: "kaplan" },
    { id: "e3",  lesson: "Lesson 4.6", page: "page 119", topic: "Organization & Topic Development", text: "The test questions are just before page 137.", tag: "strong", optional: "kaplan" },
    { id: "e4",  lesson: "Lesson 5.1", page: "page 138", topic: "Roadmapping (reading)", text: "", optional: "kaplan" },
    { id: "e5",  lesson: "Lesson 5.2", page: "page 154", topic: "The Kaplan Method for reading", text: "", optional: "kaplan" },
    { id: "e6",  lesson: "Lesson 6.1", page: "page 172", topic: "Reading Question Types", text: "", optional: "kaplan" },
    { id: "e7",  lesson: "Lesson 6.2", page: "page 189", topic: "Elimination Strategies", text: "", optional: "kaplan" },
    { id: "e8",  lesson: "Lesson 7.1", page: "page 206", topic: "Fiction Passages", text: "", optional: "kaplan" },
    { id: "e9",  lesson: "Lesson 7.2", page: "page 228", topic: "Poetry", text: "", optional: "kaplan" },
    { id: "e10", lesson: "Lesson 7.3", page: "page 243", topic: "Science Passages", text: "", optional: "kaplan" },
    { id: "e11", lesson: "Lesson 8.1", page: "page 258", topic: "Question Types Review", text: "Just the practice questions.", optional: "kaplan" },
    { id: "e15", lesson: "Lesson 8.2", page: "page 270", topic: "Strategic Reading & Elimination Review", text: "Just the practice questions.", optional: "kaplan" },
    { id: "e13", lesson: "Lesson 18.1", page: "page 518", topic: "ELA Strategic Review", text: "Answers start page 751.", optional: "kaplan" },
    { id: "e12", lesson: "Chapter 17", page: "page 507", topic: "Preparing for Test Day", text: "Short. Read it the day before the test." },
  ],
};

// ---- Tutorverse warm-ups (added Nov 2) ------------------------------------
// 15 minutes before Kaplan, from the second book. Short drills on what his
// practice tests kept missing: grammar rules and arithmetic. Only the first
// half of each set (they get harder as they go). Same ✓ / Ask tutor / notes as
// lessons, saved in the same place, with their own ids (w1...).
const WARMUPS = [
  { id: "w1",  lesson: "Modifiers", page: "Tutorverse p.50", topic: "Grammar", text: "" },
  { id: "w2",  lesson: "Subject-Verb Agreement", page: "Tutorverse p.55", topic: "Grammar", text: "" },
  { id: "w3",  lesson: "Fractions", page: "Tutorverse p.189", topic: "Math", text: "" },
  { id: "w4",  lesson: "Tenses & Pronouns", page: "Tutorverse p.52, 49", topic: "Grammar", text: "" },
  { id: "w5",  lesson: "Comma splices", page: "Tutorverse p.60", topic: "Grammar · Subordination & Coordination", text: "" },
  { id: "w6",  lesson: "Percents", page: "Tutorverse p.185", topic: "Math", text: "" },
  { id: "w7",  lesson: "Factors, Exponents & Radicals", page: "Tutorverse p.197", topic: "Math", text: "" },
  { id: "w8",  lesson: "Punctuation", page: "Tutorverse p.62, 66", topic: "Grammar", text: "" },
  { id: "w9",  lesson: "Equations", page: "Tutorverse p.211", topic: "Math", text: "" },
  { id: "w10", lesson: "Inequalities", page: "Tutorverse p.219", topic: "Math", text: "" },
  { id: "w11", lesson: "Probability", page: "Tutorverse p.226", topic: "Math", text: "" },
  { id: "w12", lesson: "Imaginary Operations", page: "Tutorverse p.205", topic: "Math", text: "" },
  { id: "w13", lesson: "Scientific Notation", page: "Tutorverse p.201", topic: "Math", text: "" },
  // w14 (Form B) moved to the Math plan as d8 on Nov 7, so it's on the Today card.
  { id: "w15", lesson: "Numbers & Operations mixed", page: "Tutorverse p.207", topic: "Math review", text: "" },
  { id: "w16", lesson: "Algebra mixed", page: "Tutorverse p.222", topic: "Math review", text: "" },
  { id: "w17", lesson: "Probability & Stats mixed", page: "Tutorverse p.234", topic: "Math review", text: "" },
  { id: "w18", lesson: "Geometry mixed", page: "Tutorverse p.260", topic: "Math review", text: "" },
];
// helpers for the saved values
const isKnown = (v) => typeof v === "string" && v.startsWith("know:");
const isTutor = (v) => typeof v === "string" && v.startsWith("tutor:"); // "too hard, do it with the tutor"
const isDone = (v) => !!v && !isTutor(v);
const doneDay = (v) => (typeof v === "string" ? v.replace(/^(know|tutor):/, "") : null);
const TAGS = {
  focus:  { label: "🎯 weak spot", color: "#F2C14E" },
  strong: { label: "💪 strong topic", color: "#6FE3B4" },
};
const MATH_ANSWERS_PAGE = 641;
const ELA_ANSWERS_PAGE = 533;

// "2026-10-18" -> "Sun 10/18"
function shortDate(key) {
  const [y, m, d] = key.split("-").map(Number);
  return `${DAY_NAMES[new Date(y, m - 1, d).getDay()].slice(0, 3)} ${m}/${d}`;
}
// whole days from one "YYYY-MM-DD" to another
function daysUntil(fromKey, toKey) {
  const toDate = (k) => { const [y, m, d] = k.split("-").map(Number); return new Date(y, m - 1, d); };
  return Math.max(0, Math.round((toDate(toKey) - toDate(fromKey)) / 86400000));
}
// One row of the list. Math rows get a 👨‍🏫 Tutor button when showTutor is set.
function PlanRow({ i, toggleWeek, value, isNext, showTutor }) {
  const on = isDone(value);
  const tutor = isTutor(value);
  const known = isKnown(value);
  const day = doneDay(value);
  const border = on ? "#2A4A3E" : tutor ? "rgba(192,140,255,0.5)" : isNext ? "#6FA8FF" : "#1E2530";
  const bg = on ? "rgba(61,220,151,0.06)" : tutor ? "rgba(192,140,255,0.07)" : isNext ? "rgba(46,111,242,0.08)" : "#0F131B";
  return (
    <div style={{ display: "flex", gap: 6 }}>
      <button onClick={() => toggleWeek(i.id)} aria-label={`${i.lesson}${on ? ", done" : tutor ? ", for tutor" : ""}`}
        style={{ ...S.weekRow, marginBottom: 0, flex: 1, borderColor: border, background: bg }}>
        <span style={{ ...S.checkbox, width: 20, height: 20, minWidth: 20, borderColor: on ? "#3DDC97" : tutor ? TUTOR_COLOR : "#3A4356", background: on ? "#3DDC97" : "transparent" }}>
          {on && <span style={{ color: "#fff", fontSize: 12, fontWeight: 700 }}>✓</span>}
          {tutor && <span style={{ fontSize: 11 }}>👨‍🏫</span>}
        </span>
        <span style={{ flex: 1, textAlign: "left" }}>
          <span style={{ ...S.display, fontSize: 13.5, color: on ? "#556075" : "#E8ECF4", textDecorationLine: on ? "line-through" : "none" }}>
            {i.lesson}{i.page && <span style={{ ...S.mono, fontSize: 10.5, color: on ? "#3A4356" : "#6FA8FF", fontWeight: 400 }}> ({i.page})</span>}
          </span>
          {i.topic && <span style={{ ...S.body, fontSize: 12.5, color: on ? "#3A4356" : "#C9D2E0", display: "block", marginTop: 2 }}>{i.topic}</span>}
          {!on && i.text && <span style={{ ...S.body, fontSize: 12, color: "#8A94A8", display: "block", marginTop: 2, lineHeight: 1.45 }}>{i.text}</span>}
          {i.tag && !on && !tutor && <span style={{ ...S.mono, fontSize: 9.5, color: TAGS[i.tag].color, display: "block", marginTop: 4 }}>{TAGS[i.tag].label}</span>}
        </span>
        <span style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 3, alignSelf: "center" }}>
          {isNext && !tutor && <span style={{ ...S.mono, fontSize: 9, color: "#6FA8FF" }}>NEXT</span>}
          {tutor && <span style={{ ...S.mono, fontSize: 9, color: TUTOR_COLOR, whiteSpace: "nowrap" }}>for tutor</span>}
          {on && <span style={{ ...S.mono, fontSize: 9, color: "#3A4356", whiteSpace: "nowrap" }}>{known ? "knew it" : "done"}{day ? ` ${shortDate(day)}` : ""}</span>}
        </span>
      </button>
      {showTutor && !on && !tutor && (
        <button onClick={() => toggleWeek(i.id, "tutor")} aria-label={`Tutor ${i.lesson}`} style={S.tutorBtn}>👨‍🏫<br />Ask tutor</button>
      )}
      {showTutor && tutor && (
        <button onClick={() => toggleWeek(i.id, "undo")} aria-label={`Undo tutor ${i.lesson}`} style={{ ...S.tutorBtn, color: "#7A8598", borderColor: "#2A3242" }}>undo</button>
      )}
    </div>
  );
}

// "X left · Y days to the test · 2 a day = done by ..." for the Today card and Lessons tab.
function addDays(key, n) {
  const [y, m, d] = key.split("-").map(Number);
  return dateKeyFor(new Date(y, m - 1, d + n));
}
function RemainingLine({ weekDone, todayKey }) {
  const all = [...KAPLAN_PLAN.math, ...KAPLAN_PLAN.ela];
  const left = all.filter((i) => !i.optional && !isDone(weekDone[i.id])).length; // optional ones don't count
  const withTutor = all.filter((i) => !i.optional && isTutor(weekDone[i.id])).length;
  const mine = left - withTutor; // still on his plate (the tutor covers the rest)
  const days = daysUntil(todayKey, TEST_DATE); // test day itself isn't a study day
  if (left === 0) return <div style={{ ...S.body, fontSize: 13, color: "#3DDC97", margin: "8px 2px 0" }}>Everything's done ✓ Go over your notes.</div>;
  const finish = addDays(todayKey, Math.max(0, Math.ceil(mine / 2) - 1));
  const onTime = finish < TEST_DATE;
  return (
    <div style={{ ...S.body, fontSize: 13, color: "#C9D2E0", margin: "8px 2px 0" }}>
      <b>{left} left</b>{withTutor > 0 && <span style={{ color: TUTOR_COLOR }}> ({withTutor} with tutor)</span>} · {days} day{days === 1 ? "" : "s"} to the test ·{" "}
      <span style={{ color: onTime ? "#6FE3B4" : "#F2C14E" }}>
        {onTime ? `2 a day = done by ${shortDate(finish)} ✓` : "2 a day isn't enough — do 3 when you can"}
      </span>
    </div>
  );
}

// What's next in one subject: the first open lesson after the furthest one he
// has worked on (done or sent to the tutor). It follows his tutor instead of a
// fixed order: check off 11.6 and next is 11.7, even if 11.4 is still open.
// Old "I know it" skips don't move it. When nothing is open after that point,
// it goes back to the first open lesson he skipped.
function nextIn(items, weekDone) {
  // "Only if there's time" lessons come up only after every core one is done.
  const core = items.filter((i) => !i.optional);
  return nextAmong(core, weekDone) || nextAmong(items.filter((i) => i.optional), weekDone);
}
function nextAmong(items, weekDone) {
  let last = -1;
  items.forEach((i, k) => { const v = weekDone[i.id]; if (v && !isKnown(v)) last = k; });
  return items.slice(last + 1).find((i) => !weekDone[i.id]) || items.find((i) => !weekDone[i.id]) || null;
}

// A lesson by id, with its subject: { ...lesson, subj: "Math" | "ELA" }.
function lessonById(id) {
  const m = KAPLAN_PLAN.math.find((i) => i.id === id);
  if (m) return { ...m, subj: "Math" };
  const e = KAPLAN_PLAN.ela.find((i) => i.id === id);
  if (e) return { ...e, subj: "ELA" };
  const dg = DIAGS.find((i) => i.id === id);
  if (dg) return { ...dg, subj: "Diagnostic" };
  const w = WARMUPS.find((i) => i.id === id);
  return w ? { ...w, subj: "Warm-up" } : null;
}

// What he said is hard about one lesson (open notes only), joined.
function hardNote(notes, id) {
  return notes.filter((n) => n.lessonId === id && !n.done).map((n) => n.text).join("; ");
}

// What he saved for the tutor, short, with his note: ["📐 11.2 (#3, #7)", "📖 5.1"].
function tutorItems(weekDone, notes = []) {
  const one = (i, icon) => { const h = hardNote(notes, i.id); return `${icon} ${i.lesson.replace("Lesson ", "")}${h ? ` (${h})` : ""}`; };
  return [
    ...KAPLAN_PLAN.math.filter((i) => isTutor(weekDone[i.id])).map((i) => one(i, "📐")),
    ...KAPLAN_PLAN.ela.filter((i) => isTutor(weekDone[i.id])).map((i) => one(i, "📖")),
    ...DIAGS.filter((i) => isTutor(weekDone[i.id])).map((i) => one(i, "📋")),
  ];
}

// ---- progress report to Depinder's Google Sheet -------------------------
// So his brother can see his progress without asking. Every ✓ / Ask tutor /
// undo, and every "what's hard" note, sends an update to a Google Apps Script
// web app (progress-sheet/Code.gs), which writes it to a Google Sheet and
// emails him. A quiet update (no email) also goes out when the app opens or he
// leaves it, so the Sheet has today's Kaplan time. Each update carries the
// whole lesson list, so the Sheet always matches the phone even if one update
// gets lost. Offline? It waits in a queue and goes out next time. Empty
// REPORT_URL = reporting off.
const REPORT_URL = "https://script.google.com/macros/s/AKfycbzoCGvW5nHChbFHHFHM6i03PmTzdcqU_mv9jyLTwDKSYFqvFygi9bsI_HAW-Y4U6DqB4w/exec";
// The ?demo link reports to its own demo Sheet (no emails). Empty = demo sends nothing.
const DEMO_REPORT_URL = "https://script.google.com/macros/s/AKfycbwTWjCkIhgDp_6hftY8NRu3KfgNJILMq1bqcx6JUyJyrRnc6C_m8IuBoOSHMQ0uBp5Z2g/exec";
const reportUrl = () => (DEMO ? DEMO_REPORT_URL : REPORT_URL);
const REPORT_QUEUE_KEY = "guri-report-queue";
const REPORT_DEVICE_KEY = "guri-report-device";
// Only HIS phone reports. Anyone else opening the link (me, a recruiter) has a
// fresh browser, and its empty progress would overwrite the Sheet. A device
// counts as his if it has lesson checks dated before reporting started, or
// was opened once with ?report=on. ?demo never reports (see the page's shim).
const REPORT_START = "2026-11-02";
const DEMO = typeof window !== "undefined" && /[?&]demo\b/.test(window.location.search);
let reportDevice = null;
async function isReportDevice(weekDone) {
  if (DEMO) return !!DEMO_REPORT_URL;
  if (reportDevice !== null) return reportDevice;
  let flag = null;
  try { const r = await window.storage.get(REPORT_DEVICE_KEY); flag = r?.value; } catch (e) {}
  const asked = /[?&]report=on\b/.test(window.location.search);
  const his = Object.values(weekDone).some((v) => { const d = doneDay(v); return !!d && d < REPORT_START; });
  reportDevice = flag === "on" || asked || his;
  if (reportDevice && flag !== "on") { try { await window.storage.set(REPORT_DEVICE_KEY, "on"); } catch (e) {} }
  return reportDevice;
}
const REPORT_LAST_KEY = "guri-report-last";

function buildReport(kind, event, weekDone, todayKey, byCat, notes = []) {
  const status = (v) => (!v ? "Open" : isTutor(v) ? "For tutor" : isKnown(v) ? "Done (knew it)" : "Done");
  const rows = (items, subj) => {
    const nx = nextIn(items, weekDone);
    return items.map((i) => [subj, i.lesson, i.page || "", status(weekDone[i.id]), doneDay(weekDone[i.id]) || "", nx && nx.id === i.id ? "Next" : "", hardNote(notes, i.id)]);
  };
  const all = [...KAPLAN_PLAN.math, ...KAPLAN_PLAN.ela];
  const nm = nextIn(KAPLAN_PLAN.math, weekDone), ne = nextIn(KAPLAN_PLAN.ela, weekDone);
  const short = (i) => i.lesson.replace("Lesson ", "");
  return {
    v: 1, kind, event, at: Date.now(), today: todayKey,
    kaplan: { math: Math.round(byCat.math / 60000), ela: Math.round(byCat.ela / 60000) },
    lessons: [...rows(KAPLAN_PLAN.math, "Math"), ...rows(KAPLAN_PLAN.ela, "ELA"), ...rows(DIAGS, "Diagnostic")],
    summary: {
      left: all.filter((i) => !i.optional && !isDone(weekDone[i.id])).length,
      handledToday: all.filter((i) => { const v = weekDone[i.id]; return v && !isKnown(v) && doneDay(v) === todayKey; }).length,
      tutor: tutorItems(weekDone, notes).join(", "),
      next: [nm && `Math ${short(nm)}`, ne && `ELA ${short(ne)}`].filter(Boolean).join(" · ") || "nothing left",
      daysLeft: daysUntil(todayKey, TEST_DATE),
    },
  };
}

// One send at a time, in order, so the Sheet always ends on the newest state.
let reportChain = Promise.resolve();
let lastSig = null; // what was last sent; also saved so reopening doesn't resend it
function report(payload, weekDone) {
  reportChain = reportChain.then(async () => { if (await isReportDevice(weekDone)) await flushReports(payload); }).catch(() => {});
  return reportChain;
}
async function flushReports(payload) {
  let queue = [];
  try { const q = await window.storage.get(REPORT_QUEUE_KEY); if (q?.value) queue = JSON.parse(q.value); } catch (e) {}
  // every update has the full state, so a waiting quiet one is replaced by any newer one
  queue = [...queue.filter((p) => p.kind === "lesson"), payload].slice(-30);
  const unsent = [];
  for (const p of queue) {
    if (unsent.length) { unsent.push(p); continue; } // keep the order: stop at the first failure
    try {
      // no-cors + text/plain is the one kind of request Apps Script accepts from a page
      await fetch(reportUrl(), { method: "POST", mode: "no-cors", keepalive: true, headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(p) });
    } catch (e) { unsent.push(p); }
  }
  try { await window.storage.set(REPORT_QUEUE_KEY, JSON.stringify(unsent)); } catch (e) {}
}
// "v2": changed Nov 2 so his phone resends everything once (an empty browser
// had overwritten the Sheet).
const reportSig = (p) => JSON.stringify(["v2", p.today, p.kaplan, p.lessons]);
function rememberSig(sig) {
  lastSig = sig;
  try { window.storage.set(REPORT_LAST_KEY, sig).catch(() => {}); } catch (e) {}
}
function lessonReport(event, weekDone, todayKey, times, notes, kind = "lesson") {
  if (!reportUrl()) return;
  const p = buildReport(kind, event, weekDone, todayKey, readStudy(times.study, Date.now()).byCat, notes);
  rememberSig(reportSig(p));
  return report(p, weekDone);
}
// When he writes what was hard: logged and emailed like a lesson tap.
function noteReport(event, weekDone, todayKey, times, notes) {
  return lessonReport(event, weekDone, todayKey, times, notes, "note");
}
async function syncReport(weekDone, todayKey, times, notes) {
  if (!reportUrl()) return;
  const p = buildReport("sync", null, weekDone, todayKey, readStudy(times.study, Date.now()).byCat, notes);
  if (lastSig === null) {
    try { const r = await window.storage.get(REPORT_LAST_KEY); lastSig = r?.value || ""; } catch (e) { lastSig = ""; }
  }
  const sig = reportSig(p);
  if (sig === lastSig) return; // nothing new since the last update
  rememberSig(sig);
  return report(p, weekDone);
}

// ---- LESSONS tab -------------------------------------------------------
// Every lesson left for the test, in book order, with everything about it in
// one row: done or not, Ask tutor, and his notes on it ("#3, #7"). He jumps
// around with his tutor, so this is where he marks whatever he did. Done
// lessons stay crossed off; nothing is skipped.
function LessonsTab({ weekDone, toggleWeek, todayKey, notes, addNote, toggleNoteDone, deleteNote }) {
  const rowProps = { weekDone, toggleWeek, notes, addNote, toggleNoteDone };
  return (
    <div style={{ padding: "4px 16px 4px" }}>
      <SectionLabel text={`ALL LESSONS · TEST ${shortDate(TEST_DATE).toUpperCase()}`} />
      <p style={{ ...S.body, fontSize: 13, color: "#8A94A8", lineHeight: 1.6, margin: "0 2px 0" }}>
        All right → tap it <b>✓</b>. Some wrong → <b>👨‍🏫 Ask tutor</b> and write which ones.
      </p>
      <RemainingLine weekDone={weekDone} todayKey={todayKey} />
      <TutorList weekDone={weekDone} notes={notes} />
      <LessonList title="📐 Math" items={KAPLAN_PLAN.math} {...rowProps} />
      <LessonList title="📖 ELA" items={KAPLAN_PLAN.ela} {...rowProps} />
      <GoneOver notes={notes} toggleNoteDone={toggleNoteDone} />
      <OtherNotes notes={notes} addNote={addNote} deleteNote={deleteNote} />
      <KaplanShelf rowProps={rowProps} />
    </div>
  );
}

// Splits the topic sets from the end review (mixed practice, Form B).
function EndDivider() {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, margin: "16px 2px 8px" }}>
      <div style={{ flex: 1, height: 1, background: "#2A3346" }} />
      <span style={{ ...S.mono, fontSize: 10, letterSpacing: 1.5, color: "#F2C14E" }}>🏁 END REVIEW: MIXED PRACTICE</span>
      <div style={{ flex: 1, height: 1, background: "#2A3346" }} />
    </div>
  );
}

// The old Kaplan lessons, folded away at the bottom. Only for reteaching a
// topic he's stuck on; his old checks still show inside.
function KaplanShelf({ rowProps }) {
  const [show, setShow] = useState(false);
  const pick = (list) => list.filter((i) => i.optional === "kaplan");
  return (
    <div style={{ marginTop: 18 }}>
      <button onClick={() => setShow(!show)} style={{ ...S.addNoteBtn, color: "#8A94A8" }}>
        {show ? "▴" : "▾"} 📚 Kaplan (only if you're stuck on a topic)
      </button>
      {show && (
        <>
          <LessonList title="📐 Kaplan math" items={pick(KAPLAN_PLAN.math)} all {...rowProps} />
          <LessonList title="📖 Kaplan ELA" items={pick(KAPLAN_PLAN.ela)} all note="4.2, 4.4 and 4.5 were done before Oct 12." {...rowProps} />
        </>
      )}
    </div>
  );
}

// One subject's lessons. A top-level component (not one made inside
// LessonsTab) so a half-typed note isn't wiped when the screen redraws.
function LessonList({ title, items, note, all, weekDone, toggleWeek, notes, addNote, toggleNoteDone }) {
  const next = all ? null : nextIn(items, weekDone);
  const core = all ? items : items.filter((i) => !i.optional);
  const count = core.filter((i) => isDone(weekDone[i.id])).length;
  return (
    <div style={{ marginTop: 16 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", margin: "0 2px 6px" }}>
        <span style={{ ...S.display, fontSize: 15, color: "#E8ECF4" }}>{title}</span>
        <span style={{ ...S.mono, fontSize: 10, color: count === core.length ? "#3DDC97" : "#7A8598" }}>{count}/{core.length}</span>
      </div>
      {note && <div style={{ ...S.body, fontSize: 12, color: "#7A8598", margin: "-2px 2px 8px" }}>{note}</div>}
      {(all ? items : items.filter((i) => !i.optional)).map((i, k, arr) => (
        <div key={i.id} style={{ marginBottom: 6 }}>
          {i.group === "end" && (k === 0 || arr[k - 1].group !== "end") && <EndDivider />}
          <PlanRow i={i} value={weekDone[i.id]} isNext={next && next.id === i.id} toggleWeek={toggleWeek} showTutor />
          <LessonNotes i={i} notes={notes} addNote={addNote} toggleNoteDone={toggleNoteDone} ask={isTutor(weekDone[i.id])} />
        </div>
      ))}
    </div>
  );
}

// Under each lesson: his open notes ("📝 #3, #7"), each with ✓ gone over once
// the tutor has covered it, and "+ note" to flag a question. A lesson sent to
// the tutor with no note yet asks what was hard right away.
function LessonNotes({ i, notes, addNote, toggleNoteDone, ask }) {
  const [adding, setAdding] = useState(false);
  const [text, setText] = useState("");
  const open = notes.filter((n) => n.lessonId === i.id && !n.done);
  const showInput = adding || (ask && open.length === 0);
  const save = () => { if (!text.trim()) return; addNote(text, i.id); setText(""); setAdding(false); };
  return (
    <div style={{ margin: "3px 0 0 30px" }}>
      {open.map((n) => (
        <div key={n.id} style={S.lessonNote}>
          <span style={{ flex: 1, minWidth: 0, wordBreak: "break-word" }}>📝 {n.text} <span style={{ ...S.mono, fontSize: 9.5, color: "#7A6A99" }}>{n.stamp}</span></span>
          <button onClick={() => toggleNoteDone(n.id)} aria-label={`Gone over: ${i.lesson}`} style={S.goneBtn}>✓ gone over</button>
        </div>
      ))}
      {showInput ? (
        <div style={{ display: "flex", gap: 6, marginTop: 3 }}>
          <input value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") save(); }}
            placeholder={ask ? "What's hard? e.g. #3, #7" : "Flag a question, e.g. #5"} aria-label={`What's hard in ${i.lesson}`}
            style={{ ...S.noteInput, padding: "7px 9px", fontSize: 12.5 }} />
          <button onClick={save} disabled={!text.trim()} aria-label={`Save note for ${i.lesson}`} style={{ ...S.noteAdd(!!text.trim()), padding: "7px 10px", fontSize: 11 }}>SAVE</button>
        </div>
      ) : (
        <button onClick={() => setAdding(true)} aria-label={`Add note to ${i.lesson}`} style={S.addNoteBtn}>+ note</button>
      )}
    </div>
  );
}

// Notes the tutor already went over, folded away (tap ✓ again to bring one back).
function GoneOver({ notes, toggleNoteDone }) {
  const [show, setShow] = useState(false);
  const gone = notes.filter((n) => n.lessonId && n.done);
  if (gone.length === 0) return null;
  return (
    <div style={{ marginTop: 14 }}>
      <button onClick={() => setShow(!show)} style={{ ...S.mono, fontSize: 10, color: "#7A8598", background: "none", border: "none", cursor: "pointer", padding: "4px 2px" }}>
        {show ? "▴" : "▾"} GONE OVER WITH THE TUTOR ({gone.length})
      </button>
      {show && gone.map((n) => {
        const item = lessonById(n.lessonId);
        return (
          <div key={n.id} style={{ ...S.noteRow, opacity: 0.65 }}>
            <span style={{ flex: 1, ...S.body, fontSize: 12.5, color: "#C9D2E0" }}>{item ? `${item.lesson}: ` : ""}{n.text} <span style={{ ...S.mono, fontSize: 9.5, color: "#556075" }}>{n.stamp}</span></span>
            <button onClick={() => toggleNoteDone(n.id)} aria-label={`Not done: ${item ? item.lesson : ""}`} style={S.goneBtn}>↺</button>
          </div>
        );
      })}
    </div>
  );
}

// Notes about anything else (packet questions, class stuff). Old notes land here.
function OtherNotes({ notes, addNote, deleteNote }) {
  const [text, setText] = useState("");
  const other = notes.filter((n) => !n.lessonId);
  const add = () => { addNote(text); setText(""); };
  return (
    <div style={{ marginTop: 18 }}>
      <SectionLabel text="OTHER NOTES" />
      <div style={{ display: "flex", gap: 8 }}>
        <input value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") add(); }}
          placeholder="e.g. packet Q14 made no sense" style={S.noteInput} />
        <button onClick={add} disabled={!text.trim()} style={S.noteAdd(!!text.trim())}>ADD</button>
      </div>
      <div style={{ marginTop: 10 }}>
        {other.map((n) => (
          <div key={n.id} style={S.noteRow}>
            <span style={{ ...S.mono, fontSize: 9.5, color: "#556075", whiteSpace: "nowrap", marginTop: 2 }}>{n.stamp}</span>
            <span style={{ ...S.body, fontSize: 12.5, color: "#C9D2E0", flex: 1, lineHeight: 1.5, wordBreak: "break-word" }}>{n.text}</span>
            <button onClick={() => deleteNote(n.id)} style={{ background: "none", border: "none", color: "#3A4356", cursor: "pointer", fontSize: 13, padding: "0 2px" }} aria-label="Delete note">✕</button>
          </div>
        ))}
      </div>
    </div>
  );
}

// What he saved for the tutor, as one short line: math first, then ELA.
function TutorList({ weekDone, notes }) {
  const list = tutorItems(weekDone, notes);
  if (list.length === 0) return null;
  return (
    <div style={S.tutorBox}>
      👨‍🏫 <b>For your tutor:</b> {list.join(", ")}
    </div>
  );
}

// ---- TODAY'S LESSONS ---------------------------------------------------
// The first thing on the Today tab. A Math lane on top and an ELA lane under it.
// Each lane shows the next lesson in that subject (nextIn), and when he finishes one the
// next one shows up right there, so he can do 3 math in a row if he's on a roll.
// Lessons he handled today stay in the lane, crossed off, with undo.
//
// The goal is 2 a day with at least 1 math. ELA is every other day: if he did no
// ELA yesterday, 1 ELA is part of today's 2. Math has about twice as many lessons
// left and the tutor backs it up, so most of the time goes to math.
function TodayCard({ weekDone, toggleWeek, todayKey, notes, addNote }) {
  const handledOn = (i, k) => { const v = weekDone[i.id]; return !!v && !isKnown(v) && doneDay(v) === k; };
  const m = KAPLAN_PLAN.math, e = KAPLAN_PLAN.ela;
  const mToday = m.filter((i) => handledOn(i, todayKey));
  const eToday = e.filter((i) => handledOn(i, todayKey));
  const mNext = nextIn(m, weekDone);
  const eNext = nextIn(e, weekDone);
  const elaDue = !e.some((i) => handledOn(i, addDays(todayKey, -1))) && (eToday.length > 0 || !!eNext);
  const count = mToday.length + eToday.length;
  const needMath = mToday.length === 0 && !!mNext;
  const needEla = elaDue && eToday.length === 0;
  const nothingLeft = !mNext && !eNext;
  const met = (count >= 2 || nothingLeft) && !needMath && !needEla;

  return (
    <div style={S.heroCard}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
        <span style={{ ...S.display, fontSize: 24, color: "#E8ECF4", lineHeight: 1.15 }}>
          {nothingLeft && count === 0 ? "Everything's done 🎉" : met ? `${count} done 🔥` : count >= 2 ? "Almost there" : "Do 2 today"}
        </span>
        {!met && count < 2 && <span style={{ ...S.mono, fontSize: 12, color: "#6FA8FF" }}>{count}/2</span>}
      </div>
      <div style={{ ...S.body, fontSize: 13, color: met ? "#6FE3B4" : count >= 2 ? "#F2C14E" : "#C9D2E0", marginTop: 4 }}>
        {met ? (nothingLeft ? "Go over your notes with your tutor." : "Keep going if you can 👇")
          : count >= 2 ? (needEla ? "1 📖 ELA still due today" : "1 📐 math still due today")
          : elaDue ? "1 📐 math + 1 📖 ELA" : "📐 Math first"}
      </div>

      <Lane title="📐 MATH" isMath today={mToday} next={mNext} weekDone={weekDone} toggleWeek={toggleWeek} notes={notes} addNote={addNote}
        note={mToday.length ? `✓ ${mToday.length} today` : "start here"} />
      <WeakSpots />
      <Lane title="📖 ELA" today={eToday} next={eNext} weekDone={weekDone} toggleWeek={toggleWeek} notes={notes} addNote={addNote}
        note={eToday.length ? `✓ ${eToday.length} today` : elaDue ? "1 due today" : "if you have time"} />

      <RemainingLine weekDone={weekDone} todayKey={todayKey} />
      <TutorList weekDone={weekDone} notes={notes} />
    </div>
  );
}

// His math gaps from all four diagnostics (missed on 3–4 of them), with the
// Kaplan lesson to reteach each one. For when a redo shows he's really stuck.
const WEAK_SPOTS = [
  ["Fractions, simplify before multiplying", "11.1", 326],
  ["Making & solving equations", "12.1", 382],
  ["Rates & units", "11.5", 356],
  ["Number lines, inclusive range", "11.2", 334],
  ["Inequalities", "12.3", 396],
  ["Area, perimeter, volume", "13.2", 416],
];
function WeakSpots() {
  const [show, setShow] = useState(false);
  return (
    <div style={{ marginTop: 8 }}>
      <button onClick={() => setShow(!show)} style={{ ...S.addNoteBtn, color: "#F2C14E" }}>
        {show ? "▴" : "▾"} 🎯 Stuck on a topic? Kaplan lesson for it
      </button>
      {show && (
        <div style={{ ...S.body, fontSize: 12.5, color: "#C9D2E0", lineHeight: 1.7, margin: "4px 2px 0" }}>
          {WEAK_SPOTS.map(([t, l, p]) => (
            <div key={l}>{t} → <b>{l}</b> <span style={{ ...S.mono, fontSize: 10.5, color: "#6FA8FF" }}>p.{p}</span></div>
          ))}
          <div style={{ color: "#8A94A8", fontSize: 12 }}>Just the Perform questions. Answers p.{MATH_ANSWERS_PAGE}.</div>
        </div>
      )}
    </div>
  );
}

// ---- PLAN tab ------------------------------------------------------------
// A short, hand-written plan in the order he should do things (set by
// Depinder, written in here). Not called "Today" on purpose: it's a guide, not
// a deadline. Each day's items get new ids (date prefix) so old checks never
// carry over. Video links are YouTube searches for the exact Khan Academy
// titles, so they keep working even if a video moves.
const yt = (q) => (q.startsWith("http") ? q : "https://www.youtube.com/results?search_query=" + encodeURIComponent(q));
const PLAN = {
  title: "Test day",
  sections: [
    { label: "TEST DAY · GRAMMAR QUIZ", items: [
      { id: "1212a", text: "Right or wrong? Say your answer, then tap to check", page: "Tap twice for a hint, three times for the answer",
        hints: [
        {"t": "I studied all week, I feel ready.", "h1": "Is each half a full sentence?", "h2": "Two full sentences can't be joined by just a comma.", "ans": "Wrong. Fix: I studied all week, so I feel ready. (or use ; or a period)"},
        {"t": "My dog, a golden retriever loves to swim.", "h1": "Can you cross out the extra info?", "h2": "Extra info needs commas on BOTH sides.", "ans": "Add a comma after “retriever.”"},
        {"t": "We brought: snacks, water, and pencils.", "h1": "Is “We brought” a full sentence?", "h2": "A colon only comes after a full sentence.", "ans": "Wrong. No colon: We brought snacks, water, and pencils."},
        {"t": "The list of answers are on the desk.", "h1": "What is the real subject?", "h2": "Ignore “of answers.” The subject is “list.”", "ans": "The list of answers IS on the desk."},
        {"t": "Walking home, the rain started.", "h1": "Who was walking?", "h2": "The describing part must sit next to who's doing it.", "ans": "Walking home, I got caught in the rain."},
        {"t": "He opens the door and walked out.", "h1": "Past or present?", "h2": "Don't switch tense in one sentence.", "ans": "He opened the door and walked out."},
        {"t": "I like math, science, and reading.", "h1": "How many items?", "h2": "3 or more items get commas between them.", "ans": "Right. Nothing to fix."},
        {"t": "The students, finished the test.", "h1": "Where's the subject and verb?", "h2": "No comma between the subject and its verb.", "ans": "The students finished the test."},
      ] },
    ] },
    { label: "BEFORE YOU GO IN", items: [
      { id: "1212b", text: "Two full sentences: never join them with just a comma" },
      { id: "1212c", text: "About 3 minutes a question, then best guess and move on. Answer every one." },
    ] },
  ],
};

// Tap-to-show hints for a practice sheet. Each tap shows one more step, so he
// tries again after each hint before looking at the answer.
function HintList({ hints, stuck, toggleStuck }) {
  const [shown, setShown] = useState({});
  const step = (k) => setShown({ ...shown, [k]: Math.min((shown[k] || 0) + 1, 3) });
  const labels = ["Hint 1", "Hint 2", "Check answer"];
  return (
    <div style={{ marginTop: 10, display: "flex", flexDirection: "column", gap: 6 }}>
      <div style={{ ...S.mono, fontSize: 10, letterSpacing: 1.5, color: "#7A8598" }}>STUCK? ONE HINT AT A TIME</div>
      {hints.map((h, k) => {
        const n = shown[k] || 0;
        return (
          <div key={k} style={{ background: "#0E1219", border: "1px solid #2A3242", borderRadius: 8, padding: "8px 10px" }}>
            <div style={{ ...S.body, fontSize: 13, color: "#E8ECF4" }}><b>{k + 1}.</b> {h.t}</div>
            {n >= 1 && <div style={{ ...S.body, fontSize: 12.5, color: "#F2C14E", marginTop: 4 }}>Hint 1: {h.h1}</div>}
            {n >= 2 && <div style={{ ...S.body, fontSize: 12.5, color: "#F2C14E", marginTop: 4 }}>Hint 2: {h.h2}</div>}
            {n >= 3 && <div style={{ ...S.body, fontSize: 12.5, color: "#3DDC97", marginTop: 4 }}>Answer: {h.ans}</div>}
            <div style={{ display: "flex", gap: 14, alignItems: "center", flexWrap: "wrap" }}>
              {n < 3 && (
                <button onClick={() => step(k)} style={{ ...S.addNoteBtn, marginTop: 6, color: "#6FA8FF" }}>
                  {labels[n]}
                </button>
              )}
              <button onClick={() => toggleStuck(k + 1)} aria-label={`Stuck on ${k + 1}`}
                style={{ ...S.addNoteBtn, marginTop: 6, color: stuck.includes(k + 1) ? "#FF7A7A" : "#7A8598" }}>
                {stuck.includes(k + 1) ? "❓ Still don't get it ✓" : "❓ Still don't get it"}
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function PlanTab() {
  const [done, setDone] = useState({});
  useEffect(() => {
    (async () => {
      try { const r = await window.storage.get("guri-plan"); if (r?.value) setDone(JSON.parse(r.value)); } catch (e) {}
    })();
  }, []);
  const toggle = (id) => {
    const next = { ...done };
    if (next[id]) delete next[id]; else next[id] = dateKeyFor(new Date());
    setDone(next);
    try { window.storage.set("guri-plan", JSON.stringify(next)).catch(() => {}); } catch (e) {}
  };
  // Typed answers (like which questions he got wrong) sit next to the checks,
  // under "note:<id>", so one key holds the whole plan.
  const setNote = (id, text) => {
    const next = { ...done, ["note:" + id]: text };
    if (!text) delete next["note:" + id];
    setDone(next);
    try { window.storage.set("guri-plan", JSON.stringify(next)).catch(() => {}); } catch (e) {}
  };
  return (
    <div style={{ padding: "4px 16px 4px" }}>
      <div style={{ ...S.body, fontSize: 13, color: "#8A94A8", margin: "4px 2px 10px", lineHeight: 1.5 }}>
        In order. Stuck on one question? Circle it and skip. Missing 1 out of 8 is fine.
      </div>
      {PLAN.sections.map((sec) => (
        <div key={sec.label} style={{ marginBottom: 14 }}>
          <SectionLabel text={sec.label} />
          {sec.items.map((i) => {
            const on = !!done[i.id];
            return (
              <div key={i.id} style={{ ...S.heroTask, padding: "10px 12px", marginTop: 6, opacity: on ? 0.55 : 1 }}>
                <button onClick={() => toggle(i.id)} aria-label={`Plan ${i.text}`}
                  style={{ display: "flex", gap: 10, alignItems: "flex-start", background: "none", border: "none", padding: 0, textAlign: "left", width: "100%", cursor: "pointer" }}>
                  <span style={{ flex: "0 0 22px", height: 22, borderRadius: 6, border: `2px solid ${on ? "#3DDC97" : "#3A4458"}`, background: on ? "#3DDC97" : "transparent", color: "#0B0E14", fontSize: 14, lineHeight: "18px", textAlign: "center" }}>{on ? "✓" : ""}</span>
                  <span>
                    <span style={{ ...S.display, fontSize: 15, color: "#E8ECF4", textDecoration: on ? "line-through" : "none" }}>{i.text}</span>
                    {i.page && <span style={{ ...S.mono, display: "block", fontSize: 11, color: "#6FA8FF", marginTop: 3 }}>{i.page}</span>}
                  </span>
                </button>
                {i.files && (
                  <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 6 }}>
                    {i.files.map(([label, href]) => (
                      <a key={label} href={href} target="_blank" rel="noopener noreferrer" style={{ ...S.siteLink, padding: "8px 10px", fontSize: 12.5 }}>📄 {label}</a>
                    ))}
                  </div>
                )}
                {i.hints && (() => {
                  // Saved with the plan as "stuck:<id>" so the list survives a reload.
                  const stuck = done["stuck:" + i.id] || [];
                  const toggleStuck = (q) => {
                    const list = stuck.includes(q) ? stuck.filter((x) => x !== q) : [...stuck, q].sort((a, b) => a - b);
                    const next = { ...done, ["stuck:" + i.id]: list };
                    if (!list.length) delete next["stuck:" + i.id];
                    setDone(next);
                    try { window.storage.set("guri-plan", JSON.stringify(next)).catch(() => {}); } catch (e) {}
                  };
                  return (
                    <>
                      <HintList hints={i.hints} stuck={stuck} toggleStuck={toggleStuck} />
                      {stuck.length > 0 && (
                        <div style={{ ...S.body, fontSize: 13, color: "#FF7A7A", marginTop: 8 }}>
                          For the tutor: #{stuck.join(", #")}
                        </div>
                      )}
                    </>
                  );
                })()}
                {i.ask && (
                  <input value={done["note:" + i.id] || ""} onChange={(e) => setNote(i.id, e.target.value)} placeholder={i.ask}
                    style={{ ...S.body, marginTop: 8, width: "100%", boxSizing: "border-box", fontSize: 14, color: "#E8ECF4", background: "#0E1219", border: "1px solid #2A3242", borderRadius: 8, padding: "9px 10px" }} />
                )}
                {i.videos && (
                  <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 6 }}>
                    {i.videos.map(([label, q]) => (
                      <a key={label} href={yt(q)} target="_blank" rel="noopener noreferrer" style={{ ...S.siteLink, padding: "8px 10px", fontSize: 12.5 }}>▶ {label}</a>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

// ---- DIAGNOSTICS tab ---------------------------------------------------
// His four practice tests, to go over with Depinder or Khan whenever there's
// time. Same ✓ / Ask tutor / notes as lessons (new ids, same saved place).
const DIAGS = [
  { id: "d1",  lesson: "Diag R: wrong math", page: "Nov 7 · double time", topic: "Math 22/50 · 28 to redo", text: "" },
  { id: "d20", lesson: "Diag R: wrong ELA", page: "Nov 7 · double time", topic: "ELA 30/50 · grammar ones first", text: "" },
  { id: "d2",  lesson: "Diag H: wrong math", page: "Sept 26 (and Oct 18)", topic: "Math 23/50", text: "" },
  { id: "d21", lesson: "Diag H: wrong ELA", page: "Sept 26 (and Oct 18)", topic: "Just the grammar ones", text: "" },
  { id: "d4",  lesson: "Diag G: wrong math", page: "Aug 30", topic: "Math 10/50", text: "" },
  { id: "d6",  lesson: "Diag F: wrong math", page: "July 4", topic: "Math 16/50", text: "" },
];
function DiagTab({ weekDone, toggleWeek, notes, addNote, toggleNoteDone }) {
  return (
    <div style={{ padding: "4px 16px 4px" }}>
      <SectionLabel text="GO OVER YOUR PRACTICE TESTS" />
      <ol style={{ ...S.body, fontSize: 13, color: "#C9D2E0", margin: "0 0 8px", paddingLeft: 20, lineHeight: 1.6 }}>
        <li>Redo each wrong one on paper. Don't look at the answer.</li>
        <li>Right this time? It was careless. Read why anyway.</li>
        <li>Still wrong? Write its # → <b>👨‍🏫 Ask tutor</b>.</li>
      </ol>
      <a href="https://thetutorverse.com/books" target="_blank" rel="noopener noreferrer" style={S.siteLink}>📘 Tutorverse answer explanations: thetutorverse.com/books</a>
      <LessonList title="📋 Diagnostics" items={DIAGS} weekDone={weekDone} toggleWeek={toggleWeek} notes={notes} addNote={addNote} toggleNoteDone={toggleNoteDone} />
    </div>
  );
}

// ---- WARM-UP tab (not shown since Nov 7; Tutorverse is the main plan now) -------------------------------------------------------
// Just the Tutorverse book: three plain steps, the link to its answer
// explanations, and the list.
function WarmupTab({ weekDone, toggleWeek, notes, addNote, toggleNoteDone }) {
  return (
    <div style={{ padding: "4px 16px 4px" }}>
      <SectionLabel text="TUTORVERSE WARM-UP · 15 MIN A DAY" />
      <ol style={{ ...S.body, fontSize: 13, color: "#C9D2E0", margin: "0 0 8px", paddingLeft: 20, lineHeight: 1.6 }}>
        <li>Do the first half of the set.</li>
        <li>Check your answers in the back: grammar p.298, math p.300–302, Form B p.303.</li>
        <li>All right → <b>✓</b>. Some wrong → <b>👨‍🏫 Ask tutor</b> and write which ones.</li>
      </ol>
      <a href="https://thetutorverse.com/books" target="_blank" rel="noopener noreferrer" style={S.siteLink}>📘 Answer explanations: thetutorverse.com/books</a>
      <LessonList title="📝 Warm-ups" items={WARMUPS} weekDone={weekDone} toggleWeek={toggleWeek} notes={notes} addNote={addNote} toggleNoteDone={toggleNoteDone} />
    </div>
  );
}

// The 15-minute Tutorverse warm-up: today's finished ones crossed off, then
// the next one with ✓ / Ask tutor. Not part of "Do 2 today".
function Warmup({ weekDone, toggleWeek, todayKey }) {
  const today = WARMUPS.filter((i) => { const v = weekDone[i.id]; return v && doneDay(v) === todayKey; });
  const next = nextIn(WARMUPS, weekDone);
  if (!next && today.length === 0) return null;
  return (
    <div style={{ marginTop: 14 }}>
      <div style={{ ...S.mono, fontSize: 10.5, letterSpacing: 1.5, color: "#7A8598", margin: "0 2px" }}>📝 WARM-UP · 15 MIN · FIRST HALF OF THE SET</div>
      {today.map((i) => (
        <div key={i.id} style={S.extraRow}>
          <span style={{ ...S.display, fontSize: 14, color: isTutor(weekDone[i.id]) ? TUTOR_COLOR : "#6FE3B4", textDecorationLine: isTutor(weekDone[i.id]) ? "none" : "line-through" }}>
            {isTutor(weekDone[i.id]) ? "👨‍🏫" : "✓"} {i.lesson}
          </span>
          <button onClick={() => toggleWeek(i.id, "undo")} aria-label={`Undo ${i.lesson}`} style={S.extraUndo}>undo</button>
        </div>
      ))}
      {next && (
        <div style={{ ...S.extraRow, display: "block", borderColor: "#2A3242" }}>
          <div style={{ ...S.display, fontSize: 15, color: "#E8ECF4" }}>{next.lesson}</div>
          <div style={{ ...S.mono, fontSize: 10.5, color: "#6FA8FF", marginTop: 2 }}>{next.page}</div>
          {next.text && <div style={{ ...S.body, fontSize: 12, color: "#8A94A8", marginTop: 3 }}>{next.text}</div>}
          <div style={{ display: "flex", gap: 6, marginTop: 8 }}>
            <button onClick={() => toggleWeek(next.id)} aria-label={`Done ${next.lesson}`} style={{ ...S.heroBtn, padding: "8px 0", fontSize: 13, background: "#3DDC97", color: "#0B0E14" }}>✓ ALL RIGHT</button>
            <button onClick={() => toggleWeek(next.id, "tutor")} aria-label={`Tutor ${next.lesson}`}
              style={{ ...S.heroBtn, flex: "0 0 auto", padding: "8px 12px", fontSize: 13, background: "transparent", border: `1px solid ${TUTOR_COLOR}`, color: TUTOR_COLOR }}>👨‍🏫 Ask tutor</button>
          </div>
        </div>
      )}
    </div>
  );
}

// One subject: what he handled today (small, crossed off) and then the next one, big.
function Lane({ title, isMath, today, next, note, weekDone, toggleWeek, notes, addNote }) {
  // ‹ › on the card let him pick a different open lesson (say the tutor wants
  // 11.4 today). Kept only while the app is open; once he taps ✓ or Ask tutor
  // on it, "next" moves past it anyway.
  const [pickId, setPickId] = useState(null);
  const all = isMath ? KAPLAN_PLAN.math : KAPLAN_PLAN.ela;
  // Only the final plan. Kaplan lives at the bottom of the Lessons tab now.
  const open = all.filter((i) => !i.optional && !weekDone[i.id]);
  const shown = (pickId && open.find((i) => i.id === pickId)) || next;
  const step = (d) => {
    if (!shown || open.length < 2) return;
    const k = open.findIndex((i) => i.id === shown.id);
    const n = open[(k + d + open.length) % open.length];
    setPickId(next && n.id === next.id ? null : n.id);
  };
  const subj = isMath ? "Math" : "ELA";
  return (
    <div style={{ marginTop: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", margin: "0 2px" }}>
        <span style={{ ...S.mono, fontSize: 10.5, letterSpacing: 1.5, color: "#7A8598" }}>{title}</span>
        <span style={{ ...S.mono, fontSize: 10, color: note.startsWith("✓") ? "#6FE3B4" : note === "1 due today" ? "#F2C14E" : "#556075" }}>{note}</span>
      </div>
      {today.map((i) => {
        const tutor = isTutor(weekDone[i.id]);
        return (
          <div key={i.id} style={{ ...S.extraRow, display: "block" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ ...S.display, fontSize: 14, color: tutor ? TUTOR_COLOR : "#6FE3B4", textDecorationLine: tutor ? "none" : "line-through" }}>
                {tutor ? "👨‍🏫" : "✓"} {i.lesson}
              </span>
              <button onClick={() => toggleWeek(i.id, "undo")} aria-label={`Undo ${i.lesson}`} style={S.extraUndo}>undo</button>
            </div>
            {tutor && <HardNote i={i} notes={notes} addNote={addNote} />}
          </div>
        );
      })}
      {shown ? <HeroTask i={shown} isMath={isMath} toggleWeek={toggleWeek} subj={subj} canStep={open.length > 1}
                  onStep={step} picked={!!next && shown.id !== next.id} onReset={() => setPickId(null)} />
            : <div style={{ ...S.body, fontSize: 13, color: "#6FE3B4", margin: "6px 2px 0" }}>All {isMath ? "math" : "ELA"} done ✓</div>}
    </div>
  );
}

// His steps for each subject, in his words (from Depinder). Shown on every card.
const STEPS = {
  // Diagnostic redo: trying alone first shows careless vs. really stuck.
  tvm: ["Do the whole set.", "Check it: answers p.300–302.", "Wrong ones: read why (link in Diagnostics tab), redo. Still stuck → 👨‍🏫 Ask tutor."],
  tvr: ["Do it like the real test: read, then answer.", "Check it: answers p.299–300.", "Wrong ones: read why, redo. Still stuck → 👨‍🏫 Ask tutor."],
  tve: ["Read the rule, do the whole set.", "Check it: answers p.298.", "Wrong ones: read why, redo. Still stuck → 👨‍🏫 Ask tutor."],
  redo: ["Redo each wrong one on paper. Don't look at the answer.", "Right this time? It was careless. Slow down on those.", "Still wrong? Write its # → 👨‍🏫 Ask tutor."],
  test: ["Saturday morning, like test day. Double time.", "One sitting, with breaks like the real test.", "Answer every question. Check them with the extra time."],
  math: ["Go through the lesson.", `Get it? Do the Perform set (answers p.${MATH_ANSWERS_PAGE}).`, "Wrong ones: circle them → 👨‍🏫 Ask tutor."],
  ela: ["Read the lesson till you get it.", `Do the topic test at the end (answers p.${ELA_ANSWERS_PAGE}).`, "Wrong ones: highlight them → 👨‍🏫 Ask tutor."],
};

// The next lesson in a lane: big name, topic, page, his steps, ✓ DONE and 👨‍🏫 Ask tutor.
function HeroTask({ i, isMath, toggleWeek, subj, canStep, onStep, picked, onReset }) {
  return (
    <div style={{ ...S.heroTask, marginTop: 6, position: "relative" }}>
      {canStep && (
        <div style={{ position: "absolute", top: 8, right: 8, display: "flex", gap: 4 }}>
          <button onClick={() => onStep(-1)} aria-label={`Earlier lesson (${subj})`} style={S.stepBtn}>‹</button>
          <button onClick={() => onStep(1)} aria-label={`Later lesson (${subj})`} style={S.stepBtn}>›</button>
        </div>
      )}
      {picked && (
        <button onClick={onReset} aria-label={`Back to next lesson (${subj})`} style={{ ...S.addNoteBtn, color: "#6FA8FF", marginBottom: 4 }}>↺ back to next</button>
      )}
      {i.tag && <div style={{ ...S.mono, fontSize: 10, color: TAGS[i.tag].color }}>{TAGS[i.tag].label}</div>}
      <div style={{ ...S.display, fontSize: 22, color: "#E8ECF4", marginTop: i.tag ? 3 : 0, paddingRight: canStep ? 76 : 0 }}>{i.lesson}</div>
      <div style={{ ...S.display, fontSize: 15, color: "#C9D2E0", marginTop: 2, lineHeight: 1.3 }}>{i.topic}</div>
      {i.page && <div style={{ ...S.mono, fontSize: 11, color: "#6FA8FF", marginTop: 4 }}>{i.page}</div>}
      {i.text && <div style={{ ...S.body, fontSize: 12.5, color: "#8A94A8", marginTop: 4, lineHeight: 1.45 }}>{i.text}</div>}
      {i.learn && (
        // His hardest topics: try a few first, and learn it before grinding a whole set wrong.
        <div style={{ ...S.body, fontSize: 12.5, color: "#F2C14E", marginTop: 8, lineHeight: 1.5, padding: "8px 10px", border: "1px solid #3A3320", borderRadius: 10 }}>
          ⚠️ This is one you've been getting wrong. Try the first 3. Most wrong? Stop and learn it first: {i.learn}. Then do the set.
        </div>
      )}
      <ol style={{ ...S.body, fontSize: 12.5, color: "#B8C2D4", margin: "8px 0 0", paddingLeft: 18, lineHeight: 1.55 }}>
        {STEPS[i.steps || (isMath ? "math" : "ela")].map((t) => <li key={t}>{t}</li>)}
      </ol>
      <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
        <button onClick={() => toggleWeek(i.id)} aria-label={`Done ${i.lesson}`} style={{ ...S.heroBtn, background: "#3DDC97", color: "#0B0E14" }}>✓ ALL RIGHT</button>
        <button onClick={() => toggleWeek(i.id, "tutor")} aria-label={`Tutor ${i.lesson}`}
          style={{ ...S.heroBtn, flex: "0 0 auto", padding: "0 14px", background: "transparent", border: `1px solid ${TUTOR_COLOR}`, color: TUTOR_COLOR }}>
          👨‍🏫 Ask tutor
        </button>
      </div>
    </div>
  );
}

function SectionLabel({ text }) {
  return <div style={{ ...S.mono, fontSize: 10, letterSpacing: 2, color: "#556075", margin: "2px 0 10px" }}>{text}</div>;
}

// Under a lesson he sent to the tutor: a box to say what was hard. Once it's
// saved, the note shows instead (it's also under the lesson on the Lessons tab).
function HardNote({ i, notes, addNote }) {
  const [text, setText] = useState("");
  const saved = notes.find((n) => n.lessonId === i.id && !n.done);
  if (saved) return <div style={{ ...S.body, fontSize: 12, color: TUTOR_COLOR, marginTop: 4 }}>📝 “{saved.text}”</div>;
  const save = () => { addNote(text, i.id); setText(""); };
  return (
    <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
      <input value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") save(); }}
        placeholder="What's hard? e.g. #3, #7" aria-label={`What's hard in ${i.lesson}`} style={{ ...S.noteInput, padding: "7px 9px", fontSize: 12.5 }} />
      <button onClick={save} disabled={!text.trim()} aria-label={`Save note for ${i.lesson}`} style={{ ...S.noteAdd(!!text.trim()), padding: "7px 10px", fontSize: 11 }}>SAVE</button>
    </div>
  );
}

function BackupPanel({ completedDates, showBackup, setShowBackup, restoreInput, setRestoreInput, restoreMsg, restoreFromCode }) {
  // btoa() base64-encodes the JSON string so it's one copy-pasteable block of text.
  // Important: this is just encoding, NOT encryption - anyone could decode it in two
  // seconds with atob(). It's only here so his whole history can survive a future
  // update to a new version of the app, not to keep the data secret.
  const code = btoa(JSON.stringify({ g: "guri", d: completedDates }));
  const [copyState, setCopyState] = useState("idle");
  async function copyCode() {
    try { if (!navigator.clipboard) throw new Error("no clipboard"); await navigator.clipboard.writeText(code); setCopyState("copied"); }
    catch (e) { setCopyState("manual"); }
    setTimeout(() => setCopyState("idle"), 2500);
  }
  return (
    <div style={{ padding: "10px 16px 0" }}>
      <button onClick={() => setShowBackup(!showBackup)} style={{ ...S.mono, fontSize: 10, letterSpacing: 1, color: "#556075", background: "none", border: "none", cursor: "pointer", padding: "6px 0", width: "100%", textAlign: "center" }}>
        {showBackup ? "▴ HIDE BACKUP" : "▾ BACKUP / TRANSFER STREAK"}
      </button>
      {showBackup && (
        <div style={{ border: "1px solid #1E2530", borderRadius: 12, padding: "14px 14px", background: "#0F131B", marginTop: 4 }}>
          <div style={{ ...S.mono, fontSize: 10, letterSpacing: 1.5, color: "#7A8598" }}>YOUR TRANSFER CODE</div>
          <p style={{ ...S.body, fontSize: 11.5, color: "#8A94A8", margin: "5px 0 8px", lineHeight: 1.5 }}>If this app ever gets updated to a new version, copy this code (or screenshot it) and paste it into the new one to keep your whole calendar and streak.</p>
          <button onClick={copyCode} style={{ ...S.mono, fontSize: 12, color: "#6FA8FF", background: "#12161F", border: "1px solid #2E6FF2", borderRadius: 8, padding: "9px 12px", width: "100%", cursor: "pointer", wordBreak: "break-all", textAlign: "left", userSelect: "text" }}>
            {code}
            <span style={{ display: "block", fontSize: 9, color: copyState === "idle" ? "#556075" : "#F2C14E", marginTop: 5, letterSpacing: 1 }}>
              {copyState === "copied" ? "✓ COPIED" : copyState === "manual" ? "COPY BLOCKED — SCREENSHOT THIS INSTEAD" : "TAP TO COPY"}
            </span>
          </button>
          <div style={{ ...S.mono, fontSize: 10, letterSpacing: 1.5, color: "#7A8598", marginTop: 16 }}>RESTORE A STREAK</div>
          <div style={{ display: "flex", gap: 8, marginTop: 7 }}>
            <input value={restoreInput} onChange={(e) => setRestoreInput(e.target.value)} placeholder="paste code here"
              style={{ ...S.mono, flex: 1, fontSize: 12, color: "#E8ECF4", background: "#12161F", border: "1px solid #1E2530", borderRadius: 8, padding: "9px 10px", outline: "none", minWidth: 0 }} />
            <button onClick={restoreFromCode} disabled={!restoreInput.trim()} style={{ ...S.display, fontSize: 12, letterSpacing: 1, color: restoreInput.trim() ? "#0B0E14" : "#556075", background: restoreInput.trim() ? "#6FA8FF" : "#1E2530", border: "none", borderRadius: 8, padding: "9px 14px", cursor: restoreInput.trim() ? "pointer" : "default" }}>RESTORE</button>
          </div>
          {restoreMsg && <div style={{ ...S.mono, fontSize: 11, color: restoreMsg.startsWith("✓") ? "#F2C14E" : "#E06C6C", marginTop: 8 }}>{restoreMsg}</div>}
        </div>
      )}
    </div>
  );
}

function Header({ dayName, daysCleared, monthName }) {
  return (
    <div style={S.header}>
      <div>
        <div style={{ ...S.mono, fontSize: 10, letterSpacing: 3, color: "#556075" }}>SHSAT GRIND · {monthName}</div>
        <div style={{ ...S.display, fontSize: 26, color: "#E8ECF4", marginTop: 3 }}>GURIE<span style={{ color: "#2E6FF2" }}>.</span>{DEMO && <span style={{ ...S.mono, fontSize: 10, color: "#F2C14E", marginLeft: 6, verticalAlign: "middle" }}>DEMO</span>} <span style={{ fontSize: 15, color: "#7A8598", fontWeight: 400 }}>{dayName}</span></div>
      </div>
      <div style={S.streakBadge}>
        <div style={{ ...S.display, fontSize: 20, color: "#F2C14E", lineHeight: 1 }}>{daysCleared}</div>
        <div style={{ ...S.mono, fontSize: 8.5, letterSpacing: 1, color: "#7A8598", marginTop: 2 }}>DAYS CLEARED</div>
      </div>
    </div>
  );
}

function Footer() {
  return <p style={{ ...S.mono, fontSize: 10, color: "#3A4356", textAlign: "center", padding: "18px 20px 26px", letterSpacing: 0.5, lineHeight: 1.7 }}>lock in</p>;
}

// ---- styles --------------------------------------------------------
const FONTS = `
@import url('https://fonts.googleapis.com/css2?family=Chakra+Petch:wght@500;600;700&family=Inter:wght@400;500&family=JetBrains+Mono:wght@400;500&display=swap');
* { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
body { margin: 0; background: #0B0E14; }
@keyframes toastIn { from { opacity: 0; transform: translate(-50%, 14px); } to { opacity: 1; transform: translate(-50%, 0); } }
@media (prefers-reduced-motion: reduce) { * { animation: none !important; transition: none !important; } }
`;

const TUTOR_COLOR = "#C08CFF";

const S = {
  shell: { minHeight: "100vh", background: "#0B0E14", fontFamily: "'Inter', sans-serif", maxWidth: 480, margin: "0 auto", position: "relative" },
  display: { fontFamily: "'Chakra Petch', sans-serif", fontWeight: 700 },
  body: { fontFamily: "'Inter', sans-serif" },
  mono: { fontFamily: "'JetBrains Mono', monospace" },
  header: { display: "flex", justifyContent: "space-between", alignItems: "center", padding: "22px 18px 12px" },
  streakBadge: { border: "1px solid #1E2530", borderRadius: 10, padding: "8px 12px", textAlign: "center", background: "#0F131B" },
  tabBar: { display: "flex", gap: 6, padding: "0 16px 14px", overflowX: "auto" },
  tabBtn: { ...{ fontFamily: "'Chakra Petch', sans-serif", fontWeight: 700 }, fontSize: 11.5, letterSpacing: 0.5, border: "none", borderRadius: 20, padding: "8px 14px", cursor: "pointer", whiteSpace: "nowrap", transition: "all 0.15s" },
  xpWrap: { padding: "4px 18px 16px" },
  xpLabelRow: { display: "flex", justifyContent: "space-between", marginBottom: 6 },
  xpTrack: { height: 8, borderRadius: 4, background: "#161B26", overflow: "hidden", border: "1px solid #1E2530" },
  xpFill: { height: "100%", borderRadius: 4, transition: "width 0.45s cubic-bezier(0.22,1,0.36,1)" },
  quest: { width: "100%", padding: "13px 13px", marginBottom: 9, borderRadius: 12, border: "1px solid", transition: "all 0.2s", fontFamily: "inherit" },
  checkbox: { width: 22, height: 22, minWidth: 22, borderRadius: 7, border: "2px solid", display: "flex", alignItems: "center", justifyContent: "center", marginTop: 2, transition: "all 0.2s", padding: 0 },
  lockCard: { margin: "14px 16px 0", padding: "20px 16px", borderRadius: 14, border: "1px dashed", textAlign: "center", transition: "all 0.4s" },
  psRow: { display: "flex", justifyContent: "center", gap: 14 },
  psSym: { fontSize: 16, fontFamily: "'Chakra Petch', sans-serif", fontWeight: 600 },
  toast: { position: "fixed", bottom: 24, left: "50%", transform: "translateX(-50%)", background: "linear-gradient(90deg,#F2C14E,#FFDD87)", padding: "11px 20px", borderRadius: 30, animation: "toastIn 0.35s ease", zIndex: 50, whiteSpace: "nowrap", boxShadow: "0 6px 24px rgba(242,193,78,0.35)" },
  bigCard: { border: "1px solid", borderRadius: 14, background: "#12161F", padding: "14px 14px", marginBottom: 10, transition: "border-color 0.3s" },
  bigBtn: { width: "100%", marginTop: 12, border: "none", borderRadius: 10, padding: "13px 0", fontFamily: "'Chakra Petch', sans-serif", fontWeight: 700, fontSize: 14, letterSpacing: 1.5, cursor: "pointer" },
  checkRow: { display: "flex", gap: 12, width: "100%", padding: "12px 13px", marginBottom: 9, borderRadius: 12, border: "1px solid", cursor: "pointer", fontFamily: "inherit", alignItems: "flex-start" },
  spamBanner: { textAlign: "center", fontFamily: "'Chakra Petch', sans-serif", fontWeight: 700, fontSize: 15, letterSpacing: 0.5, color: "#0B0E14", background: "#F2C14E", borderRadius: 10, padding: "10px 0", marginBottom: 10 },
  nowLine: { fontFamily: "'Inter', sans-serif", fontSize: 12.5, marginTop: 10, marginBottom: 8 },
  catGrid: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 },
  catBtn: { border: "1px solid", borderRadius: 10, padding: "11px 0", fontFamily: "'Chakra Petch', sans-serif", fontWeight: 700, fontSize: 13, letterSpacing: 0.5, cursor: "pointer", transition: "all 0.15s" },
  weekBox: { marginTop: 12, paddingTop: 10, borderTop: "1px solid #1E2530" },
  qBtn: { flex: 1, border: "1px solid #2A3242", background: "#161B26", color: "#E8ECF4", borderRadius: 10, padding: "10px 0", fontFamily: "'Chakra Petch', sans-serif", fontWeight: 700, fontSize: 15, cursor: "pointer" },
  totalBtn: { background: "none", border: "none", padding: 0, cursor: "pointer", fontFamily: "'JetBrains Mono', monospace", fontSize: 13, color: "#7A8598" },
  totalInput: { width: 54, background: "#161B26", border: "1px solid #2A3242", borderRadius: 6, color: "#E8ECF4", fontFamily: "'JetBrains Mono', monospace", fontSize: 13, padding: "3px 6px" },
  weekRow: { display: "flex", gap: 10, width: "100%", padding: "9px 10px", marginBottom: 6, borderRadius: 10, border: "1px solid", cursor: "pointer", fontFamily: "inherit", alignItems: "flex-start" },
  howBox: { marginTop: 10, padding: "11px 12px", borderRadius: 10, border: "1px solid rgba(242,193,78,0.3)", background: "rgba(242,193,78,0.05)" },
  heroCard: { border: "1px solid #2A3242", borderRadius: 16, background: "#12161F", padding: "16px 14px", marginBottom: 12 },
  heroTask: { border: "2px solid #2E6FF2", borderRadius: 14, background: "#0F131B", padding: "12px 12px", marginTop: 12 },
  heroBtn: { flex: 1, border: "none", borderRadius: 10, padding: "12px 0", fontFamily: "'Chakra Petch', sans-serif", fontWeight: 700, fontSize: 15, letterSpacing: 1, cursor: "pointer" },
  tutorBtn: { minWidth: 52, border: "1px solid rgba(192,140,255,0.5)", background: "#161B26", color: "#C08CFF", borderRadius: 10, fontFamily: "'JetBrains Mono', monospace", fontSize: 9.5, lineHeight: 1.3, cursor: "pointer", padding: "0 6px" },
  extraRow: { display: "flex", justifyContent: "space-between", alignItems: "center", padding: "7px 10px", borderRadius: 10, border: "1px solid #1E2530", background: "#0F131B", marginTop: 5 },
  extraUndo: { fontFamily: "'JetBrains Mono', monospace", fontSize: 10, color: "#7A8598", background: "none", border: "1px solid #2A3242", borderRadius: 6, padding: "3px 8px", cursor: "pointer" },
  noteRow: { display: "flex", gap: 10, alignItems: "flex-start", background: "#0F131B", border: "1px solid #1E2530", borderRadius: 10, padding: "10px 12px", marginBottom: 7 },
  noteInput: { fontFamily: "'Inter', sans-serif", flex: 1, fontSize: 13, color: "#E8ECF4", background: "#12161F", border: "1px solid #1E2530", borderRadius: 8, padding: "10px 11px", outline: "none", minWidth: 0 },
  noteAdd: (on) => ({ fontFamily: "'Chakra Petch', sans-serif", fontWeight: 700, fontSize: 12, letterSpacing: 1, color: on ? "#0B0E14" : "#556075", background: on ? "#6FA8FF" : "#1E2530", border: "none", borderRadius: 8, padding: "10px 14px", cursor: on ? "pointer" : "default" }),
  lessonNote: { display: "flex", gap: 8, alignItems: "center", fontFamily: "'Inter', sans-serif", fontSize: 12.5, color: "#D9C2FF", background: "rgba(192,140,255,0.07)", border: "1px solid rgba(192,140,255,0.3)", borderRadius: 8, padding: "6px 8px", marginTop: 3 },
  goneBtn: { fontFamily: "'JetBrains Mono', monospace", fontSize: 9.5, color: "#6FE3B4", background: "none", border: "1px solid #2A4A3E", borderRadius: 6, padding: "3px 6px", cursor: "pointer", whiteSpace: "nowrap" },
  addNoteBtn: { fontFamily: "'JetBrains Mono', monospace", fontSize: 9.5, color: "#556075", background: "none", border: "none", cursor: "pointer", padding: "1px 0" },
  stepBtn: { width: 30, height: 30, borderRadius: 8, border: "1px solid #2A3242", background: "#161B26", color: "#C9D2E0", fontSize: 18, lineHeight: "26px", cursor: "pointer", padding: 0 },
  siteLink: { display: "block", fontFamily: "'Inter', sans-serif", fontSize: 13, color: "#6FA8FF", textDecoration: "none", border: "1px solid #2A3242", borderRadius: 10, padding: "10px 12px", background: "#12161F" },
  tutorBox: { marginTop: 10, padding: "9px 11px", borderRadius: 10, border: "1px solid rgba(192,140,255,0.35)", background: "rgba(192,140,255,0.07)", fontFamily: "'Inter', sans-serif", fontSize: 12.5, color: "#D9C2FF" },
  todoBig: { border: "1px solid #1E2530", borderRadius: 14, background: "#12161F", padding: "16px 14px", marginBottom: 12, textAlign: "center" },
  todoNote: { fontFamily: "'Inter', sans-serif", fontSize: 13, color: "#8A94A8", lineHeight: 1.6, margin: "6px 0 0" },
  timerBox: { marginTop: 11, paddingTop: 11, borderTop: "1px solid #1E2530" },
  timerBtnPrimary: { flex: 1, fontFamily: "'Chakra Petch', sans-serif", fontWeight: 700, fontSize: 12, letterSpacing: 1, color: "#0B0E14", background: "#6FA8FF", border: "none", borderRadius: 8, padding: "8px 0", cursor: "pointer" },
  timerBtnBreak: { flex: 1, fontFamily: "'Chakra Petch', sans-serif", fontWeight: 700, fontSize: 12, letterSpacing: 1, color: "#0B0E14", background: "#F2C14E", border: "none", borderRadius: 8, padding: "8px 0", cursor: "pointer" },
  timerBtnGhost: { fontFamily: "'JetBrains Mono', monospace", fontSize: 11, color: "#7A8598", background: "transparent", border: "1px solid #2A3242", borderRadius: 8, padding: "8px 12px", cursor: "pointer" },
  schedRow: { display: "flex", gap: 12, marginBottom: 12, alignItems: "flex-start" },
  schedNum: { width: 22, height: 22, minWidth: 22, borderRadius: 6, background: "#161B26", border: "1px solid #2A3242", color: "#6FA8FF", fontFamily: "'JetBrains Mono', monospace", fontSize: 11, display: "flex", alignItems: "center", justifyContent: "center", marginTop: 1 },
  navBtn: { width: 32, height: 32, borderRadius: 8, border: "1px solid #1E2530", background: "#12161F", color: "#8A94A8", fontSize: 16, cursor: "pointer" },
  calGrid: { display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 4 },
  calDow: { textAlign: "center", fontFamily: "'JetBrains Mono', monospace", fontSize: 9.5, color: "#556075", padding: "4px 0" },
  calCell: { aspectRatio: "1", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", borderRadius: 8, border: "1px solid" },
};
