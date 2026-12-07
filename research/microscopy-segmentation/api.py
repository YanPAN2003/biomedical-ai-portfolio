"""Local FastAPI proof of deployment with strict, fixed-size image inputs."""
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Annotated

import numpy as np
import torch
from fastapi import FastAPI
from pydantic import BaseModel, Field, StrictInt

from model import load_model, probabilities
from synthetic import SIZE

Pixel = Annotated[StrictInt, Field(ge=0,le=255)]


class ImagePayload(BaseModel):
    pixels: Annotated[list[Pixel], Field(min_length=SIZE*SIZE,max_length=SIZE*SIZE)]


def create_app(weights=Path(__file__).with_name("results")/"tiny_unet.pt"):
    @asynccontextmanager
    async def lifespan(app):
        torch.set_num_threads(4)
        app.state.model,app.state.threshold=load_model(weights)
        yield

    app=FastAPI(title="Synthetic microscopy segmentation",version="1.0.0",lifespan=lifespan)

    @app.get("/health")
    def health():
        return {"status":"ready","width":SIZE,"height":SIZE,"model":"tiny-unet"}

    @app.post("/segment")
    def segment(image:ImagePayload):
        inputs=np.array(image.pixels,dtype=np.uint8).reshape(1,SIZE,SIZE)
        mask=probabilities(app.state.model,inputs)[0]>=app.state.threshold
        return {"width":SIZE,"height":SIZE,"threshold":app.state.threshold,
                "foreground_pixels":int(mask.sum()),"mask":mask.astype(np.uint8).flatten().tolist()}

    return app


app=create_app()
