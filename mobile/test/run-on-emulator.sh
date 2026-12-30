#!/usr/bin/env bash
# SPDX-License-Identifier: LGPL-3.0-or-later
# Copyright (C) 2026 AWS ALRAMMAHI
# Installs the test build on the running emulator, opens it and drives it
# through the app's WebView (see device-test.mjs). Results go to device-test-out/.
set -uo pipefail
OUT="$PWD/device-test-out"
mkdir -p "$OUT"
# A busy CI emulator can show "… isn't responding" for its own apps (the
# launcher), and that dialog takes key presses such as Back. Hide those, and
# keep the screen on through the long test.
adb shell settings put global hide_error_dialogs 1 || true
adb shell svc power stayon true || true
adb install -r mobile/test.apk
# The export says how far it is in the notifications.
adb shell pm grant com.aoso.cut android.permission.POST_NOTIFICATIONS || true
adb shell am start -n com.aoso.cut/.MainActivity
sleep 25
adb exec-out screencap -p > "$OUT/00-launch.png"
PID=$(adb shell pidof com.aoso.cut | tr -d '\r')
echo "app pid: $PID"
adb shell cat /proc/net/unix | grep -o "webview_devtools_remote_[0-9]*" | sort -u
adb forward tcp:9222 "localabstract:webview_devtools_remote_$PID"
curl -s http://127.0.0.1:9222/json/version || true
(cd mobile/test && npm install --no-audit --no-fund >/dev/null)
STATUS=0
DEVTOOLS_URL=http://127.0.0.1:9222 node mobile/test/device-test.mjs "$OUT" || STATUS=1
echo "--- files saved on the phone:"
adb shell ls -la "'/sdcard/Movies/AOSO CUT/'" || STATUS=1
adb exec-out screencap -p > "$OUT/99-final.png"
# Every saved video: its streams (the export with sound should have AAC audio).
mkdir -p "$OUT/movies"
adb pull "/sdcard/Movies/AOSO CUT/." "$OUT/movies" >/dev/null 2>&1 || true
for f in "$OUT"/movies/*; do
  [ -f "$f" ] || continue
  echo "saved video: $(basename "$f"): $(ffprobe -v error -show_entries stream=codec_type,codec_name -of csv=p=0 "$f" | tr '\n' ' ')"
done
# The exported video must show the picture (not black): look at a frame.
adb pull "/sdcard/Movies/AOSO CUT/New project.mp4" "$OUT/export.mp4" || STATUS=1
if [ -f "$OUT/export.mp4" ]; then
  ffprobe -v error -show_entries stream=codec_name,width,height,duration -of compact "$OUT/export.mp4" || STATUS=1
  ffmpeg -v error -y -ss 1 -i "$OUT/export.mp4" -frames:v 1 "$OUT/export-frame.png" || STATUS=1
  python3 - "$OUT/export-frame.png" <<'PY' || STATUS=1
import struct, sys, zlib
# Mean brightness of the frame, read with the standard library only.
data = open(sys.argv[1], "rb").read()
w, h = struct.unpack(">II", data[16:24]); depth, ctype = data[24], data[25]
idat = b""; i = 8
while i < len(data):
    n = struct.unpack(">I", data[i:i+4])[0]; kind = data[i+4:i+8]
    if kind == b"IDAT": idat += data[i+8:i+8+n]
    i += 12 + n
raw = zlib.decompress(idat); bpp = {2: 3, 6: 4}[ctype]; stride = w * bpp
prev = bytearray(stride); total = 0; count = 0; p = 0
for y in range(h):
    f = raw[p]; line = bytearray(raw[p+1:p+1+stride]); p += 1 + stride
    for x in range(stride):
        a = line[x-bpp] if x >= bpp else 0; b = prev[x]; c = prev[x-bpp] if x >= bpp else 0
        if f == 1: line[x] = (line[x] + a) & 255
        elif f == 2: line[x] = (line[x] + b) & 255
        elif f == 3: line[x] = (line[x] + (a + b) // 2) & 255
        elif f == 4:
            pa, pb, pc = abs(b - c), abs(a - c), abs(a + b - 2 * c)
            line[x] = (line[x] + (a if pa <= pb and pa <= pc else b if pb <= pc else c)) & 255
    prev = line
    for x in range(0, stride, bpp * 16): total += line[x] + line[x+1] + line[x+2]; count += 1
mean = total / max(1, count) / 3
print(f"export frame brightness: {mean:.0f}")
sys.exit(0 if mean > 40 else 1)
PY
fi
adb shell dumpsys package com.google.android.webview | grep -m1 versionName > "$OUT/webview-version.txt" || true
cat "$OUT/webview-version.txt" || true
adb logcat -d | grep -iE "chromium|AndroidRuntime|Capacitor|AosoMedia|ExportService|com.aoso.cut|MediaCodec|lowmemory" | grep -vE "mailbox|SafeAreaInset" | tail -600 > "$OUT/logcat.txt"
exit $STATUS
