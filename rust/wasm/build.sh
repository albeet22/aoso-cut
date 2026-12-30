#!/usr/bin/env bash
# Builds rust/ into packages/opencut-wasm, which the app uses. The result is kept in the
# repository, so that building the app needs no Rust.
# Needs: rustup target add wasm32-unknown-unknown
#        cargo install wasm-bindgen-cli --version <the one in Cargo.lock> --locked
set -euo pipefail
cd "$(dirname "$0")/../.."
OUT=packages/opencut-wasm
WORK=$(mktemp -d)
cargo build -p opencut-wasm --release --target wasm32-unknown-unknown
wasm-bindgen --target bundler --out-dir "$WORK" --out-name opencut_wasm target/wasm32-unknown-unknown/release/opencut_wasm.wasm
${WASM_OPT:-npx --yes --package binaryen@125 wasm-opt} -O --enable-bulk-memory --enable-nontrapping-float-to-int --enable-sign-ext \
	--enable-mutable-globals --enable-reference-types --enable-multivalue \
	"$WORK/opencut_wasm_bg.wasm" -o "$OUT/opencut_wasm_bg.wasm"
cp "$WORK/opencut_wasm.js" "$WORK/opencut_wasm_bg.js" "$WORK/opencut_wasm.d.ts" "$OUT/"
ls -la "$OUT"
