"""Local speech and image inference. No network access or model downloads."""
import json
import io
import base64
import sys
import wave
from pathlib import Path

import numpy as np

folder = Path(sys.argv[1])


def speech():
    import sherpa_onnx as sherpa

    with wave.open(str(folder / "speech.wav")) as wav:
        samples = np.frombuffer(wav.readframes(wav.getnframes()), dtype="<i2").astype("float32") / 32768
    config = sherpa.VadModelConfig()
    config.silero_vad.model = "silero_vad.onnx"
    config.silero_vad.min_silence_duration = 0.48
    config.silero_vad.max_speech_duration = 18
    vad = sherpa.VoiceActivityDetector(config, buffer_size_in_seconds=190)
    for i in range(0, len(samples), 512):
        vad.accept_waveform(samples[i:i+512])
    vad.flush()
    recognizer = sherpa.OfflineRecognizer.from_sense_voice(
        model="model.int8.onnx", tokens="tokens.txt", use_itn=True, num_threads=3)
    segments = []
    while not vad.empty():
        clip = vad.front
        stream = recognizer.create_stream()
        left = max(0, clip.start - (16000 if not segments else 1600))
        right = min(len(samples), clip.start+len(clip.samples)+800)
        stream.accept_waveform(16000, samples[left:right])
        recognizer.decode_stream(stream)
        result = stream.result
        base = left / 16000
        end = right / 16000
        tokens, times = result.tokens, result.timestamps
        if not times or len(tokens) != len(times):
            if result.text.strip():
                segments.append(dict(start=round(base, 2), end=round(end, 2), text=result.text.strip()))
        else:
            begin = 0
            for i, token in enumerate(tokens):
                last = i == len(tokens)-1
                elapsed = times[i]-times[begin]
                if last or elapsed >= 5 or (elapsed >= 1.3 and token in "，。！；？,.!?"):
                    text = "".join(tokens[begin:i+1]).replace("▁", " ").strip()
                    start = base + times[begin]
                    stop = end if last else min(end, base + times[i+1])
                    if stop > start and text:
                        segments.append(dict(start=round(start, 2), end=round(stop, 2), text=text))
                    begin = i+1
        vad.pop()
    return segments


# CLIP compares each keyframe with shooting styles, not product claims.
PROMPTS = {
    "人物口播": "a close up of a person talking to the camera",
    "商品陈列": "a display of many products in packages stacked together",
    "手持商品": "hands holding a packaged product up to the camera",
    "包装细节": "close up of a product label with fine print on packaging",
    "拆箱展示": "hands inside an open brown cardboard shipping box",
    "纸品演示": "hands pulling apart a white paper tissue",
    "用水演示": "a hand under running water in a sink",
    "悬挂展示": "a bag hanging from a hook on a wall",
    "标签特写": "a close up of the back of a package with a barcode and printed text",
    "手部操作": "a close up of two hands demonstrating how to use an object",
    "材质特写": "macro close up of a fabric or paper texture",
    "居家场景": "a wide shot of a furnished home interior",
    "食品特写": "a close up of food ready to eat",
    "穿搭展示": "a person modeling clothes full body",
    "图文信息": "a graphic poster with text and prices",
    "户外场景": "outdoor scenery in the countryside",
    "屏幕录制": "a screenshot of a phone shopping app interface",
    "未确定": "an unclear blurry video frame",
}


PRODUCT_TYPES = {
    "商品全貌": "a clean catalog photograph of a packaged product on a plain background",
    "包装细节": "a close up of the side of product packaging with detailed printed information",
    "材质细节": "extreme macro photograph of material texture",
    "使用场景": "a photo of a person demonstrating a product with hands in a home",
    "环境陈列": "a lifestyle photo of a product placed in a furnished room",
    "营销海报": "a colorful e-commerce advertising poster with large prices and text",
}


def vision(prompts=PROMPTS):
    import onnxruntime as ort
    from tokenizers import Tokenizer
    from PIL import Image, ImageOps

    opts = ort.SessionOptions()
    opts.intra_op_num_threads = 3

    def model(kind):
        return ort.InferenceSession("onnx/"+kind+"_model_quantized.onnx", opts,
                                    providers=["CPUExecutionProvider"])

    tok = Tokenizer.from_file("tokenizer.json")
    tok.enable_padding(pad_id=0)
    ids = np.asarray([e.ids for e in tok.encode_batch(list(prompts.values()))], dtype=np.int64)
    texts = model("text").run(None, {"input_ids": ids})[0]
    texts /= np.linalg.norm(texts, axis=1, keepdims=True)
    visual = model("vision")
    results = []
    for name in sys.argv[2:]:
        image = Image.open(folder / name).convert("RGB").resize((224,224),Image.Resampling.BICUBIC)
        pixels = (np.asarray(image)/255 - [0.48145466,0.4578275,0.40821073]) / [0.26862954,0.26130258,0.27577711]
        inp = pixels.transpose(2,0,1)[None].astype("float32")
        vec = visual.run(None, {"pixel_values":inp})[0][0]
        scores = texts @ (vec/np.linalg.norm(vec))
        first, second = np.argsort(-scores)[:2]
        label = list(prompts)[first] if scores[first] >= .18 and scores[first]-scores[second] > .004 else "未确定"
        results.append(label)
    return results


def thumbs():
    from PIL import Image
    out = []
    for name in sys.argv[2:]:
        image = Image.open(folder / name).convert("RGB")
        image.thumbnail((208, 272))
        buf = io.BytesIO()
        image.save(buf, "JPEG", quality=72)
        out.append(base64.b64encode(buf.getvalue()).decode())
    return out


if sys.argv[1] == "--products":
    folder = Path(".")
    print(json.dumps(vision(PRODUCT_TYPES), ensure_ascii=False))
    sys.exit(0)

output = {}
for key, fn in [("speech", speech), ("vision", vision), ("thumbs", thumbs)]:
    if key == "speech" and not (folder / "speech.wav").exists():
        continue
    try:
        output[key] = fn()
    except Exception as exc:
        print(key, type(exc).__name__, file=sys.stderr)
print(json.dumps(output, ensure_ascii=False))
