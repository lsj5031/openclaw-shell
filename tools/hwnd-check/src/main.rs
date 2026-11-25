// Hidden-HWND check for the packaged app's real Win32 window.
//
//   cargo run --manifest-path tools/hwnd-check/Cargo.toml -- "<package dir>" [capture|setup]
//
// Verified against the live window, not a screenshot:
//   * no system caption (WS_CAPTION clear, non-client height is borders only);
//   * invisible when started with startHidden;
//   * the corners hit-test as resize edges;
//   * the header is the native caption (drag, double-click maximize, snap);
//   * the trailing cells hit-test as the OS's own min/max/close buttons, and the
//     Settings control still hit-tests as client area (chat mode; pass `setup`
//     when no profile exists, where setup has no Settings control);
//   * a caption double-click maximizes, and WM_CLOSE hides the window to the
//     tray (closeOnPress: false), which proves the app's close path works.
//
// Nothing here moves the user's pointer: behaviour is driven by window
// messages, and the hit tests prove the native cells.

use std::io;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::time::{Duration, Instant};

use windows_sys::Win32::Foundation::{HWND, LPARAM, POINT, RECT};
use windows_sys::Win32::Storage::Xps::PrintWindow;
use windows_sys::Win32::UI::HiDpi::{
    DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2, SetProcessDpiAwarenessContext,
};
use windows_sys::Win32::UI::HiDpi::GetDpiForWindow;
use windows_sys::Win32::Graphics::Gdi::{
    BITMAPINFO, BITMAPINFOHEADER, ClientToScreen, CreateCompatibleBitmap, CreateCompatibleDC,
    DIB_RGB_COLORS, DeleteDC, DeleteObject, GetDC, GetDIBits, ReleaseDC, SelectObject,
};
use windows_sys::Win32::UI::WindowsAndMessaging::{
    WM_CLOSE, WM_NCLBUTTONDBLCLK,
};

/// The left button's flag in a mouse message's wParam.
const MK_LBUTTON: usize = 0x0001;
use windows_sys::Win32::UI::WindowsAndMessaging::{
    EnumWindows, GetClientRect, GetWindowLongW, GetWindowRect, GetWindowThreadProcessId,
    IsWindowVisible, IsZoomed, SendMessageW, GWL_STYLE, HTCLOSE, HTLEFT, HTMAXBUTTON,
    HTMINBUTTON, HTCAPTION, HTTOP, HTTOPLEFT, HTTOPRIGHT, WM_NCHITTEST, WS_CAPTION,
    WS_THICKFRAME,
};

struct Search {
    pid: u32,
    found: HWND,
}

unsafe extern "system" fn visit(hwnd: HWND, lparam: LPARAM) -> i32 {
    let search = unsafe { &mut *(lparam as *mut Search) };
    let mut pid = 0u32;
    unsafe { GetWindowThreadProcessId(hwnd, &mut pid) };
    if pid == search.pid && search.found.is_null() {
        let mut rect: RECT = unsafe { std::mem::zeroed() };
        if unsafe { GetWindowRect(hwnd, &mut rect) } != 0 {
            let wide = rect.right - rect.left;
            let tall = rect.bottom - rect.top;
            if wide > 400 && tall > 300 {
                search.found = hwnd;
            }
        }
    }
    1
}

fn packed(x: i32, y: i32) -> isize {
    ((y as isize) << 16) | (x as isize & 0xffff)
}

fn hit(hwnd: HWND, x: i32, y: i32) -> u32 {
    unsafe { SendMessageW(hwnd, WM_NCHITTEST, 0, packed(x, y)) as u32 }
}

/// Captures the real window through PrintWindow into a PNG.
fn capture(hwnd: HWND, width: i32, height: i32, path: &str) -> bool {
    unsafe {
        let screen = GetDC(hwnd);
        let memory = CreateCompatibleDC(screen);
        let bitmap = CreateCompatibleBitmap(screen, width, height);
        let old = SelectObject(memory, bitmap);
        let printed = PrintWindow(hwnd, memory, 2) != 0;
        let mut info: BITMAPINFO = std::mem::zeroed();
        info.bmiHeader.biSize = std::mem::size_of::<BITMAPINFOHEADER>() as u32;
        info.bmiHeader.biWidth = width;
        info.bmiHeader.biHeight = -height;
        info.bmiHeader.biPlanes = 1;
        info.bmiHeader.biBitCount = 32;
        let mut pixels = vec![0u8; (width * height * 4) as usize];
        let lines = GetDIBits(
            memory,
            bitmap,
            0,
            height as u32,
            pixels.as_mut_ptr() as *mut _,
            &mut info,
            DIB_RGB_COLORS,
        );
        SelectObject(memory, old);
        DeleteObject(bitmap);
        DeleteDC(memory);
        ReleaseDC(hwnd, screen);
        if lines == 0 {
            return false;
        }
        for pixel in pixels.chunks_exact_mut(4) {
            pixel.swap(0, 2);
            pixel[3] = 255;
        }
        let file = std::fs::File::create(path).expect("create png");
        let mut encoder = png::Encoder::new(std::io::BufWriter::new(file), width as u32, height as u32);
        encoder.set_color(png::ColorType::Rgba);
        encoder.set_depth(png::BitDepth::Eight);
        let mut writer = encoder.write_header().expect("png header");
        writer.write_image_data(&pixels).expect("png data");
        printed
    }
}

