#!/usr/bin/env bash
# SPDX-License-Identifier: LGPL-3.0-or-later
# Copyright (C) 2026 AWS ALRAMMAHI
# Installs the test build on the running emulator, opens it and drives it
# through the app's WebView (see device-test.mjs). Results go to device-test-out/.
set -uo pipefail
OUT="$PWD/device-test-out"
mkdir -p "$OUT"
adb install -r mobile/test.apk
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
adb shell dumpsys package com.google.android.webview | grep -m1 versionName > "$OUT/webview-version.txt" || true
cat "$OUT/webview-version.txt" || true
adb logcat -d | grep -iE "chromium|AndroidRuntime|Capacitor|AosoMedia" | tail -300 > "$OUT/logcat.txt"
exit $STATUS
