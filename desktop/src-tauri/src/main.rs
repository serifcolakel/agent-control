// Prevent additional console window on Windows in release.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    match agent_ctrl_desktop_lib::try_run_agent_service_from_args() {
        Ok(true) => return,
        Ok(false) => {}
        Err(error) => {
            eprintln!("agent-service startup failed: {error}");
            std::process::exit(1);
        }
    }
    agent_ctrl_desktop_lib::run()
}
