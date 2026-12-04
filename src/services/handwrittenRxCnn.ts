export interface RxCnnPrediction {
  brand: string;
  generic: string;
  confidence: number;
}

export interface RxCnnInferenceResult {
  topPrediction: RxCnnPrediction;
  top3: RxCnnPrediction[];
  metrics: {
    trainSamples: number;
    valSamples: number;
    testSamples: number;
    valTop1: number;
    testTop1: number;
    testTop3: number;
    testTop5: number;
  };
}

interface RxCnnModelJson {
  architecture: string;
  inputSize: [number, number];
  classes: string[];
  brandToGeneric: Record<string, string>;
  metrics: RxCnnInferenceResult["metrics"];
  layers: {
    conv1: { weight: number[][][][]; bias: number[] };
    conv2: { weight: number[][][][]; bias: number[] };
    conv3: { weight: number[][][][]; bias: number[] };
    fc1: { weight: number[][]; bias: number[] };
    fc2: { weight: number[][]; bias: number[] };
  };
}

let cachedModel: RxCnnModelJson | null = null;
let modelLoadPromise: Promise<RxCnnModelJson> | null = null;

export async function loadHandwrittenRxModel(): Promise<RxCnnModelJson> {
  if (cachedModel) return cachedModel;
  if (!modelLoadPromise) {
    modelLoadPromise = fetch("/models/rx_cnn_model.json")
      .then((res) => {
        if (!res.ok) throw new Error("Failed to load trained prescription CNN model");
        return res.json();
      })
      .then((json: RxCnnModelJson) => {
        cachedModel = json;
        return json;
      });
  }
  return modelLoadPromise;
}

function conv2dRelu(
  input: Float32Array,
  inC: number,
  h: number,
  w: number,
  weight: number[][][][],
  bias: number[]
): Float32Array {
  const outC = weight.length;
  const out = new Float32Array(outC * h * w);

  for (let oc = 0; oc < outC; oc++) {
    const wOc = weight[oc];
    const b = bias[oc];
    const ocOffset = oc * h * w;

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let sum = b;
        for (let ic = 0; ic < inC; ic++) {
          const wIc = wOc[ic];
          const icOffset = ic * h * w;
          for (let ky = -1; ky <= 1; ky++) {
            const iy = y + ky;
            if (iy < 0 || iy >= h) continue;
            const wRow = wIc[ky + 1];
            const rowOffset = icOffset + iy * w;
            for (let kx = -1; kx <= 1; kx++) {
              const ix = x + kx;
              if (ix < 0 || ix >= w) continue;
              sum += input[rowOffset + ix] * wRow[kx + 1];
            }
          }
        }
        out[ocOffset + y * w + x] = sum > 0 ? sum : 0;
      }
    }
  }
  return out;
}

function maxPool2x2(input: Float32Array, c: number, h: number, w: number): Float32Array {
  const oh = h >> 1;
  const ow = w >> 1;
  const out = new Float32Array(c * oh * ow);

  for (let ch = 0; ch < c; ch++) {
    const inOff = ch * h * w;
    const outOff = ch * oh * ow;
    for (let y = 0; y < oh; y++) {
      const y2 = y * 2;
      for (let x = 0; x < ow; x++) {
        const x2 = x * 2;
        const a = input[inOff + y2 * w + x2];
        const b = input[inOff + y2 * w + x2 + 1];
        const d = input[inOff + (y2 + 1) * w + x2];
        const e = input[inOff + (y2 + 1) * w + x2 + 1];
        out[outOff + y * ow + x] = Math.max(a, b, d, e);
      }
    }
  }
  return out;
}

