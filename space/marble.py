"""Model A, after MARBLE (Qasim and Zhang, IEEE T-ITS 2026): one gradient boosting agent and four small
language model agents vote on the severity. Equation numbers refer to the paper."""
import json
import re

import numpy as np

PAPER_SLM = "HuggingFaceTB/SmolLM2-1.7B-Instruct"      # the paper's best model, used ready-made
OUR_SLM = "HuggingFaceTB/SmolLM2-360M-Instruct"       # the smaller one of the same family, which we fine-tune ourselves
AGENTS = ["environment", "infrastructure", "spatial", "temporal"]
WEIGHT = {"ml": 3.0, "environment": 1.5, "infrastructure": 1.2, "spatial": 1.0, "temporal": 1.0}      # eq. 14
RARE = {1, 4}
ML_HIGH, ML_CORROB = 0.75, 0.8
COORD_MIN = {True: 0.4, False: 0.5}             # lowest confidence for a rare / common severity
TIE = {True: 0.7, False: 0.5}                   # eq. 24
GENERATE = dict(do_sample=True, temperature=0.2, top_p=0.9, repetition_penalty=1.1, max_new_tokens=256)      # paper's appendix

# ---------- what each agent sees (Table III, for the columns that exist in the US data) ----------
WEATHER = ["clear", "cloudy", "rain", "storm", "snow", "fog"]
ROAD = ["local street", "highway", "interstate"]
DAY = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
MONTH = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]
NEARBY = {"amenity": "shops or amenities", "bump": "speed bump", "crossing": "crossing", "give_way": "give way sign", "junction": "junction",
          "no_exit": "no exit", "railway": "railway", "roundabout": "roundabout", "station": "station", "stop": "stop sign",
          "traffic_calming": "traffic calming", "traffic_signal": "traffic signal"}


def number(v, unit):
    return "unknown" if v is None or v != v else f"{v:.4g} {unit}"


def part_of_day(hour):
    return "night" if hour < 6 or hour >= 21 else "morning" if hour < 12 else "afternoon" if hour < 17 else "evening"


def describe(row):
    """One accident (unscaled values, as in features.compact) as one short text for each agent."""
    near = [t for k, t in NEARBY.items() if row[k]]
    hour, month, day = float(row["hour"]), int(row["month"]), int(row["day"])
    return {
        "environment": f"Weather: {WEATHER[int(row['weather'])]}, Light: {'dark' if row['night'] else 'daylight'}, Visibility: {number(row['visibility'], 'miles')}, "
                       f"Temperature: {number(row['temperature'], 'F')}, Wind speed: {number(row['wind_speed'], 'mph')}, "
                       f"Humidity: {number(row['humidity'], '%')}, Precipitation: {number(row['precipitation'], 'inches')}",
        "infrastructure": f"Road type: {ROAD[int(row['road'])]}, Nearby: {', '.join(near) if near else 'nothing special'}",
        "spatial": f"Latitude: {row['lat']:.3f}, Longitude: {row['lng']:.3f}",
        "temporal": f"Day: {DAY[day]}, Weekend: {'yes' if day >= 5 else 'no'}, Month: {MONTH[month - 1]}, "
                    f"Time: {int(hour):02d}:{int(hour % 1 * 60):02d}, Part of day: {part_of_day(hour)}",
    }


TOPIC = {"environment": "weather and light", "infrastructure": "the road and what is near it",
         "spatial": "where in the United States it happened", "temporal": "the day and time"}


def prompt(agent, text):
    """Context, instruction, features and question, in that order (eq. 7). The steps are Chain-of-Thought."""
    return [
        {"role": "system", "content": f"You are a traffic safety expert. You judge road accidents in the United States only by {TOPIC[agent]}."},
        {"role": "user", "content":
            "Severity is a number from 1 to 4 that says how much the accident disturbs traffic: 1 = very small effect, 2 = moderate, 3 = serious, 4 = very large effect.\n"
            f"Accident facts: {text}\n"
            "Think step by step in one or two short sentences: which facts make it worse, and which make it milder? Then give your answer.\n"
            'Reply only with JSON: {"reasoning": "...", "severity": 1, 2, 3 or 4, "confidence": a number from 0 to 1}'},
    ]


def read_reply(text):
    """Severity, confidence and reasoning from an agent's reply (eq. 9), or None if it did not follow the format."""
    s = re.search(r'severity"?\s*[:=]\s*"?\s*([1-4])(?![\d.])', text, re.I)
    c = re.search(r'confidence"?\s*[:=]\s*"?\s*(\d*\.?\d+)\s*(%?)', text, re.I)
    if not s or not c:
        return None
    confidence = float(c[1]) / (100 if c[2] or float(c[1]) > 1 else 1)
    why = re.search(r'reasoning"?\s*[:=]\s*"?(.*?)"?\s*,?\s*"?severity', text, re.I | re.S)
    return {"severity": int(s[1]), "confidence": min(1.0, confidence), "reasoning": " ".join(why[1].split()) if why else ""}


# ---------- how the agents' answers become one answer ----------
def calibrate(severity, c):
    """A small boost for confident answers in the rare severities (eq. 10)."""
    if severity in RARE and c > 0.8:
        return min(0.98, c + 0.1)
    if severity in RARE and c > 0.6:
        return min(0.9, c + 0.05)
    return c


