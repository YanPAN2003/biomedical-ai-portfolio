"""A plate review policy and a controlled synthetic re-review, using standard Python."""
from copy import deepcopy
from statistics import median

from synthetic import BLANKS, CONTROLS, WELLS, blank_value


def corrected_control(data):
    return median(data["wells"][pos]["signal"] for pos in CONTROLS) - blank_value(data)


def limits(development):
    blanks = [blank_value(data) for data in development]
    controls = [corrected_control(data) for data in development]
    blank_center, qc_center = median(blanks), median(controls)
    blank_mad = median(abs(b - blank_center) for b in blanks)
    qc_mad = median(abs(x - qc_center) for x in controls)
    return {"max_blank": round(blank_center + max(.025, 6*blank_mad), 6),
            "qc_center": round(qc_center, 6), "qc_tolerance": round(max(.055, 6*qc_mad), 6),
            "max_rpd_pct": 15.0}


def baseline(data):
    first = data["wells"]["A01"]["signal"]
    control = data["wells"]["A05"]["signal"]
    return "HOLD" if first > .085 or abs(control - .575) > .12 else "PASS"


def review(data, settings):
    if tuple(sorted(data["wells"])) != WELLS or set(data["manifest"]) != set(WELLS):
        raise ValueError("Expected a complete 96-well plate and a matching planned layout")
    wells = data["wells"]
    blank = blank_value(data)
    qc = corrected_control(data)
    findings = []

    def add(code, positions, metric, expected):
        findings.append({"code": code, "wells": list(positions), "metric": metric, "expected": expected})

    blank_failed = blank > settings["max_blank"]
    if blank_failed:
        add("blank", BLANKS, round(blank, 4), f"blank median ≤ {settings['max_blank']:.3f}")
    if abs(qc - settings["qc_center"]) > settings["qc_tolerance"]:
        add("drift", CONTROLS, round(qc, 4), f"corrected control within {settings['qc_tolerance']:.3f} of target")
    for pos in WELLS:
        row, expected = wells[pos], data["manifest"][pos]
        if row["recorded_id"] != expected:
            add("identity", [pos], row["recorded_id"], expected)
    # Replicate interpretation is withheld when the plate blank fails.
    if not blank_failed:
        for left, right in zip(WELLS[8::2], WELLS[9::2], strict=True):
            a, b = (wells[pos]["signal"] - blank for pos in (left, right))
            rpd = 200 * abs(a-b) / (abs(a)+abs(b)) if a or b else 0.
            if rpd > settings["max_rpd_pct"]:
                add("replicate", [left, right], round(rpd, 2), f"RPD ≤ {settings['max_rpd_pct']:.0f}%")
    return {"plate": data["plate"], "decision": "HOLD" if findings else "PASS", "findings": findings,
            "blank": round(blank, 4), "corrected_control": round(qc, 4)}


def recheck(observed, reference, identifiers, settings):
    if observed["plate"] != reference["plate"]:
        raise ValueError("Reference must belong to the same plate")
    updated = deepcopy(observed)
    trace = []
    for pos in identifiers:
        before = observed["wells"][pos].copy()
        after = reference["wells"][pos].copy()
        if before == after:
            raise ValueError(f"No evidence change for {pos}")
        updated["wells"][pos] = after
        trace.append({"well": pos, "as_received": before, "verified_recheck": after,
                      "source": "synthetic reference repeat"})
    return updated, review(updated, settings), trace
