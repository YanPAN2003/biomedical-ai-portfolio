"""Local FastAPI service for synthetic QC reports."""
import httpx
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
from typing import Literal

from fixtures import CASES
from runner import run

app = FastAPI(title="Synthetic Microscopy QC")


class Request(BaseModel):
    case_id: str
    engine: Literal["rules", "agent"] = "rules"
    seed: int = 42


@app.get("/health")
async def health():
    return {"status": "ok", "data": "synthetic"}


@app.post("/audit")
async def audit(request: Request):
    if request.case_id not in CASES:
        raise HTTPException(404, "Unknown synthetic case")
    try:
        return await run(request.case_id, request.engine, seed=request.seed)
    except httpx.HTTPError as exc:
        raise HTTPException(503, "Local model endpoint unavailable") from exc
