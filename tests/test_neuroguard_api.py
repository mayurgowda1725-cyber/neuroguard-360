"""
End-to-end automated pytest suite for NeuroGuard 360 Backend & ML Pipeline.
"""

from __future__ import annotations

import os
from pathlib import Path

import pytest
from fastapi.testclient import TestClient


@pytest.fixture()
def client(tmp_path: Path):
    db_file = tmp_path / "test_neuroguard.db"
    os.environ["NEUROGUARD_DB_PATH"] = str(db_file)

    from backend.main import app

    with TestClient(app) as tc:
        yield tc


def _login(tc: TestClient, email: str, password: str) -> str:
    res = tc.post("/api/auth/login", json={"email": email, "password": password})
    assert res.status_code == 200, res.text
    return res.json()["access_token"]


def test_health_and_demo_logins(client: TestClient):
    h = client.get("/api/health")
    assert h.status_code == 200
    body = h.json()
    assert body["application"] == "NeuroGuard 360"
    assert "not clinically validated" in body["model"]["provenance_and_limitations"].lower()

    for email, pw in [
        ("patient@neuroguard.demo", "DemoPatient@123"),
        ("caregiver@neuroguard.demo", "DemoCaregiver@123"),
        ("admin@neuroguard.demo", "DemoAdmin@123"),
    ]:
        tok = _login(client, email, pw)
        assert len(tok) > 20


def test_registration_and_rbac_isolation(client: TestClient):
    reg = client.post(
        "/api/auth/register",
        json={
            "email": "newpatient@example.com",
            "full_name": "Test Patient",
            "password": "StrongPassword1",
            "role": "patient",
            "age": 31,
        },
    )
    assert reg.status_code == 200, reg.text
    token = reg.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    # Fresh patient cannot access admin dashboard
    admin_res = client.get("/api/dashboard/admin", headers=headers)
    assert admin_res.status_code == 403

    # Fresh patient starts with 0 records
    dash = client.get("/api/dashboard/patient", headers=headers).json()
    assert dash["summary"]["total_eeg_analyses"] == 0
    assert dash["summary"]["total_phys_logs"] == 0


def test_eeg_csv_upload_sample_simulate_and_insufficient_gate(client: TestClient):
    token = _login(client, "patient@neuroguard.demo", "DemoPatient@123")
    headers = {"Authorization": f"Bearer {token}"}

    from ml.signal_processor import generate_synthetic_eeg

    # 1. Valid unusual spike-wave CSV upload
    csv_bytes, _ = generate_synthetic_eeg(profile="unusual_spike_wave", duration_sec=6.0, fs=256.0, seed=77)
    up_res = client.post(
        "/api/eeg/analyze-upload",
        headers=headers,
        files={"file": ("test_spike.csv", csv_bytes, "text/csv")},
        data={"sampling_rate_hz": "256", "notch_hz": "50"},
    )
    assert up_res.status_code == 200, up_res.text
    analysis = up_res.json()["analysis"]
    assert analysis["prediction_category"] == "Unusual pattern requiring attention"
    assert analysis["is_simulated"] is False
    assert len(analysis["feature_explanations"]) > 0

    # 2. Short noisy segment -> Insufficient data for analysis
    short_bytes, _ = generate_synthetic_eeg(profile="short_insufficient", duration_sec=0.8, fs=256.0, seed=88)
    short_res = client.post(
        "/api/eeg/analyze-upload",
        headers=headers,
        files={"file": ("too_short.csv", short_bytes, "text/csv")},
    )
    assert short_res.status_code == 200, short_res.text
    assert short_res.json()["analysis"]["prediction_category"] == "Insufficient data for analysis"

    # 3. Sample dataset analysis
    s_res = client.post("/api/eeg/analyze-sample", headers=headers, json={"sample_id": "resting_alpha_eeg"})
    assert s_res.status_code == 200, s_res.text
    assert s_res.json()["analysis"]["prediction_category"] == "No unusual pattern identified"

    # 4. Comparison between two stored records
    hist = client.get("/api/eeg/history", headers=headers).json()["analyses"]
    assert len(hist) >= 2
    cmp_res = client.get(f"/api/eeg/compare?id1={hist[0]['id']}&id2={hist[1]['id']}", headers=headers)
    assert cmp_res.status_code == 200
    assert len(cmp_res.json()["feature_deltas"]) > 0


