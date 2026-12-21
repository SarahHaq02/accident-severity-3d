"""Fine-tune SmolLM2 360M for MARBLE's four agents with LoRA. Fits on a 4 GB graphics card.
The paper says its best model was fine-tuned for the agents but gives no recipe, so these settings are ours."""
import json, sys, time
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
import numpy as np, pandas as pd, torch
from peft import LoraConfig, get_peft_model
from common import ROOT, load
from marble import OUR_SLM, Slm, describe, short_prompt

EPOCHS, BATCH, RATE = 3, 16, 3e-4
quick = "--quick" in sys.argv
torch.manual_seed(42); rng = np.random.default_rng(0)


def examples(name):                                                             # files written by prepare_slm.py
    rows = pd.read_parquet(ROOT / f"data/processed/slm_{name}_rows.parquet")
    return [(short_prompt(a, text), int(r["severity"]) - 1) for r in rows.to_dict("records") for a, text in describe(r).items()]


data, val = examples("train"), examples("val")
if quick:
    data, val = data[:160], val[:64]
slm = Slm(OUR_SLM, device="cuda")
net = get_peft_model(slm.net, LoraConfig(r=8, lora_alpha=16, lora_dropout=0.05, target_modules=["q_proj", "v_proj"], task_type="CAUSAL_LM"))
slm.net = net; net.print_trainable_parameters()
learn = [p for p in net.parameters() if p.requires_grad]
for p in learn:
    p.data = p.data.float()                                                    # the small trained part needs full precision
opt = torch.optim.AdamW(learn, RATE, weight_decay=0.01)
steps = EPOCHS * (len(data) // BATCH); sched = torch.optim.lr_scheduler.OneCycleLR(opt, RATE, total_steps=steps, pct_start=0.05)
scale = torch.amp.GradScaler("cuda"); start = time.perf_counter(); step, run, best, log = 0, [], 9e9, []
for e in range(EPOCHS):
    net.train(); order = rng.permutation(len(data))
    for k in range(0, len(data) - BATCH + 1, BATCH):
        part = [data[i] for i in order[k:k + BATCH]]
        x, digits = slm.start_answer([p for p, _ in part])
        with torch.autocast("cuda", dtype=torch.float16):
            out = net(**x, logits_to_keep=1).logits[:, -1, digits]
        loss = torch.nn.functional.cross_entropy(out.float(), torch.tensor([y for _, y in part], device=out.device))
        opt.zero_grad(); scale.scale(loss).backward(); scale.unscale_(opt); torch.nn.utils.clip_grad_norm_(learn, 1.0); scale.step(opt); scale.update(); sched.step()
        run.append(loss.item()); step += 1
        if step % (5 if quick else 50) == 0:
            s = time.perf_counter() - start
            print(f"step {step}/{steps} loss {np.mean(run[-50:]):.3f} {s:.0f}s, about {s / step * (steps - step) / 60:.0f} min left, {torch.cuda.max_memory_allocated() / 1e9:.1f} GB", flush=True)
    net.eval(); p = np.concatenate([slm.judge([q for q, _ in val[k:k + 64]]) for k in range(0, len(val), 64)]); y = np.array([y for _, y in val])
    log.append({"train_loss": float(np.mean(run[-steps // EPOCHS:])), "val_loss": float(-np.log(p[np.arange(len(y)), y]).mean()), "val_accuracy": float((p.argmax(1) == y).mean())})
    print("round", e + 1, {k: round(v, 3) for k, v in log[-1].items()}, flush=True)
    if log[-1]["val_loss"] < best:                                              # keep the round that does best on accidents it did not learn from
        best = log[-1]["val_loss"]
        net.save_pretrained(ROOT / ("models/quick_slm_agents" if quick else "models/slm_agents"))
if not quick:
    json.dump({"base": OUR_SLM, "accidents": len(data) // 4, "examples": len(data), "rounds": log,
               "train_seconds": time.perf_counter() - start, "trained_parameters": sum(p.numel() for p in learn)}, open(ROOT / "results/slm_training.json", "w"), indent=1)
