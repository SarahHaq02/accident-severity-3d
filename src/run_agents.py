"""Ask the four language model agents about the test accidents. Needs a graphics card.
python src/run_agents.py          the ready-made model reasons step by step, as in the paper
python src/run_agents.py --tuned  the agents fine-tuned by train_slm.py
Each finished batch is written at once, so the run can be stopped and started again."""
import json, sys, time
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
import numpy as np, pandas as pd, torch
from common import ROOT
from marble import AGENTS, OUR_SLM, PAPER_SLM, Slm, describe, prompt, read_json_lines, read_reply, short_prompt

limit = next((int(a) for a in sys.argv[1:] if a.isdigit()), None)
OUT, BATCH = ROOT / "results/agents.jsonl", 16
if "--tuned" in sys.argv:
    slm = Slm(OUR_SLM, ROOT / "models/slm_agents", "cuda")
    for part in ("test", "real"):                                          # the balanced test, then random accidents as in real traffic
        rows = pd.read_parquet(ROOT / f"data/processed/slm_{part}_rows.parquet"); start = time.perf_counter()
        ask = [short_prompt(a, describe(r)[a]) for r in rows.to_dict("records") for a in AGENTS]
        p = np.concatenate([slm.judge(ask[k:k + 64]) for k in range(0, len(ask), 64)]).reshape(len(rows), len(AGENTS), 4)
        np.save(ROOT / f"data/processed/slm_tuned_{part}.npy", p)
        print(part, f"{len(ask)} answers in {time.perf_counter() - start:.0f}s", {a: round(float((p[:, j].argmax(1) + 1 == rows.severity).mean()), 3) for j, a in enumerate(AGENTS)}, flush=True)
    sys.exit()
rows = pd.read_parquet(ROOT / "data/processed/slm_test_rows.parquet")
done = {(r["row"], r["agent"]) for r in read_json_lines(OUT)} if OUT.exists() else set()
order = np.random.default_rng(0).permutation(len(rows))                 # mixed, so a part of the run is already a fair sample
todo = [(int(i), a, describe(rows.iloc[i].to_dict())[a]) for i in order for a in AGENTS]
todo = [t for t in todo if t[:2] not in done][:limit]
print(len(done), "done,", len(todo), "to do", flush=True)
slm = Slm(PAPER_SLM, four_bits=True); torch.manual_seed(42); start = time.perf_counter()
with open(OUT, "a", encoding="utf-8") as f:
    for k in range(0, len(todo), BATCH):
        part = todo[k:k + BATCH]
        for (i, a, text), reply in zip(part, slm.ask([prompt(a, t) for _, a, t in part])):
            f.write(json.dumps({"row": i, "agent": a, "reply": reply, "read": read_reply(reply)}, ensure_ascii=False) + "\n")
        f.flush(); n = k + len(part); s = time.perf_counter() - start
        print(f"{n}/{len(todo)} {s:.0f}s, about {s / n * (len(todo) - n) / 60:.0f} min left, {torch.cuda.max_memory_allocated() / 1e9:.1f} GB", flush=True)