function adaptiveAvgPool2x6(input: Float32Array, c: number, h: number, w: number): Float32Array {
  const outH = 2;
  const outW = 6;
  const out = new Float32Array(c * outH * outW);

  for (let ch = 0; ch < c; ch++) {
    const inOff = ch * h * w;
    const outOff = ch * outH * outW;
    for (let oy = 0; oy < outH; oy++) {
      const yStart = Math.floor((oy * h) / outH);
      const yEnd = Math.ceil(((oy + 1) * h) / outH);
      for (let ox = 0; ox < outW; ox++) {
        const xStart = Math.floor((ox * w) / outW);
        const xEnd = Math.ceil(((ox + 1) * w) / outW);
        let sum = 0;
        let cnt = 0;
        for (let y = yStart; y < yEnd; y++) {
          for (let x = xStart; x < xEnd; x++) {
            sum += input[inOff + y * w + x];
            cnt++;
          }
        }
        out[outOff + oy * outW + ox] = cnt > 0 ? sum / cnt : 0;
      }
    }
  }
  return out;
}

function linearLayer(input: Float32Array, weight: number[][], bias: number[], relu: boolean): Float32Array {
  const outDim = weight.length;
  const inDim = input.length;
  const out = new Float32Array(outDim);

  for (let o = 0; o < outDim; o++) {
    const wRow = weight[o];
    let sum = bias[o];
    for (let i = 0; i < inDim; i++) {
      sum += input[i] * wRow[i];
    }
    out[o] = relu ? (sum > 0 ? sum : 0) : sum;
  }
  return out;
}

function softmax(logits: Float32Array): Float32Array {
  let maxVal = -Infinity;
  for (let i = 0; i < logits.length; i++) {
    if (logits[i] > maxVal) maxVal = logits[i];
  }
  const exps = new Float32Array(logits.length);
  let sum = 0;
  for (let i = 0; i < logits.length; i++) {
    const v = Math.exp(logits[i] - maxVal);
    exps[i] = v;
    sum += v;
  }
  for (let i = 0; i < logits.length; i++) {
    exps[i] /= sum;
  }
  return exps;
}

/**
 * Mirrors Python preprocessing in scripts/train_medicine_model.py:
 * grayscale -> invert bright background -> percentile stretch -> ink crop -> centered 96x32 tensor.
 */
