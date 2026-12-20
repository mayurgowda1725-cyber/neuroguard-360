"""
NeuroGuard 360 - Downloadable Health Report PDF Generator (ReportLab).
"""

from __future__ import annotations

import io
from datetime import datetime, timezone
from typing import Any, Dict, List

from reportlab.lib import colors
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle


def build_health_report_pdf(
    patient: Dict[str, Any],
    summary: Dict[str, Any],
    eeg_analyses: List[Dict[str, Any]],
    phys_logs: List[Dict[str, Any]],
    diary_entries: List[Dict[str, Any]],
    alerts: List[Dict[str, Any]],
) -> bytes:
    """Render a comprehensive, non-diagnostic neurological monitoring PDF report."""
    buffer = io.BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=letter,
        rightMargin=0.6 * inch,
        leftMargin=0.6 * inch,
        topMargin=0.6 * inch,
        bottomMargin=0.6 * inch,
        title=f"NeuroGuard 360 Health Report - {patient.get('full_name', 'Patient')}",
    )

    styles = getSampleStyleSheet()
    title_style = ParagraphStyle(
        "NGTitle",
        parent=styles["Heading1"],
        fontSize=20,
        textColor=colors.HexColor("#0e7490"),
        spaceAfter=4,
    )
    subtitle_style = ParagraphStyle(
        "NGSub",
        parent=styles["Normal"],
        fontSize=9.5,
        textColor=colors.HexColor("#475569"),
        spaceAfter=12,
    )
    h2_style = ParagraphStyle(
        "NGH2",
        parent=styles["Heading2"],
        fontSize=13,
        textColor=colors.HexColor("#0f172a"),
        spaceBefore=12,
        spaceAfter=6,
    )
    body_style = ParagraphStyle(
        "NGBody",
        parent=styles["Normal"],
        fontSize=9.5,
        leading=13.5,
        textColor=colors.HexColor("#1e293b"),
    )
    disclaimer_style = ParagraphStyle(
        "NGDisc",
        parent=styles["Normal"],
        fontSize=8.5,
        leading=12,
        backColor=colors.HexColor("#f1f5f9"),
        borderPadding=8,
        textColor=colors.HexColor("#334155"),
    )

    story: List[Any] = []

    story.append(Paragraph("NeuroGuard 360 — Neurological Monitoring Health Report", title_style))
    generated_str = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    story.append(
        Paragraph(
            f"Generated: {generated_str} | Research & Educational Prototype Report (Non-Diagnostic)",
            subtitle_style,
        )
    )

    story.append(
        Paragraph(
            "<b>Important Notice:</b> NeuroGuard 360 is a research and educational monitoring prototype. "
            "It is NOT a medical diagnostic device and cannot confirm, diagnose, or predict seizures or neurological disorders. "
            "Always review physiological and EEG records with a qualified healthcare professional.",
            disclaimer_style,
        )
    )
    story.append(Spacer(1, 10))

    # 1. Patient Info & Summary
    story.append(Paragraph("1. Patient Profile & Monitoring Summary", h2_style))
    profile_rows = [
        ["Patient Name", patient.get("full_name", "-"), "Account Email", patient.get("email", "-")],
        ["Age", str(patient.get("age") or "Not specified"), "Total EEG Analyses", str(summary.get("total_eeg_analyses", 0))],
        ["Unusual EEG Findings", str(summary.get("unusual_eeg_count", 0)), "Physiological Logs", str(summary.get("total_phys_logs", 0))],
        ["Latest Stress Index", f"{summary.get('latest_stress_index', 'N/A')} / 100", "Symptom Diary Entries", str(summary.get("total_diary_entries", 0))],
        ["Active Alerts", str(summary.get("active_alerts", 0)), "Avg Sleep Duration", f"{summary.get('avg_sleep_hours', 'N/A')} hrs"],
    ]
    t_profile = Table(profile_rows, colWidths=[1.5 * inch, 2.0 * inch, 1.6 * inch, 2.1 * inch])
    t_profile.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (0, -1), colors.HexColor("#e2e8f0")),
                ("BACKGROUND", (2, 0), (2, -1), colors.HexColor("#e2e8f0")),
                ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
                ("FONTNAME", (2, 0), (2, -1), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 8.5),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#cbd5e1")),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("PADDING", (0, 0), (-1, -1), 5),
            ]
        )
    )
    story.append(t_profile)

    # 2. Recent EEG Signal Analysis Results & AI Explanations
    story.append(Paragraph("2. Recent EEG Signal Analyses & AI Explanations", h2_style))
    if not eeg_analyses:
        story.append(Paragraph("No EEG signal analyses recorded yet.", body_style))
    else:
        eeg_table_data = [["Date (UTC)", "Source", "Pattern Category", "Confidence", "Dominant Hz / Line Len"]]
        for item in eeg_analyses[:6]:
            feats = item.get("features", {})
            sim_tag = " [Simulated]" if item.get("is_simulated") else ""
            eeg_table_data.append(
                [
                    str(item.get("created_at", ""))[:16].replace("T", " "),
                    f"{item.get('source_label', '')[:24]}{sim_tag}",
                    item.get("prediction_category", ""),
                    f"{item.get('confidence', 0):.1f}%",
                    f"{feats.get('peak_freq_hz', '-')} Hz / {feats.get('line_length', '-')}",
                ]
            )
        t_eeg = Table(eeg_table_data, colWidths=[1.15 * inch, 1.85 * inch, 2.0 * inch, 0.8 * inch, 1.4 * inch])
        t_eeg.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0f172a")),
                    ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                    ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                    ("FONTSIZE", (0, 0), (-1, -1), 8),
                    ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#cbd5e1")),
                    ("PADDING", (0, 0), (-1, -1), 4),
                ]
            )
        )
        story.append(t_eeg)
        story.append(Spacer(1, 6))
        latest = eeg_analyses[0]
        story.append(
            Paragraph(
                f"<b>Latest AI Explanation ({latest.get('source_label')}):</b> {latest.get('plain_explanation', '')}",
                body_style,
            )
        )

    # 3. Physiological & Neurological Stress Trends
    story.append(Paragraph("3. Physiological & Neurological Stress Measurements", h2_style))
    if not phys_logs:
        story.append(Paragraph("No physiological stress measurements logged yet.", body_style))
    else:
        phys_rows = [["Date", "Heart Rate", "HRV (ms)", "Sleep (hrs)", "Activity (min)", "Stress (1-10)", "Stress Index"]]
        for log in phys_logs[:8]:
            phys_rows.append(
                [
                    str(log.get("recorded_at", ""))[:10],
                    f"{log.get('heart_rate_bpm', '-')} bpm",
                    str(log.get("hrv_ms") if log.get("hrv_ms") is not None else "N/A"),
                    f"{log.get('sleep_hours', '-')} h",
                    f"{log.get('activity_minutes', '-')} m",
                    str(log.get("reported_stress", "-")),
                    f"{log.get('stress_index', '-')} / 100",
                ]
            )
        t_phys = Table(phys_rows, colWidths=[1.05 * inch, 1.0 * inch, 0.85 * inch, 0.9 * inch, 1.05 * inch, 1.0 * inch, 1.35 * inch])
        t_phys.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1e293b")),
                    ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                    ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                    ("FONTSIZE", (0, 0), (-1, -1), 8),
                    ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#cbd5e1")),
                    ("PADDING", (0, 0), (-1, -1), 4),
                ]
            )
        )
        story.append(t_phys)

    # 4. Symptom Diary Summary
    story.append(Paragraph("4. Seizure & Symptom Diary Summary", h2_style))
    if not diary_entries:
        story.append(Paragraph("No symptom diary entries recorded yet.", body_style))
    else:
        diary_rows = [["Date/Time", "Severity", "Duration", "Symptoms", "Triggers", "Medication / Notes"]]
        for entry in diary_entries[:8]:
            diary_rows.append(
                [
                    str(entry.get("occurred_at", ""))[:16].replace("T", " "),
                    entry.get("severity", ""),
                    f"{entry.get('duration_minutes', 0)} min",
                    entry.get("symptoms", "")[:32],
                    (entry.get("triggers") or "-")[:22],
                    (entry.get("medication_notes") or entry.get("observations") or "-")[:28],
                ]
            )
        t_diary = Table(diary_rows, colWidths=[1.1 * inch, 0.7 * inch, 0.75 * inch, 1.6 * inch, 1.3 * inch, 1.75 * inch])
        t_diary.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#312e81")),
                    ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                    ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                    ("FONTSIZE", (0, 0), (-1, -1), 8),
                    ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#cbd5e1")),
                    ("PADDING", (0, 0), (-1, -1), 4),
                ]
            )
        )
        story.append(t_diary)

    # 5. Important Observations & Alerts
    story.append(Paragraph("5. Important Observations & Recent Alerts", h2_style))
    obs_lines: List[str] = []
    if summary.get("unusual_eeg_count", 0) > 0:
        obs_lines.append(
            f"- {summary['unusual_eeg_count']} EEG recording(s) were flagged as 'Unusual pattern requiring attention'. Share raw recordings and this report with a neurologist."
        )
    if summary.get("avg_sleep_hours") is not None and float(summary["avg_sleep_hours"]) < 6.5:
        obs_lines.append(
            f"- Average recorded sleep duration is {summary['avg_sleep_hours']} hours, which may contribute to elevated neurological stress markers."
        )
    if alerts:
        obs_lines.append(
            f"- {len(alerts)} alert event(s) logged in history; latest status: {alerts[0].get('status', 'active')} ({alerts[0].get('title', '')})."
        )
    if not obs_lines:
        obs_lines.append("- Monitoring history shows no active emergency alerts or high-risk anomalies.")

    for line in obs_lines:
        story.append(Paragraph(line, body_style))

    doc.build(story)
    return buffer.getvalue()
