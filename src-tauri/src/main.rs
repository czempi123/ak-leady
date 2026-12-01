// Bez konzolového okna ve Windows (release).
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    let args: Vec<String> = std::env::args().collect();
    if args.iter().any(|a| a == "--mcp") {
        // Konektor pro Claude Desktop: komunikuje přes stdin/stdout, bez okna.
        ak_leady_lib::mcp::run(&args);
        return;
    }
    ak_leady_lib::run();
}
