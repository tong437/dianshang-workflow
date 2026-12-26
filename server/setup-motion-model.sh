#!/bin/sh
set -eu
umask 077
dir="$HOME/.local/share/affiliate-workbench/analysis"
test -x "$dir/.venv/bin/python" || { echo '请先运行 sh server/setup-reference-models.sh'; exit 1; }
cd "$dir"
tmp=$(mktemp -d ./pose.XXXXXXXX)
trap 'rm -f "$tmp/model.zip" "$tmp/model.onnx"; rmdir "$tmp"' EXIT
check() { printf '%s  %s\n' "$1" "$2" | shasum -a 256 -c -; }
digest=a4c4f6fd983c0be353042a7a6b3845b0894ada22b8c02964373554afcdcd6e8e
if test -f rtmpose-m.onnx && check "$digest" rtmpose-m.onnx; then exit 0; fi
curl -fsSL --max-time 180 --retry 2 -o "$tmp/model.zip" https://download.openmmlab.com/mmpose/v1/projects/rtmposev1/onnx_sdk/rtmpose-m_simcc-body7_pt-body7_420e-384x288-65e718c4_20230504.zip
check fc6a8ccabf7a1b1c1e851e8199af5d34167757a34c59a0bc0685a0476f559096 "$tmp/model.zip"
unzip -p "$tmp/model.zip" '*/end2end.onnx' > "$tmp/model.onnx"
check "$digest" "$tmp/model.onnx"
mv "$tmp/model.onnx" rtmpose-m.onnx
