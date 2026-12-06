"""Zero-dependency pure-Python inference runtime mirroring FeatureUnion TF-IDF + LogReg."""
from __future__ import annotations

import gzip
import json
import math
import re
from collections import Counter
from pathlib import Path
from typing import Dict, Iterable, Tuple

from backend.app.ml.preprocessing import normalize_for_char_ngrams, normalize_for_model

# Matches sklearn's default Word TfidfVectorizer token_pattern=r"(?u)\b\w\w+\b"
_WORD_TOKEN_RE = re.compile(r"(?u)\b\w\w+\b")
# Matches sklearn's char_wb tokenizer splitting on whitespace
_CHAR_WB_WS_RE = re.compile(r"\s\s+")


class _ProbArray(list):
    """Minimal list wrapper exposing `.shape` cleanly for startup smoke assertions."""

    @property
    def shape(self) -> Tuple[int, int]:
        return (len(self), 2 if self else 0)


class PureTextPipeline:
    """Exact pure-Python equivalent of SpamGuard's trained Word+Char TF-IDF + LogReg pipeline."""

    def __init__(
        self,
        *,
        word_weights: Dict[str, Tuple[float, float]],
        char_weights: Dict[str, Tuple[float, float]],
        intercept: float,
    ) -> None:
        # Map term -> (idf, idf * coef)
        self.word_weights = word_weights
        self.char_weights = char_weights
        self.intercept = float(intercept)

    @classmethod
    def from_lite_file(cls, path: Path) -> "PureTextPipeline":
        with gzip.open(path, "rt", encoding="utf-8") as fh:
            raw = json.load(fh)

        word_weights = {
            term: (float(idf), float(coef) * float(idf))
            for term, idf, coef in zip(raw["word_terms"], raw["word_idf"], raw["word_coef"])
        }
        char_weights = {
            term: (float(idf), float(coef) * float(idf))
            for term, idf, coef in zip(raw["char_terms"], raw["char_idf"], raw["char_coef"])
        }
        return cls(
            word_weights=word_weights,
            char_weights=char_weights,
            intercept=float(raw["intercept"]),
        )

    @staticmethod
    def _word_ngrams(text: str) -> Counter[str]:
        normalized = normalize_for_model(text, use_stemming=True)
        tokens = _WORD_TOKEN_RE.findall(normalized.lower())
        counts: Counter[str] = Counter(tokens)
        n = len(tokens)
        for i in range(n - 1):
            counts[f"{tokens[i]} {tokens[i + 1]}"] += 1
        return counts

    @staticmethod
    def _char_wb_ngrams(text: str) -> Counter[str]:
        normalized = normalize_for_char_ngrams(text).lower()
        normalized = _CHAR_WB_WS_RE.sub(" ", normalized)
        counts: Counter[str] = Counter()
        for word in normalized.split():
            padded = f" {word} "
            wlen = len(padded)
            for n in (3, 4, 5):
                if wlen >= n:
                    for i in range(wlen - n + 1):
                        counts[padded[i : i + n]] += 1
        return counts

    @staticmethod
    def _branch_dot(counts: Counter[str], table: Dict[str, Tuple[float, float]]) -> float:
        norm_sq = 0.0
        dot = 0.0
        for term, tf in counts.items():
            entry = table.get(term)
            if entry is None:
                continue
            idf, idf_coef = entry
            tf_wt = 1.0 + math.log(tf)
            norm_sq += (tf_wt * idf) ** 2
            dot += tf_wt * idf_coef
        if norm_sq <= 0.0:
            return 0.0
        return dot / math.sqrt(norm_sq)

    def predict_spam_probability(self, text: str) -> float:
        w_score = self._branch_dot(self._word_ngrams(text), self.word_weights)
        c_score = self._branch_dot(self._char_wb_ngrams(text), self.char_weights)
        logit = w_score + c_score + self.intercept
        if logit >= 0.0:
            z = math.exp(-logit)
            return 1.0 / (1.0 + z)
        z = math.exp(logit)
        return z / (1.0 + z)

    def predict_proba(self, texts: Iterable[str]) -> _ProbArray:
        rows = _ProbArray()
        for t in texts:
            p_spam = self.predict_spam_probability(t)
            rows.append([1.0 - p_spam, p_spam])
        return rows
