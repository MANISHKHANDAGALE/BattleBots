#!/usr/bin/env python3
"""Batch-convert JUGAAD WARS 3D concept images into optimized `.glb` chassis models using TRELLIS.2.

NOTE: Requires a CUDA GPU (e.g. Google Colab T4/A100/L4, Kaggle, or local RTX GPU).
Once generated, copy the `.glb` files into:
  packages/client/public/assets/models/{baagh,gajraj,mayura,lohar}.glb

`packages/client/src/glbLoader.ts` automatically detects and renders them!
"""

from __future__ import annotations

import os
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CONCEPTS_DIR = ROOT / "docs" / "concepts"
MODELS_OUT = ROOT / "packages" / "client" / "public" / "assets" / "models"

BOT_IDS = ["baagh", "gajraj", "mayura", "lohar"]


def main() -> int:
    try:
        from PIL import Image
        import torch
        from trellis2.pipelines import Trellis2ImageTo3DPipeline
    except ImportError as exc:
        print(f"Missing TRELLIS.2 / GPU dependencies: {exc}")
        print("Run this script on a CUDA GPU machine (e.g. Colab) with TRELLIS.2 installed.")
        return 1

    if not torch.cuda.is_available():
        print("CUDA GPU not available on this machine.")
        return 1

    MODELS_OUT.mkdir(parents=True, exist_ok=True)
    pipe = Trellis2ImageTo3DPipeline.from_pretrained("microsoft/TRELLIS.2-4B")
    pipe.cuda()

    for bot_id in BOT_IDS:
        src = CONCEPTS_DIR / f"{bot_id}_concept.jpg"
        if not src.exists():
            print(f"SKIP {bot_id}: missing {src}")
            continue
        out_glb = MODELS_OUT / f"{bot_id}.glb"
        print(f"GENERATING {bot_id} -> {out_glb}...")
        image = Image.open(src).convert("RGB")
        outputs = pipe.run(image, seed=42)
        mesh = outputs["glb"] if isinstance(outputs, dict) and "glb" in outputs else outputs[0]
        if hasattr(mesh, "export"):
            mesh.export(str(out_glb))
        print(f"OK   {out_glb} ({os.path.getsize(out_glb) / 1024:.0f} KB)")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())

