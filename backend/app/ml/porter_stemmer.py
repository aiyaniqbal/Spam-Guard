"""Pure-Python Porter Stemmer matching NLTK_EXTENSIONS parity without importing nltk."""
from __future__ import annotations

_VOWELS = frozenset(("a", "e", "i", "o", "u"))

_IRREGULAR_FORMS = {
    "sky": "sky",
    "skies": "sky",
    "dying": "die",
    "lying": "lie",
    "tying": "tie",
    "news": "news",
    "innings": "inning",
    "inning": "inning",
    "outings": "outing",
    "outing": "outing",
    "cannings": "canning",
    "canning": "canning",
    "howe": "howe",
    "proceed": "proceed",
    "exceed": "exceed",
    "succeed": "succeed",
}


class PorterStemmer:
    """Standard Martin Porter stemmer matching NLTK's default NLTK_EXTENSIONS rules."""

    def _is_consonant(self, word: str, i: int) -> bool:
        ch = word[i]
        if ch in _VOWELS:
            return False
        if ch == "y":
            return True if i == 0 else not self._is_consonant(word, i - 1)
        return True

    def _measure(self, stem: str) -> int:
        cv = "".join("c" if self._is_consonant(stem, i) else "v" for i in range(len(stem)))
        return cv.count("vc")

    def _has_positive_measure(self, stem: str) -> bool:
        return self._measure(stem) > 0

    def _contains_vowel(self, stem: str) -> bool:
        return any(not self._is_consonant(stem, i) for i in range(len(stem)))

    def _ends_double_consonant(self, word: str) -> bool:
        return len(word) >= 2 and word[-1] == word[-2] and self._is_consonant(word, len(word) - 1)

    def _ends_cvc(self, word: str) -> bool:
        return (
            len(word) >= 3
            and self._is_consonant(word, len(word) - 3)
            and not self._is_consonant(word, len(word) - 2)
            and self._is_consonant(word, len(word) - 1)
            and word[-1] not in ("w", "x", "y")
        ) or (
            len(word) == 2
            and not self._is_consonant(word, 0)
            and self._is_consonant(word, 1)
        )

    @staticmethod
    def _replace_suffix(word: str, suffix: str, replacement: str) -> str:
        if not suffix:
            return word + replacement
        return word[: -len(suffix)] + replacement

    def _apply_rule_list(self, word: str, rules) -> str:
        for suffix, replacement, condition in rules:
            if suffix == "*d" and self._ends_double_consonant(word):
                stem = word[:-2]
                if condition is None or condition(stem):
                    return stem + replacement
                return word
            if word.endswith(suffix):
                stem = self._replace_suffix(word, suffix, "")
                if condition is None or condition(stem):
                    return stem + replacement
                return word
        return word

    def _step1a(self, word: str) -> str:
        if word.endswith("ies") and len(word) == 4:
            return self._replace_suffix(word, "ies", "ie")
        return self._apply_rule_list(
            word,
            [
                ("sses", "ss", None),
                ("ies", "i", None),
                ("ss", "ss", None),
                ("s", "", None),
            ],
        )

    def _step1b(self, word: str) -> str:
        if word.endswith("ied"):
            if len(word) == 4:
                return self._replace_suffix(word, "ied", "ie")
            return self._replace_suffix(word, "ied", "i")

        if word.endswith("eed"):
            stem = self._replace_suffix(word, "eed", "")
            return stem + "ee" if self._measure(stem) > 0 else word

        intermediate_stem = None
        for suffix in ("ed", "ing"):
            if word.endswith(suffix):
                cand = self._replace_suffix(word, suffix, "")
                if self._contains_vowel(cand):
                    intermediate_stem = cand
                    break

        if intermediate_stem is None:
            return word

        last_ch = intermediate_stem[-1]
        return self._apply_rule_list(
            intermediate_stem,
            [
                ("at", "ate", None),
                ("bl", "ble", None),
                ("iz", "ize", None),
                ("*d", last_ch, lambda _stem: last_ch not in ("l", "s", "z")),
                ("", "e", lambda stem: self._measure(stem) == 1 and self._ends_cvc(stem)),
            ],
        )

    def _step1c(self, word: str) -> str:
        return self._apply_rule_list(
            word,
            [("y", "i", lambda stem: len(stem) > 1 and self._is_consonant(stem, len(stem) - 1))],
        )

    def _step2(self, word: str) -> str:
        if word.endswith("alli") and self._has_positive_measure(self._replace_suffix(word, "alli", "")):
            return self._step2(self._replace_suffix(word, "alli", "al"))

        return self._apply_rule_list(
            word,
            [
                ("ational", "ate", self._has_positive_measure),
                ("tional", "tion", self._has_positive_measure),
                ("enci", "ence", self._has_positive_measure),
                ("anci", "ance", self._has_positive_measure),
                ("izer", "ize", self._has_positive_measure),
                ("bli", "ble", self._has_positive_measure),
                ("alli", "al", self._has_positive_measure),
                ("entli", "ent", self._has_positive_measure),
                ("eli", "e", self._has_positive_measure),
                ("ousli", "ous", self._has_positive_measure),
                ("ization", "ize", self._has_positive_measure),
                ("ation", "ate", self._has_positive_measure),
                ("ator", "ate", self._has_positive_measure),
                ("alism", "al", self._has_positive_measure),
                ("iveness", "ive", self._has_positive_measure),
                ("fulness", "ful", self._has_positive_measure),
                ("ousness", "ous", self._has_positive_measure),
                ("aliti", "al", self._has_positive_measure),
                ("iviti", "ive", self._has_positive_measure),
                ("biliti", "ble", self._has_positive_measure),
                ("fulli", "ful", self._has_positive_measure),
                ("logi", "log", lambda _stem: self._has_positive_measure(word[:-3])),
            ],
        )

    def _step3(self, word: str) -> str:
        return self._apply_rule_list(
            word,
            [
                ("icate", "ic", self._has_positive_measure),
                ("ative", "", self._has_positive_measure),
                ("alize", "al", self._has_positive_measure),
                ("iciti", "ic", self._has_positive_measure),
                ("ical", "ic", self._has_positive_measure),
                ("ful", "", self._has_positive_measure),
                ("ness", "", self._has_positive_measure),
            ],
        )

    def _step4(self, word: str) -> str:
        gt1 = lambda stem: self._measure(stem) > 1
        return self._apply_rule_list(
            word,
            [
                ("al", "", gt1),
                ("ance", "", gt1),
                ("ence", "", gt1),
                ("er", "", gt1),
                ("ic", "", gt1),
                ("able", "", gt1),
                ("ible", "", gt1),
                ("ant", "", gt1),
                ("ement", "", gt1),
                ("ment", "", gt1),
                ("ent", "", gt1),
                ("ion", "", lambda stem: self._measure(stem) > 1 and stem[-1] in ("s", "t")),
                ("ou", "", gt1),
                ("ism", "", gt1),
                ("ate", "", gt1),
                ("iti", "", gt1),
                ("ous", "", gt1),
                ("ive", "", gt1),
                ("ize", "", gt1),
            ],
        )

    def _step5a(self, word: str) -> str:
        if word.endswith("e"):
            stem = self._replace_suffix(word, "e", "")
            m = self._measure(stem)
            if m > 1 or (m == 1 and not self._ends_cvc(stem)):
                return stem
        return word

    def _step5b(self, word: str) -> str:
        return self._apply_rule_list(word, [("ll", "l", lambda _stem: self._measure(word[:-1]) > 1)])

    def stem(self, word: str, to_lowercase: bool = True) -> str:
        stem = word.lower() if to_lowercase else word
        if word in _IRREGULAR_FORMS:
            return _IRREGULAR_FORMS[stem]
        if len(word) <= 2:
            return stem
        stem = self._step1a(stem)
        stem = self._step1b(stem)
        stem = self._step1c(stem)
        stem = self._step2(stem)
        stem = self._step3(stem)
        stem = self._step4(stem)
        stem = self._step5a(stem)
        return self._step5b(stem)
