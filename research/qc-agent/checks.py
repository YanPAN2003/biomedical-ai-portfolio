"""Auditable, read-only checks shared by the rules baseline and MCP tools."""
from collections import Counter

from fixtures import CHECKS


def evidence(tool, kind, subject, details):
    return {"evidence_id": f"{tool}:{kind}:{subject}", "kind": kind, "subject": subject, "details": details}


class CheckSession:
    def __init__(self, data):
        self.data = data
        self.asset_attempts = 0

    def inspect_manifest(self):
        tool = CHECKS[0]
        rows = self.data["rows"]
        seen = Counter(row["sample_id"] for row in rows)
        findings = [
            evidence(tool, "duplicate_id", key, {"occurrences": count})
            for key, count in seen.items() if count > 1
        ]
        for row in rows:
            ref = self.data["acquisition"][row["image_id"]]["pixel_pitch_um"]
            factor = {"um": 1, "mm": 1000}.get(row["pitch_unit"])
            normalized = row["pixel_pitch"] * factor if factor else None
            if normalized is None or abs(normalized - ref) > 1e-6:
                findings.append(evidence(tool, "unit_mismatch", row["sample_id"],
                                         {"manifest_value": row["pixel_pitch"], "manifest_unit": row["pitch_unit"],
                                          "normalized_um": normalized, "acquisition_um": ref}))
        return {"status": "ok", "records": len(rows), "evidence": findings}

    def inspect_assets(self):
        tool = CHECKS[1]
        self.asset_attempts += 1
        if self.asset_attempts == 1 and self.data["timeout_assets_once"]:
            return {"status": "timeout", "fault_injection": True, "retryable": True,
                    "evidence": [evidence(tool, "check_timeout", "batch", {"attempt": self.asset_attempts})]}
        findings = []
        rows = {row["sample_id"]: row for row in self.data["rows"]}
        for sample, row in rows.items():
            if row["image_id"] not in self.data["images"]:
                findings.append(evidence(tool, "missing_image", sample, {"image_id": row["image_id"]}))
        return {"status": "ok", "records": len(rows), "evidence": findings}

    def inspect_registration(self):
        tool = CHECKS[2]
        findings, skipped = [], []
        rows = {row["sample_id"]: row for row in self.data["rows"]}
        for sample, row in rows.items():
            image = self.data["images"].get(row["image_id"])
            if image is None:
                skipped.append(sample)
                continue
            mask = self.data["masks"][row["mask_id"]]
            recorded_origin = self.data["acquisition"][row["image_id"]]["grid_origin"]
            if recorded_origin != image["grid_origin"]:
                findings.append(evidence(tool, "evidence_conflict", sample,
                                         {"image_header_origin": image["grid_origin"],
                                          "acquisition_log_origin": recorded_origin}))
                continue
            ref = [value >= 100 for line in image["pixels"] for value in line]
            pred = [bool(value) for line in mask["pixels"] for value in line]
            hit = sum(a and b for a, b in zip(ref, pred, strict=True))
            union = sum(a or b for a, b in zip(ref, pred, strict=True))
            iou = hit / union if union else 1.
            if iou < .75 or mask["image_id"] != row["image_id"] or mask["grid_origin"] != image["grid_origin"]:
                findings.append(evidence(tool, "mask_mismatch", sample,
                                         {"iou": round(iou, 6), "threshold": .75, "mask_id": row["mask_id"]}))
        return {"status": "ok", "skipped_missing_image": skipped, "evidence": findings}
