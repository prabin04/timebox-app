"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import type { Item, Project, Session } from "@/lib/records";

type Data = { projects: Project[]; items: Item[]; sessions: Session[] };
type Timer = { projectId: string; itemId: string; boxMs: number; startedAt: number; leftMs: number; endAt: number | null };
type View = "home" | "projects" | "overview";
type Cat = "important" | "todo" | "meetings" | "routines";
type AuthState = "loading" | "setup" | "login" | "in";
type Filter = "all" | "todo" | "doing" | "done";

const TIMER_KEY = "timebox.timer";
const BOX_KEY = "timebox.box";
const VIEW_KEY = "timebox.view";
const CAT_KEY = "timebox.cat";
const SEL_KEY = "timebox.sel";
const PRESETS = [15, 25, 45, 60];
const SYM: Record<string, string> = { todo: "○", doing: "◐", done: "✓" };
const NEXT: Record<string, Item["status"]> = { todo: "doing", doing: "done", done: "todo" };
const CAT_TITLE: Record<Cat, string> = { important: "⭐ Important", todo: "✅ To do", meetings: "📅 Meetings", routines: "🔁 Routines" };
const EMPTY: Data = { projects: [], items: [], sessions: [] };

const uid = () => crypto.randomUUID();
const p2 = (n: number) => String(n).padStart(2, "0");
const dateStr = (d: Date) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
const todayStr = () => dateStr(new Date());
const dayAgo = (n: number) => { const d = new Date(); d.setDate(d.getDate() - n); return dateStr(d); };
const sessDay = (s: Session) => dateStr(new Date(s.start));
const sumSec = (list: Session[]) => list.reduce((a, s) => a + s.seconds, 0);
const isOpen = (i: Item) => (i.repeat ? i.lastDone !== todayStr() : i.status !== "done");
const isDone = (i: Item) => (i.repeat ? i.lastDone === todayStr() : i.status === "done");
const byOrder = (a: Item, b: Item) => (a.order ?? 1e9) - (b.order ?? 1e9) || a.created - b.created;

function fmtDur(sec: number) {
  sec = Math.round(sec);
  if (sec < 60) return sec + "s";
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60);
  return h ? `${h}h ${p2(m)}m` : `${m}m`;
}
function fmtClock(ms: number) {
  const s = Math.ceil(ms / 1000);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return h ? `${h}:${p2(m)}:${p2(sec)}` : `${p2(m)}:${p2(sec)}`;
}
function beep() {
  try {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ac = new AC();
    const o = ac.createOscillator(), g = ac.createGain();
    o.connect(g); g.connect(ac.destination);
    o.frequency.value = 880;
    g.gain.setValueAtTime(0.2, ac.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + 1);
    o.start(); o.stop(ac.currentTime + 1);
  } catch { /* no audio available */ }
}

