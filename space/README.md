---
title: Accident Severity
emoji: 🚦
colorFrom: blue
colorTo: pink
sdk: gradio
sdk_version: 6.34.0
python_version: 3.12.12
app_file: app.py
pinned: false
license: cc-by-nc-sa-4.0
---

# Road accident severity: two models, one input

3D website: https://sarahhaq02.github.io/accident-severity-3d/ | Code: https://github.com/SarahHaq02/accident-severity-3d

Send one situation (place, weather, time, road) and get the severity (1 to 4) predicted by both models.

```python
from gradio_client import Client
client = Client("SPACE_ID")
client.predict(34.05, -118.24, 6, 4, 17, "clear", "highway", ["junction"], 66, 56, 29.86, 10, 6, 0, api_name="/predict")
```

For study only. Do not use it for real safety decisions. Trained on US Accidents (2016 to 2023), Moosavi et al., CC BY-NC-SA 4.0.
