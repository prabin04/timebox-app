"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import type { Item, Project, Session } from "@/lib/records";

type Data = { projects: Project[]; items: Item[]; sessions: Session[] };
type Timer = { projectId: string; itemId: string; boxMs: number; startedAt: number; leftMs: number; endAt: number | null };
type View = "home" | "projects" | "overview";
type Cat = "important" | "todo" | "meetings" | "routines";
type AuthState = "loading" | "setup" | "login" | "in";
type Filter = "all" | "todo" | "doing" | "done";

const NAME = "Prabin";
const TIMER_KEY = "timebox.timer";
const BOX_KEY = "timebox.box";
const VIEW_KEY = "timebox.view";
const SEL_KEY = "timebox.sel";
const PRESETS = [15, 25, 45, 60];
const DOT_COLORS = ["#a6d9b0", "#f2c26b", "#6d9ff0", "#b49cf0", "#e8846e"];
const CAT_TITLE: Record<Cat, string> = { important: "Important", todo: "To do", meetings: "Meetings", routines: "Routines" };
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
const colorFor = (id: string) => DOT_COLORS[[...id].reduce((a, c) => a + c.charCodeAt(0), 0) % DOT_COLORS.length];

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
  } catch { /* no audio */ }
}
function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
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

// Line icons (stroke-based, 24px grid)
const ICONS: Record<string, string> = {
  home: "M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z",
  folder: "M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z",
  chart: "M4 20V11M10 20V4M16 20v-6M22 20H2",
  star: "M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z",
  check: "M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0zM8 12l3 3 5-6",
  cal: "M4 5h16v15H4zM4 10h16M8 3v4M16 3v4",
  timer: "M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18zM12 7v5l3 2M10 2h4",
  gear: "M12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6zM12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1",
  help: "M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18zM9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6M12 17h.01",
  search: "M11 4a7 7 0 1 0 0 14a7 7 0 1 0 0-14zM20 20l-4-4",
  bell: "M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4",
  plus: "M12 5v14M5 12h14",
  chev: "M9 6l6 6-6 6",
  bolt: "M13 2L4 14h7l-1 8 9-12h-7z",
  bars: "M5 20V12M12 20V5M19 20v-9",
};
function Icon({ name, className }: { name: string; className?: string }) {
  return (
    <svg className={`i ${className ?? ""}`} viewBox="0 0 24 24" aria-hidden="true">
      <path d={ICONS[name]} />
    </svg>
  );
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
  const [settingsOpen, setSettingsOpen] = useState(false);

  const timerRef = useRef<Timer | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const captureRef = useRef<HTMLInputElement | null>(null);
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

  useEffect(() => {
    setBoxState(Number(localStorage.getItem(BOX_KEY)) || 25);
    const v = localStorage.getItem(VIEW_KEY) as View | null;
    if (v) setView(v);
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
    const id = setInterval(() => {
      const t = timerRef.current;
      if (t && t.endAt && t.endAt - Date.now() <= 0) { finishTimer(true); return; }
      setTick((x) => x + 1);
    }, 250);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (auth !== "in") return;
    if (!data.projects.find((p) => p.id === selP)) setSelP(data.projects[0]?.id ?? null);
  }, [data.projects, selP, auth]);

  useEffect(() => {
    localStorage.setItem(SEL_KEY, JSON.stringify({ p: selP, i: selI }));
  }, [selP, selI]);

  // The entrance animation plays once after sign-in; later view switches render instantly.
  useEffect(() => {
    if (auth !== "in") return;
    const id = setTimeout(() => { document.documentElement.dataset.entered = "1"; }, 700);
    return () => clearTimeout(id);
  }, [auth]);

  const changeView = (v: View) => { setView(v); localStorage.setItem(VIEW_KEY, v); setSettingsOpen(false); };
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
    setNote(completed ? `Focus complete · ${fmtDur(sec)} logged` : "");
    if (completed) beep();
    else flash(sec >= 5 ? `Logged ${fmtDur(sec)}` : "Too short to log");
  };

  const patchItem = (id: string, patch: Partial<Item>) => {
    setData((d) => ({ ...d, items: d.items.map((i) => (i.id === id ? { ...i, ...patch } : i)) }));
    api("PATCH", `/api/items/${id}`, patch).then((r) => { if (!r.ok) { flash("Could not save"); refresh(); } });
  };

  const renameItem = (id: string, title: string) => {
    const clean = title.trim().slice(0, 140);
    if (clean) patchItem(id, { title: clean });
  };

  // Moving a task also moves its logged time (the server does the same).
  const moveItem = (id: string, projectId: string) => {
    setData((d) => ({ ...d, sessions: d.sessions.map((s) => (s.itemId === id ? { ...s, projectId } : s)) }));
    if (timerRef.current?.itemId === id) setTimer({ ...timerRef.current, projectId });
    patchItem(id, { projectId });
    setSelP(projectId);
  };

  const renameProject = (id: string, name: string) => {
    const clean = name.trim().slice(0, 60);
    if (!clean) return;
    setData((d) => ({ ...d, projects: d.projects.map((p) => (p.id === id ? { ...p, name: clean } : p)) }));
    api("PATCH", `/api/projects/${id}`, { name: clean }).then((r) => { if (!r.ok) { flash("Could not rename"); refresh(); } });
  };

  const setSessionMinutes = (id: string, minutes: number) => {
    if (!Number.isFinite(minutes) || minutes < 1 || minutes > 1440) { flash("Enter 1 to 1440 minutes"); return; }
    const seconds = Math.round(minutes * 60);
    setData((d) => ({ ...d, sessions: d.sessions.map((s) => (s.id === id ? { ...s, seconds } : s)) }));
    api("PATCH", `/api/sessions/${id}`, { seconds }).then((r) => { if (!r.ok) { flash("Could not save"); refresh(); } });
  };

  const deleteSession = (id: string) => {
    setData((d) => ({ ...d, sessions: d.sessions.filter((s) => s.id !== id) }));
    api("DELETE", `/api/sessions/${id}`).then((r) => { if (!r.ok) { flash("Could not delete"); refresh(); } });
  };

  const startOrPause = () => {
    const d = dataRef.current;
    // Use the selected task, or the first open task in the selected project
    let it = d.items.find((i) => i.id === selI);
    if (!it && selP) it = d.items.filter((i) => i.projectId === selP && isOpen(i)).sort(byOrder)[0];
    const t = timerRef.current;
    if (!it && !t) { flash("Add a task to this project first"); return; }
    setNote("");
    if (t && t.endAt) { setTimer({ ...t, leftMs: timerLeft(t), endAt: null }); return; }
    if (it && it.id !== selI) setSelI(it.id);
    let base: Timer | null = t;
    if (t && it && t.itemId !== it.id) { finishTimer(false); base = null; }
    const target = it ?? d.items.find((i) => i.id === t?.itemId);
    if (!target) return;
    const cur: Timer = base ?? { projectId: target.projectId, itemId: target.id, boxMs: box * 60000, startedAt: Date.now(), leftMs: box * 60000, endAt: null };
    setTimer({ ...cur, endAt: Date.now() + cur.leftMs });
    if (target.status === "todo") patchItem(target.id, { status: "doing" });
  };

  const cycleStatus = (it: Item) => {
    if (it.repeat) {
      const lastDone = it.lastDone === todayStr() ? "" : todayStr();
      if (lastDone && timerRef.current?.itemId === it.id) finishTimer(false);
      patchItem(it.id, { lastDone });
      return;
    }
    if (it.status !== "done" && timerRef.current?.itemId === it.id) finishTimer(false);
    patchItem(it.id, { status: it.status === "done" ? "todo" : "done" });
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

  // Quick capture from Home: goes to Inbox, planned for today
  const capture = async (title: string) => {
    const clean = title.trim();
    if (!clean) return;
    let inbox = dataRef.current.projects.find((p) => p.name === "Inbox");
    if (!inbox) {
      const created: Project = { id: uid(), name: "Inbox", created: Date.now() };
      inbox = created;
      setData((d) => ({ ...d, projects: [...d.projects, created] }));
      await api("POST", "/api/projects", { id: created.id, name: "Inbox" });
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
    setSettingsOpen(false);
    setAuth("login");
  };

  // ---------- derived data ----------
  const t = todayStr();
  const projectName = (id: string) => data.projects.find((p) => p.id === id)?.name ?? "—";
  const projectColor = (id: string) => colorFor(id);
  const selectedItem = data.items.find((i) => i.id === selI) ?? null;
  const open = data.items.filter(isOpen);
  const todayList = open
    .filter((i) => i.plannedFor === t || (!!i.due && i.due <= t) || i.status === "doing" || !!i.repeat)
    .sort((a, b) => (a.due || "9999").localeCompare(b.due || "9999") || a.created - b.created);

  const catList = (c: Cat): Item[] => {
    const test: Record<Cat, (i: Item) => boolean> = {
      important: (i) => i.important,
      todo: (i) => i.type !== "meeting" && !i.repeat,
      meetings: (i) => i.type === "meeting",
      routines: (i) => !!i.repeat,
    };
    const base = c === "routines" ? data.items : open;
    const list = base.filter(test[c]);
    if (c === "meetings") return list.sort((a, b) => (a.due || "9999").localeCompare(b.due || "9999") || (a.time || "99:99").localeCompare(b.time || "99:99"));
    if (c === "routines") return list.sort((a, b) => (a.due || "9999").localeCompare(b.due || "9999"));
    return list.sort(byOrder);
  };

  const counts = {
    important: open.filter((i) => i.important).length,
    todo: open.filter((i) => i.type !== "meeting" && !i.repeat).length,
    meetings: open.filter((i) => i.type === "meeting").length,
    routines: open.filter((i) => !!i.repeat).length,
  };

  const week = data.sessions.filter((s) => { const d = sessDay(s); return d >= dayAgo(6) && d <= t; });
  const overdue = open.filter((i) => !i.repeat && !!i.due && i.due < t).sort((a, b) => a.due.localeCompare(b.due));
  const upcoming = open.filter((i) => !i.repeat && !!i.due && i.due >= t && i.due <= dayAgo(-7)).sort((a, b) => a.due.localeCompare(b.due));
  const realItems = data.items.filter((i) => !i.repeat);
  const doneCount = data.items.filter((i) => i.status === "done").length;
  const rate = realItems.length ? Math.round((100 * realItems.filter((i) => i.status === "done").length) / realItems.length) : 0;
  const dayBars = Array.from({ length: 7 }, (_, k) => {
    const d = dayAgo(6 - k);
    return {
      d,
      sec: sumSec(data.sessions.filter((s) => sessDay(s) === d)),
      label: new Date(d + "T12:00:00").toLocaleDateString("en-US", { weekday: "narrow" }),
    };
  });
  const maxBar = Math.max(1, ...dayBars.map((b) => b.sec));

  const projectItems = data.items.filter((i) => i.projectId === selP);
  const boardItems = (filter === "all" ? projectItems : projectItems.filter((i) => i.status === filter)).sort(byOrder);
  const logToday = data.sessions.filter((s) => s.projectId === selP && sessDay(s) === t).sort((a, b) => b.start - a.start);

  const running = !!(timer && timer.endAt);
  const paused = !!(timer && !timer.endAt);
  const clockMs = timerLeft(timer);
  const totalMs = timer ? timer.boxMs : box * 60000;
  const progress = Math.min(100, 100 * (1 - clockMs / totalMs));
  const timerItem = timer ? data.items.find((i) => i.id === timer.itemId) : null;
  const focusTarget = selectedItem ?? (selP ? open.filter((i) => i.projectId === selP).sort(byOrder)[0] ?? null : null);
  const statusLine = timer
    ? `${running ? "Focusing on" : "Paused on"} ${timerItem?.title ?? "Focus"}`
    : focusTarget ? `Ready to focus on ${focusTarget.title}` : selP ? "Add a task to this project to start" : "Select a project";
  if (typeof document !== "undefined") {
    document.title = timer ? `${fmtClock(clockMs)} · Timebox` : "Timebox";
  }

  if (auth === "loading") return <div className="center muted">Loading…</div>;

  if (auth !== "in") {
    return (
      <div className="center">
        <form className="card auth" onSubmit={submitAuth}>
          <h1>Timebox</h1>
          <p className="muted" style={{ margin: 0 }}>
            {auth === "setup" ? "Create the password for your Timebox (at least 8 characters)." : "Sign in to continue."}
          </p>
          <input name="password" type="password" placeholder="Password" autoFocus required />
          <button className="primary" type="submit">{auth === "setup" ? "Create password" : "Sign in"}</button>
        </form>
        {toast && <div className="toast">{toast}</div>}
      </div>
    );
  }

  // ---------- pieces ----------
  const renderRow = (i: Item, opts: { showProject?: boolean } = {}) => {
    const done = isDone(i);
    const dayToday = t;
    const over = !!i.due && i.due < dayToday && i.status !== "done" && !i.repeat;
    const badgeText = i.due === dayToday ? "Today" : over ? `Overdue ${i.due}` : i.due ? `Due ${i.due}` : i.time ? i.time : "";
    const badgeClass = over ? "badge over" : i.due === dayToday ? "badge" : i.due ? "badge amber" : "badge plain";
    const delKey = "i:" + i.id;
    const spent = sumSec(data.sessions.filter((s) => s.itemId === i.id));
    return (
      <li key={i.id} className={`item${done ? " done" : ""}${i.id === selI ? " sel" : ""}`}
        onClick={() => { setSelI(i.id); setSelP(i.projectId); setNote(""); }}>
        <button className={`check${done ? " on" : ""}`} title="Mark done"
          onClick={(e) => { e.stopPropagation(); cycleStatus(i); }}>
          <svg className="i" viewBox="0 0 24 24"><path d="M5 12l5 5 9-10" /></svg>
        </button>
        <div className="body">
          <span className="ititle">{i.title}</span>
          {(opts.showProject || i.type === "meeting") && (
            <span className="subline">
              {opts.showProject && <i className="dot" style={{ background: projectColor(i.projectId) }} />}
              {opts.showProject && <span>{projectName(i.projectId)}</span>}
              {i.type === "meeting" && <span className="type">meeting</span>}
            </span>
          )}
        </div>
        {!!i.repeat && <span className="mark" title="Repeats">↻</span>}
        {i.plannedFor === t && <span className="mark" title="Planned for today">☀</span>}
        {badgeText && <span className={badgeClass}>{badgeText}</span>}
        {timer && timer.itemId === i.id && <span className="live" title="Focus on" />}
        {spent > 0 && <span className="itime">{fmtDur(spent)}</span>}
        <button className={`star${i.important ? " on" : ""}`} title="Important"
          onClick={(e) => { e.stopPropagation(); patchItem(i.id, { important: !i.important }); }}>
          {i.important ? "★" : "☆"}
        </button>
        <button className={`del${armed === delKey ? " armed" : ""}`} title="Delete"
          onClick={(e) => { e.stopPropagation(); arm(delKey, () => deleteItem(i.id)); }}>
          {armed === delKey ? "Confirm" : "×"}
        </button>
      </li>
    );
  };

  const focusCard = (
    <section className="card focus">
      <div className="card-h">
        <Icon name="timer" className="" />
        <h2>Focus time</h2>
        <select value={selP ?? ""} onChange={(e) => { setSelP(e.target.value || null); setSelI(null); }}>
          {data.projects.length === 0 && <option value="">No projects</option>}
          {data.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </div>
      <div className="clock" style={{ color: note && !timer ? "var(--red)" : undefined }}>{fmtClock(clockMs)}</div>
      <div className="status">{note || statusLine}</div>
      <div className="presets">
        {PRESETS.map((m) => (
          <button key={m} className={box === m ? "on" : ""} disabled={!!timer} onClick={() => setBox(m)}>{m}m</button>
        ))}
        <input type="number" min={1} max={480} placeholder="min" disabled={!!timer}
          value={PRESETS.includes(box) ? "" : box}
          onChange={(e) => { const v = parseInt(e.target.value, 10); if (v > 0) setBox(Math.min(480, v)); }} />
      </div>
      <button className="startbtn" disabled={!focusTarget && !timer} onClick={startOrPause}>
        {running ? <>Pause</> : <>{paused ? "Resume focus" : "Start focus"}<span className="knob"><svg viewBox="0 0 24 24"><path d="M8 5.5l10 6.5-10 6.5z" /></svg></span></>}
      </button>
      {timer && (
        <div className="focus-sub">
          <button onClick={() => finishTimer(false)}>Finish &amp; log</button>
          <button onClick={() => { setTimer(null); setNote(""); flash("Discarded"); }}>Discard</button>
        </div>
      )}
      {selectedItem && (
        <div className="details">
          <label className="wide">Title
            <input key={selectedItem.id} defaultValue={selectedItem.title} maxLength={140}
              onBlur={(e) => { if (e.target.value.trim() !== selectedItem.title) renameItem(selectedItem.id, e.target.value); }}
              onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); if (e.key === "Escape") { e.currentTarget.value = selectedItem.title; e.currentTarget.blur(); } }} />
          </label>
          <label>Project
            <select value={selectedItem.projectId} onChange={(e) => moveItem(selectedItem.id, e.target.value)}>
              {data.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
          <label>Due <input type="date" value={selectedItem.due} onChange={(e) => patchItem(selectedItem.id, { due: e.target.value })} /></label>
          <label>Repeat
            <select value={selectedItem.repeat} onChange={(e) => patchItem(selectedItem.id, { repeat: e.target.value as Item["repeat"] })}>
              <option value="">None</option><option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option>
            </select>
          </label>
          <label>Time <input type="time" value={selectedItem.time} onChange={(e) => patchItem(selectedItem.id, { time: e.target.value })} /></label>
          <button onClick={() => patchItem(selectedItem.id, { plannedFor: selectedItem.plannedFor === t ? "" : t })}>
            {selectedItem.plannedFor === t ? "Remove from today" : "Plan for today"}
          </button>
        </div>
      )}
      <div className="bar"><div style={{ transform: `scaleX(${(progress / 100).toFixed(4)})` }} /></div>
    </section>
  );

  const sidebar = (
    <aside className="side">
      <div className="brand">
        <span className="logo"><Icon name="bolt" /></span>
        Timebox
      </div>
      <nav className="nav">
        <button className={view === "home" ? "on" : ""} onClick={() => changeView("home")}><Icon name="home" />Home</button>
        <button className={view === "projects" ? "on" : ""} onClick={() => changeView("projects")}><Icon name="folder" />Projects</button>
        <button className={view === "overview" ? "on" : ""} onClick={() => changeView("overview")}><Icon name="chart" />Overview</button>
      </nav>
      <div className="nav">
        <div className="sep" />
        <button onClick={() => setSettingsOpen((o) => !o)}><Icon name="gear" />Settings</button>
        <button onClick={() => flash("Help isn't set up yet")}><Icon name="help" />Help</button>
      </div>
      <div className="spacer" />
      {settingsOpen && (
        <div className="settings-pop">
          <p className="meta">Signed in as {NAME}</p>
          <button onClick={signOut}>Sign out</button>
        </div>
      )}
      <div className="side-card">
        <span style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 6 }}>
          <Icon name="bolt" />
        </span>
        <b>Stay focused</b>
        <span>{week.length ? `${week.length} focus session${week.length === 1 ? "" : "s"} this week` : "Start a focus session to see progress"}</span>
      </div>
    </aside>
  );

  const bottomNav = (
    <nav className="bottomnav">
      <button className={view === "home" ? "on" : ""} onClick={() => changeView("home")}><Icon name="home" />Home</button>
      <button className={view === "projects" ? "on" : ""} onClick={() => changeView("projects")}><Icon name="folder" />Projects</button>
      <button className={view === "overview" ? "on" : ""} onClick={() => changeView("overview")}><Icon name="chart" />Overview</button>
    </nav>
  );

  let body: ReactNode;

  if (view === "home") {
    body = (
      <>
        <header className="head">
          <div className="greet">
            <span className="eyebrow">{new Date().toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" })}</span>
            <h1>{greeting()}, {NAME}</h1>
            <p>Your productivity space</p>
          </div>
          <button className="primary newbtn" onClick={() => captureRef.current?.focus()}>
            New task<span className="knob"><Icon name="plus" /></span>
          </button>
        </header>

        <section className="kpis">
          {(Object.keys(CAT_TITLE) as Cat[]).map((c) => {
            const iconName = c === "important" ? "star" : c === "todo" ? "check" : c === "meetings" ? "cal" : "folder";
            return (
              <button key={c} className={`tile${cat === c ? " on" : ""}`} onClick={() => setCat(cat === c ? null : c)}>
                <span className="ic"><Icon name={iconName} /></span>
                <span>
                  <span className="num" style={{ display: "block" }}>{String(counts[c]).padStart(2, "0")}</span>
                  <span className="lbl">{CAT_TITLE[c]}</span>
                </span>
                <span className="chev"><Icon name="chev" /></span>
              </button>
            );
          })}
        </section>

        {cat && (
          <section className="card reveal">
            <div className="card-h">
              <h2>{CAT_TITLE[cat]}</h2>
              <button onClick={() => setCat(null)}>Back</button>
            </div>
            <ul className="items">
              {catList(cat).length ? catList(cat).map((i) => renderRow(i, { showProject: true })) : <li className="empty">Nothing here.</li>}
            </ul>
          </section>
        )}

        <div className="cols">
          <section className="card">
            <div className="card-h">
              <h2>Today&apos;s tasks</h2>
              <button className="link" onClick={() => changeView("projects")}>View all <Icon name="chev" /></button>
            </div>
            <div className="capture">
              <Icon name="plus" />
              <input
                ref={captureRef}
                placeholder="Add a task or capture an idea…"
                maxLength={140}
                onKeyDown={(e) => {
                  if (e.key === "Enter") { const v = e.currentTarget.value; e.currentTarget.value = ""; capture(v); }
                }}
              />
            </div>
            <ul className="items">
              {todayList.length ? todayList.map((i) => renderRow(i, { showProject: true })) : <li className="empty">Nothing planned. Capture something above, or plan items from Projects.</li>}
            </ul>
            <button className="add-another" onClick={() => captureRef.current?.focus()}>
              <Icon name="plus" />Add another task
            </button>
          </section>

          {focusCard}
        </div>

        <section className="card">
          <div className="card-h">
            <Icon name="bars" />
            <h2>Your week</h2>
            <span className="muted" style={{ fontSize: 14 }}>Last 7 days</span>
          </div>
          <div className="week">
            <div className="week-stats">
              <div className="wstat">
                <div className="row1"><Icon name="timer" /></div>
                <b>{(sumSec(week) / 3600).toFixed(1)}h</b>
                <span>Focus time</span>
              </div>
              <div className="wstat">
                <div className="row1"><Icon name="check" /></div>
                <b>{doneCount}</b>
                <span>Completed</span>
              </div>
              <div className="wstat">
                <div className="row1"><Icon name="chart" /></div>
                <b>{rate}%</b>
                <span>Completion rate</span>
              </div>
            </div>
            <div>
              <div className="bars">
                {dayBars.map((b) => (
                  <div key={b.d} className={`col${b.d === t ? " today" : ""}`} title={`${b.d}: ${fmtDur(b.sec)}`}>
                    <i style={{ height: `${Math.max(4, (b.sec / maxBar) * 100).toFixed(1)}%` }} />
                  </div>
                ))}
              </div>
              <div className="bars-l">
                {dayBars.map((b) => <span key={b.d} className={b.d === t ? "today" : ""}>{b.label}</span>)}
              </div>
            </div>
          </div>
        </section>
      </>
    );
  } else if (view === "projects") {
    body = (
      <>
        <header className="page-title">
          <h1>Projects</h1>
          <p>{data.projects.length} project{data.projects.length === 1 ? "" : "s"} · {fmtDur(sumSec(data.sessions))} logged in total</p>
        </header>
        <div className="two">
          <section className="card">
            <div className="card-h"><h2>All projects</h2></div>
            <AddProjectBox onAdd={addProject} />
            <ul className="projects">
              {data.projects.length === 0 && <li className="empty">No projects yet. Add one above.</li>}
              {data.projects.map((p) => {
                const key = "p:" + p.id;
                return (
                  <li key={p.id} className={p.id === selP ? "sel" : ""} onClick={() => { setSelP(p.id); setSelI(null); setNote(""); }}>
                    <i className="dot" style={{ background: projectColor(p.id) }} />
                    <span className="name">{p.name}</span>
                    <span className="tot">{fmtDur(sumSec(data.sessions.filter((s) => s.projectId === p.id)))}</span>
                    <button className={`del${armed === key ? " armed" : ""}`} title="Delete project"
                      onClick={(e) => { e.stopPropagation(); arm(key, () => deleteProject(p.id)); }}>
                      {armed === key ? "Confirm" : "×"}
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>

          <section className="stack" style={{ display: "grid", gap: 22 }}>
            <section className="card">
              {selP ? (
                <>
                  <div className="card-h"><h2><EditableText key={selP} value={projectName(selP)} maxLength={60} label="Rename project" onSave={(v) => renameProject(selP, v)} /></h2><span className="muted" style={{ fontSize: 14 }}>{projectItems.length} item{projectItems.length === 1 ? "" : "s"} · {fmtDur(sumSec(data.sessions.filter((s) => s.projectId === selP)))} logged</span></div>
                  <AddItemBox onAdd={(title, type) => addItem(selP, title, type)} />
                  <div className="filters">
                    {(["all", "todo", "doing", "done"] as Filter[]).map((f) => (
                      <button key={f} className={filter === f ? "on" : ""} onClick={() => setFilter(f)}>
                        {f === "all" ? "All" : f === "todo" ? "To do" : f === "doing" ? "Doing" : "Done"}
                      </button>
                    ))}
                  </div>
                  <ul className="items">
                    {boardItems.length ? boardItems.map((i) => renderRow(i)) : <li className="empty">{projectItems.length ? "Nothing in this filter." : "No stories, tasks or bugs yet."}</li>}
                  </ul>
                </>
              ) : (
                <div className="empty">Create a project on the left to get started.</div>
              )}
            </section>
            {focusCard}
            <section className="card">
              <div className="stats">
                <div className="stat"><b>{fmtDur(sumSec(data.sessions.filter((s) => s.itemId === selI)))}</b><span>This task</span></div>
                <div className="stat"><b>{data.sessions.filter((s) => s.itemId === selI).length}</b><span>Sessions on task</span></div>
                <div className="stat"><b>{fmtDur(sumSec(data.sessions.filter((s) => s.projectId === selP && sessDay(s) === t)))}</b><span>Project today</span></div>
                <div className="stat"><b>{fmtDur(sumSec(data.sessions.filter((s) => s.projectId === selP)))}</b><span>Project all time</span></div>
              </div>
              <h2 className="muted" style={{ fontSize: 12, textTransform: "uppercase", letterSpacing: ".06em", margin: "18px 0 8px" }}>Today&apos;s sessions in this project</h2>
              <ul className="log">
                {logToday.length ? logToday.map((s) => {
                  const key = "s:" + s.id;
                  return (
                    <li key={s.id}>
                      <span>{new Date(s.start).toTimeString().slice(0, 5)}</span>
                      <span className="lt">{data.items.find((i) => i.id === s.itemId)?.title ?? "(no task)"}</span>
                      <EditableText value={String(Math.max(1, Math.round(s.seconds / 60)))} display={fmtDur(s.seconds)} inputMode="numeric"
                        label="Edit minutes" onSave={(v) => setSessionMinutes(s.id, Number(v))} />
                      <button className={`del${armed === key ? " armed" : ""}`} title="Delete session"
                        onClick={() => arm(key, () => deleteSession(s.id))}>
                        {armed === key ? "Confirm" : "×"}
                      </button>
                    </li>
                  );
                }) : <li className="empty">No sessions today.</li>}
              </ul>
            </section>
          </section>
        </div>
      </>
    );
  } else {
    body = (
      <>
        <header className="page-title">
          <h1>Overview</h1>
          <p>Your projects, time and deadlines at a glance</p>
        </header>
        <div className="kpis-sm">
          <div className="kpi"><b>{data.projects.length}</b><span>Projects</span></div>
          <div className="kpi"><b>{open.length}</b><span>Open items</span></div>
          <div className="kpi"><b>{overdue.length}</b><span>Overdue</span></div>
          <div className="kpi"><b>{(sumSec(week) / 3600).toFixed(1)}</b><span>Hours last 7 days</span></div>
          <div className="kpi"><b>{week.length}</b><span>Sessions last 7 days</span></div>
        </div>
        <div className="ovgrid">
          <section className="card">
            <div className="card-h"><h2>Time per project · last 7 days</h2></div>
            {data.projects.length ? data.projects.map((p) => {
              const sec = sumSec(week.filter((s) => s.projectId === p.id));
              const max = Math.max(1, ...data.projects.map((q) => sumSec(week.filter((s) => s.projectId === q.id))));
              return (
                <div className="ovrow" key={p.id}>
                  <span>{p.name}</span>
                  <div className="track"><div className="fill" style={{ width: `${((sec / max) * 100).toFixed(1)}%` }} /></div>
                  <span>{fmtDur(sec)}</span>
                </div>
              );
            }) : <div className="empty">No projects yet.</div>}
          </section>
          <section className="card">
            <div className="card-h"><h2>Daily time · last 14 days</h2></div>
            {(() => {
              const days = Array.from({ length: 14 }, (_, k) => { const d = dayAgo(13 - k); return { d, sec: sumSec(data.sessions.filter((s) => sessDay(s) === d)) }; });
              const max = Math.max(1, ...days.map((x) => x.sec));
              return (
                <>
                  <div className="ovdays">
                    {days.map((x) => (
                      <div className="ovday" key={x.d} title={`${x.d}: ${fmtDur(x.sec)}`}>
                        <i style={{ height: `${Math.max(4, (x.sec / max) * 100).toFixed(1)}%` }} />
                      </div>
                    ))}
                  </div>
                  <div className="ovdays" style={{ height: "auto" }}>
                    {days.map((x) => <div className="ovlbl" key={x.d}>{x.d.slice(8)}</div>)}
                  </div>
                </>
              );
            })()}
          </section>
        </div>
        <section className="card">
          <div className="card-h"><h2>Status by project</h2></div>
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
        </section>
        <section className="card">
          <div className="card-h"><h2>Overdue and due in the next 7 days</h2></div>
          <ul className="ulist">
            {[...overdue, ...upcoming].length ? [...overdue, ...upcoming].map((i) => (
              <li key={i.id} className={i.due < t ? "over" : ""}>
                <span>{projectName(i.projectId)} · {i.title}</span>
                <span>{i.due < t ? "overdue · " : ""}{i.due}</span>
              </li>
            )) : <li className="empty">Nothing due in the next 7 days.</li>}
          </ul>
        </section>
      </>
    );
  }

  return (
    <div className="shell">
      {sidebar}
      <div className="content">
        <div className="topbar">
          <button className="iconbtn" title="Search" onClick={() => flash("Search isn't set up yet")}><Icon name="search" /></button>
          <button className="iconbtn" title="Notifications" onClick={() => flash("No notifications")}>
            <Icon name="bell" /><span className="dot" />
          </button>
          <div className="avatar" title={NAME}>{NAME[0]}</div>
        </div>
        {body}
        <div className="hint" style={{ textAlign: "center" }}>{syncMsg}</div>
      </div>
      {bottomNav}
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}

function AddProjectBox({ onAdd }: { onAdd: (name: string) => void }) {
  const [value, setValue] = useState("");
  const submit = () => { onAdd(value); setValue(""); };
  return (
    <div className="add">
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

// Tap the text to edit it; Enter or tapping away saves, Escape cancels.
function EditableText({ value, display, onSave, maxLength, inputMode, label }: {
  value: string; display?: string; onSave: (v: string) => void; maxLength?: number;
  inputMode?: "numeric" | "text"; label: string;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  if (!editing) {
    return (
      <button type="button" className="editable" title={label} aria-label={`${label}: ${display ?? value}`}
        onClick={(e) => { e.stopPropagation(); setDraft(value); setEditing(true); }}>
        {display ?? value}
      </button>
    );
  }
  const save = () => { setEditing(false); if (draft.trim() && draft.trim() !== value) onSave(draft); };
  return (
    <input className="editable-input" autoFocus value={draft} maxLength={maxLength} inputMode={inputMode} aria-label={label}
      onClick={(e) => e.stopPropagation()}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={save}
      onKeyDown={(e) => { if (e.key === "Enter") save(); if (e.key === "Escape") setEditing(false); }} />
  );
}
