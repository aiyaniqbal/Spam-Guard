"""Shared deterministic text preprocessing for SpamGuard training and inference.

Provides identical preprocessing at training and serving time, operates
completely offline (no runtime NLTK downloads), and unifies masked dataset
placeholders (<URL>, <PHONE_NUMBER>, <NUMBER>, <EMAIL_ADDRESS>) with live inputs.
"""
from __future__ import annotations

import html
import re
from typing import FrozenSet

from backend.app.ml.porter_stemmer import PorterStemmer

# Exact sklearn ENGLISH_STOP_WORDS set minus security-critical negation & action tokens
_ENGLISH_STOP_WORDS: FrozenSet[str] = frozenset({
    "a", "about", "above", "across", "after", "afterwards", "again", "against", "all", "almost",
    "alone", "along", "already", "also", "although", "always", "am", "among", "amongst", "amoungst",
    "amount", "an", "and", "another", "any", "anyhow", "anyone", "anything", "anyway", "anywhere",
    "are", "around", "as", "at", "back", "be", "became", "because", "become", "becomes", "becoming",
    "been", "before", "beforehand", "behind", "being", "below", "beside", "besides", "between",
    "beyond", "bill", "both", "bottom", "but", "by", "call", "can", "cannot", "cant", "co", "con",
    "could", "couldnt", "cry", "de", "describe", "detail", "do", "done", "down", "due", "during",
    "each", "eg", "eight", "either", "eleven", "else", "elsewhere", "empty", "enough", "etc",
    "even", "ever", "every", "everyone", "everything", "everywhere", "except", "few", "fifteen",
    "fifty", "fill", "find", "fire", "first", "five", "for", "former", "formerly", "forty", "found",
    "four", "from", "front", "full", "further", "get", "give", "go", "had", "has", "hasnt", "have",
    "he", "hence", "her", "here", "hereafter", "hereby", "herein", "hereupon", "hers", "herself",
    "him", "himself", "his", "how", "however", "hundred", "i", "ie", "if", "in", "inc", "indeed",
    "interest", "into", "is", "it", "its", "itself", "keep", "last", "latter", "latterly", "least",
    "less", "ltd", "made", "many", "may", "me", "meanwhile", "might", "mill", "mine", "more",
    "moreover", "most", "mostly", "move", "much", "must", "my", "myself", "name", "namely",
    "neither", "never", "nevertheless", "next", "nine", "no", "nobody", "none", "noone", "nor",
    "not", "nothing", "now", "nowhere", "of", "off", "often", "on", "once", "one", "only", "onto",
    "or", "other", "others", "otherwise", "our", "ours", "ourselves", "out", "over", "own", "part",
    "per", "perhaps", "please", "put", "rather", "re", "same", "see", "seem", "seemed", "seeming",
    "seems", "serious", "several", "she", "should", "show", "side", "since", "sincere", "six",
    "sixty", "so", "some", "somehow", "someone", "something", "sometime", "sometimes", "somewhere",
    "still", "such", "system", "take", "ten", "than", "that", "the", "their", "them", "themselves",
    "then", "thence", "there", "thereafter", "thereby", "therefore", "therein", "thereupon",
    "these", "they", "thick", "thin", "third", "this", "those", "though", "three", "through",
    "throughout", "thru", "thus", "to", "together", "too", "top", "toward", "towards", "twelve",
    "twenty", "two", "un", "under", "until", "up", "upon", "us", "very", "via", "was", "we", "well",
    "were", "what", "whatever", "when", "whence", "whenever", "where", "whereafter", "whereas",
    "whereby", "wherein", "whereupon", "wherever", "whether", "which", "while", "whither", "who",
    "whoever", "whole", "whom", "whose", "why", "will", "with", "within", "without", "would", "yet",
    "you", "your", "yours", "yourself", "yourselves",
})

# Preserve security-critical negation & action words
KEEP_TOKENS: FrozenSet[str] = frozenset({
    "not", "no", "nor", "never", "neither", "nobody", "none", "nothing",
    "do", "don", "dont", "call", "now", "your", "you", "free", "only",
    "here", "below", "up", "out", "off", "over", "under", "again",
})
STOP_WORDS: FrozenSet[str] = frozenset(_ENGLISH_STOP_WORDS - KEEP_TOKENS)

