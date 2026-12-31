use anyhow::{Context, Result};
use std::{ffi::OsStr, path::PathBuf};

pub(crate) fn open(target: &OsStr) -> Result<()> {
    let explorer = std::env::var_os("WINDIR")
        .map(PathBuf::from)
        .context("The Windows folder could not be located")?
        .join("explorer.exe");
    super::command(explorer)
        .arg(target)
        .spawn()
        .context("Opening the target with Explorer")?;
    Ok(())
}

/// The command Windows runs for links of this scheme, if a program registered one.
pub(crate) fn link_command(scheme: &str) -> Option<String> {
    use windows::Win32::System::Registry::{HKEY_CLASSES_ROOT, RRF_RT_REG_SZ, RegGetValueW};
    use windows::core::{HSTRING, PCWSTR};

    let key = HSTRING::from(format!("{scheme}\\shell\\open\\command"));
    let mut data = [0u16; 2048];
    let mut size = size_of_val(&data) as u32;
    // SAFETY: the key is NUL-terminated and size is the writable byte capacity of the buffer.
    let status = unsafe {
        RegGetValueW(
            HKEY_CLASSES_ROOT,
            &key,
            PCWSTR::null(),
            RRF_RT_REG_SZ,
            None,
            Some(data.as_mut_ptr().cast()),
            Some(&mut size),
        )
    };
    status.ok().ok()?;
    let text = String::from_utf16(&data[..size as usize / 2]).ok()?;
    Some(text.trim_end_matches('\0').to_owned())
}

fn window_error_message(error: &str, runtime_available: bool) -> String {
    let mut message = format!("VODKA could not open the launcher window.\n\n{error}");
    if !runtime_available {
        message.push_str(
            "\n\nThe launcher uses Microsoft Edge WebView2 to display its interface. \
             Windows could not detect the runtime. Install or repair the Evergreen WebView2 Runtime, \
             then reopen the launcher.\n\nhttps://developer.microsoft.com/en-us/microsoft-edge/webview2/",
        );
    }
    message
}

fn show_window_error(error: &str) {
    use windows::Win32::UI::WindowsAndMessaging::{MB_ICONERROR, MB_OK, MessageBoxW};
    use windows::core::{HSTRING, w};

    let message = window_error_message(error, tauri::webview_version().is_ok());
    // The webview failed to open, so there is no parent window or web UI to show this error.
    unsafe {
        let _ = MessageBoxW(
            None,
            &HSTRING::from(message),
            w!("CHACHA Launcher"),
            MB_OK | MB_ICONERROR,
        );
    }
}

#[test]
fn webview_guidance_only_appears_when_runtime_detection_fails() {
    let missing = window_error_message("window creation failed", false);
    assert!(missing.contains("window creation failed"));
    assert!(missing.contains("Evergreen WebView2 Runtime"));
    let other = window_error_message("access denied", true);
    assert!(other.contains("access denied"));
    assert!(!other.contains("WebView2"));
}

pub(crate) fn startup_error(app: &tauri::AppHandle, message: String) {
    show_window_error(&message);
    app.exit(1);
}
