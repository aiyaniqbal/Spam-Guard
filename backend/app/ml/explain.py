"""Deterministic, offline, jargon-free plain-language explanation generator."""
from __future__ import annotations

from typing import Any, Dict, List, Sequence

MAX_EXPLANATION_CHARS = 650

SIGNAL_TEMPLATES: Dict[str, str] = {
    "otp_solicitation": (
        "Real banks and companies never ask you to share an OTP or verification code over text. "
        "This is a common trick to hijack your account or approve a payment."
    ),
    "kyc_suspension_threat": (
        "Scammers often claim your bank account, SIM, or KYC will be blocked today so you panic "
        "and tap their link without checking your real banking app."
    ),
    "upi_payment_lure": (
        "Receiving money never requires entering your UPI PIN or paying a small verification fee — "
        "approving a collect request sends money out of your account."
    ),
    "refund_claim": (
        "Unexpected refund or rebate links are frequently used to capture card or banking details "
        "on look-alike websites."
    ),
    "credential_ask": (
        "Legitimate services do not ask for passwords, PINs, or card details via a text link."
    ),
    "delivery_lure": (
        "Fake parcel and unpaid shipping-fee messages try to trick you into paying a small charge "
        "so they can steal your card information."
    ),
    "prize_claim": (
        "You did not win a random prize or lottery — fake giveaway texts exist to get you to tap "
        "unsafe links or share personal details."
    ),
    "betting_casino": (
        "Unsolicited betting, casino, or bonus offers often lead to predatory payment traps or "
        "fraudulent apps."
    ),
    "unrealistic_money": (
        "Promises of guaranteed returns or huge payouts are a classic sign of financial fraud."
    ),
    "crypto_lure": (
        "Unsolicited crypto or trading profit promises almost always funnel victims into fake "
        "investment wallets."
    ),
    "job_task_scam": (
        "Part-time job offers paying thousands per day for simple likes or reviews are a known "
        "scam pattern that later demands deposits."
    ),
    "offplatform_contact": (
        "Moving the conversation to a random WhatsApp or Telegram number is a common way scammers "
        "avoid platform safety checks."
    ),
    "family_impersonation": (
        "Messages from an unfamiliar number claiming to be family or a friend asking urgently for "
        "help should always be verified by calling their known number first."
    ),
    "urgency_pressure": (
        "This message is trying to rush you into acting before you think it through — that time "
        "pressure is intentional and a major warning sign."
    ),
    "ip_based_url": (
        "The link points to a raw numeric address instead of an official company website, which "
        "is a strong sign of a fake page."
    ),
    "brand_lookalike_domain": (
        "The website address imitates a well-known company name, which usually indicates an "
        "impersonation site."
    ),
    "shortened_url": (
        "It uses a shortened link that hides the real website destination until you tap it."
    ),
    "high_risk_tld": (
        "The web link ends in an unusual domain often used for temporary scam pages."
    ),
    "insecure_http_url": (
        "The link uses an unencrypted web address rather than a secure official portal."
    ),
    "click_action_lure": (
        "It pushes you to tap an outside link right away rather than opening the official app yourself."
    ),
    "contains_url": (
        "It asks you to visit an external web link rather than checking your official account directly."
    ),
}

PRIORITY_ORDER: List[str] = [
    "otp_solicitation",
    "credential_ask",
    "kyc_suspension_threat",
    "upi_payment_lure",
    "delivery_lure",
    "family_impersonation",
    "job_task_scam",
    "prize_claim",
    "brand_lookalike_domain",
    "ip_based_url",
    "shortened_url",
    "refund_claim",
    "betting_casino",
    "crypto_lure",
    "unrealistic_money",
    "urgency_pressure",
    "offplatform_contact",
    "high_risk_tld",
    "click_action_lure",
    "insecure_http_url",
    "contains_url",
]

SAFETY_CLOSING = (
    "Don't click any links, don't share OTPs or passwords, and don't send money. "
    "If unsure, contact the company directly using their official app or website — "
    "never a number or link inside this message."
)


def _trim_at_sentence(text: str, limit: int = MAX_EXPLANATION_CHARS) -> str:
    cleaned = " ".join(text.split())
    if len(cleaned) <= limit:
        return cleaned
    cutoff = cleaned[:limit].rfind(". ")
    if cutoff > 120:
        return cleaned[: cutoff + 1].strip()
    return cleaned[: limit - 3].rstrip() + "..."


def generate_plain_explanation(
    verdict: str,
    indicators: Sequence[Dict[str, Any]] | None = None,
    benign_signals: Sequence[Dict[str, Any]] | None = None,
    confidence: float = 0.0,
) -> str:
    """Build a short, jargon-free explanation suitable for non-technical family or friends."""
    v = (verdict or "uncertain").strip().lower()
    hit_ids = {str(ind.get("id", "")).strip() for ind in (indicators or []) if ind.get("id")}

    matched_sentences: List[str] = []
    for sig_id in PRIORITY_ORDER:
        if sig_id in hit_ids and sig_id in SIGNAL_TEMPLATES:
            matched_sentences.append(SIGNAL_TEMPLATES[sig_id])
        if len(matched_sentences) >= 2:
            break

    if v == "ham":
        has_benign = len(benign_signals or []) > 0
        if matched_sentences and not has_benign:
            body = (
                "This looks like a normal message overall, though it does contain a web link or request. "
                "Still be careful not to share OTPs, PINs, or passwords with anyone."
            )
        elif has_benign:
            body = (
                "No scam indicators found. This looks like a routine alert or normal message — "
                "just remember never to share an OTP or PIN shown in it with anyone else."
            )
        else:
            body = (
                "No scam indicators found. This looks like a normal message. "
                "As a general rule, never share OTPs, passwords, or payment approvals over text."
            )
        return _trim_at_sentence(body)

    if v == "uncertain":
        if matched_sentences:
            lead = (
                "This message looks borderline and has at least one warning sign, so do not trust it right away. "
                + matched_sentences[0]
            )
        else:
            lead = (
                "This message has mixed signals — it isn't clearly a scam, but it isn't clearly safe either. "
                "Check directly inside the real app or with the person via a trusted contact before replying."
            )
        return _trim_at_sentence(f"{lead} {SAFETY_CLOSING}")

    # verdict == "spam"
    if matched_sentences:
        core = " ".join(matched_sentences)
    else:
        core = (
            "Warning: this message closely matches known scam and spam texts designed to trick "
            "people into clicking unsafe links or replying to strangers."
        )
    return _trim_at_sentence(f"{core} {SAFETY_CLOSING}")


def format_shareable_explanation(verdict: str, explanation: str) -> str:
    """Format a ready-to-paste plain-text warning/summary for messaging apps."""
    v = (verdict or "uncertain").strip().lower()
    if v == "spam":
        headline = "Heads up — this message looks like a scam / spam."
    elif v == "ham":
        headline = "Looks safe — no scam signs found in this message."
    else:
        headline = "Be careful — this message could not be verified as safe."

    return f"{headline}\n\n{explanation.strip()}\n\n— checked with SpamGuard"