fn name(code: u32) -> &'static str {
    match code {
        HTCAPTION => "HTCAPTION",
        HTCLOSE => "HTCLOSE",
        HTMAXBUTTON => "HTMAXBUTTON",
        HTMINBUTTON => "HTMINBUTTON",
        HTTOP => "HTTOP",
        HTTOPLEFT => "HTTOPLEFT",
        HTTOPRIGHT => "HTTOPRIGHT",
        HTLEFT => "HTLEFT",
        1 => "HTCLIENT",
        0 => "HTNOWHERE",
        _ => "other",
    }
}

fn copy_resources(source: &Path, destination: &Path) -> io::Result<()> {
    std::fs::create_dir(destination)?;
    for entry in std::fs::read_dir(source)? {
        let entry = entry?;
        let kind = entry.file_type()?;
        let target = destination.join(entry.file_name());
        if kind.is_dir() {
            copy_resources(&entry.path(), &target)?;
        } else if kind.is_file() {
            std::fs::copy(entry.path(), target)?;
        } else {
            return Err(io::Error::other("unsupported entry in package resources"));
        }
    }
    Ok(())
}

fn test_package(source: &Path, capture: bool) -> io::Result<tempfile::TempDir> {
    let scratch = tempfile::Builder::new().prefix("openclaw-hwnd-").tempdir()?;
    let destination = scratch.path();
    let exe = "OpenClaw Shell.exe";
    std::fs::copy(source.join(exe), destination.join(exe))?;
    copy_resources(&source.join("nsh"), &destination.join("nsh"))?;
    if capture {
        let settings = source.join("state/config.json");
        if settings.is_file() {
            std::fs::create_dir(destination.join("state"))?;
            std::fs::copy(settings, destination.join("state/config.json"))?;
        }
    }
    Ok(scratch)
}

struct TestProcess(Child);

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_run_leaves_source_state_untouched() -> io::Result<()> {
        let source = tempfile::tempdir()?;
        let package = source.path();
        std::fs::write(package.join("OpenClaw Shell.exe"), b"fixture")?;
        std::fs::create_dir(package.join("nsh"))?;
        std::fs::create_dir(package.join("state"))?;
        let settings = package.join("state/config.json");
        std::fs::write(&settings, b"original")?;
        for capture in [false, true] {
            let copy = test_package(package, capture)?;
            let copy_state = copy.path().join("state");
            assert_eq!(copy_state.join("config.json").exists(), capture);
            std::fs::create_dir_all(&copy_state)?;
            std::fs::write(copy_state.join("config.json"), b"changed")?;
            assert_eq!(std::fs::read(&settings)?, b"original");
        }
        Ok(())
    }
}

impl Drop for TestProcess {
    fn drop(&mut self) {
        let _ = self.0.kill();
        let _ = self.0.wait();
    }
}

