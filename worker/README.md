# Vikon worker

A small self-hosted video backend for Vikon Studio. It runs a Diffusers
text-to-video pipeline on a GPU and exposes a job API the studio already knows
how to talk to.

The studio's **Self-hosted** provider calls this service; nothing else changes.
One worker runs one job at a time, which matches a single GPU.

## Quick test (no GPU)

```bash
cd worker
python -m venv .venv
.venv\Scripts\activate        # Windows
pip install -r requirements.txt

set VIKON_WORKER_STUB=1
uvicorn main:app --host 127.0.0.1 --port 8010
```

Then point the app at `http://127.0.0.1:8010` in **Settings → Self-hosted**.
Stub mode walks a job through queued → dreaming → completed and serves
`sample/test-pattern.mp4` when that file exists, so you can test the whole UI
without a GPU. It is a test fixture, not a renderer.

Check it directly:

```bash
curl http://127.0.0.1:8010/v1/health
curl -X POST http://127.0.0.1:8010/v1/generations \
  -H "content-type: application/json" \
  -d "{\"prompt\":\"a neon alley in the rain\",\"model\":\"wan-2.2\",\"aspectRatio\":\"16:9\",\"resolution\":\"720p\",\"duration\":\"5s\"}"
```

## Contract

All routes live under `/v1`. If `VIKON_WORKER_KEY` is set, every request must
send `Authorization: Bearer <key>`.

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/v1/health` | Liveness, model and GPU info |
| `GET` | `/v1/models` | Model ids and their LoRA mapping |
| `POST` | `/v1/generations` | Queue a render |
| `GET` | `/v1/generations?limit=&offset=` | Recent renders, newest first |
| `GET` | `/v1/generations/{id}` | Poll one render |
| `DELETE` | `/v1/generations/{id}` | Delete the record and its file |

Create body:

```json
{
  "prompt": "a slow push through a rain-soaked neon alley",
  "model": "wan-2.2",
  "aspectRatio": "16:9",
  "resolution": "720p",
  "duration": "5s",
  "loop": false,
  "startFrameUrl": "https://…/first.jpg",
  "endFrameUrl": null
}
```

Job shape (the app also accepts camelCase variants and `succeeded`/`running`
style states, so your own server does not have to match this exactly):

```json
{
  "id": "gen_7f3c…",
  "state": "queued | dreaming | completed | failed",
  "progress": 0,
  "created_at": "2026-12-11T10:00:00+00:00",
  "model": "wan-2.2",
  "assets": { "video": "https://worker/v1/files/gen_7f3c….mp4" },
  "failure_reason": null,
  "request": {
    "prompt": "…",
    "aspect_ratio": "16:9",
    "resolution": "720p",
    "duration": "5s",
    "loop": false
  }
}
```

The driver normalises state names, `videoUrl`/`output`/`assets.video`, and
`items`/`generations`, so a minimal server can return far less.

## Configuration

| Variable | Default | Meaning |
| --- | --- | --- |
| `VIKON_WORKER_STUB` | off | `1` runs the contract-only stub |
| `VIKON_WORKER_KEY` | unset | Shared secret for the `Bearer` header |
| `VIKON_BASE_MODEL` | `Wan-AI/Wan2.1-T2V-1.3B-Diffusers` | Diffusers checkpoint |
| `VIKON_MODEL_IDS` | `wan-2.2` | Comma-separated ids exposed to the app |
| `VIKON_LORAS` | `{}` | JSON map of model id → LoRA `.safetensors` |
| `VIKON_DEVICE` | `cuda` | `cuda`, `cuda:1`, `mps`, `cpu` |
| `VIKON_STEPS` | `30` | Inference steps |
| `VIKON_FPS` | `16` | Output frame rate |
| `VIKON_MAX_PIXELS` | `921600` | Resolution cap (VRAM guard) |
| `VIKON_CPU_OFFLOAD` | `1` | Move modules to CPU when idle |
| `VIKON_OUTPUT_DIR` | `worker/outputs` | Where MP4s are written |

## Running on a rented GPU

1. Rent a machine with **24 GB+ VRAM** (4090, L40S, A6000, A100). Wan 2.1 1.3B
   fits in less; Wan 2.2 A14B and 1080p want 48 GB.
2. Copy `worker/` to the machine (or build an image with it).
3. Install PyTorch for the driver, then
   `pip install -r requirements.txt -r requirements-gpu.txt`.
4. Start it on the public port your host exposes:
   `uvicorn main:app --host 0.0.0.0 --port 8000`
5. Set `VIKON_WORKER_KEY` and put the public HTTPS URL in the app.
6. Keep the worker warm if you care about latency — model load is the slow part,
   not the clip.

The first render loads the checkpoint (tens of seconds to a few minutes). Later
renders reuse the pipeline.

### Model choices

| Base model | Notes |
| --- | --- |
| `Wan-AI/Wan2.1-T2V-1.3B-Diffusers` | Smallest useful Wan. Good first deploy. |
| `Wan-AI/Wan2.2-T2V-A14B-Diffusers` | Better motion and detail, much heavier. |
| `Lightricks/LTX-Video` | Fast, lighter, good for iteration. |

Switch models with `VIKON_BASE_MODEL`; restart the worker after changing it.

## Training and using a LoRA

Train an adapter on your own clips with
[musubi-tuner](https://github.com/kohya-ss/musubi-tuner),
[diffusion-pipe](https://github.com/tdrussell/diffusion-pipe), or
[finetrainers](https://github.com/huggingface/finetrainers). A style LoRA is
usually 20–100 short clips with captions; 24 GB of VRAM is enough for a
sub-720p run.

Then expose it as a model id:

```bash
set VIKON_LORAS={"my-style":"/data/loras/my-style.safetensors"}
set VIKON_MODEL_IDS=wan-2.2,my-style
```

`my-style` shows up in the composer; selecting it loads that adapter on the
shared base pipeline. Keep the LoRA and base model versions in sync — an adapter
trained against a different base will produce noise.

## Production notes

- State is in memory. Restarting the worker clears history; files in
  `outputs/` stay. Add Redis and a database if you need durability.
- Video URLs are built from the request's base URL. Behind a proxy, make sure
  the forwarded host is the public one, or set a fixed public URL in a fork.
- End frames are accepted by the contract but the default pipeline ignores them.
  Use start-frame conditioning for now, or add a FLF2V pipeline.
- Put the worker behind HTTPS and an auth key. It runs arbitrary prompts and
  exposes generated files.
