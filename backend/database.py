"""
NeuroGuard 360 - SQLite Database Connection & Schema Management.
"""

from __future__ import annotations

import os
import sqlite3
from contextlib import contextmanager
from pathlib import Path
from typing import Iterator

DEFAULT_DB_PATH = Path(__file__).resolve().parent / "neuroguard360.db"


def get_db_path() -> Path:
    env_path = os.environ.get("NEUROGUARD_DB_PATH")
    return Path(env_path) if env_path else DEFAULT_DB_PATH


@contextmanager
def get_conn() -> Iterator[sqlite3.Connection]:
    conn = sqlite3.connect(get_db_path(), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_db() -> None:
    """Create all required tables if they do not already exist."""
    with get_conn() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                email TEXT UNIQUE NOT NULL,
                full_name TEXT NOT NULL,
                password_hash TEXT NOT NULL,
                role TEXT NOT NULL CHECK(role IN ('patient', 'caregiver', 'admin')),
                age INTEGER,
                notes TEXT DEFAULT '',
                is_active INTEGER NOT NULL DEFAULT 1,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS caregiver_links (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                patient_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                caregiver_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                relationship TEXT NOT NULL DEFAULT 'Authorized Caregiver',
                can_view_eeg INTEGER NOT NULL DEFAULT 1,
                can_view_diary INTEGER NOT NULL DEFAULT 1,
                created_at TEXT NOT NULL,
                UNIQUE(patient_id, caregiver_id)
            );

            CREATE TABLE IF NOT EXISTS eeg_analyses (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                source_label TEXT NOT NULL,
                is_simulated INTEGER NOT NULL DEFAULT 0,
                is_demo INTEGER NOT NULL DEFAULT 0,
                sampling_rate_hz REAL NOT NULL,
                duration_sec REAL NOT NULL,
                channels_json TEXT NOT NULL,
                prediction_category TEXT NOT NULL,
                confidence REAL NOT NULL,
                unusual_probability REAL NOT NULL,
                features_json TEXT NOT NULL,
                explanations_json TEXT NOT NULL,
                baseline_json TEXT NOT NULL,
                plain_explanation TEXT NOT NULL,
                next_steps_json TEXT NOT NULL,
                waveform_preview_json TEXT NOT NULL,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS physiological_logs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                recorded_at TEXT NOT NULL,
                heart_rate_bpm REAL NOT NULL,
                hrv_ms REAL,
                sleep_hours REAL NOT NULL,
                activity_minutes REAL NOT NULL,
                reported_stress INTEGER NOT NULL,
                stress_index REAL NOT NULL,
                notes TEXT DEFAULT '',
                is_demo INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS symptom_diary (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                occurred_at TEXT NOT NULL,
                symptoms TEXT NOT NULL,
                duration_minutes REAL NOT NULL,
                triggers TEXT DEFAULT '',
                sleep_quality INTEGER NOT NULL,
                medication_notes TEXT DEFAULT '',
                observations TEXT DEFAULT '',
                severity TEXT NOT NULL CHECK(severity IN ('Mild', 'Moderate', 'High')),
                is_demo INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS emergency_contacts (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                name TEXT NOT NULL,
                relationship TEXT NOT NULL,
                phone TEXT NOT NULL,
                email TEXT DEFAULT '',
                priority INTEGER NOT NULL DEFAULT 1,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS alerts (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                patient_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                alert_type TEXT NOT NULL,
                severity TEXT NOT NULL,
                title TEXT NOT NULL,
                message TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'acknowledged', 'resolved')),
                acknowledged_by INTEGER REFERENCES users(id),
                acknowledged_at TEXT,
                delivery_note TEXT NOT NULL,
                is_demo INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS caregiver_messages (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                patient_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                sender_role TEXT NOT NULL,
                sender_name TEXT NOT NULL,
                message TEXT NOT NULL,
                created_at TEXT NOT NULL
            );
            """
        )
