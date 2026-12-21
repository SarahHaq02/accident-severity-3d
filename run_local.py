"""Run the whole project on this computer: python run_local.py
Starts the API and the website, opens the browser, and stops both when you press Ctrl+C.
Nothing is uploaded."""
import json
import os
import socket
import subprocess
import sys
import time
import urllib.request
import webbrowser
from pathlib import Path

import web_server

ROOT = Path(__file__).resolve().parent
API, WEB = 7860, 8000
VENV = ROOT / ".venv/Scripts/python.exe"
LOG = ROOT / "results/local_api.log"


def busy(port):
    with socket.socket() as s:
        return s.connect_ex(("127.0.0.1", port)) == 0


def stop(p):
    if p and p.poll() is None:      # /T also stops the child process that a virtual environment starts
        subprocess.run(["taskkill", "/T", "/F", "/PID", str(p.pid)], capture_output=True)


def start_api():
    env = {**os.environ, "GRADIO_SERVER_PORT": str(API), "GRADIO_ANALYTICS_ENABLED": "False", "PYTHONUNBUFFERED": "1", "PYTHONIOENCODING": "utf-8"}
    for _ in range(3):              # a very busy computer can make the first start fail
        with open(LOG, "w", encoding="utf-8") as log:
            p = subprocess.Popen([str(VENV), "space/app.py"], cwd=ROOT, env=env, stdout=log, stderr=log)
        for _ in range(180):
            if "To create a public link" in LOG.read_text(encoding="utf-8", errors="replace"):
                return p
            if p.poll() is not None:
                break
            time.sleep(1)
        stop(p)
    sys.exit("The API did not start. Details:\n" + LOG.read_text(encoding="utf-8", errors="replace")[-1500:])


def one_prediction():
    url = f"http://127.0.0.1:{API}/gradio_api/call/predict"
    data = json.dumps({"data": [34.05, -118.24, 6, 4, 17, "clear", "highway", [], 66, 56, 29.86, 10, 6, 0]}).encode()
    r = urllib.request.urlopen(urllib.request.Request(url, data, {"Content-Type": "application/json"}), timeout=30)
    return urllib.request.urlopen(f"{url}/{json.load(r)['event_id']}", timeout=60).read().decode()


if not VENV.exists() or not (ROOT / "space/models/model_b.safetensors").exists():
    sys.exit("Something is missing. Create .venv, install requirements.txt, then run src/build_space.py.")
if busy(API) or busy(WEB):
    sys.exit("It is already running, or a test is using the same ports. Close it first, then try again.")

api = web = None
try:
    print("Starting the models. This can take up to a minute...", flush=True)
    api = start_api()
    web, site = web_server.start(WEB)
    if "--check" in sys.argv:
        print("website:", urllib.request.urlopen(f"http://127.0.0.1:{WEB}/", timeout=10).status, "|", one_prediction()[:230])
    else:
        print(f"Ready: http://127.0.0.1:{WEB}\nPress Ctrl+C here to stop.", flush=True)
        webbrowser.open(f"http://127.0.0.1:{WEB}")
        while api.poll() is None and site.is_alive():
            time.sleep(1)
        print("One of the two parts stopped. See", LOG)
except KeyboardInterrupt:
    pass
finally:
    stop(api)
    if web:
        web.shutdown()
    print("Stopped.")
