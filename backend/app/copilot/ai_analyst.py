"""Zero-Hallucination Gemini 3-bullet thesis layer (strict JSON input only)."""

from __future__ import annotations

import json
import os
from typing import Any

import httpx

STRICT_PROMPT = (
    "Respond strictly in crisp, professional English. "
    "Return exactly 3 short bullet points: "
    "1) Core Edge, 2) Key Risk, 3) Execution Note. "
    "Do not invent numbers. Only use values present in the JSON below."
)


def _deterministic_thesis(payload: dict[str, Any]) -> list[str]:
    sym = payload.get("option_symbol") or payload.get("symbol", "Setup")
    score = payload.get("score", 0)
    oi_trend = payload.get("oi_trend", "Neutral")
    pcr = payload.get("pcr", 0)
    vix = payload.get("india_vix", 0)
    tm = payload.get("time_machine") or {}
    tp_prob = tm.get("target_hit_prob", 0)
    sl_prob = tm.get("sl_hit_prob", 0)
    ev = tm.get("expected_value_inr", 0)
    entry = payload.get("entry_price", 0)
    sl = payload.get("stop_loss", 0)
    tgt = payload.get("target_price", 0)

    return [
        f"Core Edge: {sym} scores {score}/100 with {oi_trend}, PCR {pcr}, and {tp_prob}% Monte Carlo target-hit odds (EV ₹{ev}).",
        f"Key Risk: {sl_prob}% simulated stop-loss hit probability with India VIX at {vix}; protect downside if momentum reverses.",
        f"Execution Note: Respect predefined levels only — Entry ₹{entry}, Stop-Loss ₹{sl}, Target ₹{tgt} — sized inside daily risk cap.",
    ]


def _normalize_three_bullets(text: str, fallback_payload: dict[str, Any]) -> list[str]:
    lines = [ln.strip() for ln in text.splitlines() if ln.strip()]
    cleaned: list[str] = []
    for ln in lines:
        ln = ln.lstrip("-*•").strip()
        if ln:
            cleaned.append(ln)
    if len(cleaned) >= 3:
        return cleaned[:3]
    return _deterministic_thesis(fallback_payload)


async def generate_three_bullet_thesis(structured_json: dict[str, Any]) -> dict[str, Any]:
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    model = os.getenv("GEMINI_MODEL", "gemini-2.5-flash").strip() or "gemini-2.5-flash"

    # Keep ONLY clean numeric/categorical JSON fields (never raw charts or candles)
    clean_input = {
        "symbol": structured_json.get("symbol"),
        "option_symbol": structured_json.get("option_symbol"),
        "direction": structured_json.get("direction"),
        "score": structured_json.get("score"),
        "oi_trend": structured_json.get("oi_trend"),
        "oi_change_pct": structured_json.get("oi_change_pct"),
        "pcr": structured_json.get("pcr"),
        "india_vix": structured_json.get("india_vix"),
        "entry_price": structured_json.get("entry_price"),
        "stop_loss": structured_json.get("stop_loss"),
        "target_price": structured_json.get("target_price"),
        "rr_ratio": structured_json.get("rr_ratio"),
        "time_machine": structured_json.get("time_machine"),
    }

    if not api_key:
        bullets = _deterministic_thesis(clean_input)
        return {
            "source": "deterministic_fallback",
            "model": "none",
            "bullets": bullets,
            "raw_text": "\n".join(f"- {b}" for b in bullets),
        }

    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
    prompt = f"{STRICT_PROMPT}\n\nJSON:\n{json.dumps(clean_input, indent=2)}"

    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.post(
                url,
                params={"key": api_key},
                json={
                    "contents": [{"parts": [{"text": prompt}]}],
                    "generationConfig": {
                        "temperature": 0.1,
                        "maxOutputTokens": 220,
                    },
                },
            )
            if resp.status_code == 200:
                data = resp.json()
                candidates = data.get("candidates") or []
                parts = ((candidates[0].get("content") or {}).get("parts") or []) if candidates else []
                text = "\n".join(str(p.get("text", "")) for p in parts).strip()
                if text:
                    bullets = _normalize_three_bullets(text, clean_input)
                    return {
                        "source": "gemini_live",
                        "model": model,
                        "bullets": bullets,
                        "raw_text": "\n".join(f"- {b}" for b in bullets),
                    }
    except Exception:
        pass

    bullets = _deterministic_thesis(clean_input)
    return {
        "source": "deterministic_fallback",
        "model": model,
        "bullets": bullets,
        "raw_text": "\n".join(f"- {b}" for b in bullets),
    }
