"""Single-subject upper-body guide. Extraction and rendering run separately."""
import json
import math
from pathlib import Path
import subprocess
import sys

import numpy as np
from PIL import Image, ImageDraw


def shift(before, now):
    """Consensus of textured peripheral blocks. Ignore cuts and weak agreement."""
    if before is None:
        return None
    matches = []
    for x, y in [(x, y) for x in (6, 78) for y in (6, 36, 70, 112, 136)]:
        patch = before[y:y+12, x:x+12]
        if patch.std() < 9:
            continue
        region = now[y-5:y+17, x-5:x+17]
        offsets = np.lib.stride_tricks.sliding_window_view(region, (12, 12))
        error = np.abs(offsets - patch).mean(axis=(2, 3))
        if error.min() < 9:
            dy, dx = np.unravel_index(error.argmin(), error.shape)
            matches.append([int(dx)-5, int(dy)-5])
    if len(matches) < 3:
        return None
    delta = np.median(matches, axis=0)
    agrees = np.max(np.abs(np.array(matches)-delta), axis=1) <= 1
    return delta.round().astype(int).tolist() if agrees.mean() >= .7 else None


def extract(ffmpeg, path, start, seconds):
    import onnxruntime as ort
    opts = ort.SessionOptions()
    opts.intra_op_num_threads = 4
    model = Path.home()/'.local/share/affiliate-workbench/analysis/rtmpose-m.onnx'
    net = ort.InferenceSession(str(model), sess_options=opts, providers=['CPUExecutionProvider'])
    name = net.get_inputs()[0].name
    before = None
    frames = []
    # 9:16 output area in the model input, with a margin for cropped elbows.
    args = [ffmpeg, '-nostdin', '-loglevel', 'error', '-ss', start, '-i', path,
            '-t', seconds, '-an', '-vf', 'fps=8,scale=198:352:force_original_aspect_ratio=decrease,'
            'pad=288:384:(ow-iw)/2:(oh-ih)/2', '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-']
    with subprocess.Popen(args, stdout=subprocess.PIPE) as proc:
        while raw := proc.stdout.read(288*384*3):
            rgb = np.frombuffer(raw, np.uint8).reshape(384, 288, 3)
            gray = np.array(Image.fromarray(rgb[16:368, 45:243]).convert('L').resize((96, 160)), dtype=np.int16)
            delta = shift(before, gray)
            before = gray
            data = ((rgb-[123.675,116.28,103.53])/[58.395,57.12,57.375]).astype(np.float32)
            a, b = net.run(None, {name: data.transpose(2,0,1)[None]})
            score = np.minimum(a[0].max(1), b[0].max(1))
            points = np.column_stack([(a[0].argmax(1)/2-45)/198, (b[0].argmax(1)/2-16)/352])
            # Face points are reduced in process to a single centre and coarse turn.
            head = (points[3]+points[4])/2
            back = points[5,0] < points[6,0]
            yaw = (points[0,0]-head[0]) / max(.12, abs(points[5,0]-points[6,0]))
            direction = 2 if back else int(np.clip(round(yaw*4), -1, 1))
            valid = min(score[5:7]) >= .32 and max(score[:5]) >= .35 and (
                .035 < np.linalg.norm(head-(points[5]+points[6])/2) < .5)
            joints = [points[i].round(3).tolist() if score[i] >= .32 else None for i in range(5,13)]
            pose = [*joints, head.round(2).tolist(), direction] if valid else []
            frames.append([pose, delta])
    if proc.returncode:
        raise RuntimeError('decode failed')
    print(json.dumps(frames, separators=(',', ':')))


SIZE = (540, 960)


def draw(pose):
    # All shapes and colours are procedural. No original frame is accessible here.
    im = Image.new('RGB', (864, 1536), '#eef2f6')
    d = ImageDraw.Draw(im)
    p = [np.array(q)*im.size if q else None for q in pose[:9]]
    turn = pose[9]
    mid = (p[0]+p[1])/2
    radius = np.clip(max(math.dist(mid,p[8])*.57,math.dist(p[0],p[1])*.24), 79, 158)
    def ball(x, r, color):
        d.ellipse((*tuple(x-r), *tuple(x+r)), fill=color)

    def tube(a, b, r, color):
        d.line([tuple(a),tuple(b)], fill=color, width=int(r*2))
        ball(a,r,color)
        ball(b,r,color)

    def joint(i):
        return p[i] if p[i] is not None else mid + [(-1 if i==7 else 1)*radius, radius*4.6]

    def arm(i):
        a, b, c = p[i], p[i+2], p[i+4]
        # Back views may assign both arms to one elbow when the other
        # leaves the crop. Omit the unreliable joint instead of crossing the body.
        if b is not None and math.dist(a,b) > 4.1*radius:
            b = None
        if b is not None:
            tube(a,b,radius*.41,'#365678')
            ball(b,radius*.37,'#294462')
            if c is not None:
                tube(b,c,radius*.32,'#608fb0')
        elif c is not None and math.dist(a,c) <= 4*radius:
            tube(a,c,radius*.30,'#608fb0')
        if c is not None:
            ball(c,radius*.38,'#dd692b')

    body = '#284661' if turn == 2 else '#427294'
    hips = [joint(6), joint(7)]
    d.polygon([tuple(x) for x in (p[0], p[1], hips[1], hips[0])], fill=body)
    for i in range(2):
        tube(p[i],hips[i],radius*.46,body)
    tube(*hips,radius*.46,body)
    tube(mid,p[8],radius*.46,'#355778')
    head = p[8]-[0,radius*.15]
    size = radius*np.array([.91,1.12])
    d.ellipse((*tuple(head-size),*tuple(head+size)),fill='#385470' if turn==2 else '#83adc6')
    if turn != 2:
        center = head+[turn*.59*radius,0]
        tube(center-[radius*.18,0],center+[radius*.18,0],radius*.09,'#f6fbff')
    for i in range(2):
        arm(i)
    return im.resize(SIZE, Image.Resampling.LANCZOS)


def render(ffmpeg, path):
    poses = json.load(sys.stdin)
    args = [ffmpeg,'-nostdin','-v','error','-f','rawvideo','-pix_fmt','rgb24','-s',f'{SIZE[0]}x{SIZE[1]}',
            '-r','16','-i','-','-an','-c:v','libx264','-pix_fmt','yuv420p','-crf','17',
            '-movflags','+faststart',path]
    with subprocess.Popen(args, stdin=subprocess.PIPE) as proc:
        for pose in poses:
            proc.stdin.write(draw(pose).tobytes())
    if proc.returncode:
        raise RuntimeError('encode failed')


if __name__ == '__main__':
    if sys.argv[1] == 'extract':
        extract(*sys.argv[2:])
    elif sys.argv[1] == 'render':
        render(*sys.argv[2:])
