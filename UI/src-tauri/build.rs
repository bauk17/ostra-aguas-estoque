use std::{env, fs, path::Path};

const ENV_FILE: &str = "../.env";
const REQUIRED_VARIABLES: [&str; 2] = ["SUPABASE_URL", "SUPABASE_KEY"];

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

fn embed_variable(name: &str) {
  println!("cargo:rerun-if-env-changed={name}");

  let value = env::var(name)
    .ok()
    .or_else(|| read_from_env_file(name))
    .filter(|value| !value.is_empty())
    .unwrap_or_else(|| panic!("{name} is missing: set it in UI/.env or in the environment"));

  println!("cargo:rustc-env={name}={value}");
}

fn main() {
  println!("cargo:rerun-if-changed={ENV_FILE}");

  for name in REQUIRED_VARIABLES {
    embed_variable(name);
  }

  tauri_build::build()
}
