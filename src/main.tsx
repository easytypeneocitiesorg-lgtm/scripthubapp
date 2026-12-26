import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { invoke } from "@tauri-apps/api/core";
import "@fontsource-variable/instrument-sans";
import "./styles.css";

type S = { path: string; source: string; updated: string; mark: string };
const name = (s: S) => s.path.split("/").pop()!.replace(/\.lua$/i, "");
const about = (s: S) => s.source.match(/^\s*--(?!\[)\s*(.+)/)?.[1] ?? "No description in the file";
const category = (s: S) => {
  const tag = s.source.match(/^\s*--\s*game:\s*(.+)$/im)?.[1];
  if (tag) return tag.trim();
  if (s.path.includes("/")) return s.path.split("/")[0];
  if (/universal/i.test(s.path)) return "Universal";
  if (/util|tool/i.test(s.path)) return "Utilities";
  return name(s);
};
function season(d = new Date()) {
  const y = d.getFullYear(), m = d.getMonth() + 1, day = d.getDate();
  const a = y % 19, b = Math.floor(y / 100), c = y % 100;
  const h = (19 * a + b - (b >> 2) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * (c >> 2) - h - (c % 4)) % 7;
  const n = h + l - 7 * Math.floor((a + 11 * h + 22 * l) / 451) + 114;
  const easter = new Date(y, Math.floor(n / 31) - 1, (n % 31) + 1);
  const toEaster = (easter.getTime() - new Date(y, m - 1, day).getTime()) / 864e5;
  const thanks = 22 + ((11 - new Date(y, 10, 1).getDay()) % 7);
  if ((m === 12 && day >= 30) || (m === 1 && day <= 2)) return "newyear";
  if (m === 12) return "christmas";
  if (m === 2 && day >= 7 && day <= 14) return "valentine";
  if (toEaster > -1.5 && toEaster < 7.5) return "easter";
  if (m === 7 && day <= 7) return "independence";
  if (m === 10) return "halloween";
  if (m === 11 && day >= thanks - 7 && day <= thanks + 1) return "thanksgiving";
  return "default";
}
const themes = ["auto","default","christmas","halloween","thanksgiving","easter","valentine","newyear","independence"];
const defaults = { theme: "auto", minutes: 60, notify: true, size: 14 };

const RAW = "https://raw.githubusercontent.com/easytypeneocitiesorg-lgtm/scripts/refs/heads/main/";
const loader = (s: S) => `loadstring(game:HttpGet("${RAW}${s.path.split("/").map(encodeURIComponent).join("/")}"))()`;
const title = (t: string) => t === "newyear" ? "New Year’s" : t === "valentine" ? "Valentine’s" : t === "auto" ? "Automatic" : t[0].toUpperCase() + t.slice(1);
function App() {
  const [all, setAll] = useState<S[]>([]);
  const [copied, setCopied] = useState("");
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  const [sort, setSort] = useState("name");
  const [status, setStatus] = useState("Checking for updates…");
  const [open, setOpen] = useState(false);
  const [set, setSet] = useState(() => {
    try { return { ...defaults, ...JSON.parse(localStorage.getItem("settings") ?? "{}") }; } catch { return defaults; }
  });
  const change = (p: object) => setSet((s: typeof defaults) => ({ ...s, ...p }));
  const sync = () => {
    setStatus("Checking for updates…");
    invoke<S[]>("sync").then(r => { setAll(r); setStatus("Up to date at " + new Date().toLocaleTimeString()); })
      .catch(e => { setStatus(String(e) + " Showing saved scripts."); invoke<S[]>("list").then(setAll).catch(() => {}); });
  };
  useEffect(() => { invoke<S[]>("list").then(setAll).catch(e => setStatus(String(e))); sync(); }, []);
  useEffect(() => { const t = setInterval(sync, set.minutes * 60000); return () => clearInterval(t); }, [set.minutes]);
  const [today, setToday] = useState(season());
  useEffect(() => { const t = setInterval(() => setToday(season()), 600000); return () => clearInterval(t); }, []);
  useEffect(() => {
    localStorage.setItem("settings", JSON.stringify(set));
    document.documentElement.dataset.theme = set.theme === "auto" ? today : set.theme;
    document.documentElement.style.fontSize = set.size + "px";
  }, [set, today]);

  const live = all.filter(s => s.mark !== "removed");
  const changes = all.filter(s => s.mark).length;
  const cats = [...new Set(all.map(category))].sort();
  const shown = all.filter(s => (!cat || category(s) === cat) && (s.path + s.source).toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => sort === "name" ? name(a).localeCompare(name(b)) : b.updated.localeCompare(a.updated));
  const copy = (s: S) => navigator.clipboard.writeText(loader(s)).then(
    () => { setCopied(s.path); setTimeout(() => setCopied(""), 1600); }, () => setStatus("Copy failed. Select the text and press Ctrl+C."));
  const pick = (c: string) => { setCat(c); setOpen(false); };
  const select = (label: string, key: string, values: (string | number)[], show: (v: any) => string) =>
    <label className="field">{label}<select value={(set as any)[key]} onChange={e => change({ [key]: typeof values[0] === "number" ? +e.target.value : e.target.value })}>{values.map(v => <option key={v} value={v}>{show(v)}</option>)}</select></label>;

  return <div className="app">
    <aside>
      <div className="brand"><i/>Script Shelf</div>
      <nav>
        {["", ...cats].map(c => <button key={c} className={!open && cat === c ? "on" : ""} onClick={() => pick(c)}>
          <span>{c || "All scripts"}</span><small>{c ? all.filter(s => category(s) === c).length : all.length}</small></button>)}
      </nav>
      <button className={open ? "on" : ""} onClick={() => setOpen(true)}>Settings</button>
      <p role="status">{status}</p>
    </aside>
    <main>{open ? <>
      <h1>Settings</h1>
      <div className="panel">
        {select("Theme", "theme", themes, title)}
        {select("Check for updates", "minutes", [30, 60, 180, 720], m => m < 60 ? "Every 30 minutes" : m === 60 ? "Every hour" : `Every ${m / 60} hours`)}
        {select("Text size", "size", [13, 14, 16], n => n === 13 ? "Small" : n === 14 ? "Medium" : "Large")}
        <label className="field">Show change notices<input type="checkbox" checked={set.notify} onChange={e => change({ notify: e.target.checked })}/></label>
        <div className="field">Saved scripts<button className="ghost" onClick={() => invoke("clear_cache").then(() => { setAll([]); sync(); }).catch(e => setStatus(String(e)))}>Clear and download again</button></div>
      </div>
      <p className="muted">Script Shelf 1.0. This app never runs scripts.</p>
    </> : <>
      <div className="top"><h1>{cat || "All scripts"}</h1><button className="ghost" onClick={sync}>Check for updates</button></div>
      <div className="tools">
        <input aria-label="Search scripts" placeholder="Search scripts" value={q} onChange={e => setQ(e.target.value)}/>
        <select aria-label="Sort" value={sort} onChange={e => setSort(e.target.value)}><option value="name">Name</option><option value="date">Recently updated</option></select>
      </div>
      {set.notify && changes > 0 && <p className="muted">{changes} {changes === 1 ? "change" : "changes"} since you last looked.</p>}
      {shown.map(s => <section key={s.path} className="card">
        <div className="head"><h2>{name(s)}</h2>
          {s.mark && <><em>{s.mark}</em><button className="link" onClick={() => invoke<S[]>("acknowledge", { path: s.path }).then(setAll)}>Mark as seen</button></>}
          <small>{s.updated ? "Updated " + new Date(s.updated).toLocaleDateString(undefined, { dateStyle: "medium" }) : ""}</small></div>
        <p className="muted">{about(s)}</p>
        {live.includes(s) && <div className="loader"><code>{loader(s)}</code><button onClick={() => copy(s)}>{copied === s.path ? "Copied" : "Copy"}</button></div>}
      </section>)}
      {!shown.length && <p className="muted">No scripts to show. Clear the search or check for updates.</p>}
    </>}</main>
  </div>;
}
createRoot(document.getElementById("root")!).render(<App/>);