def test_stress_monitor_diary_alerts_and_pdf_report(client: TestClient):
    p_token = _login(client, "patient@neuroguard.demo", "DemoPatient@123")
    c_token = _login(client, "caregiver@neuroguard.demo", "DemoCaregiver@123")
    p_headers = {"Authorization": f"Bearer {p_token}"}
    c_headers = {"Authorization": f"Bearer {c_token}"}

    # Physiological stress log
    log_res = client.post(
        "/api/stress/logs",
        headers=p_headers,
        json={
            "heart_rate_bpm": 88,
            "hrv_ms": 34,
            "sleep_hours": 5.2,
            "activity_minutes": 15,
            "reported_stress": 8,
            "notes": "Pytest stress entry",
        },
    )
    assert log_res.status_code == 200
    assert log_res.json()["log"]["stress_index"] > 50

    for rng in ["daily", "weekly", "monthly"]:
        r = client.get(f"/api/stress/logs?range={rng}", headers=p_headers)
        assert r.status_code == 200
        assert len(r.json()["chart_series"]) >= 1

    # Symptom diary CRUD
    d_create = client.post(
        "/api/diary",
        headers=p_headers,
        json={
            "occurred_at": "2026-12-17T10:15",
            "symptoms": "Brief aura and lightheadedness",
            "duration_minutes": 3.5,
            "triggers": "Lack of sleep",
            "sleep_quality": 4,
            "medication_notes": "Morning dose taken",
            "observations": "Recovered after rest",
            "severity": "Moderate",
        },
    )
    assert d_create.status_code == 200
    entry_id = d_create.json()["entry"]["id"]

    d_upd = client.put(
        f"/api/diary/{entry_id}",
        headers=p_headers,
        json={
            "occurred_at": "2026-12-17T10:15",
            "symptoms": "Brief aura and lightheadedness (updated)",
            "duration_minutes": 4.0,
            "triggers": "Lack of sleep",
            "sleep_quality": 5,
            "medication_notes": "Morning dose taken",
            "observations": "Updated note",
            "severity": "Mild",
        },
    )
    assert d_upd.status_code == 200
    assert d_upd.json()["entry"]["severity"] == "Mild"

    d_del = client.delete(f"/api/diary/{entry_id}", headers=p_headers)
    assert d_del.status_code == 200

    # Emergency contact & SOS alert + Caregiver resolution
    c_add = client.post(
        "/api/contacts",
        headers=p_headers,
        json={"name": "Elena Test", "relationship": "Sister", "phone": "+1-555-0177", "email": "elena@example.org", "priority": 1},
    )
    assert c_add.status_code == 200

    sos = client.post("/api/alerts/emergency", headers=p_headers, json={"message": "Need check-in call"})
    assert sos.status_code == 200
    alert_id = sos.json()["alert"]["id"]
    assert "not configured" in sos.json()["alert"]["delivery_note"].lower()

    cg_dash = client.get("/api/dashboard/caregiver", headers=c_headers)
    assert cg_dash.status_code == 200
    assert len(cg_dash.json()["authorized_patients"]) >= 1

    resolve = client.patch(f"/api/alerts/{alert_id}", headers=c_headers, json={"status": "resolved"})
    assert resolve.status_code == 200
    assert resolve.json()["alert"]["status"] == "resolved"

    # PDF Report & Exports
    pdf = client.get("/api/reports/pdf", headers=p_headers)
    assert pdf.status_code == 200
    assert pdf.content[:4] == b"%PDF"

    csv_exp = client.get("/api/export/csv?dataset=phys", headers=p_headers)
    assert csv_exp.status_code == 200
    assert "heart_rate_bpm" in csv_exp.text
