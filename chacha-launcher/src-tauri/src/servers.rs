//! The public AmericasM servers shown on the Servers page.
//!
//! AmericasM (https://americasm.tech) is a separate multiplayer program. The launcher reads its
//! public list and hands it `americasm://connect/<server id>`. Nothing of it is bundled or
//! downloaded. Server owners write the texts, so they are shortened and stripped here and the
//! page shows them as plain text.

use std::{cmp::Reverse, collections::HashSet, io::Read, path::Path, time::Duration};

use anyhow::{Context, Result, ensure};
use reqwest::blocking::Client;
use serde::Serialize;
use serde_json::Value;
use tauri::async_runtime;

use crate::{Reply, platform, reply};

const LIST_URL: &str = "https://americasm.tech/v1/directory";
const MAX_BYTES: u64 = 4 * 1024 * 1024;
const MAX_SERVERS: usize = 500;

// The page translates these.
const UNREACHABLE: &str = "Could not reach americasm.tech. Check your connection and try again.";
const UNREADABLE: &str = "americasm.tech did not send a server list. Try again later.";
const NOT_INSTALLED: &str = "AmericasM is not installed.";

#[derive(Debug, PartialEq, Serialize)]
pub(crate) struct Server {
    id: String,
    name: String,
    about: String,
    tags: Vec<String>,
    players: u64,
    places: u64,
    whitelist: bool,
}

/// `cta:` and 32 lowercase hexadecimal digits. Nothing else may reach the join link.
fn valid_id(id: &str) -> bool {
    id.strip_prefix("cta:").is_some_and(|hex| {
        hex.len() == 32 && hex.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
    })
}

fn join_link(id: &str) -> Option<String> {
    valid_id(id).then(|| format!("americasm://connect/{id}"))
}

/// One line without control, invisible or text direction characters.
fn clean(value: &Value, max: usize) -> String {
    let plain: String = value
        .as_str()
        .unwrap_or_default()
        .chars()
        .map(|c| match c {
            '\u{61c}' | '\u{200b}' | '\u{200e}' | '\u{200f}' | '\u{2028}'..='\u{202e}'
            | '\u{2060}'..='\u{206f}' | '\u{feff}' => ' ',
            c if c.is_control() => ' ',
            c => c,
        })
        .collect();
    let line = plain.split_whitespace().collect::<Vec<_>>().join(" ");
    if line.chars().count() <= max {
        return line;
    }
    let cut: String = line.chars().take(max - 1).collect();
    format!("{}…", cut.trim_end())
}

fn count(value: &Value) -> u64 {
    value.as_u64().unwrap_or(0).min(99_999)
}

/// Most players first, then by name.
fn parse(bytes: &[u8]) -> Option<Vec<Server>> {
    let rows: Vec<Value> = serde_json::from_slice(bytes).ok()?;
    let mut seen = HashSet::new();
    let mut servers: Vec<Server> = rows
        .iter()
        .filter_map(|row| {
            let id = row["server_id"].as_str().filter(|id| valid_id(id))?;
            let name = clean(&row["name"], 80);
            if name.is_empty() || !seen.insert(id.to_owned()) {
                return None;
            }
            let tags = row["tags"].as_array().map(Vec::as_slice).unwrap_or_default();
            Some(Server {
                id: id.to_owned(),
                name,
                about: clean(&row["description"], 240),
                tags: tags.iter().map(|tag| clean(tag, 24)).filter(|tag| !tag.is_empty()).take(6).collect(),
                players: count(&row["players"]),
                places: count(&row["max_players"]),
                whitelist: row["whitelisted"].as_bool().unwrap_or(false),
            })
        })
        .collect();
    servers.sort_by_cached_key(|server| (Reverse(server.players), server.name.to_lowercase()));
    servers.truncate(MAX_SERVERS);
    Some(servers)
}

fn fetch() -> Result<Vec<Server>> {
    let response = Client::builder()
        .https_only(true)
        .referer(false)
        .redirect(reqwest::redirect::Policy::none())
        .connect_timeout(Duration::from_secs(8))
        .timeout(Duration::from_secs(15))
        .user_agent(concat!("CHACHA-Launcher/", env!("CARGO_PKG_VERSION")))
        .build()
        .and_then(|client| client.get(LIST_URL).send())
        .ok()
        .context(UNREACHABLE)?;
    ensure!(response.status() == 200, UNREADABLE);
    let mut bytes = Vec::new();
    response.take(MAX_BYTES + 1).read_to_end(&mut bytes).ok().context(UNREACHABLE)?;
    ensure!(bytes.len() as u64 <= MAX_BYTES, UNREADABLE);
    parse(&bytes).context(UNREADABLE)
}

