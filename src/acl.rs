//! Restricts the state folder and the log file to the current user, SYSTEM and
//! Administrators, with inheritance turned off.
//!
//! Same shape as the companion tray: copying the folder no longer copies a
//! readable Ed25519 seed. Tokens stay plaintext, as they are upstream.

use std::ffi::c_void;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use windows_sys::Win32::Foundation::{CloseHandle, HANDLE};
use windows_sys::Win32::Security::Authorization::{SetNamedSecurityInfoW, SE_FILE_OBJECT};
use windows_sys::Win32::Security::{
    AddAccessAllowedAceEx, CreateWellKnownSid, GetTokenInformation, InitializeAcl, ACL,
    ACL_REVISION, CONTAINER_INHERIT_ACE, DACL_SECURITY_INFORMATION, OBJECT_INHERIT_ACE,
    PROTECTED_DACL_SECURITY_INFORMATION, PSID, TOKEN_QUERY, TOKEN_USER, TokenUser,
    WinBuiltinAdministratorsSid, WinLocalSystemSid,
};
use windows_sys::Win32::System::Threading::{GetCurrentProcess, OpenProcessToken};

/// `FILE_ALL_ACCESS`, the mask the companion tray grants.
const FULL_CONTROL: u32 = 0x1F01FF;
/// The largest ACL this module builds: three ACEs plus their SIDs.
const ACL_BYTES: usize = 512;
/// `SECURITY_MAX_SID_SIZE`.
const SID_BYTES: usize = 68;
/// Big enough for any user SID in a token.
const TOKEN_USER_BYTES: usize = 256;

static DONE: Mutex<Vec<PathBuf>> = Mutex::new(Vec::new());

/// Locks a folder. Best effort: the caller reports the error and carries on.
pub(super) fn restrict_dir(dir: &Path) -> Result<(), String> {
    apply(dir, true)
}

/// Locks one file. Best effort, like `restrict_dir`.
pub(super) fn restrict_file(path: &Path) -> Result<(), String> {
    apply(path, false)
}

fn apply(path: &Path, directory: bool) -> Result<(), String> {
    if DONE
        .lock()
        .map(|done| done.iter().any(|entry| entry == path))
        .unwrap_or(false)
    {
        return Ok(());
    }
    set_dacl(path, directory)?;
    if let Ok(mut done) = DONE.lock() {
        done.push(path.to_path_buf());
    }
    Ok(())
}

fn wide(text: &str) -> Vec<u16> {
    text.encode_utf16().chain(std::iter::once(0)).collect()
}

/// The current user's SID, pointing into `buffer`.
fn token_user_sid(buffer: &mut [u8; TOKEN_USER_BYTES]) -> Result<*mut c_void, String> {
    let mut token: HANDLE = std::ptr::null_mut();
    if unsafe { OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &mut token) } == 0 {
        return Err("could not open the process token".to_owned());
    }
    let mut needed = 0u32;
    unsafe { GetTokenInformation(token, TokenUser, std::ptr::null_mut(), 0, &mut needed) };
    let result = if needed as usize > buffer.len() {
        Err("the token user is too large for the buffer".to_owned())
    } else {
        let filled = unsafe {
            GetTokenInformation(
                token,
                TokenUser,
                buffer.as_mut_ptr() as *mut c_void,
                needed,
                &mut needed,
            )
        } != 0;
        if filled {
            let user = unsafe { &*(buffer.as_ptr() as *const TOKEN_USER) };
            Ok(user.User.Sid)
        } else {
            Err("could not read the current user SID".to_owned())
        }
    };
    unsafe { CloseHandle(token) };
    result
}

/// A well-known SID, pointing into `buffer`.
fn well_known_sid(kind: i32, buffer: &mut [u8; SID_BYTES]) -> Result<*mut c_void, String> {
    let mut size = SID_BYTES as u32;
    let ok = unsafe {
        CreateWellKnownSid(
            kind,
            std::ptr::null_mut(),
            buffer.as_mut_ptr() as PSID,
            &mut size,
        )
    } != 0;
    if !ok {
        return Err(format!("could not build well-known SID {kind}"));
    }
    Ok(buffer.as_mut_ptr() as *mut c_void)
}