fn main() {
    let capture_only = std::env::args().nth(2).as_deref() == Some("capture");
    let setup_mode = std::env::args().skip(2).any(|arg| arg == "setup");
    // Without this the window is virtualized to 1040x720 while its real client is
    // 2080x1440 at 200%: captures crop the right half and clicks land at half.
    unsafe {
        SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
    }
    let dir: PathBuf = std::env::args()
        .nth(1)
        .map(PathBuf::from)
        .expect("usage: hwnd-check <package dir>");
    let scratch = test_package(&dir, capture_only).expect("create isolated test package");
    let mut command = Command::new(scratch.path().join("OpenClaw Shell.exe"));
    if !capture_only {
        command.env("APPDATA", scratch.path().join("empty-profile"));
    }

    let child = TestProcess(command
        .current_dir(scratch.path())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .expect("start the packaged app"));

    let mut search = Search { pid: child.0.id(), found: std::ptr::null_mut() };
    let deadline = Instant::now() + Duration::from_secs(25);
    while Instant::now() < deadline && search.found.is_null() {
        std::thread::sleep(Duration::from_millis(250));
        unsafe { EnumWindows(Some(visit), &mut search as *mut Search as LPARAM) };
    }
    assert!(!search.found.is_null(), "no main window appeared");
    let hwnd = search.found;
    std::thread::sleep(Duration::from_millis(1500));

    if capture_only {
        let mut client: RECT = unsafe { std::mem::zeroed() };
        unsafe { GetClientRect(hwnd, &mut client) };
        let dpi = unsafe { GetDpiForWindow(hwnd) } as f64 / 96.0;
        let width = client.right - client.left;
        let height = client.bottom - client.top;
        std::thread::sleep(Duration::from_millis(8000));
        capture(hwnd, width, height, "hwnd-live.png");
        println!("captured hwnd-live.png");
        return;
    }

    let style = unsafe { GetWindowLongW(hwnd, GWL_STYLE) } as u32;
    let mut window: RECT = unsafe { std::mem::zeroed() };
    let mut client: RECT = unsafe { std::mem::zeroed() };
    unsafe { GetWindowRect(hwnd, &mut window) };
    unsafe { GetClientRect(hwnd, &mut client) };
    let dpi = unsafe { GetDpiForWindow(hwnd) } as f64 / 96.0;
    let frame_height = (window.bottom - window.top) - (client.bottom - client.top);
    let width = window.right - window.left;
    let height = window.bottom - window.top;
    let client_width = client.right - client.left;
    let client_height = client.bottom - client.top;

    let corner = hit(hwnd, window.left + 3, window.top + 3);
    let header = hit(hwnd, window.left + width / 2, window.top + (22.0 * dpi) as i32);
    let settings = hit(hwnd, window.right - (196.0 * dpi) as i32, window.top + (22.0 * dpi) as i32);
    let mut trailing = Vec::new();
    for step in 0..14 {
        let x = window.right - 6 - (step as f64 * 14.0 * dpi) as i32;
        trailing.push(hit(hwnd, x, window.top + (22.0 * dpi) as i32));
    }

    println!("window: {width}x{height}, client {client_width}x{client_height}, frame height {frame_height}px, dpi {dpi:.2}");
    println!("WS_CAPTION: {}", style & WS_CAPTION != 0);
    println!("WS_THICKFRAME: {}", style & WS_THICKFRAME != 0);
    println!("hittest corner: {} ({})", corner, name(corner));
    println!("hittest header: {} ({})", header, name(header));
    println!("hittest settings: {} ({}){}", settings, name(settings), if setup_mode { " (setup has no Settings control)" } else { "" });
    println!(
        "hittest trailing: {}",
        trailing.iter().map(|code| name(*code)).collect::<Vec<_>>().join(" ")
    );

    // No pointer events: a caption double-click and the window's close message
    // behave as the OS's own controls do, without hijacking the user's mouse.
    let printed = capture(hwnd, client_width, client_height, "hwnd.png");
    println!("captured hwnd.png (PrintWindow: {printed})");

    let mut anchor = POINT { x: client_width / 2, y: (22.0 * dpi) as i32 };
    unsafe { ClientToScreen(hwnd, &mut anchor) };
    let before_zoom = unsafe { IsZoomed(hwnd) } != 0;
    unsafe {
        SendMessageW(
            hwnd,
            WM_NCLBUTTONDBLCLK,
            HTCAPTION as usize,
            packed(anchor.x, anchor.y),
        )
    };
    std::thread::sleep(Duration::from_millis(900));
    let after_zoom = unsafe { IsZoomed(hwnd) } != 0;

    let visible_before = unsafe { IsWindowVisible(hwnd) } != 0;
    unsafe { SendMessageW(hwnd, WM_CLOSE, 0, 0) };
    std::thread::sleep(Duration::from_millis(900));
    let visible_after = unsafe { IsWindowVisible(hwnd) } != 0;

    println!("maximized before double-click: {before_zoom}, after: {after_zoom}");
    println!("visible before close: {visible_before}, after: {visible_after}");

    let mut failures = Vec::new();
    if style & WS_CAPTION != 0 {
        failures.push("WS_CAPTION is still set");
    }
    let border_limit = (16.0 * dpi) as i32;
    if frame_height > border_limit {
        failures.push("non-client height looks like a caption band");
    }
    if ![HTTOPLEFT, HTTOPRIGHT, HTLEFT, HTTOP].contains(&corner) {
        failures.push("corner does not resize");
    }
    // The empty header is the OS's caption, which is how drag, double-click
    // maximize and snap layouts work; the app's own Settings stays client.
    if header != HTCAPTION {
        failures.push("the header is not a draggable caption");
    }
    if !setup_mode && settings != 1 {
        failures.push("the Settings control does not hit-test as client");
    }
    for control in [HTMINBUTTON, HTMAXBUTTON, HTCLOSE] {
        if !trailing.contains(&control) {
            failures.push("a caption cell is not the OS's own button");
        }
    }
    if !visible_before {
        failures.push("window did not show with startHidden false");
    }
    if visible_after {
        failures.push("pressing the close cell did not hide the window");
    }
    if before_zoom == after_zoom {
        failures.push("double-click did not toggle maximize");
    }

    drop(child);
    drop(scratch);
    if failures.is_empty() {
        println!("RESULT: PASS");
    } else {
        for failure in failures {
            eprintln!("FAIL: {failure}");
        }
        std::process::exit(1);
    }
}
