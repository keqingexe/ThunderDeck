// Prevents additional console window on Windows in release
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    let args: Vec<String> = std::env::args().collect();
    if let Some(pos) = args.iter().position(|a| a == "--daemon") {
        let cfg_path = args.get(pos + 1).cloned();
        thunderobot_cc_lib::run_daemon(cfg_path);
        return;
    }
    thunderobot_cc_lib::run()
}
