// Bez konzolového okna ve Windows (release).
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    ak_leady_lib::run();
}
