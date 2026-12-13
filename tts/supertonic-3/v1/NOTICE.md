# Supertonic 3, packed for AOSO CUT

The model is **Supertonic 3** by Supertone Inc., from
https://huggingface.co/Supertone/supertonic-3 (revision 3cadd1ee6394adea1bd021217a0e650ede09a323).
Copyright (c) 2026 Supertone Inc. It is licensed under the BigScience OpenRAIL-M License: see `LICENSE` in this folder.

## These files were changed

AOSO CUT changed the original files so that phones download less:

- `*.onnx` hold the original graphs with their large weights moved out.
- `*.pack.*` hold those weights: as 16-bit floats, and for the vector estimator as 8-bit integers in groups of 64 with a 16-bit scale per group.
- `voices.bin` holds the ten voice styles from `voice_styles/*.json` as 32-bit floats.
- `manifest.json` says where each weight goes. The app turns the weights back into 32-bit floats before it runs the model.

The script that made these files is `apps/web/scripts/tts/pack_supertonic.py` on the `main` branch.

## Use restrictions

The use-based restrictions of the OpenRAIL-M License (paragraph 5 and Attachment A of `LICENSE`) apply to anyone who uses these files or the speech made with them. Among other things, you may not use them to impersonate someone without their consent, to deceive or harass people, or to harm minors. When you publish speech made with them, say that it is computer-generated.
