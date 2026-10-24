// Mokusocial Render: a tray app around the render node (mokusocial-render-node, a sidecar next to
// this program, with ffmpeg beside it). The node does the work; this app starts it, restarts it if
// it stops, shows its status in the tray and the window, and passes on "connect", "pause" and
// "resume" through its stdin.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::sync::Mutex;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::TrayIconBuilder;
use tauri::{AppHandle, Emitter, Manager, WindowEvent, Wry};
use tauri_plugin_shell::process::{CommandChild, CommandEvent};
use tauri_plugin_shell::ShellExt;

struct NodeState {
    child: Mutex<Option<CommandChild>>,
    last: Mutex<String>,
    paused: Mutex<bool>,
    status_item: Mutex<Option<MenuItem<Wry>>>,
    pause_item: Mutex<Option<MenuItem<Wry>>>,
}

fn send(app: &AppHandle, line: &str) -> Result<(), String> {
    let state = app.state::<NodeState>();
    let mut child = state.child.lock().map_err(|e| e.to_string())?;
    match child.as_mut() {
        Some(child) => child.write(format!("{line}\n").as_bytes()).map_err(|e| e.to_string()),
        None => Err("Mesin render belum berjalan.".into()),
    }
}

#[tauri::command]
fn connect(app: AppHandle, server: String, token: String) -> Result<(), String> {
    let server = server.trim().trim_end_matches('/').to_string();
    let token = token.trim().to_string();
    if !(server.starts_with("https://") || server.starts_with("http://")) {
        return Err("Alamat server harus diawali https://".into());
    }
    if !token.starts_with("mrn_") || token.contains(char::is_whitespace) {
        return Err("Token tidak valid (diawali mrn_).".into());
    }
    send(&app, &format!("connect {server} {token}"))
}

#[tauri::command]
fn set_paused(app: AppHandle, paused: bool) -> Result<(), String> {
    set_pause(&app, paused)
}

#[tauri::command]
fn last_status(app: AppHandle) -> String {
    app.state::<NodeState>().last.lock().map(|s| s.clone()).unwrap_or_default()
}

fn set_pause(app: &AppHandle, paused: bool) -> Result<(), String> {
    send(app, if paused { "pause" } else { "resume" })?;
    let state = app.state::<NodeState>();
    if let Ok(mut flag) = state.paused.lock() {
        *flag = paused;
    }
    if let Ok(item) = state.pause_item.lock() {
        if let Some(item) = item.as_ref() {
            let _ = item.set_text(if paused { "Lanjutkan" } else { "Jeda" });
        }
    }
    Ok(())
}

/// One status line of the node: the tray's tooltip and first menu line, and an event for the window.
fn on_status(app: &AppHandle, line: &str) {
    let value: serde_json::Value = match serde_json::from_str(line) {
        Ok(value) => value,
        Err(_) => return,
    };
    if value.get("type").and_then(|t| t.as_str()) != Some("status") {
        let _ = app.emit("node-event", value);
        return;
    }
    let state = value.get("state").and_then(|s| s.as_str()).unwrap_or("");
    let progress = value.get("progress").and_then(|p| p.as_i64());
    let label = match state {
        "idle" => "Menunggu render".to_string(),
        "rendering" => match progress {
            Some(p) => format!("Merender… {p}%"),
            None => "Merender…".to_string(),
        },
        "paused" => "Dijeda".to_string(),
        "offline" => "Server tidak terhubung".to_string(),
        "unconfigured" => "Belum terhubung".to_string(),
        "error" => value.get("message").and_then(|m| m.as_str()).unwrap_or("Error").to_string(),
        _ => "Menghubungkan…".to_string(),
    };
    let node = app.state::<NodeState>();
    if let Ok(mut last) = node.last.lock() {
        *last = line.to_string();
    }
    if let Ok(item) = node.status_item.lock() {
        if let Some(item) = item.as_ref() {
            let _ = item.set_text(format!("Status: {label}"));
        }
    }
    if let Some(tray) = app.tray_by_id("main") {
        let _ = tray.set_tooltip(Some(format!("Mokusocial Render · {label}")));
    }
    let _ = app.emit("node-status", value);
}

/// Starts the node and restarts it 5 s after it stops (unless the app is quitting).
fn spawn_node(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        loop {
            let command = match app.shell().sidecar("mokusocial-render-node") {
                Ok(command) => command,
                Err(error) => {
                    eprintln!("sidecar: {error}");
                    return;
                }
            };
            match command.spawn() {
                Ok((mut rx, child)) => {
                    if let Ok(mut slot) = app.state::<NodeState>().child.lock() {
                        *slot = Some(child);
                    }
                    let paused = app.state::<NodeState>().paused.lock().map(|p| *p).unwrap_or(false);
                    if paused {
                        let _ = send(&app, "pause");
                    }
                    let mut buffer = String::new();
                    while let Some(event) = rx.recv().await {
                        match event {
                            CommandEvent::Stdout(bytes) => {
                                buffer.push_str(&String::from_utf8_lossy(&bytes));
                                while let Some(index) = buffer.find('\n') {
                                    let line: String = buffer.drain(..=index).collect();
                                    on_status(&app, line.trim());
                                }
                            }
                            CommandEvent::Terminated(_) => break,
                            _ => {}
                        }
                    }
                    if let Ok(mut slot) = app.state::<NodeState>().child.lock() {
                        *slot = None;
                    }
                }
                Err(error) => eprintln!("spawn: {error}"),
            }
            tokio::time::sleep(std::time::Duration::from_secs(5)).await;
        }
    });
}

fn show_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.set_focus();
    }
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .manage(NodeState {
            child: Mutex::new(None),
            last: Mutex::new(String::new()),
            paused: Mutex::new(false),
            status_item: Mutex::new(None),
            pause_item: Mutex::new(None),
        })
        .invoke_handler(tauri::generate_handler![connect, set_paused, last_status])
        .setup(|app| {
            let status = MenuItem::with_id(app, "status", "Status: Menghubungkan…", false, None::<&str>)?;
            let open = MenuItem::with_id(app, "open", "Buka Mokusocial Render…", true, None::<&str>)?;
            let pause = MenuItem::with_id(app, "pause", "Jeda", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "Keluar", true, None::<&str>)?;
            let separator = PredefinedMenuItem::separator(app)?;
            let menu = Menu::with_items(app, &[&status, &separator, &open, &pause, &quit])?;
            {
                let state = app.state::<NodeState>();
                *state.status_item.lock().unwrap() = Some(status.clone());
                *state.pause_item.lock().unwrap() = Some(pause.clone());
            }
            TrayIconBuilder::with_id("main")
                .icon(app.default_window_icon().unwrap().clone())
                .tooltip("Mokusocial Render")
                .menu(&menu)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "open" => show_window(app),
                    "pause" => {
                        let paused = app.state::<NodeState>().paused.lock().map(|p| *p).unwrap_or(false);
                        let _ = set_pause(app, !paused);
                    }
                    "quit" => {
                        let _ = send(app, "quit");
                        app.exit(0);
                    }
                    _ => {}
                })
                .build(app)?;
            spawn_node(app.handle().clone());
            Ok(())
        })
        .on_window_event(|window, event| {
            // Closing the window keeps the app in the tray: the node keeps rendering.
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.hide();
            }
        })
        .run(tauri::generate_context!())
        .expect("Mokusocial Render failed to start");
}
