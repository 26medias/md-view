use base64::{Engine, engine::general_purpose::STANDARD};
use path_clean::PathClean;
use serde_json::Value;
use std::{
    env, fs,
    io::{self, Read},
    path::{Path, PathBuf},
    sync::Mutex,
};
use tauri::{AppHandle, Emitter, Manager, State};

type Pending = Mutex<Vec<String>>;

fn extension(path: &Path) -> String {
    path.extension()
        .and_then(|s| s.to_str())
        .unwrap_or_default()
        .to_ascii_lowercase()
}

fn is_document(path: &Path) -> bool {
    matches!(
        extension(path).as_str(),
        "md" | "markdown" | "mdown" | "mkd" | "mdx"
    )
}

fn documents(args: impl IntoIterator<Item = String>, cwd: &Path) -> Vec<String> {
    args.into_iter()
        .map(|arg| cwd.join(arg))
        .filter(|path| is_document(path))
        .filter_map(|path| path.clean().into_os_string().into_string().ok())
        .collect()
}

// The second launch can arrive before the webview has registered its listener.
#[tauri::command]
fn take_files(pending: State<'_, Pending>) -> Vec<String> {
    std::mem::take(&mut *pending.lock().unwrap_or_else(|e| e.into_inner()))
}

#[tauri::command]
fn resolve_files(paths: Vec<String>, relative_to: Option<String>) -> Result<Vec<String>, String> {
    let cwd = match relative_to {
        Some(path) => PathBuf::from(path)
            .parent()
            .ok_or("Invalid document path")?
            .to_path_buf(),
        None => env::current_dir().map_err(|e| e.to_string())?,
    };
    Ok(documents(paths, &cwd))
}

fn read_file(path: &Path, limit: u64) -> Result<Vec<u8>, String> {
    let meta = fs::metadata(path).map_err(|e| e.to_string())?;
    if !meta.is_file() {
        return Err("Expected a regular file".into());
    }
    let mut bytes = Vec::new();
    fs::File::open(path)
        .and_then(|file| file.take(limit + 1).read_to_end(&mut bytes))
        .map_err(|e| e.to_string())?;
    if bytes.len() as u64 > limit {
        return Err(format!("File exceeds {} MiB", limit / 1024 / 1024));
    }
    Ok(bytes)
}

#[tauri::command]
async fn read_document(path: PathBuf) -> Result<String, String> {
    if !is_document(&path) {
        return Err("Expected a Markdown file".into());
    }
    String::from_utf8(read_file(&path, 32 * 1024 * 1024)?).map_err(|_| "Expected UTF-8 text".into())
}

#[tauri::command]
async fn read_image(document: PathBuf, source: String) -> Result<String, String> {
    let path = document
        .parent()
        .ok_or("Missing parent folder")?
        .join(source);
    let kind = match extension(&path).as_str() {
        "png" => "png",
        "webp" => "webp",
        "jpg" | "jpeg" => "jpeg",
        "gif" => "gif",
        "svg" => "svg+xml",
        "avif" => "avif",
        _ => return Err("Unsupported image format".into()),
    };
    let bytes = read_file(&path, 32 * 1024 * 1024)?;
    Ok(format!(
        "data:image/{kind};base64,{}",
        STANDARD.encode(bytes)
    ))
}

#[tauri::command]
async fn open_directory(path: PathBuf) -> Result<(), String> {
    if !path.is_absolute() || !is_document(&path) {
        return Err("Expected an absolute Markdown path".into());
    }
    let directory = path
        .parent()
        .filter(|p| p.is_dir())
        .ok_or("Folder not found")?;
    tauri_plugin_opener::open_path(directory, None::<&str>).map_err(|e| e.to_string())
}

fn session_path(app: &AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_config_dir()
        .map(|p| p.join("workspace.json"))
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn load_session(app: AppHandle) -> Result<Value, String> {
    let path = session_path(&app)?;
    match fs::read(&path) {
        Ok(bytes) => match serde_json::from_slice(&bytes) {
            Ok(session) => Ok(session),
            Err(_) => {
                fs::rename(&path, path.with_extension("invalid.json"))
                    .map_err(|e| e.to_string())?;
                Ok(Value::Null)
            }
        },
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(Value::Null),
        Err(e) => Err(e.to_string()),
    }
}

fn save(path: &Path, session: &Value) -> io::Result<()> {
    use std::io::Write;
    use std::os::unix::fs::OpenOptionsExt;
    let tmp = path.with_extension("tmp");
    fs::create_dir_all(path.parent().ok_or(io::ErrorKind::InvalidInput)?)?;
    let mut file = fs::OpenOptions::new()
        .mode(0o600)
        .create(true)
        .write(true)
        .truncate(true)
        .open(&tmp)?;
    file.write_all(&serde_json::to_vec_pretty(session)?)?;
    file.sync_all()?;
    fs::rename(tmp, path)
}

#[tauri::command]
async fn save_session(app: AppHandle, session: Value) -> Result<(), String> {
    save(&session_path(&app)?, &session).map_err(|e| e.to_string())
}

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let context = tauri::generate_context!();
    // GTK 3 uses the program name for the Wayland xdg_toplevel app ID.
    glib::set_prgname(Some(context.config().identifier.as_str()));
    glib::set_application_name("md-view");
    let initial = documents(env::args().skip(1), &env::current_dir()?);
    tauri::Builder::default()
        .manage(Mutex::new(initial))
        .plugin(tauri_plugin_single_instance::init(|app, args, cwd| {
            let paths = documents(args.into_iter().skip(1), Path::new(&cwd));
            app.state::<Pending>()
                .lock()
                .unwrap_or_else(|e| e.into_inner())
                .extend(paths);
            let _ = app.emit("files-ready", ());
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            // WebKitGTK can leak NVIDIA sync_file descriptors on every repaint
            // until the web process stops responding. Scope the workaround to this view.
            if Path::new("/proc/driver/nvidia/version").exists() {
                let window = app
                    .get_webview_window("main")
                    .ok_or("Missing reader window")?;
                window.with_webview(|webview| {
                    use webkit2gtk::{HardwareAccelerationPolicy, SettingsExt, WebViewExt};
                    if let Some(settings) = webview.inner().settings() {
                        settings
                            .set_hardware_acceleration_policy(HardwareAccelerationPolicy::Never);
                    }
                })?;
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            take_files,
            resolve_files,
            read_document,
            read_image,
            open_directory,
            load_session,
            save_session
        ])
        .run(context)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn forwarded_arguments_use_senders_working_directory() {
        let args = [
            "md-view",
            "../Notes 1.MD",
            "/a/readme.markdown",
            "no.txt",
            "--flag",
        ];
        assert_eq!(
            documents(
                args.into_iter().skip(1).map(str::to_owned),
                Path::new("/tmp/folder")
            ),
            ["/tmp/Notes 1.MD", "/a/readme.markdown"]
        );
    }
    #[test]
    fn replacing_session_truncates_and_round_trips() {
        let path = env::temp_dir().join(format!("md-view-{}.json", std::process::id()));
        save(&path, &serde_json::json!({"tabs":["/a.md","/b.md"]})).unwrap();
        let last = serde_json::json!({"tabs":[]});
        save(&path, &last).unwrap();
        assert_eq!(
            serde_json::from_slice::<Value>(&fs::read(&path).unwrap()).unwrap(),
            last
        );
        fs::remove_file(path).unwrap();
    }
}
