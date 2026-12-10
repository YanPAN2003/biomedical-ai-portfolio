"""Rule execution, stale-write protection and reproducible audit events."""
import hashlib
import json
import sqlite3
from contextlib import closing

from synthetic import RULES, VISITS

BASELINE = ("R02", "R04")
CANDIDATE = tuple(RULES)
CHECKS = {
    "R01": """
        SELECT s.id, e.visit, s.id || '-' || e.visit
        FROM subjects s CROSS JOIN expected e
        WHERE NOT EXISTS (SELECT 1 FROM visits v WHERE v.subject=s.id AND v.visit=e.visit)
    """,
    "R02": """
        SELECT subject, visit, GROUP_CONCAT(id, ', ')
        FROM (SELECT * FROM visits ORDER BY id) GROUP BY subject, visit HAVING COUNT(*) > 1
    """,
    "R03": "SELECT subject, id, id || ': ' || unit FROM labs WHERE unit != 'AU' OR unit IS NULL",
    "R04": "SELECT subject, id, id || ': result is null' FROM labs WHERE value IS NULL",
    "R05": """
        SELECT v.subject, v.id, v.id || ': date ' || v.date || ' (scheduled +' || e.day || ' days)'
        FROM visits v JOIN subjects s ON s.id=v.subject JOIN expected e ON e.visit=v.visit
        WHERE ABS(JULIANDAY(v.date) - JULIANDAY(s.enrolled) - e.day) > 3
    """,
    "R06": """
        SELECT s.id, s.id, s.site || ': not active in site master'
        FROM subjects s LEFT JOIN sites t ON t.id=s.site
        WHERE COALESCE(t.active, 0)=0
    """,
}
SCHEMA = """
CREATE TABLE sites(id TEXT PRIMARY KEY, active INTEGER NOT NULL);
CREATE TABLE subjects(id TEXT PRIMARY KEY, site TEXT NOT NULL, enrolled TEXT NOT NULL);
CREATE TABLE visits(id TEXT PRIMARY KEY, subject TEXT NOT NULL REFERENCES subjects(id), visit TEXT NOT NULL, date TEXT);
CREATE TABLE labs(id TEXT PRIMARY KEY, subject TEXT NOT NULL REFERENCES subjects(id), visit_id TEXT NOT NULL REFERENCES visits(id),
                  analyte TEXT NOT NULL, value REAL, unit TEXT);
CREATE TABLE expected(visit TEXT PRIMARY KEY, day INTEGER NOT NULL);
"""
FIELDS = {"sites": ("id", "active"), "subjects": ("id", "site", "enrolled"),
          "visits": ("id", "subject", "visit", "date"), "labs": ("id", "subject", "visit_id", "analyte", "value", "unit")}


def detect(dataset, version, checks=CHECKS):
    with closing(sqlite3.connect(":memory:")) as db:
        db.execute("PRAGMA foreign_keys = ON")
        db.executescript(SCHEMA)
        for table, fields in FIELDS.items():
            placeholders = ",".join("?" for _ in fields)
            db.executemany(f"INSERT INTO {table} VALUES ({placeholders})",
                           [tuple(row[field] for field in fields) for row in dataset[table].values()])
        db.executemany("INSERT INTO expected VALUES (?, ?)", VISITS.items())
        findings = {}
        for rule in version:
            title, severity, owner = RULES[rule]
            for sid, key, evidence in db.execute(checks[rule]):
                id_ = f"{rule}:{sid}:{key}"
                findings[id_] = {"query_id": id_, "rule": rule, "subject": sid, "title": title,
                                 "severity": severity, "owner": owner, "evidence": evidence}
    return dict(sorted(findings.items()))


def apply_patch(dataset, patch):
    table = dataset[patch["table"]]
    key = patch["key"]
    if table.get(key) != patch["expected"]:
        raise ValueError("Proposed correction is stale")
    replacement = patch["replacement"]
    if replacement is None:
        table.pop(key)
    else:
        table[key] = replacement.copy()


def fingerprint(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, separators=(",", ":")).encode()).hexdigest()


def event(log, kind, query_id, payload):
    previous = log[-1]["hash"] if log else "0" * 64
    body = {"sequence": len(log)+1, "previous_hash": previous, "action": kind, "query_id": query_id, **payload}
    log.append({**body, "hash": fingerprint(body)})


def verify_audit(log):
    previous = "0" * 64
    for sequence, row in enumerate(log, 1):
        public = {k: v for k, v in row.items() if k != "hash"}
        if row["sequence"] != sequence or row["previous_hash"] != previous or row["hash"] != fingerprint(public):
            return False
        previous = row["hash"]
    return True


def release(findings, query_states=None):
    outstanding = any(item["severity"] in {"critical", "major"} for item in findings.values())
    pending_closure = query_states is not None and any(state != "CLOSED" for state in query_states.values())
    return "HOLD" if outstanding or pending_closure else "PASS"


def resolve(dataset, corrections):
    opened = detect(dataset, CANDIDATE)
    log = []
    for qid, item in opened.items():
        event(log, "OPEN", qid, {"owner": item["owner"], "rule": item["rule"]})
    approved = set()
    for qid, patch in corrections.items():
        if qid not in opened:
            raise ValueError("Correction does not reference an open query")
        apply_patch(dataset, patch)
        approved.add(qid)
        event(log, "CORRECTION_APPLIED", qid, patch)
    remaining = detect(dataset, CANDIDATE)
    states = {}
    for qid in opened:
        if qid not in remaining and qid in approved:
            states[qid] = "CLOSED"
            event(log, "CLOSED_AFTER_RECHECK", qid, {"check": "PASS"})
        else:
            states[qid] = "OPEN"
    return opened, remaining, states, log
