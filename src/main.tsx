import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { invoke } from "@tauri-apps/api/core";
import Prism from "prismjs";
import "prismjs/components/prism-lua";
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

function App() {
  const [all, setAll] = useState<S[]>([]);
  const [sel, setSel] = useState("");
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
      .catch(e => { setStatus(String(e) + " Showing saved scripts."); invoke<S[]>("list").then(setAll); });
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

  const shown = all.filter(s => (!cat || category(s) === cat) && (s.path + s.source).toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => sort === "name" ? name(a).localeCompare(name(b)) : b.updated.localeCompare(a.updated));
  const cur = all.find(s => s.path === sel);
  const changes = all.filter(s => s.mark).length;

  return <>
    <header>
      <b>Script Shelf</b>
      <span role="status">{status}{set.notify && changes > 0 && ` ${changes} unread change(s).`}</span>
      <button onClick={sync}>Check now</button>
      <button onClick={() => setOpen(!open)}>{open ? "Close settings" : "Settings"}</button>
    </header>
    {open && <section className="settings">
      <label>Theme<select value={set.theme} onChange={e => change({ theme: e.target.value })}>{themes.map(t => <option key={t}>{t}</option>)}</select></label>
      <label>Check every<select value={set.minutes} onChange={e => change({ minutes: +e.target.value })}>{[30,60,180,720].map(m => <option key={m} value={m}>{m} minutes</option>)}</select></label>
      <label>Text size<select value={set.size} onChange={e => change({ size: +e.target.value })}>{[13,14,16].map(n => <option key={n}>{n}</option>)}</select></label>
      <label><input type="checkbox" checked={set.notify} onChange={e => change({ notify: e.target.checked })}/>Show change notices</label>
      <button onClick={() => invoke("clear_cache").then(() => { setAll([]); sync(); }).catch(e => setStatus(String(e)))}>Clear cache and download again</button>
      <p>Script Shelf 1.0. Scripts are shown as text and never run.</p>
    </section>}
    <main>
      <nav>
        <input placeholder="Search names and code" value={q} onChange={e => setQ(e.target.value)}/>
        <div>
          <select value={cat} onChange={e => setCat(e.target.value)}><option value="">All categories</option>{[...new Set(all.map(category))].map(c => <option key={c}>{c}</option>)}</select>
          <select value={sort} onChange={e => setSort(e.target.value)}><option value="name">By name</option><option value="date">Newest first</option></select>
        </div>
        {shown.map(s => <button key={s.path} className={s.path === sel ? "row on" : "row"} onClick={() => setSel(s.path)}>
          <strong>{name(s)}</strong>{s.mark && <em>{s.mark}</em>}
          <span>{about(s)}</span>
          <small>{category(s)}, {s.updated ? new Date(s.updated).toLocaleDateString() : "date unavailable"}</small>
        </button>)}
        {!shown.length && <p>No scripts to show. Clear the search or check for updates.</p>}
      </nav>
      <article>
        {cur ? <>
          <div className="bar"><h1>{cur.path}</h1>
            {cur.mark && <button onClick={() => invoke<S[]>("acknowledge", { path: sel }).then(setAll)}>Mark as seen</button>}
            <button onClick={() => navigator.clipboard.writeText(cur.source).then(() => setStatus("Copied."), () => setStatus("Copy failed."))}>Copy code</button></div>
          <pre><code dangerouslySetInnerHTML={{ __html: Prism.highlight(cur.source, Prism.languages.lua, "lua") }}/></pre>
        </> : <p>Choose a script to read its code. Review it before using it in Roblox Studio.</p>}
      </article>
    </main>
  </>;
}
createRoot(document.getElementById("root")!).render(<App/>);
