"""Score paired, held-out audits and record real MCP traces for replay."""
import argparse
import asyncio
import json
import platform
from importlib.metadata import version
from pathlib import Path
from statistics import median

import httpx

from fixtures import CASES, CHECKS, generate
from runner import DEFAULT_MODEL, run

SEEDS = (42, 73, 109)


def identity(items):
    return {(item["kind"], item["subject"]) for item in items}


def grade(report, expected):
    original = identity(expected)
    observed = identity(report["findings"])
    return {
        "true_positive": len(original & observed), "false_positive": len(observed - original),
        "expected": len(original), "supported": len(report["findings"]), "cited": report["cited_count"],
        "complete_tools": report["checked"] == sorted(CHECKS),
        "exact": original == observed and not report["unsupported_citations"] and not report["invalid_output"],
    }


def summarize(rows):
    totals = {key: sum(row["grade"][key] for row in rows)
              for key in ("true_positive", "false_positive", "expected", "supported", "cited")}
    return {**totals, "n": len(rows), "complete": sum(row["grade"]["complete_tools"] for row in rows),
            "exact": sum(row["grade"]["exact"] for row in rows),
            "requires_review": sum(row["requires_review"] for row in rows),
            "median_elapsed_s": median(row["elapsed_s"] for row in rows),
            "prompt_tokens": sum(row["prompt_tokens"] for row in rows),
            "generated_tokens": sum(row["generated_tokens"] for row in rows)}


def agreement(rows, case_ids):
    signatures = {}
    for case in case_ids:
        signatures[case] = {(
            tuple(sorted(item["evidence_id"] for item in row["findings"])),
            tuple(sorted(row["unsupported_citations"])), tuple(row["checked"]),
            row["invalid_output"], row["requires_review"],
        ) for row in rows if row["case_id"] == case}
    return sum(len(values) == 1 for values in signatures.values())


async def evaluate(output, model, smoke):
    cases = ["dev-03"] if smoke else [case for case in CASES if case.startswith("holdout-")]
    seeds = SEEDS[:1] if smoke else SEEDS
    async with httpx.AsyncClient(timeout=10, trust_env=False) as client:
        info = await client.get("http://127.0.0.1:11434/api/tags")
        info.raise_for_status()
        digest = next(item["digest"] for item in info.json()["models"] if item["name"] == model)
        runtime = await client.get("http://127.0.0.1:11434/api/version")
        runtime.raise_for_status()
    rows = []
    output.mkdir(parents=True, exist_ok=True)
    with (output / "trace.jsonl").open("w", encoding="utf-8") as log:
        for case in cases:
            _, expected = generate(case)
            for engine, seed in [("rules", seeds[0]), *[("agent", seed) for seed in seeds]]:
                row = await run(case, engine, model, seed)
                row["grade"] = grade(row, expected)
                log.write(json.dumps(row) + "\n")
                log.flush()
                print(f"{case} {engine} seed={seed} {row['grade']} time={row['elapsed_s']:.2f}s", flush=True)
                rows.append(row)
    fixed = [row for row in rows if row["engine"] == "rules"]
    agent = [row for row in rows if row["engine"] == "agent"]
    report = {"model": model, "model_digest": digest, "ollama": runtime.json()["version"],
              "mcp": version("mcp"), "fastapi": version("fastapi"), "platform": platform.system(),
              "seeds": list(seeds), "cases": cases, "rules": summarize(fixed), "agent": summarize(agent),
              "agreement_cases": agreement(agent, cases) if len(seeds) > 1 else None,
              "external_billing": None,
              "scoring": "Exact issue type and sample identity. Citations must correspond to actual MCP output."}
    (output / "results.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--model", default=DEFAULT_MODEL)
    parser.add_argument("--smoke", action="store_true")
    args = parser.parse_args()
    asyncio.run(evaluate(args.out, args.model, args.smoke))
