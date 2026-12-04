"""
Train and evaluate a compact CNN on the Doctor's Handwritten Prescription BD dataset
(3,120 training / 780 validation / 780 testing images across 78 medicine brands)
and export fused inference weights to public/models/rx_cnn_model.json.
"""

import csv
import io
import json
import os
import zipfile
import numpy as np
from PIL import Image
import torch
import torch.nn as nn
from torch.utils.data import TensorDataset, DataLoader

ZIP_PATH = os.environ.get(
    "RX_DATASET_ZIP",
    r"C:/Users/koila/.gemini/antigravity/brain/39eca6c2-d937-4821-9f51-079ae9dbe5e4/.user_uploaded/media_1796391401061_c5922045.zip",
)
BASE_DIR = "Doctor’s Handwritten Prescription BD dataset"
IMG_W, IMG_H = 96, 32


def preprocess_image_bytes(img_bytes: bytes) -> np.ndarray:
    img = Image.open(io.BytesIO(img_bytes)).convert("L")
    arr = np.asarray(img, dtype=np.float32) / 255.0

    # Invert dark ink on light paper -> bright ink on 0 background
    if arr.mean() > 0.5:
        arr = 1.0 - arr

    # Remove light paper shading
    p20 = np.percentile(arr, 20)
    arr = np.clip((arr - p20) / max(1.0 - p20, 1e-4), 0.0, 1.0)
    arr[arr < 0.15] = 0.0

    # Tight ink bounding box crop
    ys, xs = np.where(arr > 0.18)
    if len(xs) > 0 and len(ys) > 0:
        x0, x1 = max(0, xs.min() - 2), min(arr.shape[1], xs.max() + 3)
        y0, y1 = max(0, ys.min() - 2), min(arr.shape[0], ys.max() + 3)
        arr = arr[y0:y1, x0:x1]

    # Aspect-preserving resize into (IMG_H, IMG_W) centered canvas
    h, w = arr.shape
    scale = min((IMG_W - 4) / max(w, 1), (IMG_H - 4) / max(h, 1))
    nw = max(1, int(round(w * scale)))
    nh = max(1, int(round(h * scale)))

    crop_img = Image.fromarray((arr * 255.0).astype(np.uint8), mode="L").resize(
        (nw, nh), Image.Resampling.BILINEAR
    )
    canvas = Image.new("L", (IMG_W, IMG_H), 0)
    canvas.paste(crop_img, ((IMG_W - nw) // 2, (IMG_H - nh) // 2))
    out = np.asarray(canvas, dtype=np.float32) / 255.0
    if out.max() > 0:
        out = out / out.max()
    return out


def load_split(zf: zipfile.ZipFile, split_name: str, folder_name: str, csv_name: str):
    csv_path = f"{BASE_DIR}/{split_name}/{csv_name}"
    text = zf.read(csv_path).decode("utf-8-sig")
    rows = list(csv.DictReader(io.StringIO(text)))

    xs, brands, generics = [], [], []
    for row in rows:
        img_path = f"{BASE_DIR}/{split_name}/{folder_name}/{row['IMAGE'].strip()}"
        arr = preprocess_image_bytes(zf.read(img_path))
        xs.append(arr)
        brands.append(row["MEDICINE_NAME"].strip())
        generics.append(row["GENERIC_NAME"].strip())

    return np.stack(xs)[:, None, :, :], brands, generics


class HandwrittenRxCNN(nn.Module):
    def __init__(self, num_classes: int):
        super().__init__()
        self.conv1 = nn.Conv2d(1, 24, kernel_size=3, padding=1)
        self.bn1 = nn.BatchNorm2d(24)
        self.conv2 = nn.Conv2d(24, 48, kernel_size=3, padding=1)
        self.bn2 = nn.BatchNorm2d(48)
        self.conv3 = nn.Conv2d(48, 64, kernel_size=3, padding=1)
        self.bn3 = nn.BatchNorm2d(64)
        self.pool = nn.MaxPool2d(2, 2)
        self.relu = nn.ReLU()
        self.drop = nn.Dropout(0.25)
        # Input 32x96 -> pool1 16x48 -> pool2 8x24 -> pool3 4x12
        # AdaptiveAvgPool to 2x6 -> 64*2*6 = 768
        self.adapool = nn.AdaptiveAvgPool2d((2, 6))
        self.fc1 = nn.Linear(64 * 2 * 6, 192)
        self.fc2 = nn.Linear(192, num_classes)

    def forward(self, x):
        x = self.pool(self.relu(self.bn1(self.conv1(x))))
        x = self.pool(self.relu(self.bn2(self.conv2(x))))
        x = self.pool(self.relu(self.bn3(self.conv3(x))))
        x = self.adapool(x)
        x = x.flatten(1)
        x = self.drop(self.relu(self.fc1(x)))
        return self.fc2(x)


def fuse_conv_bn(conv: nn.Conv2d, bn: nn.BatchNorm2d):
    w = conv.weight.detach().clone()
    b = conv.bias.detach().clone() if conv.bias is not None else torch.zeros(conv.out_channels)
    gamma = bn.weight.detach()
    beta = bn.bias.detach()
    mean = bn.running_mean.detach()
    var = bn.running_var.detach()
    std = torch.sqrt(var + bn.eps)
    scale = gamma / std
    w_fused = w * scale.view(-1, 1, 1, 1)
    b_fused = (b - mean) * scale + beta
    return w_fused.numpy().tolist(), b_fused.numpy().tolist()


def evaluate(model: nn.Module, x_np: np.ndarray, y_np: np.ndarray):
    model.eval()
    with torch.no_grad():
        logits = model(torch.from_numpy(x_np))
        top1 = (logits.argmax(dim=1).numpy() == y_np).mean()
        top3_preds = torch.topk(logits, k=3, dim=1).indices.numpy()
        top3 = np.mean([y_np[i] in top3_preds[i] for i in range(len(y_np))])
        top5_preds = torch.topk(logits, k=5, dim=1).indices.numpy()
        top5 = np.mean([y_np[i] in top5_preds[i] for i in range(len(y_np))])
    return float(top1), float(top3), float(top5)


def augment_batch(xb: torch.Tensor) -> torch.Tensor:
    # Subtle random translation +-2px H, +-4px W for handwriting robustness
    out = xb.clone()
    B = out.shape[0]
    for i in range(B):
        dy = int(np.random.randint(-2, 3))
        dx = int(np.random.randint(-4, 5))
        if dy != 0 or dx != 0:
            out[i, 0] = torch.roll(out[i, 0], shifts=(dy, dx), dims=(0, 1))
    return out


def main():
    torch.manual_seed(42)
    np.random.seed(42)

    print("Loading dataset from zip...")
    with zipfile.ZipFile(ZIP_PATH) as zf:
        x_train, b_train, g_train = load_split(zf, "Training", "training_words", "training_labels.csv")
        x_val, b_val, _ = load_split(zf, "Validation", "validation_words", "validation_labels.csv")
        x_test, b_test, _ = load_split(zf, "Testing", "testing_words", "testing_labels.csv")

    classes = sorted(set(b_train))
    cls_to_idx = {c: i for i, c in enumerate(classes)}
    brand_to_generic = {b: g for b, g in zip(b_train, g_train)}

    y_train = np.array([cls_to_idx[b] for b in b_train], dtype=np.int64)
    y_val = np.array([cls_to_idx[b] for b in b_val], dtype=np.int64)
    y_test = np.array([cls_to_idx[b] for b in b_test], dtype=np.int64)

    print(f"Train: {x_train.shape}, Val: {x_val.shape}, Test: {x_test.shape}, Classes: {len(classes)}")

    model = HandwrittenRxCNN(len(classes))
    optimizer = torch.optim.AdamW(model.parameters(), lr=2.5e-3, weight_decay=1e-4)
    scheduler = torch.optim.lr_scheduler.CosineAnnealingLR(optimizer, T_max=28)
    criterion = nn.CrossEntropyLoss(label_smoothing=0.05)

    loader = DataLoader(
        TensorDataset(torch.from_numpy(x_train), torch.from_numpy(y_train)),
        batch_size=64,
        shuffle=True,
    )

    best_val = 0.0
    best_state = None
    for epoch in range(1, 29):
        model.train()
        total_loss = 0.0
        for xb, yb in loader:
            xb_aug = augment_batch(xb)
            optimizer.zero_grad()
            loss = criterion(model(xb_aug), yb)
            loss.backward()
            optimizer.step()
            total_loss += float(loss.item()) * len(xb)
        scheduler.step()

        val1, val3, _ = evaluate(model, x_val, y_val)
        if val1 > best_val:
            best_val = val1
            best_state = {k: v.clone() for k, v in model.state_dict().items()}
        if epoch % 5 == 0 or epoch == 28:
            tr1, _, _ = evaluate(model, x_train, y_train)
            print(f"Epoch {epoch:2d} | Loss {total_loss/len(x_train):.4f} | Train@1 {tr1*100:.1f}% | Val@1 {val1*100:.1f}% | Val@3 {val3*100:.1f}%")

    if best_state is not None:
        model.load_state_dict(best_state)

    tr1, tr3, tr5 = evaluate(model, x_train, y_train)
    v1, v3, v5 = evaluate(model, x_val, y_val)
    te1, te3, te5 = evaluate(model, x_test, y_test)
    print(f"\nFINAL -> Train@1: {tr1*100:.2f}% | Val@1: {v1*100:.2f}% | Test@1: {te1*100:.2f}% | Test@3: {te3*100:.2f}% | Test@5: {te5*100:.2f}%")

    # Export compact fused weights to JSON for browser/Node TypeScript inference
    os.makedirs("public/models", exist_ok=True)
    c1w, c1b = fuse_conv_bn(model.conv1, model.bn1)
    c2w, c2b = fuse_conv_bn(model.conv2, model.bn2)
    c3w, c3b = fuse_conv_bn(model.conv3, model.bn3)

    # Round weights to 4 decimals to keep JSON compact for fast loading
    def r4(arr):
        return np.round(np.asarray(arr, dtype=np.float32), 4).tolist()

    export_payload = {
        "architecture": "HandwrittenRxCNN-v1",
        "inputSize": [IMG_W, IMG_H],
        "classes": classes,
        "brandToGeneric": brand_to_generic,
        "metrics": {
            "trainSamples": len(x_train),
            "valSamples": len(x_val),
            "testSamples": len(x_test),
            "valTop1": round(v1, 4),
            "testTop1": round(te1, 4),
            "testTop3": round(te3, 4),
            "testTop5": round(te5, 4),
        },
        "layers": {
            "conv1": {"weight": r4(c1w), "bias": r4(c1b)},
            "conv2": {"weight": r4(c2w), "bias": r4(c2b)},
            "conv3": {"weight": r4(c3w), "bias": r4(c3b)},
            "fc1": {"weight": r4(model.fc1.weight.detach().numpy()), "bias": r4(model.fc1.bias.detach().numpy())},
            "fc2": {"weight": r4(model.fc2.weight.detach().numpy()), "bias": r4(model.fc2.bias.detach().numpy())},
        },
    }

    out_json = "public/models/rx_cnn_model.json"
    with open(out_json, "w", encoding="utf-8") as f:
        json.dump(export_payload, f, separators=(",", ":"))
    print(f"Saved {out_json}: {os.path.getsize(out_json)/1024:.1f} KB")

    # Export 6 real test images into public/samples/rx/ for live demo/evaluator testing
    os.makedirs("public/samples/rx", exist_ok=True)
    with zipfile.ZipFile(ZIP_PATH) as zf:
        text = zf.read(f"{BASE_DIR}/Testing/testing_labels.csv").decode("utf-8-sig")
        test_rows = list(csv.DictReader(io.StringIO(text)))
        seen_brands = set()
        sample_manifest = []
        for row in test_rows:
            b = row["MEDICINE_NAME"].strip()
            if b in seen_brands:
                continue
            if b in {"Aceta", "Azithrocin", "Maxpro", "Montair", "Alatrol", "Metro"}:
                seen_brands.add(b)
                fname = f"{b.lower().replace(' ', '_')}_{row['IMAGE'].strip()}"
                raw_bytes = zf.read(f"{BASE_DIR}/Testing/testing_words/{row['IMAGE'].strip()}")
                with open(f"public/samples/rx/{fname}", "wb") as out_img:
                    out_img.write(raw_bytes)
                sample_manifest.append({
                    "file": f"/samples/rx/{fname}",
                    "brand": b,
                    "generic": row["GENERIC_NAME"].strip(),
                })
        with open("public/samples/rx/manifest.json", "w", encoding="utf-8") as mf:
            json.dump(sample_manifest, mf, indent=2)
        print(f"Exported {len(sample_manifest)} test samples to public/samples/rx/")


if __name__ == "__main__":
    main()
