"""Publish the models and the Space on Hugging Face.

First run `hf auth login` yourself. The token stays in your own login and is never written in this project.
Usage: python src/upload.py            shows what would be published
       python src/upload.py --publish  publishes it (both repos are public)
"""
import json, sys
from huggingface_hub import HfApi
from common import ROOT

api = HfApi()
user = api.whoami()["name"]
MODEL, SPACE = f"{user}/accident-severity-models", f"{user}/accident-severity"
files = ["prep.json", "model_a.ubj", "model_b.safetensors", "slm_agents/adapter_config.json", "slm_agents/adapter_model.safetensors"]
print("Account:", user, "\nModel repo:", MODEL, files, "\nSpace:", SPACE)
if "--publish" not in sys.argv:
    sys.exit("Nothing was published. Add --publish to go ahead.")

m = json.load(open(ROOT / "web/data/metrics.json", encoding="utf-8")); a, b = m["model_a"], m["model_b"]
card = f"""---
license: cc-by-nc-sa-4.0
base_model: HuggingFaceTB/SmolLM2-360M-Instruct
tags: [tabular-classification, xgboost, pytorch, peft, lora]
---
# Road accident severity models

Two models that predict the severity (1 to 4, the effect on traffic) of a road accident in the mainland United States, trained on US Accidents (2016 to 2023).

- **Model A**, after MARBLE (doi 10.1109/TITS.2026.3715630): an XGBoost model (`model_a.ubj`) and four language model agents (`slm_agents/`, a LoRA adapter for SmolLM2-360M-Instruct) vote with fixed rules.
- **Model B**, after Pei et al. (doi 10.1109/ACCESS.2024.3451522): a CNN-BiLSTM-Attention network (`model_b.safetensors`).

| Test on 1,000 accidents, 250 of each severity | Model A | Model B |
|---|---|---|
| Accuracy | {a['accuracy']:.3f} | {b['accuracy']:.3f} |
| Macro F1 | {a['macro_f1']:.3f} | {b['macro_f1']:.3f} |
| Mean absolute error | {a['mae']:.3f} | {b['mae']:.3f} |

Severe accidents are often missed, so this is for study only. These are our own versions built from the papers, not the authors' code. Data: Moosavi et al., CC BY-NC-SA 4.0. SmolLM2: Hugging Face, Apache 2.0.
"""
api.create_repo(MODEL, exist_ok=True)
for f in files:
    api.upload_file(path_or_fileobj=ROOT / "models" / f, path_in_repo=f, repo_id=MODEL)
api.upload_file(path_or_fileobj=card.encode(), path_in_repo="README.md", repo_id=MODEL)

api.create_repo(SPACE, repo_type="space", space_sdk="gradio", space_hardware="zero-a10g", exist_ok=True)
api.add_space_variable(SPACE, "MODEL_REPO", MODEL)
readme = (ROOT / "space/README.md").read_text(encoding="utf-8").replace("SPACE_ID", SPACE)
api.upload_folder(folder_path=ROOT / "space", repo_id=SPACE, repo_type="space", ignore_patterns=["models/*", "__pycache__/*", "README.md"])
api.upload_file(path_or_fileobj=readme.encode(), path_in_repo="README.md", repo_id=SPACE, repo_type="space")
print(f"Published: https://huggingface.co/{MODEL} and https://huggingface.co/spaces/{SPACE}")
