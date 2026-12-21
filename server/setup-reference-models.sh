#!/bin/sh
# Run manually on a new Mac. Only the analysis environment is touched.
set -eu
umask 077
dir="$HOME/.local/share/affiliate-workbench/analysis"
mkdir -p "$dir/onnx"
cd "$dir"
if [ ! -x .venv/bin/python ]; then uv venv --python 3.12 .venv; fi
uv pip install --python .venv/bin/python sherpa-onnx==2.0.4 numpy==2.5.5 onnxruntime==1.32.0 tokenizers==0.22.2 pillow==13.0.0
download() {
  if [ -f "$1" ] && printf '%s  %s\n' "$2" "$1" | shasum -a 256 -c - >/dev/null 2>&1; then return; fi
  curl -fsSL --max-time 360 --retry 2 -o "$1.part" "$3"
  printf '%s  %s\n' "$2" "$1.part" | shasum -a 256 -c -
  mv "$1.part" "$1"
}
asr=https://huggingface.co/csukuangfj/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-2024-07-17/resolve/main
clip=https://huggingface.co/Xenova/clip-vit-base-patch32/resolve/main
download tokens.txt f449eb28dc567533d7fa59be34e2abca8784f771850c78a47fb731a31429a1dc "$asr/tokens.txt"
download model.int8.onnx c71f0ce00bec95b07744e116345e33d8cbbe08cef896382cf907bf4b51a2cd51 "$asr/model.int8.onnx"
download silero_vad.onnx 9e2449e1087496d8d4caba907f23e0bd3f78d91fa552479bb9c23ac09cbb1fd6 https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/silero_vad.onnx
download tokenizer.json f7f3b7af117d467b58374797691a6438d3e6b9e9cef800dfd5dced7f697a90cd "$clip/tokenizer.json"
download onnx/text_model_quantized.onnx 73baab855d406190da9faa498cfedf65f15cf309f4cc7385b7b032e6d08e5c3a "$clip/onnx/text_model_quantized.onnx"
download onnx/vision_model_quantized.onnx 583fd1110a514667812fee7d684952aaf82a99b959760c8d7dca7e0ab9839299 "$clip/onnx/vision_model_quantized.onnx"
