use serde_json::Value;
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};

const MAX_PROJECT_BYTES: u64 = 25 * 1024 * 1024;
static TEMP_FILE_SEQUENCE: AtomicU64 = AtomicU64::new(0);

fn validate_project_path(path: &Path) -> Result<(), String> {
    let has_project_extension = path
        .extension()
        .and_then(|extension| extension.to_str())
        .map(|extension| extension.eq_ignore_ascii_case("netlab"))
        .unwrap_or(false);
    if !has_project_extension {
        return Err("NETLAB DC project files must use the .netlab extension.".to_string());
    }
    Ok(())
}

fn validate_project_header(contents: &str) -> Result<(), String> {
    let value: Value =
        serde_json::from_str(contents).map_err(|error| format!("Invalid project JSON: {error}"))?;
    if value.get("format").and_then(Value::as_str) != Some("netlab-dc-project") {
        return Err("The file is not a NETLAB DC project.".to_string());
    }
    match value.get("schemaVersion").and_then(Value::as_f64) {
        Some(1.0) | Some(2.0) | Some(3.0) | Some(4.0) | Some(5.0) | Some(6.0) | Some(7.0) => Ok(()),
        Some(version) => Err(format!(
            "Unsupported project schema version {version}; this application supports versions 1, 2, 3, 4, 5, 6, and 7."
        )),
        None => Err("Project is missing a numeric schemaVersion.".to_string()),
    }
}

fn atomic_write(path: &Path, contents: &[u8]) -> Result<(), String> {
    let parent = path
        .parent()
        .filter(|parent| !parent.as_os_str().is_empty())
        .unwrap_or_else(|| Path::new("."));

    for _ in 0..8 {
        let sequence = TEMP_FILE_SEQUENCE.fetch_add(1, Ordering::Relaxed);
        let temporary_path = parent.join(format!(
            ".netlab-dc-{}-{sequence}.tmp",
            std::process::id()
        ));
        let mut temporary_file = match OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&temporary_path)
        {
            Ok(file) => file,
            Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(error) => {
                return Err(format!(
                    "Unable to create a temporary project file: {error}"
                ));
            }
        };

        let write_result = temporary_file
            .write_all(contents)
            .and_then(|()| temporary_file.sync_all());
        drop(temporary_file);
        if let Err(error) = write_result {
            let cleanup_error = fs::remove_file(&temporary_path).err();
            let suffix = cleanup_error
                .map(|cleanup| format!("; temporary file cleanup also failed: {cleanup}"))
                .unwrap_or_default();
            return Err(format!("Unable to write the project file: {error}{suffix}"));
        }

        if let Err(error) = fs::rename(&temporary_path, path) {
            let cleanup_error = fs::remove_file(&temporary_path).err();
            let suffix = cleanup_error
                .map(|cleanup| format!("; temporary file cleanup also failed: {cleanup}"))
                .unwrap_or_default();
            return Err(format!(
                "Unable to replace the project file: {error}{suffix}"
            ));
        }
        return Ok(());
    }

    Err("Unable to allocate a unique temporary project file.".to_string())
}

fn save_project(path: &Path, contents: &str) -> Result<(), String> {
    validate_project_path(path)?;
    if contents.len() as u64 > MAX_PROJECT_BYTES {
        return Err("Project files must not exceed 25 MB.".to_string());
    }
    validate_project_header(contents)?;
    atomic_write(path, contents.as_bytes())
}

#[tauri::command]
fn read_project_file(path: String) -> Result<String, String> {
    let path = PathBuf::from(path);
    validate_project_path(&path)?;
    let metadata = fs::metadata(&path)
        .map_err(|error| format!("Unable to access the selected project file: {error}"))?;
    if !metadata.is_file() {
        return Err("The selected project path is not a file.".to_string());
    }
    if metadata.len() > MAX_PROJECT_BYTES {
        return Err("Project files must not exceed 25 MB.".to_string());
    }
    let contents = fs::read_to_string(&path)
        .map_err(|error| format!("Unable to read the selected project file: {error}"))?;
    validate_project_header(&contents)?;
    Ok(contents)
}

#[tauri::command]
fn write_project_file(path: String, contents: String) -> Result<(), String> {
    save_project(&PathBuf::from(path), &contents)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            read_project_file,
            write_project_file
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[cfg(test)]
mod tests {
    use super::{atomic_write, save_project, validate_project_header};
    use std::fs;
    use std::path::{Path, PathBuf};
    use std::sync::atomic::{AtomicU64, Ordering};

    static TEST_DIRECTORY_SEQUENCE: AtomicU64 = AtomicU64::new(0);

    struct TestDirectory(PathBuf);

    impl TestDirectory {
        fn new() -> Self {
            let sequence = TEST_DIRECTORY_SEQUENCE.fetch_add(1, Ordering::Relaxed);
            let path = std::env::temp_dir().join(format!(
                "netlab-dc-tests-{}-{sequence}",
                std::process::id()
            ));
            fs::create_dir(&path).expect("create isolated test directory");
            Self(path)
        }

        fn path(&self) -> &Path {
            &self.0
        }
    }

    impl Drop for TestDirectory {
        fn drop(&mut self) {
            fs::remove_dir_all(&self.0).expect("remove isolated test directory");
        }
    }

    #[test]
    fn atomic_write_replaces_existing_file_with_complete_content() {
        let directory = TestDirectory::new();
        let destination = directory.path().join("project.netlab");
        fs::write(&destination, "old content").expect("write starting content");

        atomic_write(&destination, b"new content").expect("replace project content");

        assert_eq!(
            fs::read_to_string(destination).expect("read replaced file"),
            "new content"
        );
    }

    #[test]
    fn invalid_project_does_not_replace_the_existing_file() {
        let directory = TestDirectory::new();
        let destination = directory.path().join("project.netlab");
        fs::write(&destination, "original").expect("write starting content");

        let validation = save_project(
            &destination,
            r#"{"format":"other","schemaVersion":1}"#,
        );
        assert!(validation.is_err());
        assert_eq!(
            fs::read_to_string(destination).expect("read original file"),
            "original"
        );
    }

    #[test]
    fn unsupported_schema_version_has_a_specific_error() {
        let error = validate_project_header(
            r#"{"format":"netlab-dc-project","schemaVersion":99}"#,
        )
        .expect_err("future schema version must be rejected");

        assert!(error.contains("Unsupported project schema version 99"));
    }

    #[test]
    fn integer_valued_json_schema_versions_are_accepted() {
        assert!(validate_project_header(
            r#"{"format":"netlab-dc-project","schemaVersion":1.0}"#
        )
        .is_ok());
        assert!(validate_project_header(
            r#"{"format":"netlab-dc-project","schemaVersion":2}"#
        )
        .is_ok());
        assert!(validate_project_header(
            r#"{"format":"netlab-dc-project","schemaVersion":3}"#
        )
        .is_ok());
        assert!(validate_project_header(
            r#"{"format":"netlab-dc-project","schemaVersion":4}"#
        )
        .is_ok());
        assert!(validate_project_header(
            r#"{"format":"netlab-dc-project","schemaVersion":5}"#
        )
        .is_ok());
        assert!(validate_project_header(
            r#"{"format":"netlab-dc-project","schemaVersion":6}"#
        )
        .is_ok());
        assert!(validate_project_header(
            r#"{"format":"netlab-dc-project","schemaVersion":7}"#
        )
        .is_ok());
    }
}