/// The program in a registered link command: `"C:\...\AmericasM.exe" --connect-uri "%1"`.
fn command_program(command: &str) -> Option<&Path> {
    let program = command.trim_start().strip_prefix('"')?.split('"').next()?;
    (!program.is_empty()).then(|| Path::new(program))
}

/// Called when the Servers page opens or is refreshed, never at startup.
#[tauri::command]
pub(crate) async fn list_servers() -> Reply<Vec<Server>> {
    async_runtime::spawn_blocking(|| reply(fetch())).await.map_err(|error| error.to_string())?
}

#[tauri::command]
pub(crate) fn americasm_installed() -> bool {
    platform::link_command("americasm")
        .is_some_and(|command| command_program(&command).is_some_and(Path::is_file))
}

/// AmericasM opens, connects and starts the game with its own runner and settings.
#[tauri::command]
pub(crate) fn join_server(id: String) -> Reply<()> {
    reply((|| {
        let link = join_link(&id).context("Unknown server")?;
        ensure!(americasm_installed(), NOT_INSTALLED);
        platform::open(link.as_ref())
    })())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn id(digit: char) -> String {
        format!("cta:{}", digit.to_string().repeat(32))
    }

    #[test]
    fn only_a_server_id_becomes_a_link() {
        assert_eq!(join_link(&id('a')), Some(format!("americasm://connect/{}", id('a'))));
        for bad in [
            String::new(), "cta:".into(), "cta:abc".into(), id('A'), id('g'), format!("{}a", id('a')),
            format!("{}\n", id('a')), format!("{}/../x", id('a')), id('a').replace("cta:", "CTA:"),
        ] {
            assert_eq!(join_link(&bad), None, "{bad:?}");
            assert_eq!(join_server(bad), Err("Unknown server".into()));
        }
    }

    #[test]
    fn server_texts_become_one_short_plain_line() {
        assert_eq!(clean(&json!("a\u{202e}b\n\t c\u{7}\u{200b}"), 80), "a b c");
        assert_eq!(clean(&json!("привет мир"), 7), "привет…");
        assert_eq!(clean(&json!("日本語サーバー"), 7), "日本語サーバー");
        assert_eq!(clean(&json!(5), 80), "");
    }

    #[test]
    fn the_list_is_checked_and_sorted_by_players() {
        let rows = json!([
            { "server_id": id('a'), "name": "quiet", "players": 0, "max_players": 64 },
            { "server_id": id('b'), "name": "Busy", "players": 9, "max_players": 64,
              "description": " Two\nlines ", "tags": ["rp", 5, " "], "whitelisted": true },
            { "server_id": id('b'), "name": "The same id again" },
            { "server_id": id('c'), "name": "\u{202e}" },
            { "server_id": "cta:nope", "name": "Bad id" },
            { "server_id": id('d'), "name": "Odd", "players": -4, "max_players": "x", "tags": "rp" },
            null, 7
        ]);
        let list = parse(rows.to_string().as_bytes()).unwrap();
        assert_eq!(list.iter().map(|s| s.name.as_str()).collect::<Vec<_>>(), ["Busy", "Odd", "quiet"]);
        assert_eq!(list[0].about, "Two lines");
        assert_eq!(list[0].tags, ["rp"]);
        assert!(list[0].whitelist && !list[1].whitelist);
        assert_eq!((list[1].players, list[1].places), (0, 0));
    }

    #[test]
    fn long_lists_are_cut_and_other_answers_refused() {
        let rows: Vec<_> = (0..MAX_SERVERS + 5)
            .map(|n| json!({ "server_id": format!("cta:{n:032x}"), "name": n.to_string(), "players": n }))
            .collect();
        let list = parse(&serde_json::to_vec(&rows).unwrap()).unwrap();
        assert_eq!((list.len(), list[0].players), (MAX_SERVERS, MAX_SERVERS as u64 + 4));
        for bad in ["<html>", "{\"error\":1}", ""] {
            assert_eq!(parse(bad.as_bytes()), None);
        }
        assert_eq!(parse(b"[]"), Some(vec![]));
    }

    #[test]
    fn the_program_is_read_from_the_link_command() {
        let command = r#""C:\Мои игры\AmericasM.exe" --connect-uri "%1""#;
        assert_eq!(command_program(command), Some(Path::new(r"C:\Мои игры\AmericasM.exe")));
        assert_eq!(command_program("AmericasM.exe %1"), None);
        assert_eq!(command_program("\"\""), None);
    }

    #[test]
    fn a_scheme_nobody_registered_has_no_command() {
        assert_eq!(platform::link_command("chacha-test-no-such-scheme"), None);
    }
}