export function preprocessRgbaToTensor(
  rgba: Uint8ClampedArray,
  srcW: number,
  srcH: number,
  targetW = 96,
  targetH = 32
): Float32Array {
  const total = srcW * srcH;
  const gray = new Float32Array(total);
  let sum = 0;

  for (let i = 0; i < total; i++) {
    const lum = (0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2]) / 255.0;
    gray[i] = lum;
    sum += lum;
  }

  if (sum / Math.max(total, 1) > 0.5) {
    for (let i = 0; i < total; i++) gray[i] = 1.0 - gray[i];
  }

  // Approximate 20th percentile
  const sorted = Array.from(gray).sort((a, b) => a - b);
  const p20 = sorted[Math.floor(0.2 * (sorted.length - 1))] || 0;
  const denom = Math.max(1.0 - p20, 1e-4);

  let minX = srcW;
  let maxX = -1;
  let minY = srcH;
  let maxY = -1;

  for (let y = 0; y < srcH; y++) {
    for (let x = 0; x < srcW; x++) {
      const idx = y * srcW + x;
      let v = Math.min(1.0, Math.max(0.0, (gray[idx] - p20) / denom));
      if (v < 0.15) v = 0.0;
      gray[idx] = v;
      if (v > 0.18) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  const x0 = maxX >= minX ? Math.max(0, minX - 2) : 0;
  const x1 = maxX >= minX ? Math.min(srcW, maxX + 3) : srcW;
  const y0 = maxY >= minY ? Math.max(0, minY - 2) : 0;
  const y1 = maxY >= minY ? Math.min(srcH, maxY + 3) : srcH;

  const cropW = Math.max(1, x1 - x0);
  const cropH = Math.max(1, y1 - y0);
  const scale = Math.min((targetW - 4) / cropW, (targetH - 4) / cropH);
  const nw = Math.max(1, Math.round(cropW * scale));
  const nh = Math.max(1, Math.round(cropH * scale));
  const ox = Math.floor((targetW - nw) / 2);
  const oy = Math.floor((targetH - nh) / 2);

  const out = new Float32Array(targetW * targetH);
  let maxVal = 0;

  for (let dy = 0; dy < nh; dy++) {
    const sy = y0 + (dy + 0.5) * (cropH / nh) - 0.5;
    const sy0 = Math.max(y0, Math.min(y1 - 1, Math.floor(sy)));
    const sy1 = Math.max(y0, Math.min(y1 - 1, sy0 + 1));
    const fy = Math.max(0, sy - sy0);

    for (let dx = 0; dx < nw; dx++) {
      const sx = x0 + (dx + 0.5) * (cropW / nw) - 0.5;
      const sx0 = Math.max(x0, Math.min(x1 - 1, Math.floor(sx)));
      const sx1 = Math.max(x0, Math.min(x1 - 1, sx0 + 1));
      const fx = Math.max(0, sx - sx0);

      const v00 = gray[sy0 * srcW + sx0];
      const v01 = gray[sy0 * srcW + sx1];
      const v10 = gray[sy1 * srcW + sx0];
      const v11 = gray[sy1 * srcW + sx1];
      const val = (v00 * (1 - fx) + v01 * fx) * (1 - fy) + (v10 * (1 - fx) + v11 * fx) * fy;
      out[(oy + dy) * targetW + (ox + dx)] = val;
      if (val > maxVal) maxVal = val;
    }
  }

  if (maxVal > 0) {
    for (let i = 0; i < out.length; i++) out[i] /= maxVal;
  }
  return out;
}

export function runCnnForward(model: RxCnnModelJson, tensor: Float32Array): RxCnnInferenceResult {
  const [W, H] = model.inputSize;
  const x1 = maxPool2x2(conv2dRelu(tensor, 1, H, W, model.layers.conv1.weight, model.layers.conv1.bias), 24, H, W);
  const x2 = maxPool2x2(conv2dRelu(x1, 24, H >> 1, W >> 1, model.layers.conv2.weight, model.layers.conv2.bias), 48, H >> 1, W >> 1);
  const x3 = maxPool2x2(conv2dRelu(x2, 48, H >> 2, W >> 2, model.layers.conv3.weight, model.layers.conv3.bias), 64, H >> 2, W >> 2);
  const xPool = adaptiveAvgPool2x6(x3, 64, H >> 3, W >> 3);
  const h1 = linearLayer(xPool, model.layers.fc1.weight, model.layers.fc1.bias, true);
  const logits = linearLayer(h1, model.layers.fc2.weight, model.layers.fc2.bias, false);
  const probs = softmax(logits);

  const ranked = Array.from(probs)
    .map((p, idx) => ({
      brand: model.classes[idx],
      generic: model.brandToGeneric[model.classes[idx]] || "Registered Formulation",
      confidence: Math.round(p * 1000) / 10,
    }))
    .sort((a, b) => b.confidence - a.confidence);

  return {
    topPrediction: ranked[0],
    top3: ranked.slice(0, 3),
    metrics: model.metrics,
  };
}

export async function predictHandwrittenPrescription(imageDataUrl: string): Promise<RxCnnInferenceResult | null> {
  try {
    const model = await loadHandwrittenRxModel();
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.crossOrigin = "anonymous";
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = imageDataUrl;
    });

    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth || img.width || 240;
    canvas.height = img.naturalHeight || img.height || 80;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0);
    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);

    const tensor = preprocessRgbaToTensor(imgData.data, canvas.width, canvas.height, model.inputSize[0], model.inputSize[1]);
    return runCnnForward(model, tensor);
  } catch (err) {
    console.warn("HandwrittenRxCNN prediction error:", err);
    return null;
  }
}
