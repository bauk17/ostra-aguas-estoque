use std::{env, fs, path::Path};

const REAL_ENV_FILE: &str = "../.env";
const TEST_ENV_FILE: &str = "../.env.development";
const URL_VARIABLE: &str = "SUPABASE_URL";
const SYNC_VARIABLE: &str = "SYNC_ENABLED";
const SUPABASE_VARIABLES: [&str; 2] = [URL_VARIABLE, "SUPABASE_KEY"];

fn is_debug_build() -> bool {
  env::var("PROFILE").as_deref() == Ok("debug")
}

fn current_env_file() -> &'static str {
  if is_debug_build() {
    return TEST_ENV_FILE;
  }

  REAL_ENV_FILE
}

fn read_from_env_file(file: &str, name: &str) -> Option<String> {
  let content = fs::read_to_string(Path::new(file)).ok()?;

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
    .or_else(|| read_from_env_file(current_env_file(), name))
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

  let value = value.unwrap_or_else(|| {
    let env_file = current_env_file();

    panic!("{name} is missing: set it in {env_file} or in the environment")
  });

  println!("cargo:rustc-env={name}={value}");
}

fn ensure_separate_projects() {
  if !is_debug_build() {
    return;
  }

  let test_url = read_from_env_file(TEST_ENV_FILE, URL_VARIABLE);
  let real_url = read_from_env_file(REAL_ENV_FILE, URL_VARIABLE);

  if test_url.is_some() && test_url == real_url {
    panic!("{TEST_ENV_FILE} points to the real Supabase project: use the test project");
  }
}

fn main() {
  println!("cargo:rerun-if-changed={REAL_ENV_FILE}");
  println!("cargo:rerun-if-changed={TEST_ENV_FILE}");

  ensure_separate_projects();

  let sync_enabled = is_sync_enabled();

  println!("cargo:rustc-env={SYNC_VARIABLE}={sync_enabled}");

  for name in SUPABASE_VARIABLES {
    embed_supabase_variable(name, sync_enabled);
  }

  tauri_build::build()
}
