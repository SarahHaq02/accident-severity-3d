"""Train Model B as in Paper B: SMOTE + random under-sampling, Adam, learning rate 0.001, L2 0.1113e-4, squared error of the risk value.
python src/train_b.py                               the final model
options for tests: --name x --loss mse|both --balance equal|part --epochs 100 --parts cnn,lstm,local --top 15 (only the strongest inputs of shap.json)"""
import argparse, json, sys, time
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
import torch
from safetensors.torch import load_file, save_file
from common import ROOT, load, save, score
from features import FEATURES, factor
from model_b import CnnBiLstmAttention, risk_value

p = argparse.ArgumentParser()
p.add_argument("--name", default="model_b"); p.add_argument("--loss", default="both"); p.add_argument("--balance", default="part")
p.add_argument("--epochs", type=int, default=100); p.add_argument("--parts", default="cnn,lstm,local"); p.add_argument("--top", type=int, default=0)
o = p.parse_args(); parts = o.parts.split(",")
BATCH, PATIENCE = 2048, 15
torch.manual_seed(42); dev = "cuda" if torch.cuda.is_available() else "cpu"
best = [r[0] for r in json.load(open(ROOT / "results/shap.json"))["model_b"]][:o.top or None] if o.top else None         # Paper B, section IV-D
use = [i for i, f in enumerate(FEATURES) if best is None or factor(f) in best]
T = {k: torch.from_numpy(v[:, use] if k[0] == "X" else v).to(dev) for k, v in load().items()}


def smote(x, n):
    """New accidents of a rare severity: take a real one and move a random part of the way to one of its 5 nearest neighbours."""
    near = torch.cat([torch.cdist(part, x).topk(6, largest=False).indices[:, 1:] for part in x.split(1000)])
    i = torch.randint(len(x), (n,), device=dev); j = near[i, torch.randint(5, (n,), device=dev)]
    return x[i] + torch.rand(n, 1, device=dev) * (x[j] - x[i])


def balance(x, y, sizes):
    """Paper B, section IV-A: SMOTE for severities with too few accidents, random under-sampling for the others. Training rows only."""
    xs, ys = [], []
    for k, n in enumerate(sizes):
        rows = x[y == k]
        xs.append(torch.cat([rows, smote(rows, n - len(rows))]) if n > len(rows) else rows[torch.randperm(len(rows), device=dev)[:n]])
        ys.append(torch.full((n,), k, device=dev))
    return torch.cat(xs), torch.cat(ys)


# The paper does not say how far it balances. "part" keeps severity 2 the most common one, "equal" makes all four the same size.
X, y = balance(T["X_train"], T["y_train"], {"equal": [100_000] * 4, "part": [32_000, 302_000, 145_000, 53_000]}[o.balance])
net = CnnBiLstmAttention(len(use), "cnn" in parts, "lstm" in parts, next((a for a in ("local", "global") if a in parts), None)).to(dev)
opt = torch.optim.Adam(net.parameters(), 1e-3, weight_decay=0.1113e-4)
sched = torch.optim.lr_scheduler.CosineAnnealingLR(opt, o.epochs)


def loss_fn(logits, y):
    """Equation 16: squared error of the risk value, higher risks count more. "both" adds cross-entropy, so the four probabilities are learned too."""
    w = (y + 1).float(); mse = (w * (risk_value(logits) - w) ** 2).sum() / w.sum()
    return mse + torch.nn.functional.cross_entropy(logits, y) if o.loss == "both" else mse


def predict(x):
    net.eval()
    with torch.inference_mode():
        z = torch.cat([net(b) for b in x.split(8192)])
        return (z.argmax(1) if o.loss == "both" else risk_value(z).round().long().sub(1).clamp(0, 3)).cpu().numpy()


yv = T["y_val"].cpu().numpy(); path = ROOT / f"models/{o.name}.safetensors"; best, bad, t = -1, 0, time.perf_counter()
for e in range(o.epochs):
    net.train(); s, total = time.perf_counter(), 0
    for i in torch.randperm(len(X), device=dev).split(BATCH):
        loss = loss_fn(net(X[i]), y[i]); opt.zero_grad(); loss.backward(); opt.step(); total += loss.detach() * len(i)
    sched.step(); v = score(yv, predict(T["X_val"]))
    print(f"epoch {e + 1} loss {total.item() / len(X):.4f} val macro F1 {v['macro_f1']:.4f} accuracy {v['accuracy']:.4f} MAE {v['mae']:.4f} {time.perf_counter() - s:.0f}s", flush=True)
    if v["macro_f1"] > best: best, bad = v["macro_f1"], 0; save_file(net.state_dict(), path)
    else:
        bad += 1
        if bad == PATIENCE: break
net.load_state_dict(load_file(path))
save(o.name, {"name": "CNN-BiLSTM-Attention", "options": vars(o), "device": dev, "parameters": sum(q.numel() for q in net.parameters()), "epochs": e + 1,
     "train_seconds": time.perf_counter() - t, "size_mb": path.stat().st_size / 1e6, "val": score(yv, predict(T["X_val"])), "test": score(T["y_test"].cpu().numpy(), predict(T["X_test"]))})