def coordinate(ml_probabilities, replies):
    """Rule-based coordination and the final decision (eqs. 14 to 26).
    replies: {agent: result of read_reply}. An agent whose reply could not be read does not vote."""
    p = np.asarray(ml_probabilities, dtype="float64")
    ml, c_ml = int(p.argmax()) + 1, float(p.max())
    votes = {"ml": (ml, c_ml), **{a: (r["severity"], calibrate(r["severity"], r["confidence"])) for a, r in replies.items() if r}}
    slm = [k for a, (k, _) in votes.items() if a != "ml"]
    score = {k: sum(WEIGHT[a] * c * (1.2 if k in RARE else 1.0) for a, (v, c) in votes.items() if v == k) for k in (1, 2, 3, 4)}      # eqs. 15, 16

    # The paper names two override limits but not the exact rule. Our reading: 0.75 is enough when a language
    # model agent agrees, and 0.8 is needed without support.
    override = c_ml >= ML_CORROB or (c_ml >= ML_HIGH and ml in slm)
    if override:
        coord, c_coord = ml, min(0.95, c_ml + 0.15) if ml in RARE else c_ml                                                         # eq. 21
    else:
        top = max(score.values())
        tied = [k for k in score if abs(score[k] - top) < 1e-9]
        coord = min(tied, key=lambda k: sum(v == k for v, _ in votes.values()))                                                     # eqs. 17, 18
        agree = [a for a, (v, _) in votes.items() if v == coord]
        share, n = (slm.count(coord) / len(slm) if slm else 0), slm.count(coord)
        boost = 0.1 if coord in RARE and n >= 2 and share > 0.5 else 0.05 if coord not in RARE and share > 0.5 else 0               # eq. 19
        c_coord = min(0.95, sum(WEIGHT[a] * votes[a][1] for a in agree) / sum(WEIGHT[a] for a in agree) + boost)                    # eqs. 20, 21

    if override:                                                                                                                    # eq. 25
        final, by = ml, "ml"
    elif c_coord > COORD_MIN[coord in RARE]:
        final, by = coord, "vote"
    elif c_ml * TIE[ml in RARE] > c_coord * (1 - TIE[ml in RARE]):
        final, by = ml, "ml"
    else:
        final, by = coord, "vote"
    return {"severity": final, "confidence": c_ml if by == "ml" else c_coord, "decided_by": by,                                     # eq. 26
            "votes": {a: {"severity": v, "confidence": round(c, 3)} for a, (v, c) in votes.items()},
            "scores": [round(score[k], 3) for k in (1, 2, 3, 4)]}


# ---------- the language model ----------
class Slm:
    """A small language model. four_bits is for the 1.7B model, which does not fit on a 4 GB graphics card otherwise."""

    def __init__(self, name, adapter=None, device="cpu", four_bits=False):
        import torch
        from transformers import AutoModelForCausalLM, AutoTokenizer, BitsAndBytesConfig
        self.tok = AutoTokenizer.from_pretrained(name, padding_side="left")
        if self.tok.pad_token is None:
            self.tok.pad_token = self.tok.eos_token
        if four_bits:
            how = dict(quantization_config=BitsAndBytesConfig(load_in_4bit=True, bnb_4bit_quant_type="nf4", bnb_4bit_compute_dtype=torch.float16), device_map={"": 0})
        else:
            how = dict(dtype=torch.float32 if device == "cpu" else torch.float16)
        self.net = AutoModelForCausalLM.from_pretrained(name, **how).eval()
        if adapter:             # loaded on the processor first: a ZeroGPU Space has no graphics card yet while it starts
            from peft import PeftModel
            self.net = PeftModel.from_pretrained(self.net, str(adapter), torch_device=None if four_bits else "cpu").eval()
        if not four_bits:
            self.net.to(device)

    def ask(self, prompts, **changes):
        import torch
        text = [self.tok.apply_chat_template(p, tokenize=False, add_generation_prompt=True) for p in prompts]
        x = self.tok(text, return_tensors="pt", padding=True).to(self.net.device)
        with torch.inference_mode():
            y = self.net.generate(**x, pad_token_id=self.tok.pad_token_id, **{**GENERATE, **changes})
        return self.tok.batch_decode(y[:, x["input_ids"].shape[1]:], skip_special_tokens=True)


    # ---- fine-tuned agents: the answer is one token, so its probability is the confidence ----
    def start_answer(self, prompts):
        """Tokens up to the place where the severity number comes, and the ids of the tokens 1 to 4."""
        text = [self.tok.apply_chat_template(p, tokenize=False, add_generation_prompt=True) for p in prompts]
        ends = [self.tok(text[0] + ANSWER + str(k))["input_ids"] for k in (1, 2, 3, 4)]
        assert len({tuple(e[:-1]) for e in ends}) == 1, "the severity must be exactly one token"
        x = self.tok([t + ANSWER + "1" for t in text], return_tensors="pt", padding=True).to(self.net.device)
        return {"input_ids": x["input_ids"][:, :-1], "attention_mask": x["attention_mask"][:, :-1]}, [e[-1] for e in ends]

    def judge(self, prompts):
        """One probability per severity for each prompt."""
        import torch
        x, digits = self.start_answer(prompts)
        with torch.inference_mode():
            return torch.softmax(self.net(**x, logits_to_keep=1).logits[:, -1, digits].float(), dim=1).cpu().numpy()


ANSWER = '{"severity": '


def short_prompt(agent, text):
    """The fine-tuned agents learned the task from examples, so they need no long instructions."""
    return [{"role": "system", "content": f"You are a traffic safety expert. You judge road accidents in the United States only by {TOPIC[agent]}."},
            {"role": "user", "content": f"{text}\nHow severe is the accident, from 1 (very small effect on traffic) to 4 (very large effect)?"}]


def reply_from(probabilities):
    """The same form as read_reply, for a fine-tuned agent."""
    p = np.asarray(probabilities, dtype="float64")
    return {"severity": int(p.argmax()) + 1, "confidence": float(p.max()), "reasoning": ""}


def read_json_lines(path):
    return [json.loads(line) for line in open(path, encoding="utf-8")]
