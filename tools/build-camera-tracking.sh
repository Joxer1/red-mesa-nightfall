#!/usr/bin/env bash
# Acquire the exact Apache-2.0 MediaPipe Tasks Vision runtime and model artifacts
# at build time. Production webcam frames never leave the device; all asset
# requests go to the game's own origin, and only after camera-mode opt-in.
set -euo pipefail
dest="${1:-son-cikis/assets/camera-tracking}"
ver="mp-0.10.21"
target="$dest/$ver"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
download() {
  local url="$1" out="$2" hash="$3"
  curl --fail --location --retry 4 --retry-all-errors --silent --show-error --max-time 120 "$url" -o "$out"
  echo "$hash  $out" | sha256sum --check
}
download 'https://registry.npmjs.org/@mediapipe/tasks-vision/-/tasks-vision-0.10.21.tgz' "$tmp/sdk.tgz" '343736570f433c0100ffc360dbe70f09cc502a5fc573f5cd95954692edc9cfde'
tar xzf "$tmp/sdk.tgz" -C "$tmp"
mkdir -p "$tmp/$ver/wasm"
cp "$tmp/package/vision_bundle.mjs" "$tmp/$ver/"
cp "$tmp/package/wasm/"vision_wasm* "$tmp/$ver/wasm/"
base='https://storage.googleapis.com/mediapipe-models'
download "$base/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task" "$tmp/$ver/hand_landmarker.task" 'fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1'
download "$base/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task" "$tmp/$ver/pose_landmarker_lite.task" '59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a'
download "$base/face_landmarker/face_landmarker/float16/1/face_landmarker.task" "$tmp/$ver/face_landmarker.task" '64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff'
mkdir -p "$target"
cp -r "$tmp/$ver/." "$target/"
# License and precise source provenance are already bundled as source text.
