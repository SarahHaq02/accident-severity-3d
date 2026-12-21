"""Copy the shared code and the trained models into space/, ready to test or upload."""
import shutil
from common import ROOT

(ROOT / "space/models").mkdir(exist_ok=True)
for f in ("src/features.py", "src/model_b.py", "src/marble.py"):
    shutil.copy(ROOT / f, ROOT / "space")
for f in ("prep.json", "model_a.ubj", "model_b.safetensors"):
    shutil.copy(ROOT / "models" / f, ROOT / "space/models")
shutil.copytree(ROOT / "models/slm_agents", ROOT / "space/models/slm_agents", dirs_exist_ok=True)
print("space/ is ready")
