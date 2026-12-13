# SPDX-License-Identifier: LGPL-3.0-or-later
# Copyright (C) 2026 AWS ALRAMMAHI
"""Rebuilds the float32 weights from a pack exactly as the app does, and
writes ordinary ONNX files next to it, to check the pack against the original.

Usage: python3 unpack_check.py <pack folder> <out folder>
"""
import json
import os
import sys

import numpy as np


def main() -> None:
    src, out = sys.argv[1], sys.argv[2]
    os.makedirs(os.path.join(out, "onnx"), exist_ok=True)
    manifest = json.load(open(os.path.join(src, "manifest.json")))
    for name, m in manifest["models"].items():
        pack = b"".join(open(os.path.join(src, c["file"]), "rb").read() for c in m["chunks"])
        weights = np.zeros(m["binBytes"] // 4, np.float32)
        for t in m["tensors"]:
            start, n = t["o"] // 4, t["n"]
            if t["e"] == "f16":
                weights[start : start + n] = np.frombuffer(pack, "<f2", n, t["p"]).astype(np.float32)
            else:
                q = np.frombuffer(pack, np.int8, n, t["p"]).astype(np.float32)
                scales = np.frombuffer(pack, "<f2", -(-n // 64), t["s"]).astype(np.float32)
                weights[start : start + n] = q * np.repeat(scales, 64)[:n]
        weights.tofile(os.path.join(out, "onnx", m["bin"]))
        with open(os.path.join(out, "onnx", m["graph"]), "wb") as f:
            f.write(open(os.path.join(src, m["graph"]), "rb").read())
    for extra in ("tts.json", "unicode_indexer.json"):
        with open(os.path.join(out, "onnx", extra), "wb") as f:
            f.write(open(os.path.join(src, extra), "rb").read())
    print("rebuilt", out)


if __name__ == "__main__":
    main()
