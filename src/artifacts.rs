use base64::{Engine, engine::general_purpose::STANDARD};
use std::fs::{self, OpenOptions};
use std::io::{ErrorKind, Write};
use std::path::{Path, PathBuf};

const MAX_PDF_BYTES: usize = 20 * 1024 * 1024;

pub(super) fn open_pdf(directory: &Path, name: &str, data: &str) -> Result<Option<String>, String> {
    let path = save_pdf(directory, name, data)?;
    Ok((!open_saved_pdf(&path)).then(|| path.to_string_lossy().into_owned()))
}

#[cfg(windows)]
fn open_saved_pdf(path: &Path) -> bool {
    use std::ffi::c_void;
    use std::os::windows::ffi::OsStrExt;
    use std::ptr::{null, null_mut};

    #[link(name = "ole32")]
    unsafe extern "system" {
        fn OleInitialize(reserved: *mut c_void) -> i32;
        fn OleUninitialize();
    }
    #[link(name = "shell32")]
    unsafe extern "system" {
        fn ShellExecuteW(
            window: *mut c_void, verb: *const u16, file: *const u16,
            parameters: *const u16, directory: *const u16, show: i32,
        ) -> isize;
    }
    let filename: Vec<u16> = path.as_os_str().encode_wide().chain([0]).collect();
    let verb: Vec<u16> = "open".encode_utf16().chain([0]).collect();
    unsafe {
        if OleInitialize(null_mut()) < 0 {
            return false;
        }
        let result = ShellExecuteW(null_mut(), verb.as_ptr(), filename.as_ptr(), null(), null(), 1);
        OleUninitialize();
        result > 32
    }
}

#[cfg(not(windows))]
fn open_saved_pdf(_: &Path) -> bool {
    false
}

pub(super) fn save_pdf(directory: &Path, name: &str, data: &str) -> Result<PathBuf, String> {
    if data.len() > MAX_PDF_BYTES.div_ceil(3) * 4 {
        return Err("PDF exceeds the 20 MiB save limit.".into());
    }
    let bytes = STANDARD.decode(data).map_err(|_| "Invalid PDF encoding.")?;
    if bytes.len() > MAX_PDF_BYTES || !bytes.starts_with(b"%PDF-") {
        return Err("The attachment does not contain a supported PDF.".into());
    }
    let leaf = name.rsplit(['/', '\\']).next().unwrap_or("");
    let stem = leaf.strip_suffix(".pdf").or_else(|| leaf.strip_suffix(".PDF")).unwrap_or(leaf);
    let stem: String = stem.chars().take(80).map(|ch| {
        if ch.is_alphanumeric() || matches!(ch, ' ' | '-' | '_') { ch } else { '_' }
    }).collect();
    fs::create_dir_all(directory).map_err(|error| error.to_string())?;
    for number in 1..=1000 {
        let suffix = if number == 1 { String::new() } else { format!("-{number}") };
        let path = directory.join(format!("artifact-{stem}{suffix}.pdf"));
        let mut file = match OpenOptions::new().write(true).create_new(true).open(&path) {
            Ok(file) => file,
            Err(error) if error.kind() == ErrorKind::AlreadyExists => continue,
            Err(error) => return Err(error.to_string()),
        };
        if let Err(error) = file.write_all(&bytes).and_then(|()| file.sync_all()) {
            drop(file);
            let _ = fs::remove_file(&path);
            return Err(error.to_string());
        }
        return Ok(path);
    }
    Err("Too many saved PDFs with this name.".into())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn saves_only_pdf_bytes_under_safe_unique_names() {
        let directory = std::env::temp_dir().join(format!("nsh-pdf-fixture-{}", std::process::id()));
        fs::create_dir(&directory).unwrap();
        for invalid in ["%%%", "TVqQAAM=", ""] {
            assert!(save_pdf(&directory, "report.pdf", invalid).is_err());
        }
        assert!(save_pdf(&directory, "large.pdf", &"A".repeat(MAX_PDF_BYTES.div_ceil(3) * 4 + 1)).is_err());
        assert_eq!(fs::read_dir(&directory).unwrap().count(), 0);
        let bytes = b"%PDF-1.4\nfixture\n%%EOF";
        let data = STANDARD.encode(bytes);
        let first = save_pdf(&directory, "..\\bad/CON.exe", &data).unwrap();
        let second = save_pdf(&directory, "CON.exe", &data).unwrap();
        assert_eq!(first, directory.join("artifact-CON_exe.pdf"));
        assert_ne!(first, second);
        for path in [first, second] {
            assert_eq!(fs::read(&path).unwrap(), bytes);
            fs::remove_file(path).unwrap();
        }
        fs::remove_dir(directory).unwrap();
    }
}
