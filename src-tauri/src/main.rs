use chrono::Utc;
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{
    collections::BTreeMap,
    fs,
    path::{Path, PathBuf},
};
use tauri::{api::dialog::blocking::FileDialogBuilder, AppHandle};

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct QueueFilters {
    mode: String,
    lab: Option<String>,
    student_id: Option<i64>,
    status: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SaveGradePayload {
    submission_id: i64,
    raw_score: f64,
    late_weeks: f64,
    penalty_per_week: f64,
    comment: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct GradeRecord {
    id: Option<i64>,
    submission_id: i64,
    raw_score: f64,
    late_weeks: f64,
    penalty_per_week: f64,
    penalty: f64,
    final_score: f64,
    comment: String,
    updated_at: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct SubmissionRecord {
    id: i64,
    student_id: i64,
    student_name: String,
    group_id: i64,
    group_name: String,
    assignment_lab: String,
    version_number: Option<i64>,
    notebook_path: Option<String>,
    status: String,
    grade: Option<GradeRecord>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct ReportRow {
    student_name: String,
    group_name: String,
    assignment_lab: String,
    notebook_path: Option<String>,
    raw_score: Option<f64>,
    late_weeks: f64,
    penalty: f64,
    final_score: Option<f64>,
    comment: String,
    graded_at: Option<String>,
    status: String,
}

#[tauri::command]
fn select_root_folder() -> Option<String> {
    FileDialogBuilder::new().pick_folder().map(|path| path.to_string_lossy().to_string())
}

#[tauri::command]
fn scan_submissions(app: AppHandle, root_path: String) -> Result<Vec<SubmissionRecord>, String> {
    let conn = connection(&app)?;
    migrate(&conn)?;
    set_setting(&conn, "root_path", &root_path)?;

    let root = PathBuf::from(root_path);
    if !root.is_dir() {
        return Err("Wybrana ścieżka nie jest folderem.".to_string());
    }

    for group_entry in read_dirs(&root)? {
        if !group_entry.path().is_dir() {
            continue;
        }
        let group_folder = file_name(&group_entry.path())?;
        if !is_lab_name(&group_folder) {
            continue;
        }
        let group_id = upsert_group(&conn, &group_folder, &group_folder)?;

        for student_entry in read_dirs(&group_entry.path())? {
            if !student_entry.path().is_dir() {
                continue;
            }
            let student_folder = file_name(&student_entry.path())?;
            let student_name = student_folder.replace('_', " ");
            let student_id = upsert_student(&conn, &student_name, &student_folder)?;

            for lab_entry in read_dirs(&student_entry.path())? {
                if !lab_entry.path().is_dir() {
                    continue;
                }
                let assignment_lab = file_name(&lab_entry.path())?;
                if !is_lab_name(&assignment_lab) {
                    continue;
                }
                let (version_number, notebook_path, status) = find_latest_notebook(&lab_entry.path())?;
                upsert_submission(
                    &conn,
                    student_id,
                    group_id,
                    &assignment_lab,
                    version_number,
                    notebook_path.as_deref(),
                    &status,
                )?;
            }
        }
    }

    query_submissions(&conn, &QueueFilters { mode: "by_lab".to_string(), lab: None, student_id: None, status: None })
}

#[tauri::command]
fn get_queue(app: AppHandle, filters: QueueFilters) -> Result<Vec<SubmissionRecord>, String> {
    let conn = connection(&app)?;
    migrate(&conn)?;
    query_submissions(&conn, &filters)
}

#[tauri::command]
fn get_notebook(path: String) -> Result<Value, String> {
    let raw = fs::read_to_string(path).map_err(|error| format!("Nie można odczytać notebooka: {error}"))?;
    serde_json::from_str(&raw).map_err(|error| format!("Niepoprawny JSON notebooka: {error}"))
}

#[tauri::command]
fn save_grade(app: AppHandle, payload: SaveGradePayload) -> Result<SubmissionRecord, String> {
    let conn = connection(&app)?;
    migrate(&conn)?;
    let raw_score = payload.raw_score.clamp(0.0, 10.0);
    let late_weeks = payload.late_weeks.max(0.0);
    let penalty_per_week = payload.penalty_per_week.max(0.0);
    let penalty = late_weeks * penalty_per_week;
    let final_score = (raw_score - penalty).max(0.0);
    let now = Utc::now().to_rfc3339();

    conn.execute(
        "INSERT INTO grades (submission_id, raw_score, late_weeks, penalty_per_week, penalty, final_score, comment, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?8)
         ON CONFLICT(submission_id) DO UPDATE SET
           raw_score = excluded.raw_score,
           late_weeks = excluded.late_weeks,
           penalty_per_week = excluded.penalty_per_week,
           penalty = excluded.penalty,
           final_score = excluded.final_score,
           comment = excluded.comment,
           updated_at = excluded.updated_at",
        params![payload.submission_id, raw_score, late_weeks, penalty_per_week, penalty, final_score, payload.comment, now],
    )
    .map_err(|error| error.to_string())?;

    conn.execute("UPDATE submissions SET status = 'graded', updated_at = ?1 WHERE id = ?2", params![now, payload.submission_id])
        .map_err(|error| error.to_string())?;

    query_submission_by_id(&conn, payload.submission_id)
}

#[tauri::command]
fn get_reports(app: AppHandle, scope: String, id: Option<i64>) -> Result<Vec<ReportRow>, String> {
    let conn = connection(&app)?;
    migrate(&conn)?;
    query_reports(&conn, &scope, id)
}

#[tauri::command]
fn export_report(app: AppHandle, scope: String, format: String, id: Option<i64>) -> Result<String, String> {
    let conn = connection(&app)?;
    migrate(&conn)?;
    let rows = query_reports(&conn, &scope, id)?;
    let extension = if format == "json" { "json" } else { "csv" };
    let target = FileDialogBuilder::new()
        .set_file_name(&format!("grading-report.{extension}"))
        .save_file()
        .ok_or_else(|| "Anulowano eksport.".to_string())?;

    if format == "json" {
        let body = serde_json::to_string_pretty(&rows).map_err(|error| error.to_string())?;
        fs::write(&target, body).map_err(|error| error.to_string())?;
    } else {
        let mut writer = csv::Writer::from_path(&target).map_err(|error| error.to_string())?;
        for row in rows {
            writer.serialize(row).map_err(|error| error.to_string())?;
        }
        writer.flush().map_err(|error| error.to_string())?;
    }

    Ok(target.to_string_lossy().to_string())
}

fn connection(app: &AppHandle) -> Result<Connection, String> {
    let app_dir = app
        .path_resolver()
        .app_data_dir()
        .ok_or_else(|| "Nie można ustalić katalogu danych aplikacji.".to_string())?;
    fs::create_dir_all(&app_dir).map_err(|error| error.to_string())?;
    Connection::open(app_dir.join("grading.sqlite3")).map_err(|error| error.to_string())
}

fn migrate(conn: &Connection) -> Result<(), String> {
    conn.execute_batch(
        "
        PRAGMA foreign_keys = ON;
        CREATE TABLE IF NOT EXISTS students (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          display_name TEXT NOT NULL,
          folder_name TEXT NOT NULL UNIQUE
        );
        CREATE TABLE IF NOT EXISTS lab_groups (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL,
          folder_name TEXT NOT NULL UNIQUE
        );
        CREATE TABLE IF NOT EXISTS submissions (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          student_id INTEGER NOT NULL REFERENCES students(id),
          group_id INTEGER NOT NULL REFERENCES lab_groups(id),
          assignment_lab TEXT NOT NULL,
          version_number INTEGER,
          notebook_path TEXT,
          status TEXT NOT NULL DEFAULT 'ungraded',
          created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
          updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
          UNIQUE(student_id, group_id, assignment_lab)
        );
        CREATE TABLE IF NOT EXISTS grades (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          submission_id INTEGER NOT NULL UNIQUE REFERENCES submissions(id) ON DELETE CASCADE,
          raw_score REAL NOT NULL,
          late_weeks REAL NOT NULL DEFAULT 0,
          penalty_per_week REAL NOT NULL DEFAULT 1,
          penalty REAL NOT NULL DEFAULT 0,
          final_score REAL NOT NULL,
          comment TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS settings (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL
        );
        ",
    )
    .map_err(|error| error.to_string())
}

fn set_setting(conn: &Connection, key: &str, value: &str) -> Result<(), String> {
    conn.execute(
        "INSERT INTO settings (key, value) VALUES (?1, ?2)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![key, value],
    )
    .map(|_| ())
    .map_err(|error| error.to_string())
}

fn read_dirs(path: &Path) -> Result<Vec<fs::DirEntry>, String> {
    let mut entries = fs::read_dir(path)
        .map_err(|error| format!("Nie można odczytać folderu {}: {error}", path.display()))?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|error| error.to_string())?;
    entries.sort_by_key(|entry| entry.file_name());
    Ok(entries)
}

fn file_name(path: &Path) -> Result<String, String> {
    path.file_name()
        .map(|name| name.to_string_lossy().to_string())
        .ok_or_else(|| format!("Nie można odczytać nazwy folderu {}", path.display()))
}

fn is_lab_name(value: &str) -> bool {
    let lower = value.to_lowercase();
    lower.strip_prefix("lab").is_some_and(|suffix| !suffix.is_empty() && suffix.chars().all(|char| char.is_ascii_digit()))
}

fn version_number(value: &str) -> Option<i64> {
    value
        .to_lowercase()
        .strip_prefix("wersja")
        .map(str::trim)
        .and_then(|suffix| suffix.parse::<i64>().ok())
}

fn find_latest_notebook(lab_path: &Path) -> Result<(Option<i64>, Option<String>, String), String> {
    let mut versions = BTreeMap::new();
    for entry in read_dirs(lab_path)? {
        if !entry.path().is_dir() {
            continue;
        }
        if let Some(number) = version_number(&file_name(&entry.path())?) {
            versions.insert(number, entry.path());
        }
    }

    let Some((version, version_path)) = versions.into_iter().next_back() else {
        return Ok((None, None, "missing_file".to_string()));
    };

    let notebook = read_dirs(&version_path)?
        .into_iter()
        .find(|entry| entry.path().extension().is_some_and(|extension| extension == "ipynb"))
        .map(|entry| entry.path().to_string_lossy().to_string());

    let status = if notebook.is_some() { "ungraded" } else { "missing_file" };
    Ok((Some(version), notebook, status.to_string()))
}

fn upsert_student(conn: &Connection, display_name: &str, folder_name: &str) -> Result<i64, String> {
    conn.execute(
        "INSERT INTO students (display_name, folder_name) VALUES (?1, ?2)
         ON CONFLICT(folder_name) DO UPDATE SET display_name = excluded.display_name",
        params![display_name, folder_name],
    )
    .map_err(|error| error.to_string())?;
    conn.query_row("SELECT id FROM students WHERE folder_name = ?1", params![folder_name], |row| row.get(0))
        .map_err(|error| error.to_string())
}

fn upsert_group(conn: &Connection, name: &str, folder_name: &str) -> Result<i64, String> {
    conn.execute(
        "INSERT INTO lab_groups (name, folder_name) VALUES (?1, ?2)
         ON CONFLICT(folder_name) DO UPDATE SET name = excluded.name",
        params![name, folder_name],
    )
    .map_err(|error| error.to_string())?;
    conn.query_row("SELECT id FROM lab_groups WHERE folder_name = ?1", params![folder_name], |row| row.get(0))
        .map_err(|error| error.to_string())
}

fn upsert_submission(
    conn: &Connection,
    student_id: i64,
    group_id: i64,
    assignment_lab: &str,
    version_number: Option<i64>,
    notebook_path: Option<&str>,
    scan_status: &str,
) -> Result<(), String> {
    let existing_status: Option<String> = conn
        .query_row(
            "SELECT status FROM submissions WHERE student_id = ?1 AND group_id = ?2 AND assignment_lab = ?3",
            params![student_id, group_id, assignment_lab],
            |row| row.get(0),
        )
        .optional()
        .map_err(|error| error.to_string())?;
    let status = if existing_status.as_deref() == Some("graded") && scan_status != "missing_file" {
        "graded"
    } else {
        scan_status
    };

    conn.execute(
        "INSERT INTO submissions (student_id, group_id, assignment_lab, version_number, notebook_path, status)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)
         ON CONFLICT(student_id, group_id, assignment_lab) DO UPDATE SET
           version_number = excluded.version_number,
           notebook_path = excluded.notebook_path,
           status = excluded.status,
           updated_at = CURRENT_TIMESTAMP",
        params![student_id, group_id, assignment_lab, version_number, notebook_path, status],
    )
    .map(|_| ())
    .map_err(|error| error.to_string())
}

fn query_submissions(conn: &Connection, filters: &QueueFilters) -> Result<Vec<SubmissionRecord>, String> {
    let mut records = query_all_submissions(conn)?;
    if filters.mode == "by_lab" {
        if let Some(lab) = &filters.lab {
            records.retain(|record| &record.assignment_lab == lab);
        }
        records.sort_by(|a, b| {
            a.assignment_lab
                .cmp(&b.assignment_lab)
                .then_with(|| a.group_name.cmp(&b.group_name))
                .then_with(|| a.student_name.cmp(&b.student_name))
        });
    } else {
        if let Some(student_id) = filters.student_id {
            records.retain(|record| record.student_id == student_id);
        }
        records.sort_by(|a, b| {
            a.student_name
                .cmp(&b.student_name)
                .then_with(|| a.assignment_lab.cmp(&b.assignment_lab))
                .then_with(|| a.group_name.cmp(&b.group_name))
        });
    }
    if let Some(status) = &filters.status {
        if status == "late" {
            records.retain(|record| record.grade.as_ref().is_some_and(|grade| grade.late_weeks > 0.0));
        } else if status != "all" {
            records.retain(|record| &record.status == status);
        }
    }
    Ok(records)
}

fn query_submission_by_id(conn: &Connection, id: i64) -> Result<SubmissionRecord, String> {
    query_all_submissions(conn)?
        .into_iter()
        .find(|record| record.id == id)
        .ok_or_else(|| "Nie znaleziono zgłoszenia.".to_string())
}

fn query_all_submissions(conn: &Connection) -> Result<Vec<SubmissionRecord>, String> {
    let mut stmt = conn
        .prepare(
            "
            SELECT s.id, st.id, st.display_name, g.id, g.name, s.assignment_lab, s.version_number,
                   s.notebook_path, s.status, gr.id, gr.raw_score, gr.late_weeks, gr.penalty_per_week,
                   gr.penalty, gr.final_score, gr.comment, gr.updated_at
            FROM submissions s
            JOIN students st ON st.id = s.student_id
            JOIN lab_groups g ON g.id = s.group_id
            LEFT JOIN grades gr ON gr.submission_id = s.id
            ",
        )
        .map_err(|error| error.to_string())?;

    let rows = stmt
        .query_map([], |row| {
            let grade_id: Option<i64> = row.get(9)?;
            Ok(SubmissionRecord {
                id: row.get(0)?,
                student_id: row.get(1)?,
                student_name: row.get(2)?,
                group_id: row.get(3)?,
                group_name: row.get(4)?,
                assignment_lab: row.get(5)?,
                version_number: row.get(6)?,
                notebook_path: row.get(7)?,
                status: row.get(8)?,
                grade: grade_id.map(|id| GradeRecord {
                    id: Some(id),
                    submission_id: row.get(0).unwrap_or_default(),
                    raw_score: row.get(10).unwrap_or_default(),
                    late_weeks: row.get(11).unwrap_or_default(),
                    penalty_per_week: row.get(12).unwrap_or_default(),
                    penalty: row.get(13).unwrap_or_default(),
                    final_score: row.get(14).unwrap_or_default(),
                    comment: row.get(15).unwrap_or_default(),
                    updated_at: row.get(16).ok(),
                }),
            })
        })
        .map_err(|error| error.to_string())?;

    rows.collect::<Result<Vec<_>, _>>().map_err(|error| error.to_string())
}

fn query_reports(conn: &Connection, scope: &str, id: Option<i64>) -> Result<Vec<ReportRow>, String> {
    let mut rows: Vec<ReportRow> = query_all_submissions(conn)?
        .into_iter()
        .map(|submission| {
            let grade = submission.grade;
            ReportRow {
                student_name: submission.student_name,
                group_name: submission.group_name,
                assignment_lab: submission.assignment_lab,
                notebook_path: submission.notebook_path,
                raw_score: grade.as_ref().map(|value| value.raw_score),
                late_weeks: grade.as_ref().map_or(0.0, |value| value.late_weeks),
                penalty: grade.as_ref().map_or(0.0, |value| value.penalty),
                final_score: grade.as_ref().map(|value| value.final_score),
                comment: grade.as_ref().map_or_else(String::new, |value| value.comment.clone()),
                graded_at: grade.and_then(|value| value.updated_at),
                status: submission.status,
            }
        })
        .collect();

    if let Some(id) = id {
        if scope == "student" {
            let student_name: Option<String> = conn
                .query_row("SELECT display_name FROM students WHERE id = ?1", params![id], |row| row.get(0))
                .optional()
                .map_err(|error| error.to_string())?;
            if let Some(student_name) = student_name {
                rows.retain(|row| row.student_name == student_name);
            }
        }
        if scope == "group" {
            let group_name: Option<String> = conn
                .query_row("SELECT name FROM lab_groups WHERE id = ?1", params![id], |row| row.get(0))
                .optional()
                .map_err(|error| error.to_string())?;
            if let Some(group_name) = group_name {
                rows.retain(|row| row.group_name == group_name);
            }
        }
    }
    Ok(rows)
}

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            select_root_folder,
            scan_submissions,
            get_queue,
            get_notebook,
            save_grade,
            get_reports,
            export_report
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
