# Road Accident Severity in 3D

Two IEEE papers solve the same problem in different ways: given a place, the weather, the time and the road, how serious (1 to 4) will an accident be? This project rebuilds both, tests them on the same accidents, serves them from one Hugging Face Space, and shows their live answers on a 3D map made with Three.js. Severity means the effect on traffic, not injuries.

By Sarah Haq (24108183) and Armeen Asif (24108152).

| | |
|---|---|
| Website | https://huggingface.co/spaces/GojoSatoru135/accident-severity-3d (the same site on GitHub Pages: https://sarahhaq02.github.io/accident-severity-3d/) |
| API (Hugging Face Space) | https://huggingface.co/spaces/GojoSatoru135/accident-severity |
| Trained models | https://huggingface.co/GojoSatoru135/accident-severity-models |
| Report, slides, video | [`docs/report/report.pdf`](docs/report/report.pdf), [`docs/slides/slides.pptx`](docs/slides/slides.pptx), [`docs/demo_video.mp4`](docs/demo_video.mp4) |

| | Model A | Model B |
|---|---|---|
| Method | Five voters: one XGBoost model and four small language model agents, joined by fixed rules | One neural network: spatial attention, CNN, BiLSTM, temporal attention |
| Paper | Qasim and Zhang, MARBLE: A Multi-Agent Rule-Based LLM Reasoning Engine for Accident Severity Prediction, IEEE T-ITS, 2026. [doi](https://doi.org/10.1109/TITS.2026.3715630), [free text](https://arxiv.org/abs/2507.04893) | Pei, Wen and Pan, Road Traffic Accident Risk Prediction and Key Factor Identification Framework Based on Explainable Deep Learning, IEEE Access, 2024. [doi](https://doi.org/10.1109/ACCESS.2024.3451522) |
| Trained by us | XGBoost on 800,000 accidents; SmolLM2-360M fine-tuned with LoRA on 2,000 accidents | The whole network on 800,000 accidents, balanced with SMOTE and under-sampling |

## Results

Both models get the same test accidents. The balanced test has 1,000 accidents, 250 of each severity, so a guess is right 25% of the time. Real traffic is 3,000 random accidents.

| | Balanced test: accuracy | Macro F1 | Real traffic: accuracy | Macro F1 | MAE |
|---|---|---|---|---|---|
| Model A: MARBLE | 49.5% | 0.478 | 79.0% | 0.468 | 0.234 |
| Its decision trees alone | 48.8% | 0.469 | 79.6% | 0.479 | 0.225 |
| Model B: CNN-BiLSTM-Attention | 48.4% | 0.476 | 71.1% | 0.413 | 0.344 |
| Model A, trained with equal shares | 63.2% | 0.631 | 57.7% | 0.366 | 0.533 |
| Model B, trained with equal shares | 56.2% | 0.562 | 40.7% | 0.281 | 0.831 |
| Always answer severity 2 | 25.0% | 0.100 | 79.2% | 0.221 | 0.232 |

In real traffic, accuracy alone does not show a gain over always answering 2. The macro F1 does, because it counts the rare severities as much as the common one.

On all 100,000 test accidents, XGBoost alone reaches 80.4% (macro F1 0.498) and Model B 71.0% (0.410). One answer takes 3.1 s with Model A (751 MB) and 3.8 ms with Model B (0.75 MB) on a laptop processor. The language model agents change 1.1% of the answers in real traffic and do not raise the score.

The papers claim much more (89.8% accuracy for Paper A, a mean absolute error of 0.2683 for Paper B). The report in `docs/report/report.pdf` explains the difference.

## The website

Click a place on the map and a small road appears there, with the chosen road type, weather, time of day and nearby features. **Predict severity** plays a crash while both models work on the Space. Then each model shows its live answer as a pillar: colour is the predicted severity, height is the average severity. The five balls above Model A are its five voters, with the severity each one chose. The kind of crash follows the chosen weather, road and nearby features, and the cars change every time. It is an example of an accident in those conditions, not part of the models' answer. The two notes at the end do come from the answer: a lower note means a higher severity. The round button in the scene switches the sound off.

| Chosen conditions | Crash shown |
|---|---|
| Railway | A train hits a car on the crossing |
| Snow | A car skids and the cars behind it run into each other |
| Fog | The next drivers see a stopped car too late |
| Storm | A tree falls and two cars hit it |
| Rain | A car slides into oncoming traffic |
| Junction, traffic signal, stop sign, give way or roundabout | A car from a side road is hit from the side |
| Crossing, speed bump, traffic calming, station, shops or no exit | Rear-end crash |
| Interstate, none of the above | Lane change, one car rolls over |
| Street or highway, none of the above | Head-on crash |

If several apply, the first one in this table is shown. Each crash is calculated by a small physics simulation in `web/js/physics.js`.

## Folders

| Folder | What is in it |
|---|---|
| `src/` | Data preparation, training and evaluation |
| `space/` | The Hugging Face Space (Gradio app and API) |
| `web/` | The Three.js website. `web/vendor/` holds copies of Three.js 0.170 (MIT) and the Overpass font (OFL), so the page does not depend on another server. `web/assets/` holds the 3D models, sky photos and sounds, with their sources in `CREDITS.md` |
| `web_server.py` | Small server for the website, used by `run_local.py` |
| `results/` | Scores and training logs |
| `docs/` | Report, slides, demo video and its voice-over script |

## Run it

```
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
python run_local.py            # starts the API and the website, then opens the browser
```

The trained models are included in `space/models/`, so nothing has to be trained first. The first start downloads SmolLM2-360M (about 700 MB) from Hugging Face.

To repeat the experiments, download the seven parquet files of US Accidents from [this Hugging Face copy](https://huggingface.co/datasets/yuvidhepe/us-accidents-updated) of the [original dataset](https://www.kaggle.com/datasets/sobhanmoosavi/us-accidents), put them in `data/raw` and run these in order. The steps marked GPU were run on a GTX 1050 Ti (4 GB).

```
python src/prepare_data.py          # clean, split, 800,000 / 100,000 / 100,000 rows
python src/low_data.py              # Paper A's setting: 500 accidents per severity; also picks the 1,000 shared test accidents
python src/train_a.py               # XGBoost, the strongest voter of Model A (then again with --equal)
python src/prepare_slm.py           # accidents as text for the language models
python src/train_slm.py             # GPU: fine-tune the four agents
python src/run_agents.py --tuned    # GPU: their answers for the 1,000 test accidents
python src/run_agents.py 400        # GPU: the paper's own 1.7B model, not fine-tuned, on 100 of them
python src/train_b.py               # GPU: Model B (then --name equal_model_b --balance equal)
python src/explain.py               # SHAP for both models
python src/train_b.py --name b_top15 --epochs 12 --top 15     # GPU: only the 15 strongest inputs
python src/compare.py               # all scores
python src/evaluate.py              # speed, size and web/data/metrics.json
python src/make_web_data.py         # the columns on the map
python src/build_space.py           # copy the models into space/
```

The ablation of Model B uses `train_b.py --epochs 12` with `--name`, `--loss`, `--balance` and `--parts`; the options of each run are saved in `results/b_*.json`.

## API

```python
from gradio_client import Client
client = Client("GojoSatoru135/accident-severity")   # or "http://127.0.0.1:7860"
client.predict(34.05, -118.24, 6, 4, 17, "clear", "highway", ["junction"], 66, 56, 29.86, 10, 6, 0, api_name="/predict")
```

The inputs are latitude, longitude, month, weekday (0 is Monday), hour, weather, road type, nearby features, temperature (F), humidity (%), pressure (in), visibility (mi), wind (mph) and precipitation (in). The answer has the severity and the probabilities of both models, and the five votes of Model A.

The Space runs on free ZeroGPU hardware. `/predict` answers on its processor in about 3 to 5 seconds, so visitors do not have to wait for a graphics card. `/predict_gpu` takes the same inputs and runs the language model on the graphics card; free visitors may have to wait, and Hugging Face limits their time per day. After two days without visitors the Space sleeps, and the first request then takes a few minutes.

## Fair comparison

- Both models get the same training, validation and test rows, with the same inputs and scaling.
- Both are balanced to the same shares (6, 57, 27 and 10 percent for severity 1 to 4): Model A with weights, Model B with SMOTE and under-sampling, as in its paper. We repeat the test with four equal shares.
- Repeated reports of one accident are removed before splitting, so a test accident is not also in the training data.
- Details known only after the accident (distance, end time, description) are not used, and neither is the name of the reporting source.

## Credits

- Data: US Accidents (2016 to 2023), Moosavi et al., CC BY-NC-SA 4.0, for non-commercial use.
- Language models: SmolLM2 by Hugging Face, Apache 2.0.
- 3D models by Open Robotics, skies and ground by Poly Haven, sound recordings from OpenGameArt: all CC0, listed in `web/assets/CREDITS.md`.
- State borders: us-atlas, from the US Census Bureau.
- Libraries: Three.js, Gradio, XGBoost, PyTorch, Transformers, PEFT, bitsandbytes, SHAP, scikit-learn, pandas, NumPy.
- Both models are our own versions built from the papers, not the authors' code. An AI assistant (Claude) helped to write the code and the documents.
