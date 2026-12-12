"""
Vikon self-hosted video worker.

A tiny HTTP job API that the studio can talk to instead of a hosted provider.
It runs a Diffusers text-to-video pipeline on a GPU (Wan or LTX), one job at a
time, and exposes the same create/poll/list/delete shape the app already uses.

Endpoints (all under /v1):
  GET    /health
  GET    /models
  POST   /generations
  GET    /generations
  GET    /generations/{id}
  DELETE /generations/{id}

Set VIKON_WORKER_STUB=1 to exercise the contract without a GPU.
"""

from __future__ import annotations

import json
import os
import queue
import shutil
import threading
import time
import uuid
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from urllib.request import urlopen

from fastapi import Depends, FastAPI, Header, HTTPException, Request
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

ROOT = Path(__file__).resolve().parent
OUTPUT_DIR = Path(os.getenv("VIKON_OUTPUT_DIR", ROOT / "outputs")).resolve()
OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

STUB = os.getenv("VIKON_WORKER_STUB", "").strip() in {"1", "true", "yes"}
WORKER_KEY = os.getenv("VIKON_WORKER_KEY", "").strip()
BASE_MODEL = os.getenv("VIKON_BASE_MODEL", "Wan-AI/Wan2.1-T2V-1.3B-Diffusers")
MODEL_IDS = [
    entry.strip()
    for entry in os.getenv("VIKON_MODEL_IDS", "wan-2.2").split(",")
    if entry.strip()
]
LORAS: dict[str, str] = json.loads(os.getenv("VIKON_LORAS", "{}") or "{}")
DEVICE = os.getenv("VIKON_DEVICE", "cuda")
FPS = int(os.getenv("VIKON_FPS", "16"))
MAX_PIXELS = int(os.getenv("VIKON_MAX_PIXELS", "921600"))
SAMPLE = ROOT / "sample" / "test-pattern.mp4"

RESOLUTIONS = {"540p": 540, "720p": 720, "1080p": 1080, "4k": 2160}


# --------------------------------------------------------------------------- #
# State
# --------------------------------------------------------------------------- #


@dataclass
class Job:
    id: str
    prompt: str
    model: str
    aspect_ratio: str
    resolution: str
    duration: str
    loop: bool
    start_frame_url: str | None
    end_frame_url: str | None
    base_url: str
    state: str = "queued"
    progress: int = 0
    video: str | None = None
    failure: str | None = None
    created_at: str = field(
        default_factory=lambda: datetime.now(timezone.utc).isoformat()
    )

    def payload(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "state": self.state,
            "progress": self.progress,
            "created_at": self.created_at,
            "model": self.model,
            "assets": {"video": self.video} if self.video else {},
            "failure_reason": self.failure,
            "request": {
                "prompt": self.prompt,
                "aspect_ratio": self.aspect_ratio,
                "resolution": self.resolution,
                "duration": self.duration,
                "loop": self.loop,
                **(
                    {"startFrameUrl": self.start_frame_url}
                    if self.start_frame_url
                    else {}
                ),
            },
        }


JOBS: dict[str, Job] = {}
ORDER: list[str] = []
QUEUE: "queue.Queue[Job]" = queue.Queue()
LOCK = threading.Lock()

PIPELINES: dict[str, Any] = {}
PIPELINE_LOCK = threading.Lock()


# --------------------------------------------------------------------------- #
# Auth
# --------------------------------------------------------------------------- #


def require_auth(authorization: str | None = Header(default=None)) -> None:
    if not WORKER_KEY:
        return
    if authorization != f"Bearer {WORKER_KEY}":
        raise HTTPException(status_code=401, detail="Invalid worker key.")


# --------------------------------------------------------------------------- #
# Generation
# --------------------------------------------------------------------------- #


def parse_seconds(duration: str) -> float:
    try:
        return max(1.0, float(str(duration).lower().rstrip("s")))
    except ValueError:
        return 5.0


