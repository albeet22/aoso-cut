# Notices

**AOSO CUT** (based on OpenCut)
Copyright (C) 2026 AWS ALRAMMAHI.
Licensed under the GNU Lesser General Public License v3.0 or later
(see `LICENSE`, `COPYING.LESSER` and `COPYING`).

This edition includes software and material from other authors. Their
licenses still apply to those parts and are reproduced or referenced below.

## OpenCut (original project), MIT License

Copyright 2025-2026 OpenCut

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the “Software”), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED “AS IS”, WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

## Emoji graphics: Twemoji, CC-BY 4.0

Files in `apps/web/public/stickers/emoji/*.svg` are Twemoji graphics,
Copyright 2019 Twitter, Inc and other contributors
(https://github.com/jdecked/twemoji), licensed under CC-BY 4.0
(https://creativecommons.org/licenses/by/4.0/). They are not covered by
the LGPL.

## Emoji names and keywords: Emojibase, MIT License

`apps/web/public/stickers/emoji/index.json` uses data from Emojibase
(https://emojibase.dev), MIT License.

## Interface font: SIL Open Font License 1.1

IBM Plex Sans Arabic, Copyright IBM Corp., is bundled with the app and used unmodified.

## Fonts used in the sticker pack: SIL Open Font License 1.1

Lettering in `apps/web/public/stickers/pack/*.svg` was drawn from the Cairo
and Bangers fonts (SIL Open Font License 1.1) and converted to outlines.
Text styles load Google Fonts at run time under their own licenses.

## Other dependencies

Libraries installed from npm and crates.io (for example Next.js, React,
mediabunny, Electron) keep their own licenses, found in each package's
folder under `node_modules` or in its crate.

## @mediabunny/mp3-encoder, Mozilla Public License 2.0

Used for MP3 export. Source: https://github.com/Vanilagy/mediabunny (packages/mp3-encoder).
It bundles the LAME MP3 encoder (GNU LGPL); see https://lame.sourceforge.io.

## Models downloaded on first use

These models are not part of the app. Each is downloaded when you first use
its feature, kept in the app's cache, and keeps its own license.

- Auto captions: Whisper by OpenAI (MIT License), ONNX conversions from
  Hugging Face (Xenova, onnx-community).
- Cutout: MODNet (Apache License 2.0) and ORMBG (Apache License 2.0).
- Caption translation: OPUS-MT by Helsinki-NLP (CC-BY 4.0), ONNX by Xenova.
- Text to speech: Supertonic 3, Copyright (c) 2026 Supertone Inc., under the
  BigScience OpenRAIL-M License. AOSO CUT downloads a changed copy (weights
  stored at lower precision so phones download less, turned back into full
  precision on the device) from the `models` branch of this repository, where
  `tts/supertonic-3/v1` holds the license, a note of the changes, and
  `apps/web/scripts/tts/pack_supertonic.py` made the files. The license's
  use-based restrictions apply to everyone who uses the voices; the app asks
  each user to agree to them before the first download. Among other things,
  the voices may not be used to impersonate anyone without their consent, to
  deceive, harass or harm people, or without saying that published speech is
  computer-generated.
