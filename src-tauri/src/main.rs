#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
use serde::{Deserialize, Serialize};
use std::{collections::BTreeMap, fs, path::PathBuf};
use tauri::{async_runtime::Mutex, Manager, State};

const REPO: &str = "easytypeneocitiesorg-lgtm/scripts";

#[derive(Serialize, Deserialize, Clone, Default)]
struct Script { path: String, sha: String, source: String, updated: String, mark: String }
#[derive(Serialize, Deserialize, Default)]
struct Db { scripts: BTreeMap<String, Script>, synced: bool }
struct Store { file: PathBuf, db: Mutex<Db>, http: reqwest::Client }

impl Store {
    fn save(&self, db: &Db) -> Result<(), String> {
        let tmp = self.file.with_extension("tmp");
        fs::write(&tmp, serde_json::to_vec(db).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
        fs::rename(tmp, &self.file).map_err(|e| e.to_string())
    }
    async fn get(&self, url: reqwest::Url) -> Result<reqwest::Response, String> {
        let r = self.http.get(url).send().await.map_err(|_| "Can't reach GitHub. Check your connection.".to_string())?;
        match r.status().as_u16() {
            200 => Ok(r),
            403 | 429 => Err("GitHub's hourly request limit is reached. Try again later.".into()),
            404 => Err("The script repository is unavailable.".into()),
            s => Err(format!("GitHub returned error {s}.")),
        }
    }
}

fn url(base: &str, parts: &str) -> reqwest::Url {
    let mut u = reqwest::Url::parse(base).unwrap();
    u.path_segments_mut().unwrap().extend(parts.split('/'));
    u
}

#[tauri::command]
async fn list(s: State<'_, Store>) -> Result<Vec<Script>, String> {
    Ok(s.db.lock().await.scripts.values().cloned().collect())
}

#[tauri::command]
async fn sync(s: State<'_, Store>) -> Result<Vec<Script>, String> {
    let mut db = s.db.lock().await;
    let api = format!("https://api.github.com/repos/{REPO}");
    let mut u = url(&api, "git/trees/HEAD");
    u.set_query(Some("recursive=1"));
    let tree: serde_json::Value = s.get(u).await?.json().await.map_err(|e| e.to_string())?;
    if tree["truncated"] == true { return Err("Repository is too large to list safely.".into()); }
    let items = tree["tree"].as_array().ok_or("Unexpected reply from GitHub.")?;
    let mut seen = vec![];
    for it in items {
        let (Some(path), Some(sha)) = (it["path"].as_str(), it["sha"].as_str()) else { continue };
        if it["type"] != "blob" || !path.to_lowercase().ends_with(".lua") { continue }
        seen.push(path.to_string());
        let old = db.scripts.get(path).cloned();
        if old.as_ref().is_some_and(|o| o.sha == sha && o.mark != "removed") { continue }
        let raw = url("https://raw.githubusercontent.com", &format!("{REPO}/HEAD/{path}"));
        let source = s.get(raw).await?.text().await.map_err(|e| e.to_string())?;
        let mut c = url(&api, "commits");
        c.query_pairs_mut().append_pair("path", path).append_pair("per_page", "1");
        // The date is optional: a rate limit here must not block the script itself.
        let mut updated = String::new();
        if let Ok(r) = s.get(c).await {
            if let Ok(v) = r.json::<serde_json::Value>().await {
                updated = v[0]["commit"]["committer"]["date"].as_str().unwrap_or("").into();
            }
        }
        let mark = match &old { None if db.synced => "new", None => "", Some(o) if o.mark == "new" => "new", _ => "updated" };
        db.scripts.insert(path.into(), Script { path: path.into(), sha: sha.into(), source, updated, mark: mark.into() });
        s.save(&db)?;
    }
    for x in db.scripts.values_mut() { if !seen.contains(&x.path) { x.mark = "removed".into(); } }
    db.synced = true;
    s.save(&db)?;
    Ok(db.scripts.values().cloned().collect())
}

#[tauri::command]
async fn acknowledge(path: String, s: State<'_, Store>) -> Result<Vec<Script>, String> {
    let mut db = s.db.lock().await;
    if db.scripts.get(&path).is_some_and(|x| x.mark == "removed") { db.scripts.remove(&path); }
    else if let Some(x) = db.scripts.get_mut(&path) { x.mark.clear(); }
    s.save(&db)?;
    Ok(db.scripts.values().cloned().collect())
}

#[tauri::command]
async fn clear_cache(s: State<'_, Store>) -> Result<(), String> {
    let mut db = s.db.lock().await;
    *db = Db::default();
    s.save(&db)
}

fn main() {
    tauri::Builder::default()
        .setup(|app| {
            let dir = app.path().app_data_dir()?;
            fs::create_dir_all(&dir)?;
            let file = dir.join("library.json");
            let db = fs::read(&file).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default();
            let http = reqwest::Client::builder().user_agent("script-shelf").timeout(std::time::Duration::from_secs(20)).build()?;
            app.manage(Store { file, db: Mutex::new(db), http });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![list, sync, acknowledge, clear_cache])
        .run(tauri::generate_context!())
        .expect("failed to start");
}
