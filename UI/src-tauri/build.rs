use std::{env, fs, path::Path};

const ENV_FILE: &str = "../.env";
const SYNC_VARIABLE: &str = "SYNC_ENABLED";
const SUPABASE_VARIABLES: [&str; 2] = ["SUPABASE_URL", "SUPABASE_KEY"];

fn read_from_env_file(name: &str) -> Option<String> {
  let content = fs::read_to_string(Path::new(ENV_FILE)).ok()?;

  content.lines().find_map(|line| {
    let (key, value) = line.split_once('=')?;

    if key.trim() != name {
      return None;
    }

    Some(value.trim().trim_matches(['"', '\'']).to_string())
  })
}

fn read_variable(name: &str) -> Option<String> {
  println!("cargo:rerun-if-env-changed={name}");

  env::var(name)
    .ok()
    .or_else(|| read_from_env_file(name))
    .filter(|value| !value.is_empty())
}

fn is_sync_enabled() -> bool {
  match read_variable(SYNC_VARIABLE).as_deref() {
    None | Some("true") => true,
    Some("false") => false,
    Some(value) => panic!("{SYNC_VARIABLE} must be true or false, got {value}"),
  }
}

fn embed_supabase_variable(name: &str, sync_enabled: bool) {
  let value = read_variable(name);

  if !sync_enabled {
    println!("cargo:rustc-env={name}=");
    return;
  }

  let value =
    value.unwrap_or_else(|| panic!("{name} is missing: set it in UI/.env or in the environment"));

  println!("cargo:rustc-env={name}={value}");
}

fn main() {
  println!("cargo:rerun-if-changed={ENV_FILE}");

  let sync_enabled = is_sync_enabled();

  println!("cargo:rustc-env={SYNC_VARIABLE}={sync_enabled}");

  for name in SUPABASE_VARIABLES {
    embed_supabase_variable(name, sync_enabled);
  }

  tauri_build::build()
}