_STEMMER = PorterStemmer()

_EMAIL_RE = re.compile(r"\b[\w.+-]+@[\w-]+\.[\w.-]+\b|<EMAIL_ADDRESS>", re.IGNORECASE)
_EXPLICIT_URL_TOKEN_RE = re.compile(r"<URL>|#URL", re.IGNORECASE)
_URL_FULL_RE = re.compile(
    r"(?:https?://|www\.)([^\s/]+)(/\S*)?|\b([a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|net|org|in|co|uk|us|top|xyz|info|vip|cc|io|me|ly|vc|biz|online|site|club|link|click|live|shop))(/\S*)?",
    re.IGNORECASE,
)
_PHONE_RE = re.compile(
    r"<PHONE_NUMBER>|(?<!\w)(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{3,5}\)?[\s.-]?)\d{3,5}[\s.-]?\d{3,5}(?!\w)"
)
_MONEY_RE = re.compile(
    r"(?:₹|rs\.?|inr|usd|gbp|eur|\$|£|€)\s*\d[\d,]*(?:\.\d+)?|\d[\d,]*(?:\.\d+)?\s*(?:rs\.?|inr|usd|gbp|eur|rupees|dollars|pounds|crore|lakh)\b",
    re.IGNORECASE,
)
_NUM_RE = re.compile(r"<NUMBER>|#OTP%?|\b\d{3,}\b", re.IGNORECASE)
_SHORT_DIGITS_RE = re.compile(r"\b\d{1,2}\b")
_NON_ALNUM_RE = re.compile(r"[^a-z0-9_\s]+")
_WS_RE = re.compile(r"\s+")


def _replace_url_preserve_host(match: re.Match[str]) -> str:
    host = match.group(1) or match.group(3) or ""
    host_clean = re.sub(r"[^a-zA-Z0-9]+", " ", host).strip()
    return f" tok_url {host_clean} " if host_clean else " tok_url "


def normalize_for_model(text: str, use_stemming: bool = True) -> str:
    """Normalize raw or masked text identically for training and inference."""
    if not text:
        return ""
    s = html.unescape(str(text))
    s = s.replace("\r", " ").replace("\n", " ")

    s = _EMAIL_RE.sub(" tok_email ", s)
    s = _EXPLICIT_URL_TOKEN_RE.sub(" tok_url ", s)
    s = _URL_FULL_RE.sub(_replace_url_preserve_host, s)
    s = _MONEY_RE.sub(" tok_money ", s)
    s = _PHONE_RE.sub(" tok_phone ", s)
    s = _NUM_RE.sub(" tok_num ", s)
    s = s.lower()
    s = _NON_ALNUM_RE.sub(" ", s)
    s = _SHORT_DIGITS_RE.sub(" ", s)

    tokens = []
    for w in s.split():
        if w in STOP_WORDS or len(w) <= 1:
            continue
        if w.startswith("tok_"):
            tokens.append(w)
        elif use_stemming:
            tokens.append(_STEMMER.stem(w))
        else:
            tokens.append(w)
    return _WS_RE.sub(" ", " ".join(tokens)).strip()


def normalize_for_char_ngrams(text: str) -> str:
    """Lighter normalization preserving leetspeak, obfuscation, and punctuation cues."""
    if not text:
        return ""
    s = html.unescape(str(text)).lower()
    s = _EMAIL_RE.sub(" <email> ", s)
    s = _EXPLICIT_URL_TOKEN_RE.sub(" <url> ", s)
    s = _URL_FULL_RE.sub(lambda m: f" <url> {m.group(1) or m.group(3) or ''} ", s)
    s = _PHONE_RE.sub(" <phone> ", s)
    s = _NUM_RE.sub(" <num> ", s)
    return _WS_RE.sub(" ", s).strip()


def transform_word_batch(texts) -> list[str]:
    """Top-level batch transform for scikit-learn FunctionTransformer (picklable)."""
    return [normalize_for_model(t, use_stemming=True) for t in texts]


def transform_char_batch(texts) -> list[str]:
    """Top-level char-ngram batch transform for scikit-learn FunctionTransformer."""
    return [normalize_for_char_ngrams(t) for t in texts]

