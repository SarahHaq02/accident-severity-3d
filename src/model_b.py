"""Model B, after Paper B (Pei, Wen, Pan, IEEE Access 2024), Figure 2 and Table 3:
data -> spatial attention -> 1D CNN -> FC -> BiLSTM with temporal attention -> FC -> severity.
Every input ("indicator" in the paper) is one step of a sequence, so the CNN and the BiLSTM can read an accident like a sentence.
cnn, lstm and attention can be switched off to repeat the paper's ablation test."""
import torch
from torch import nn


class SpatialAttention(nn.Module):
    """Equations 10 and 11: a score for each indicator, softmax, then each indicator is multiplied by its weight.
    The paper also adds the state of the previous moment (w2 h). One accident has no previous moment, so that term is zero."""
    def __init__(self, n, size=16):
        super().__init__()
        self.w3, self.b, self.w1 = nn.Parameter(torch.randn(size)), nn.Parameter(torch.randn(n, size)), nn.Linear(size, 1, bias=False)

    def forward(self, x):
        weight = torch.softmax(self.w1(torch.tanh(x.unsqueeze(2) * self.w3 + self.b)).squeeze(2), dim=1)
        return x * weight * x.shape[1]                   # times n, so that the average weight is 1


class CnnBiLstmAttention(nn.Module):
    def __init__(self, n, cnn=True, lstm=True, attention="local", hidden=64, classes=4):
        super().__init__()
        self.spatial = SpatialAttention(n) if attention == "local" else nn.Identity()
        self.cnn = nn.Sequential(nn.Conv1d(1, 32, 3, padding=1), nn.BatchNorm1d(32), nn.ReLU(), nn.MaxPool1d(2), nn.Dropout(0.3)) if cnn else nn.Identity()
        self.fc = nn.Sequential(nn.Linear(32 if cnn else 1, hidden), nn.ReLU())
        self.lstm = nn.LSTM(hidden, hidden, num_layers=2, dropout=0.2, batch_first=True, bidirectional=True) if lstm else None
        size = 2 * hidden if lstm else hidden * (n // 2 if cnn else n)
        self.wr = nn.Linear(2 * hidden, 2 * hidden) if attention == "local" and lstm else None
        self.score = nn.Linear(2 * hidden, 1) if attention == "global" and lstm else None
        self.out = nn.Linear(size * (2 if attention and lstm else 1), classes)

    def forward(self, x):
        h = self.fc(self.cnn(self.spatial(x).unsqueeze(1)).transpose(1, 2))
        if self.lstm is None:
            return self.out(h.flatten(1))
        h, (last, _) = self.lstm(h)
        last = torch.cat([last[-2], last[-1]], dim=1)    # what both directions remember at the end
        if self.wr is None and self.score is None:
            return self.out(last)
        r = (self.wr(h) @ last.unsqueeze(2)) / h.shape[2] ** 0.5 if self.wr else self.score(h)                    # equation 14
        c = (torch.softmax(r, dim=1) * h).sum(1)         # equations 13 and 12
        return self.out(torch.cat([c, last], dim=1))


def risk_value(logits):
    """The paper's risk value: 1, 2, 3 or 4 for each severity, averaged with the probabilities."""
    return torch.softmax(logits, 1) @ torch.arange(1.0, logits.shape[1] + 1, device=logits.device)