fn set_dacl(path: &Path, directory: bool) -> Result<(), String> {
    let mut user_buffer = [0u8; TOKEN_USER_BYTES];
    let mut system_buffer = [0u8; SID_BYTES];
    let mut administrators_buffer = [0u8; SID_BYTES];
    let user = token_user_sid(&mut user_buffer)?;
    let system = well_known_sid(WinLocalSystemSid, &mut system_buffer)?;
    let administrators = well_known_sid(WinBuiltinAdministratorsSid, &mut administrators_buffer)?;

    // A u32 buffer keeps the ACL 4-byte aligned, as InitializeAcl requires.
    let mut storage = vec![0u32; ACL_BYTES / 4];
    let acl = storage.as_mut_ptr() as *mut ACL;
    if unsafe { InitializeAcl(acl, ACL_BYTES as u32, ACL_REVISION) } == 0 {
        return Err("could not start the ACL".to_owned());
    }
    let flags = if directory {
        CONTAINER_INHERIT_ACE | OBJECT_INHERIT_ACE
    } else {
        0
    };
    for sid in [user, system, administrators] {
        if unsafe { AddAccessAllowedAceEx(acl, ACL_REVISION, flags, FULL_CONTROL, sid) } == 0 {
            return Err("could not add an access rule".to_owned());
        }
    }

    let name = wide(&path.to_string_lossy());
    // Inherited rules are not carried over: this DACL replaces them.
    let status = unsafe {
        SetNamedSecurityInfoW(
            name.as_ptr(),
            SE_FILE_OBJECT,
            DACL_SECURITY_INFORMATION | PROTECTED_DACL_SECURITY_INFORMATION,
            std::ptr::null_mut(),
            std::ptr::null_mut(),
            acl,
            std::ptr::null(),
        )
    };
    if status != 0 {
        return Err(format!("could not set the state ACL (code {status})"));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use base64::Engine;
    use base64::engine::general_purpose::URL_SAFE_NO_PAD;
    use windows_sys::Win32::Foundation::LocalFree;
    use windows_sys::Win32::Security::Authorization::GetNamedSecurityInfoW;
    use windows_sys::Win32::Security::{
        AclSizeInformation, ACL_SIZE_INFORMATION, GetAclInformation, GetSecurityDescriptorControl,
        PSECURITY_DESCRIPTOR, SE_DACL_PROTECTED,
    };

    /// The DACL's control bits and rule count, read back from disk.
    fn aces(path: &Path) -> (u16, u32) {
        let name = wide(&path.to_string_lossy());
        let mut dacl: *mut ACL = std::ptr::null_mut();
        let mut descriptor: PSECURITY_DESCRIPTOR = std::ptr::null_mut();
        let status = unsafe {
            GetNamedSecurityInfoW(
                name.as_ptr(),
                SE_FILE_OBJECT,
                DACL_SECURITY_INFORMATION,
                std::ptr::null_mut(),
                std::ptr::null_mut(),
                &mut dacl,
                std::ptr::null_mut(),
                &mut descriptor,
            )
        };
        assert_eq!(status, 0, "GetNamedSecurityInfoW");
        let mut control = 0u16;
        let mut revision = 0u32;
        unsafe { GetSecurityDescriptorControl(descriptor, &mut control, &mut revision) };
        let mut size: ACL_SIZE_INFORMATION = unsafe { std::mem::zeroed() };
        let read = unsafe {
            GetAclInformation(
                dacl,
                &mut size as *mut ACL_SIZE_INFORMATION as *mut c_void,
                std::mem::size_of::<ACL_SIZE_INFORMATION>() as u32,
                AclSizeInformation,
            )
        };
        unsafe { LocalFree(descriptor as *mut c_void) };
        assert_eq!(read, 1, "GetAclInformation");
        (control, size.AceCount)
    }

    fn temp_dir(name: &str) -> PathBuf {
        let mut suffix = [0u8; 8];
        getrandom::getrandom(&mut suffix).unwrap();
        let path = std::env::temp_dir().join(format!(
            "openclaw-acl-{name}-{}",
            URL_SAFE_NO_PAD.encode(suffix)
        ));
        std::fs::create_dir(&path).unwrap();
        path
    }

    #[test]
    fn state_folder_has_three_rules_and_no_inheritance() {
        let dir = temp_dir("dir");
        restrict_dir(&dir).unwrap();
        let (control, count) = aces(&dir);
        assert_eq!(count, 3, "owner, SYSTEM and Administrators");
        assert_eq!(control & SE_DACL_PROTECTED, SE_DACL_PROTECTED);
        // A second call is a no-op, not a second set of rules.
        restrict_dir(&dir).unwrap();
        assert_eq!(aces(&dir), (control, 3));
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn log_file_has_three_rules_and_no_inheritance() {
        let dir = temp_dir("file");
        let file = dir.join("shell.log");
        std::fs::write(&file, "one line\n").unwrap();
        restrict_file(&file).unwrap();
        let (control, count) = aces(&file);
        assert_eq!(count, 3);
        assert_eq!(control & SE_DACL_PROTECTED, SE_DACL_PROTECTED);
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn inherited_rules_are_replaced_not_added() {
        let dir = temp_dir("inherited");
        // %TEMP% grants rules through inheritance; the folder starts with them.
        let (_, before) = aces(&dir);
        restrict_dir(&dir).unwrap();
        let (_, after) = aces(&dir);
        assert!(before > 3, "expected inherited rules, got {before}");
        assert_eq!(after, 3);
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn a_missing_path_reports_an_error() {
        let dir = temp_dir("missing");
        let absent = dir.join("not-there");
        assert!(restrict_dir(&absent).is_err());
        let _ = std::fs::remove_dir_all(dir);
    }
}
