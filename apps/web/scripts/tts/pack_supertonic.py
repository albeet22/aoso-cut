# SPDX-License-Identifier: LGPL-3.0-or-later
# Copyright (C) 2026 AWS ALRAMMAHI
"""Packs Supertonic 3 (Supertone, OpenRAIL-M) small enough for phones.

The graphs stay the same. Each large weight is stored as float16, or for the
vector estimator as int8 in groups of 64 with a float16 scale per group, and
the app turns them back into float32 before it starts the model. The result
runs at full speed and sounds the same as the original (checked by ear-free
means: Whisper reads both the same, and the log-mel distance is under 0.1).

Usage: python3 pack_supertonic.py <supertonic-3 folder> <out folder>
The source folder is a download of huggingface.co/Supertone/supertonic-3.
"""
import hashlib
import json
import os
import sys

import numpy as np
import onnx
from onnx import numpy_helper

MODELS = {
    # name: how its weights are stored
    "duration_predictor": "f16",
    "text_encoder": "f16",
    "vector_estimator": "q8",
    "vocoder": "f16",
}
VOICES = ["F1", "F2", "F3", "F4", "F5", "M1", "M2", "M3", "M4", "M5"]
GROUP = 64
SMALL = 4096  # tensors with fewer values stay inside the graph
CHUNK = 40 * 1024 * 1024  # parts small enough for a Git host
ALIGN = 64


def pad_to(buf: bytearray, align: int) -> None:
    while len(buf) % align:
        buf.append(0)


def pack_model(src: str, out: str, name: str, how: str) -> dict:
    model = onnx.load(os.path.join(src, "onnx", f"{name}.onnx"))
    pack = bytearray()
    tensors = []
    offset = 0  # byte offset in the float32 weights file the app rebuilds
    for init in model.graph.initializer:
        a = numpy_helper.to_array(init)
        if a.dtype != np.float32 or a.size < SMALL:
            continue
        flat = np.ascontiguousarray(a.reshape(-1))
        pad_to(pack, 4)
        entry = {"o": offset, "n": int(flat.size), "e": how, "p": len(pack)}
        if how == "f16":
            pack += flat.astype("<f2").tobytes()
        else:
            groups = -(-flat.size // GROUP)
            g = np.zeros(groups * GROUP, np.float32)
            g[: flat.size] = flat
            g = g.reshape(groups, GROUP)
            scale = (np.abs(g).max(axis=1) / 127).astype("<f2")
            s32 = scale.astype(np.float32)
            s32[s32 == 0] = 1
            q = np.clip(np.round(g / s32[:, None]), -127, 127).astype(np.int8).reshape(-1)[: flat.size]
            pack += q.tobytes()
            pad_to(pack, 4)
            entry["s"] = len(pack)
            pack += scale.tobytes()
        tensors.append(entry)
        # The graph now reads this tensor from the rebuilt float32 file.
        init.ClearField("raw_data")
        init.ClearField("float_data")
        init.data_location = onnx.TensorProto.EXTERNAL
        del init.external_data[:]
        for key, value in (("location", f"{name}.bin"), ("offset", str(offset)), ("length", str(flat.size * 4))):
            item = init.external_data.add()
            item.key = key
            item.value = value
        offset += flat.size * 4
        offset += (-offset) % ALIGN
    graph = model.SerializeToString()
    with open(os.path.join(out, f"{name}.onnx"), "wb") as f:
        f.write(graph)
    chunks = []
    for i in range(0, len(pack), CHUNK):
        part = f"{name}.pack.{len(chunks)}"
        with open(os.path.join(out, part), "wb") as f:
            f.write(pack[i : i + CHUNK])
        chunks.append({"file": part, "bytes": len(pack[i : i + CHUNK]), "sha256": hashlib.sha256(pack[i : i + CHUNK]).hexdigest()})
    return {
        "graph": f"{name}.onnx",
        "graphBytes": len(graph),
        "graphSha256": hashlib.sha256(graph).hexdigest(),
        "bin": f"{name}.bin",
        "binBytes": offset,
        "chunks": chunks,
        "tensors": tensors,
    }


def pack_voices(src: str, out: str) -> dict:
    data = bytearray()
    voices = []
    for v in VOICES:
        style = json.load(open(os.path.join(src, "voice_styles", f"{v}.json")))
        entry = {"id": v}
        for key in ("style_ttl", "style_dp"):
            arr = np.array(style[key]["data"], dtype="<f4").reshape(-1)
            entry[key] = {"dims": style[key]["dims"], "offset": len(data), "count": int(arr.size)}
            data += arr.tobytes()
        voices.append(entry)
    with open(os.path.join(out, "voices.bin"), "wb") as f:
        f.write(data)
    return {"file": "voices.bin", "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest(), "voices": voices}


def main() -> None:
    src, out = sys.argv[1], sys.argv[2]
    os.makedirs(out, exist_ok=True)
    manifest = {
        "format": 1,
        "source": "huggingface.co/Supertone/supertonic-3 (revision 3cadd1ee6394adea1bd021217a0e650ede09a323)",
        "license": "BigScience OpenRAIL-M, see LICENSE",
        "models": {name: pack_model(src, out, name, how) for name, how in MODELS.items()},
        "voices": pack_voices(src, out),
    }
    for extra in ("tts.json", "unicode_indexer.json"):
        with open(os.path.join(src, "onnx", extra), "rb") as f:
            body = f.read()
        with open(os.path.join(out, extra), "wb") as f:
            f.write(body)
    with open(os.path.join(out, "manifest.json"), "w") as f:
        json.dump(manifest, f, separators=(",", ":"))
    total = sum(c["bytes"] for m in manifest["models"].values() for c in m["chunks"]) + sum(m["graphBytes"] for m in manifest["models"].values())
    print(f"packed into {out}: {total / 1048576:.1f} MB to download")


if __name__ == "__main__":
    main()