def dimensions(resolution: str, aspect_ratio: str) -> tuple[int, int]:
    height = RESOLUTIONS.get(resolution, 480)
    try:
        aw, ah = (float(part) for part in aspect_ratio.split(":"))
    except ValueError:
        aw, ah = 16.0, 9.0

    width = int(round(height * aw / ah))
    width = max(256, (width // 16) * 16)
    height = max(256, (height // 16) * 16)

    pixels = width * height
    if pixels > MAX_PIXELS:
        scale = (MAX_PIXELS / pixels) ** 0.5
        width = max(256, int(width * scale) // 16 * 16)
        height = max(256, int(height * scale) // 16 * 16)

    return width, height


def load_pipeline(model_id: str) -> Any:
    """Load the base model once; LoRAs are added as named adapters."""
    import torch  # imported lazily so stub mode has no heavy dependencies
    from diffusers import LTXPipeline, WanPipeline

    with PIPELINE_LOCK:
        cached = PIPELINES.get("base")
        if cached and cached[0] == BASE_MODEL:
            pipe = cached[1]
        else:
            dtype = torch.bfloat16 if DEVICE.startswith("cuda") else torch.float32

            if BASE_MODEL.startswith("Lightricks/LTX"):
                pipe = LTXPipeline.from_pretrained(BASE_MODEL, torch_dtype=dtype)
            else:
                pipe = WanPipeline.from_pretrained(BASE_MODEL, torch_dtype=dtype)

            pipe.to(DEVICE)
            if os.getenv("VIKON_CPU_OFFLOAD", "1") == "1":
                pipe.enable_model_cpu_offload()
            if hasattr(pipe, "enable_vae_slicing"):
                pipe.enable_vae_slicing()

            PIPELINES["base"] = (BASE_MODEL, pipe)

        lora = LORAS.get(model_id)
        loaded = PIPELINES.setdefault("loras", set())
        if lora and model_id not in loaded:
            pipe.load_lora_weights(lora, adapter_name=model_id)
            loaded.add(model_id)

        if lora and hasattr(pipe, "set_adapters"):
            pipe.set_adapters([model_id])
        elif hasattr(pipe, "disable_lora"):
            pipe.disable_lora()

        return pipe


def fetch_image(url: str) -> Any:
    from PIL import Image
    import io

    with urlopen(url, timeout=30) as response:
        return Image.open(io.BytesIO(response.read())).convert("RGB")


def run_real(job: Job) -> None:
    import torch
    from diffusers.utils import export_to_video

    job.state = "dreaming"
    pipe = load_pipeline(job.model)
    width, height = dimensions(job.resolution, job.aspect_ratio)
    seconds = parse_seconds(job.duration)
    frames = max(17, int(round(seconds * FPS)) + 1)

    kwargs: dict[str, Any] = {
        "prompt": job.prompt,
        "num_frames": frames,
        "width": width,
        "height": height,
        "num_inference_steps": int(os.getenv("VIKON_STEPS", "30")),
    }

    image = None
    if job.start_frame_url:
        image = fetch_image(job.start_frame_url)

    def tick(pipe_ref: Any, step: int, timestep: Any, kwargs_ref: dict[str, Any]):
        total = max(1, int(os.getenv("VIKON_STEPS", "30")))
        job.progress = min(95, int(step / total * 100))
        return kwargs_ref

    if image is not None:
        try:
            from diffusers import WanImageToVideoPipeline

            if not isinstance(pipe, WanImageToVideoPipeline):
                pipe = WanImageToVideoPipeline.from_pretrained(
                    BASE_MODEL, torch_dtype=torch.bfloat16
                ).to(DEVICE)
            kwargs["image"] = image
        except Exception:  # noqa: BLE001 - fall back to text-to-video
            pass

    kwargs["callback_on_step_end"] = tick

    with torch.inference_mode():
        result = pipe(**kwargs)

    file_name = f"{job.id}.mp4"
    export_to_video(result.frames[0], str(OUTPUT_DIR / file_name), fps=FPS)
    job.video = f"{job.base_url}/v1/files/{file_name}"
    job.progress = 100
    job.state = "completed"


def run_stub(job: Job) -> None:
    """Contract-only mode: no model, no GPU. Uses a bundled test pattern."""
    job.state = "dreaming"
    for step in (15, 35, 55, 75, 90):
        time.sleep(0.35)
        job.progress = step

    if SAMPLE.exists():
        file_name = f"{job.id}.mp4"
        shutil.copyfile(SAMPLE, OUTPUT_DIR / file_name)
        job.video = f"{job.base_url}/v1/files/{file_name}"

    job.progress = 100
    job.state = "completed"


def work() -> None:
    while True:
        job = QUEUE.get()
        try:
            if STUB:
                run_stub(job)
            else:
                run_real(job)
        except Exception as error:  # noqa: BLE001 - report to the client
            job.state = "failed"
            job.failure = f"{type(error).__name__}: {error}"
        finally:
            QUEUE.task_done()


# --------------------------------------------------------------------------- #
# App
# --------------------------------------------------------------------------- #


class CreateRequest(BaseModel):
    prompt: str = Field(min_length=1, max_length=2000)
    model: str | None = None
    aspectRatio: str = "16:9"
    resolution: str = "720p"
    duration: str = "5s"
    loop: bool = False
    startFrameUrl: str | None = None
    endFrameUrl: str | None = None


app = FastAPI(title="Vikon Worker", version="0.1.0")
app.mount("/v1/files", StaticFiles(directory=OUTPUT_DIR), name="files")


@app.on_event("startup")
def start_worker() -> None:
    thread = threading.Thread(target=work, name="vikon-worker", daemon=True)
    thread.start()


@app.get("/v1/health", dependencies=[Depends(require_auth)])
def health() -> dict[str, Any]:
    device = "stub" if STUB else DEVICE
    if not STUB:
        try:
            import torch

            if DEVICE.startswith("cuda") and torch.cuda.is_available():
                device = torch.cuda.get_device_name(0)
        except Exception:  # noqa: BLE001 - report the configured device
            pass

    return {
        "ok": True,
        "model": MODEL_IDS[0] if MODEL_IDS else BASE_MODEL,
        "baseModel": BASE_MODEL,
        "device": device,
        "stub": STUB,
    }


@app.get("/v1/models", dependencies=[Depends(require_auth)])
def models() -> dict[str, Any]:
    return {
        "models": [
            {"id": model, "label": model, "lora": LORAS.get(model)}
            for model in MODEL_IDS
        ]
    }


@app.post("/v1/generations", dependencies=[Depends(require_auth)])
def create(body: CreateRequest, request: Request) -> JSONResponse:
    model = body.model or (MODEL_IDS[0] if MODEL_IDS else BASE_MODEL)
    base_url = str(request.base_url).rstrip("/")

    job = Job(
        id=f"gen_{uuid.uuid4().hex[:20]}",
        prompt=body.prompt.strip(),
        model=model,
        aspect_ratio=body.aspectRatio,
        resolution=body.resolution,
        duration=body.duration,
        loop=body.loop,
        start_frame_url=body.startFrameUrl,
        end_frame_url=body.endFrameUrl,
        base_url=base_url,
    )

    with LOCK:
        JOBS[job.id] = job
        ORDER.insert(0, job.id)

    QUEUE.put(job)
    return JSONResponse(job.payload(), status_code=201)


@app.get("/v1/generations", dependencies=[Depends(require_auth)])
def list_jobs(limit: int = 24, offset: int = 0) -> dict[str, Any]:
    limit = max(1, min(limit, 100))
    offset = max(0, offset)

    with LOCK:
        ids = ORDER[offset : offset + limit]
        items = [JOBS[job_id].payload() for job_id in ids if job_id in JOBS]

    return {
        "items": items,
        "hasMore": offset + limit < len(ORDER),
    }


@app.get("/v1/generations/{job_id}", dependencies=[Depends(require_auth)])
def get_job(job_id: str) -> dict[str, Any]:
    job = JOBS.get(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Unknown generation.")
    return job.payload()


@app.delete("/v1/generations/{job_id}", dependencies=[Depends(require_auth)])
def delete_job(job_id: str) -> JSONResponse:
    with LOCK:
        job = JOBS.pop(job_id, None)
        if job_id in ORDER:
            ORDER.remove(job_id)

    if not job:
        raise HTTPException(status_code=404, detail="Unknown generation.")

    for suffix in (".mp4", ".png"):
        (OUTPUT_DIR / f"{job_id}{suffix}").unlink(missing_ok=True)

    return JSONResponse({"deleted": True})


@app.exception_handler(404)
def not_found(_request: Request, _exc: Exception) -> JSONResponse:
    return JSONResponse({"error": "Not found."}, status_code=404)