async function api<T = Record<string, unknown>>(method: string, path: string, body?: unknown) {
  const r = await fetch(path, {
    method,
    headers: body ? { "content-type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = (await r.json().catch(() => ({}))) as T & { error?: string };
  return { ok: r.ok, status: r.status, json };
}

export default function Timebox() {
  const [auth, setAuth] = useState<AuthState>("loading");
  const [data, setData] = useState<Data>(EMPTY);
  const [view, setView] = useState<View>("home");
  const [cat, setCat] = useState<Cat | null>(null);
  const [selP, setSelP] = useState<string | null>(null);
  const [selI, setSelI] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [box, setBoxState] = useState(25);
  const [timer, setTimerState] = useState<Timer | null>(null);
  const [note, setNote] = useState("");
  const [, setTick] = useState(0);
  const [toast, setToastText] = useState("");
  const [armed, setArmed] = useState<string | null>(null);
  const [syncMsg, setSyncMsg] = useState("");

  const timerRef = useRef<Timer | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const dataRef = useRef(data);
  dataRef.current = data;

  const flash = (msg: string) => {
    setToastText(msg);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastText(""), 2600);
  };

  const refresh = async () => {
    const r = await api<Data>("GET", "/api/data");
    if (r.status === 401) { setAuth("login"); return; }
    if (r.ok) {
      setData({ projects: r.json.projects, items: r.json.items, sessions: r.json.sessions });
      setSyncMsg("Saved");
    } else {
      setSyncMsg("Could not load");
    }
  };

  // Startup: check sign-in state and restore local preferences and any running timer.
  useEffect(() => {
    setBoxState(Number(localStorage.getItem(BOX_KEY)) || 25);
    const v = localStorage.getItem(VIEW_KEY) as View | null;
    if (v) setView(v);
    const c = localStorage.getItem(CAT_KEY) as Cat | null;
    if (c) setCat(c);
    const sel = JSON.parse(localStorage.getItem(SEL_KEY) || "{}") as { p?: string; i?: string };
    if (sel.p) setSelP(sel.p);
    if (sel.i) setSelI(sel.i);
    try {
      const saved = localStorage.getItem(TIMER_KEY);
      if (saved) { timerRef.current = JSON.parse(saved); setTimerState(timerRef.current); }
    } catch { /* ignore a broken saved timer */ }
    api<{ setUp: boolean; signedIn: boolean }>("GET", "/api/auth/status").then(({ json }) => {
      if (!json.setUp) setAuth("setup");
      else if (!json.signedIn) setAuth("login");
      else { setAuth("in"); refresh(); }
    });
    // Keep the clock and the timer's end check ticking.
    const id = setInterval(() => {
      const t = timerRef.current;
      if (t && t.endAt && t.endAt - Date.now() <= 0) { finishTimer(true); return; }
      setTick((x) => x + 1);
    }, 250);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep a selected project valid, defaulting to the first one.
  useEffect(() => {
    if (auth !== "in") return;
    if (!data.projects.find((p) => p.id === selP)) setSelP(data.projects[0]?.id ?? null);
  }, [data.projects, selP, auth]);

  useEffect(() => {
    localStorage.setItem(SEL_KEY, JSON.stringify({ p: selP, i: selI }));
  }, [selP, selI]);

  const changeView = (v: View) => { setView(v); localStorage.setItem(VIEW_KEY, v); };
  const changeCat = (c: Cat | null) => { setCat(c); if (c) localStorage.setItem(CAT_KEY, c); else localStorage.removeItem(CAT_KEY); };
  const setBox = (min: number) => {
    if (timerRef.current) return;
    setBoxState(min);
    localStorage.setItem(BOX_KEY, String(min));
  };

  const setTimer = (t: Timer | null) => {
    timerRef.current = t;
    if (t) localStorage.setItem(TIMER_KEY, JSON.stringify(t)); else localStorage.removeItem(TIMER_KEY);
    setTimerState(t);
  };
  const timerLeft = (t: Timer | null) => (t ? (t.endAt ? Math.max(0, t.endAt - Date.now()) : t.leftMs) : box * 60000);

  const finishTimer = (completed: boolean) => {
    const t = timerRef.current;
    if (!t) return;
    const sec = (t.boxMs - timerLeft(t)) / 1000;
    if (sec >= 5) {
      const s = { id: uid(), projectId: t.projectId, itemId: t.itemId, start: t.startedAt, seconds: Math.round(sec) };
      setData((d) => ({ ...d, sessions: [...d.sessions, s] }));
      api("POST", "/api/sessions", s).then((r) => { if (!r.ok) { flash("Could not save the session"); refresh(); } });
    }
    setTimer(null);
    setNote(completed ? `Timebox complete · ${fmtDur(sec)} logged` : "");
    if (completed) beep();
    else flash(sec >= 5 ? `Logged ${fmtDur(sec)}` : "Too short to log");
  };

  const startOrPause = () => {
    const it = dataRef.current.items.find((i) => i.id === selI);
    if (!it) { flash("Pick a task first"); return; }
    setNote("");
    const t = timerRef.current;
    if (t && t.endAt) { setTimer({ ...t, leftMs: timerLeft(t), endAt: null }); return; }
    let base: Timer | null = t;
    if (t && t.itemId !== it.id) { finishTimer(false); base = null; }
    const cur: Timer = base ?? { projectId: it.projectId, itemId: it.id, boxMs: box * 60000, startedAt: Date.now(), leftMs: box * 60000, endAt: null };
    setTimer({ ...cur, endAt: Date.now() + cur.leftMs });
    if (it.status === "todo") patchItem(it.id, { status: "doing" });
  };

  const patchItem = (id: string, patch: Partial<Item>) => {
    setData((d) => ({ ...d, items: d.items.map((i) => (i.id === id ? { ...i, ...patch } : i)) }));
    api("PATCH", `/api/items/${id}`, patch).then((r) => { if (!r.ok) { flash("Could not save"); refresh(); } });
  };

  const cycleStatus = (it: Item) => {
    if (it.repeat) {
      // Routines toggle done-for-today instead of moving through statuses
      const lastDone = it.lastDone === todayStr() ? "" : todayStr();
      if (lastDone && timerRef.current?.itemId === it.id) finishTimer(false);
      patchItem(it.id, { lastDone });
      return;
    }
    const next = NEXT[it.status];
    if (next === "done" && timerRef.current?.itemId === it.id) finishTimer(false);
    patchItem(it.id, { status: next });
  };

  const addItem = async (projectId: string, title: string, type: "task" | "meeting", extra: Partial<Item> = {}) => {
    const clean = title.trim();
    if (!clean) return;
    const it: Item = {
      id: uid(), projectId, type, title: clean.slice(0, 140), status: "todo", created: Date.now(), due: "", repeat: "",
      plannedFor: "", important: false, time: "", lastDone: "", spawned: false, order: null, ...extra,
    };
    setData((d) => ({ ...d, items: [...d.items, it] }));
    setSelI(it.id);
    const r = await api("POST", "/api/items", it);
    if (!r.ok) { flash("Could not save the item"); refresh(); }
  };

  const capture = async (title: string) => {
    const clean = title.trim();
    if (!clean) return;
    let inbox = dataRef.current.projects.find((p) => p.name === "Inbox");
    if (!inbox) {
      const id = uid();
      inbox = { id, name: "Inbox", created: Date.now() };
      setData((d) => ({ ...d, projects: [...d.projects, inbox!] }));
      await api("POST", "/api/projects", { id, name: "Inbox" });
    }
    await addItem(inbox.id, clean, "task", { plannedFor: todayStr() });
  };

  const addProject = async (name: string) => {
    const clean = name.trim();
    if (!clean) return;
    const p: Project = { id: uid(), name: clean.slice(0, 60), created: Date.now() };
    setData((d) => ({ ...d, projects: [...d.projects, p] }));
    setSelP(p.id);
    setSelI(null);
    const r = await api("POST", "/api/projects", p);
    if (!r.ok) { flash("Could not save the project"); refresh(); }
  };

  const deleteProject = async (id: string) => {
    if (timerRef.current?.projectId === id) setTimer(null);
    setData((d) => ({
      ...d,
      projects: d.projects.filter((p) => p.id !== id),
      items: d.items.filter((i) => i.projectId !== id),
      sessions: d.sessions.filter((s) => s.projectId !== id),
    }));
    if (selP === id) { setSelP(null); setSelI(null); }
    setNote("");
    await api("DELETE", `/api/projects/${id}`);
    refresh();
  };

  const deleteItem = async (id: string) => {
    if (timerRef.current?.itemId === id) setTimer(null);
    setData((d) => ({
      ...d,
      items: d.items.filter((i) => i.id !== id),
      sessions: d.sessions.filter((s) => s.itemId !== id),
    }));
    if (selI === id) setSelI(null);
    setNote("");
    await api("DELETE", `/api/items/${id}`);
  };

  const arm = (key: string, action: () => void) => {
    if (armed !== key) {
      setArmed(key);
      setTimeout(() => setArmed((a) => (a === key ? null : a)), 3000);
      return;
    }
    setArmed(null);
    action();
  };

  const submitAuth = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const password = String(new FormData(e.currentTarget).get("password") || "");
    const path = auth === "setup" ? "/api/auth/setup" : "/api/auth/login";
    const r = await api<{ error?: string }>("POST", path, { password });
    if (!r.ok) { flash(r.json.error || "Could not sign in"); return; }
    setAuth("in");
    refresh();
  };

  const signOut = async () => {
    await api("POST", "/api/auth/logout");
    setTimer(null);
    setData(EMPTY);
    setAuth("login");
  };

  // ---------- derived data ----------
  const t = todayStr();
  const projectName = (id: string) => data.projects.find((p) => p.id === id)?.name ?? "—";
  const selectedItem = data.items.find((i) => i.id === selI) ?? null;
  const open = data.items.filter(isOpen);
  const todayList = open
    .filter((i) => i.plannedFor === t || (!!i.due && i.due <= t) || i.status === "doing" || !!i.repeat)
    .sort((a, b) => (a.due || "9999").localeCompare(b.due || "9999") || a.created - b.created);

  const catList = (): Item[] => {
    if (!cat) return [];
    const test: Record<Cat, (i: Item) => boolean> = {
      important: (i) => i.important,
      todo: (i) => i.type !== "meeting" && !i.repeat,
      meetings: (i) => i.type === "meeting",
      routines: (i) => !!i.repeat,
    };
    const base = cat === "routines" ? data.items : open;
    const list = base.filter(test[cat]);
    if (cat === "meetings") return list.sort((a, b) => (a.due || "9999").localeCompare(b.due || "9999") || (a.time || "99:99").localeCompare(b.time || "99:99"));
    if (cat === "routines") return list.sort((a, b) => (a.due || "9999").localeCompare(b.due || "9999"));
    return list.sort(byOrder);
  };

  const projectItems = data.items.filter((i) => i.projectId === selP);
  const boardItems = (filter === "all" ? projectItems : projectItems.filter((i) => i.status === filter)).sort(byOrder);
  const logToday = data.sessions
    .filter((s) => s.projectId === selP && sessDay(s) === t)
    .sort((a, b) => b.start - a.start);

  const counts = {
    important: open.filter((i) => i.important).length,
    todo: open.filter((i) => i.type !== "meeting" && !i.repeat).length,
    meetings: open.filter((i) => i.type === "meeting").length,
    routines: open.filter((i) => !!i.repeat).length,
  };

  // This-week card (Home)
  const week = data.sessions.filter((s) => { const d = sessDay(s); return d >= dayAgo(6) && d <= t; });
  const overdue = open.filter((i) => !i.repeat && !!i.due && i.due < t).sort((a, b) => a.due.localeCompare(b.due));
  const upcoming = open.filter((i) => !i.repeat && !!i.due && i.due >= t && i.due <= dayAgo(-7)).sort((a, b) => a.due.localeCompare(b.due));
  const weekProj = data.projects
    .map((p) => ({ name: p.name, sec: sumSec(week.filter((s) => s.projectId === p.id)) }))
    .filter((p) => p.sec > 0)
    .sort((a, b) => b.sec - a.sec);
  const maxWeekProj = Math.max(1, ...weekProj.map((p) => p.sec));

  // Overview (last 7 and 14 days)
  const ovProj = data.projects
    .map((p) => ({ name: p.name, sec: sumSec(week.filter((s) => s.projectId === p.id)) }))
    .sort((a, b) => b.sec - a.sec);
  const maxOvProj = Math.max(1, ...ovProj.map((p) => p.sec));
  const days = Array.from({ length: 14 }, (_, k) => { const d = dayAgo(13 - k); return { d, sec: sumSec(data.sessions.filter((s) => sessDay(s) === d)) }; });
  const maxDay = Math.max(1, ...days.map((d) => d.sec));

  // ---------- timer panel pieces ----------
  const running = !!(timer && timer.endAt);
  const mine = !!(timer && selectedItem && timer.itemId === selectedItem.id);
  const clockMs = timerLeft(timer);
  const totalMs = timer ? timer.boxMs : box * 60000;
  const progress = Math.min(100, (100 * (1 - clockMs / totalMs)));
  const timerTitle = timer ? (data.items.find((i) => i.id === timer.itemId)?.title ?? "Timebox") : "";
  if (typeof document !== "undefined") {
    document.title = timer ? `${fmtClock(clockMs)} · ${timerTitle}` : "Timebox";
  }

  // ---------- render ----------
  if (auth === "loading") return <div className="center">Loading…</div>;

  if (auth !== "in") {
    return (
      <div className="center">
        <form className="card auth" onSubmit={submitAuth}>
          <h1>Timebox</h1>
          <p className="meta" style={{ margin: 0 }}>
            {auth === "setup" ? "Create the password for your Timebox (at least 8 characters)." : "Sign in to continue."}
          </p>
          <input name="password" type="password" placeholder="Password" autoFocus required />
          <button className="primary" type="submit">{auth === "setup" ? "Create password" : "Sign in"}</button>
        </form>
        {toast && <div className="toast">{toast}</div>}
      </div>
    );
  }

  const renderItem = (i: Item, opts: { showProject?: boolean; drag?: boolean } = {}) => {
    const delKey = "i:" + i.id;
    const spent = sumSec(data.sessions.filter((s) => s.itemId === i.id));
    return (
      <ItemRow
        key={i.id}
        item={i}
        projectName={opts.showProject ? projectName(i.projectId) : undefined}
        selected={i.id === selI}
        live={!!timer && timer.itemId === i.id}
        spent={spent}
        armed={armed === delKey}
        onSelect={() => { setSelI(i.id); setSelP(i.projectId); setNote(""); }}
        onStatus={() => cycleStatus(i)}
        onStar={() => patchItem(i.id, { important: !i.important })}
        onDelete={() => arm(delKey, () => deleteItem(i.id))}
      />
    );
  };

  const timerPanel = (
    <div className="card">
      <div className="forItem">{selectedItem ? selectedItem.title : (selP ? "Pick a task to timebox" : "Select a project")}</div>
      <div className="clock" style={{ color: note && !timer ? "var(--warn)" : undefined }}>{fmtClock(clockMs)}</div>
      <div className="sub">{note}</div>
      <div className="presets">
        {PRESETS.map((m) => (
          <button key={m} className={box === m ? "on" : ""} disabled={!!timer} onClick={() => setBox(m)}>{m}m</button>
        ))}
        <input
          type="number" min={1} max={480} placeholder="min" disabled={!!timer}
          value={PRESETS.includes(box) ? "" : box}
          onChange={(e) => { const v = parseInt(e.target.value, 10); if (v > 0) setBox(Math.min(480, v)); }}
        />
      </div>
      <div className="controls">
        <button className="primary" style={{ minWidth: 110 }} disabled={!selectedItem} onClick={startOrPause}>
          {running ? "Pause" : mine ? "Resume" : "Start"}
        </button>
        <button disabled={!timer} onClick={() => finishTimer(false)}>Finish &amp; log</button>
        <button className="del" disabled={!timer} onClick={() => { setTimer(null); setNote(""); flash("Discarded"); }}>Discard</button>
      </div>
      <div className="bar"><div style={{ width: `${progress.toFixed(2)}%` }} /></div>
      {selectedItem && (
        <div className="details">
          <label>Due <input type="date" value={selectedItem.due} onChange={(e) => patchItem(selectedItem.id, { due: e.target.value })} /></label>
          <label>Repeat
            <select value={selectedItem.repeat} onChange={(e) => patchItem(selectedItem.id, { repeat: e.target.value as Item["repeat"] })}>
              <option value="">None</option>
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
              <option value="monthly">Monthly</option>
            </select>
          </label>
          <label>Time <input type="time" value={selectedItem.time} onChange={(e) => patchItem(selectedItem.id, { time: e.target.value })} /></label>
          <button onClick={() => patchItem(selectedItem.id, { plannedFor: selectedItem.plannedFor === t ? "" : t })}>
            {selectedItem.plannedFor === t ? "Remove from today" : "Plan for today"}
          </button>
        </div>
      )}
    </div>
  );

  return (
    <>
      <header className="top">
        <nav className="tabs">
          <button className={view === "home" ? "on" : ""} onClick={() => changeView("home")}>Home</button>
          <button className={view === "projects" ? "on" : ""} onClick={() => changeView("projects")}>Projects</button>
          <button className={view === "overview" ? "on" : ""} onClick={() => changeView("overview")}>Overview</button>
        </nav>
        <span className="sync">
          {syncMsg} · <button style={{ border: "none", background: "none", padding: 0, color: "var(--muted)" }} onClick={signOut}>Sign out</button>
        </span>
      </header>

      {view === "home" && (
        <main className="one">
          <section className="stack">
            <div className="card">
              <h1>Home</h1>
              <div className="tiles" style={{ marginTop: 12 }}>
                {(Object.keys(CAT_TITLE) as Cat[]).map((c) => (
                  <button key={c} className={`tile${cat === c ? " on" : ""}`} onClick={() => changeCat(cat === c ? null : c)}>
                    <span className="ico">{CAT_TITLE[c].split(" ")[0]}</span>
                    <b>{counts[c]}</b>
                    <span className="lbl">{CAT_TITLE[c].split(" ").slice(1).join(" ")}</span>
                  </button>
                ))}
                <button className="tile" onClick={() => changeView("projects")}>
                  <span className="ico">📁</span><b>{data.projects.length}</b><span className="lbl">Projects</span>
                </button>
              </div>
              {cat && (
                <div style={{ marginTop: 14 }}>
                  <div className="row" style={{ marginBottom: 6 }}>
                    <h2 style={{ margin: 0, flex: 1 }}>{CAT_TITLE[cat]}</h2>
                    <button onClick={() => changeCat(null)}>Back</button>
                  </div>
                  <ul className="items">
                    {catList().length ? catList().map((i) => renderItem(i, { showProject: true })) : <li className="empty">Nothing here.</li>}
                  </ul>
                </div>
              )}
            </div>

            <div className="card">
              <h1>Today · {new Date().toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}</h1>
              <CaptureBox onSubmit={capture} />
              <ul className="items">
                {todayList.length ? todayList.map((i) => renderItem(i, { showProject: true })) : <li className="empty">Nothing planned. Capture something above, or plan items from Projects.</li>}
              </ul>
              <div className="hint">Shows items planned for today, overdue or due today, and anything in Doing.</div>
            </div>

            <div className="card">
              <h2>This week</h2>
              <div className="stats">
                <div className="stat"><b>{fmtDur(sumSec(week))}</b><span>Logged this week</span></div>
                <div className="stat"><b>{week.length}</b><span>Sessions</span></div>
                <div className="stat"><b>{open.filter((i) => i.repeat).length}</b><span>Routines left today</span></div>
                <div className="stat"><b>{overdue.length}</b><span>Overdue</span></div>
              </div>
              <h2 style={{ marginTop: 16 }}>Time per project · last 7 days</h2>
              {weekProj.length ? weekProj.map((p) => (
                <div className="ovrow" key={p.name}>
                  <span>{p.name}</span>
                  <div className="track"><div className="fill" style={{ width: `${((p.sec / maxWeekProj) * 100).toFixed(1)}%` }} /></div>
                  <span>{fmtDur(p.sec)}</span>
                </div>
              )) : <div className="empty">No time logged this week yet. Start a task timer and it shows here.</div>}
              <h2 style={{ marginTop: 16 }}>Overdue and due in the next 7 days</h2>
              <ul className="ulist">
                {[...overdue, ...upcoming].slice(0, 8).length
                  ? [...overdue, ...upcoming].slice(0, 8).map((i) => (
                      <li key={i.id} className={i.due < t ? "over" : ""}>
                        <span>{projectName(i.projectId)} · {i.title}</span>
                        <span>{i.due < t ? "overdue · " : ""}{i.due}</span>
                      </li>
                    ))
                  : <li className="empty">Nothing overdue or due in the next 7 days.</li>}
              </ul>
            </div>

            {timerPanel}
          </section>
        </main>
      )}

      {view === "projects" && (
        <main>
          <aside className="card">
            <h1>Projects</h1>
            <AddProjectBox onAdd={addProject} />
            <p className="meta" style={{ margin: "10px 0 0" }}>Logged today: <b>{fmtDur(sumSec(data.sessions.filter((s) => sessDay(s) === t)))}</b></p>
            <ul className="projects">
              {data.projects.length === 0 && <li className="empty">No projects yet. Add one above.</li>}
              {data.projects.map((p) => {
                const key = "p:" + p.id;
                return (
                  <li key={p.id} className={p.id === selP ? "sel" : ""} onClick={() => { setSelP(p.id); setSelI(null); setNote(""); }}>
                    {timer && timer.projectId === p.id && <span className="live" />}
                    <span className="name">{p.name}</span>
                    <span className="tot">{fmtDur(sumSec(data.sessions.filter((s) => s.projectId === p.id)))}</span>
                    <button
                      className={`del${armed === key ? " armed" : ""}`}
                      title="Delete project"
                      onClick={(e) => { e.stopPropagation(); arm(key, () => deleteProject(p.id)); }}
                    >
                      {armed === key ? "Confirm" : "×"}
                    </button>
                  </li>
                );
              })}
            </ul>
          </aside>

          <section className="stack">
            <div className="card">
              {selP ? (
                <>
                  <h1>{projectName(selP)}</h1>
                  <div className="meta">
                    {projectItems.length} item{projectItems.length === 1 ? "" : "s"} · {fmtDur(sumSec(data.sessions.filter((s) => s.projectId === selP)))} logged
                  </div>
                  <AddItemBox onAdd={(title, type) => addItem(selP, title, type)} />
                  <div className="filters">
                    {(["all", "todo", "doing", "done"] as Filter[]).map((f) => (
                      <button key={f} className={filter === f ? "on" : ""} onClick={() => setFilter(f)}>
                        {f === "all" ? "All" : f === "todo" ? "To do" : f === "doing" ? "Doing" : "Done"}
                      </button>
                    ))}
                  </div>
                  <ul className="items">
                    {boardItems.length
                      ? boardItems.map((i) => renderItem(i))
                      : <li className="empty">{projectItems.length ? "Nothing in this filter." : "No stories, tasks or bugs yet."}</li>}
                  </ul>
                  <div className="hint">○ to do · ◐ doing · ✓ done · ☀ planned for today · ↻ repeats</div>
                </>
              ) : (
                <div className="empty">Create a project on the left to get started.</div>
              )}
            </div>
            {timerPanel}
            <div className="card">
              <div className="stats">
                <div className="stat"><b>{fmtDur(sumSec(data.sessions.filter((s) => s.itemId === selI)))}</b><span>This task</span></div>
                <div className="stat"><b>{data.sessions.filter((s) => s.itemId === selI).length}</b><span>Sessions on task</span></div>
                <div className="stat"><b>{fmtDur(sumSec(data.sessions.filter((s) => s.projectId === selP && sessDay(s) === t)))}</b><span>Project today</span></div>
                <div className="stat"><b>{fmtDur(sumSec(data.sessions.filter((s) => s.projectId === selP)))}</b><span>Project all time</span></div>
              </div>
              <h2 style={{ marginTop: 16 }}>Today&apos;s sessions in this project</h2>
              <ul className="log">
                {logToday.length ? logToday.map((s) => (
                  <li key={s.id}>
                    <span>{new Date(s.start).toTimeString().slice(0, 5)}</span>
                    <span className="lt">{data.items.find((i) => i.id === s.itemId)?.title ?? "(no task)"}</span>
                    <span>{fmtDur(s.seconds)}</span>
                  </li>
                )) : <li className="empty">No sessions today.</li>}
              </ul>
            </div>
          </section>
        </main>
      )}

      {view === "overview" && (
        <main className="one">
          <section className="stack">
            <div className="kpis">
              <div className="kpi"><b>{data.projects.length}</b><span>Projects</span></div>
              <div className="kpi"><b>{open.length}</b><span>Open items</span></div>
              <div className="kpi"><b>{overdue.length}</b><span>Overdue</span></div>
              <div className="kpi"><b>{(sumSec(week) / 3600).toFixed(1)}</b><span>Hours last 7 days</span></div>
              <div className="kpi"><b>{week.length}</b><span>Sessions last 7 days</span></div>
            </div>
            <div className="ovgrid">
              <div className="card">
                <h2>Time per project · last 7 days</h2>
                {ovProj.length ? ovProj.map((p) => (
                  <div className="ovrow" key={p.name}>
                    <span>{p.name}</span>
                    <div className="track"><div className="fill" style={{ width: `${((p.sec / maxOvProj) * 100).toFixed(1)}%` }} /></div>
                    <span>{fmtDur(p.sec)}</span>
                  </div>
                )) : <div className="empty">No projects yet.</div>}
              </div>
              <div className="card">
                <h2>Daily time · last 14 days</h2>
                <div className="ovdays">
                  {days.map((d) => (
                    <div className="ovday" key={d.d} title={`${d.d}: ${fmtDur(d.sec)}`}>
                      <i style={{ height: `${((d.sec / maxDay) * 100).toFixed(1)}%` }} />
                    </div>
                  ))}
                </div>
                <div className="ovdays" style={{ height: "auto" }}>
                  {days.map((d) => <div className="ovlbl" key={d.d}>{d.d.slice(8)}</div>)}
                </div>
              </div>
            </div>
            <div className="card">
              <h2>Status by project</h2>
              {data.projects.length ? data.projects.map((p) => {
                const its = data.items.filter((i) => i.projectId === p.id);
                const pct = (s: string) => (its.length ? ((its.filter((i) => i.status === s).length / its.length) * 100).toFixed(1) : "0");
                return (
                  <div className="ovrow" key={p.id}>
                    <span>{p.name}</span>
                    <div className="stack2">
                      <div className="s-todo" style={{ width: `${pct("todo")}%` }} />
                      <div className="s-doing" style={{ width: `${pct("doing")}%` }} />
                      <div className="s-done" style={{ width: `${pct("done")}%` }} />
                    </div>
                    <span>{its.length}</span>
                  </div>
                );
              }) : <div className="empty">No projects yet.</div>}
            </div>
            <div className="card">
              <h2>Due in the next 7 days</h2>
              <ul className="ulist">
                {[...overdue, ...upcoming].length ? [...overdue, ...upcoming].map((i) => (
                  <li key={i.id} className={i.due < t ? "over" : ""}>
                    <span>{projectName(i.projectId)} · {i.title}</span>
                    <span>{i.due < t ? "overdue · " : ""}{i.due}</span>
                  </li>
                )) : <li className="empty">Nothing due in the next 7 days.</li>}
              </ul>
            </div>
          </section>
        </main>
      )}

      {toast && <div className="toast">{toast}</div>}
    </>
  );
}

function ItemRow(props: {
  item: Item; projectName?: string; selected: boolean; live: boolean; spent: number; armed: boolean;
  onSelect: () => void; onStatus: () => void; onStar: () => void; onDelete: () => void;
}) {
  const i = props.item;
  const t = todayStr();
  const done = isDone(i);
  const over = !!i.due && i.due < t && i.status !== "done" && !i.repeat;
  const badge = i.type === "meeting" && (i.due || i.time)
    ? [i.due === t ? "Today" : i.due, i.time].filter(Boolean).join(" · ")
    : i.due ? (over ? `Overdue ${i.due}` : i.due === t ? "Due today" : `Due ${i.due}`) : "";
  return (
    <li className={`item ${done ? "done" : i.status}${props.selected ? " sel" : ""}`} onClick={props.onSelect}>
      <button className={`star${i.important ? " on" : ""}`} title="Important" onClick={(e) => { e.stopPropagation(); props.onStar(); }}>
        {i.important ? "★" : "☆"}
      </button>
      <button className="st" title="Change status" onClick={(e) => { e.stopPropagation(); props.onStatus(); }}>
        {SYM[done ? "done" : i.status]}
      </button>
      {i.type === "meeting" && <span className="type">meeting</span>}
      <span className="ititle">{i.title}</span>
      {props.projectName && <span className="pn">{props.projectName}</span>}
      {!!i.repeat && <span className="mark" title="Repeats">↻</span>}
      {i.plannedFor === t && <span className="mark" title="Planned for today">☀</span>}
      {badge && <span className={`badge${over ? " over" : ""}`}>{badge}</span>}
      {props.live && <span className="live" title="Timer on" />}
      <span className="itime">{fmtDur(props.spent)}</span>
      <button className={`del${props.armed ? " armed" : ""}`} title="Delete" onClick={(e) => { e.stopPropagation(); props.onDelete(); }}>
        {props.armed ? "Confirm" : "×"}
      </button>
    </li>
  );
}

function CaptureBox({ onSubmit }: { onSubmit: (title: string) => void }) {
  const [value, setValue] = useState("");
  return (
    <div className="add">
      <input
        placeholder="Capture anything for today (goes to Inbox)…" maxLength={140} value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter") { onSubmit(value); setValue(""); } }}
      />
    </div>
  );
}

function AddProjectBox({ onAdd }: { onAdd: (name: string) => void }) {
  const [value, setValue] = useState("");
  const submit = () => { onAdd(value); setValue(""); };
  return (
    <div className="row" style={{ marginTop: 12 }}>
      <input placeholder="New project…" maxLength={60} value={value} onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter") submit(); }} />
      <button className="primary" onClick={submit}>Add</button>
    </div>
  );
}

function AddItemBox({ onAdd }: { onAdd: (title: string, type: "task" | "meeting") => void }) {
  const [value, setValue] = useState("");
  const [type, setType] = useState<"task" | "meeting">("task");
  const submit = () => { onAdd(value, type); setValue(""); };
  return (
    <div className="add">
      <select value={type} onChange={(e) => setType(e.target.value as "task" | "meeting")}>
        <option value="task">Task</option>
        <option value="meeting">Meeting</option>
      </select>
      <input placeholder="Add a story, task or bug…" maxLength={140} value={value} onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter") submit(); }} />
      <button className="primary" onClick={submit}>Add</button>
    </div>
  );
}
