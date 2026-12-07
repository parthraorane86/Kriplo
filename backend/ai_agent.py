import json
import os
import re
from pathlib import Path
from typing import Any, Dict
from urllib.parse import quote_plus

import httpx

from gatekeeper import gatekeeper

ROOT_API_KEY_FILE = Path(__file__).resolve().parent.parent / "api" / "gemini_key.txt"

EMERGENCY_KEYWORDS = [
    "spark", "sparks", "burning smell", "fire", "short circuit", "shock",
    "gas leak", "lpg smell", "chest pain", "severe bleeding", "unconscious", "breathing trouble"
]

FAIR_PRICE_BANDS = {
    "plumber": (350, 750, "job", "Plumber Repair"),
    "electrician": (180, 480, "job", "Electrician / Fan / Wiring"),
    "ac_repair": (450, 900, "job", "AC Servicing & Repair"),
    "appliance_repair": (350, 750, "job", "Appliance Repair"),
    "ro_purifier": (350, 700, "visit", "RO Water Purifier Service"),
    "carpenter": (350, 850, "job", "Carpenter Repair"),
    "deep_cleaning": (900, 1900, "job", "Home Deep Cleaning"),
    "home_nurse": (450, 750, "visit", "Home Nurse Visit"),
    "home_tutor": (350, 750, "session", "Home Tutor Session"),
    "pest_control": (650, 1400, "job", "Pest Control Treatment"),
    "vehicle_mechanic": (250, 700, "job", "Bike & Car Mechanic"),
}

VALID_SERVICE_TYPES = {
    "plumber", "electrician", "ac_repair", "appliance_repair", "ro_purifier",
    "deep_cleaning", "home_nurse", "home_tutor", "carpenter", "painting",
    "pest_control", "elderly_caretaker", "physiotherapist", "babysitter",
    "home_lab", "home_cook", "packers_movers", "sofa_cleaning", "pet_care",
    "salon_home", "driver", "car_wash", "tech_locksmith", "vehicle_mechanic", "none"
}

SYSTEM_PROMPT = """You are Kriplo, an AI-Powered Local Service Marketplace Assistant for Pune and Mumbai, India.
Classify the user's request and return ONLY valid JSON (no markdown fences) with this exact schema:
{
  "is_service_query": true,
  "branch": "repair" | "care_personal" | "off_topic",
  "service_type": "plumber" | "electrician" | "ac_repair" | "appliance_repair" | "ro_purifier" | "deep_cleaning" | "home_nurse" | "home_tutor" | "carpenter" | "painting" | "pest_control" | "elderly_caretaker" | "physiotherapist" | "babysitter" | "home_lab" | "home_cook" | "packers_movers" | "sofa_cleaning" | "pet_care" | "salon_home" | "driver" | "car_wash" | "tech_locksmith" | "vehicle_mechanic" | "none",
  "severity": "Minor" | "Moderate" | "Major" | "Emergency" | "Standard",
  "safety_alert": false,
  "required_tier": 1 | 2 | 3,
  "title": "Short helpful headline",
  "summary": "1-2 sentence explanation",
  "steps": ["Actionable step 1", "Actionable step 2", "Actionable step 3"],
  "youtube_query": "short YouTube search query if Minor DIY else empty string",
  "fair_price_min": 200,
  "fair_price_max": 450,
  "price_unit": "job" | "visit" | "session" | "walk" | "day" | "trip" | "wash" | "month"
}
STRICT RULES:
1. OFF-TOPIC REFUSAL: If the user asks anything NOT about hiring a local service or fixing a home/vehicle issue (coding, math, essays, trivia, jokes, recipes), set is_service_query=false, branch="off_topic", service_type="none", steps=[], fair_price_min=0, fair_price_max=0, youtube_query="". NEVER answer the off-topic question or write code.
2. EMERGENCY: For electrical sparks, burning smells, gas leaks, flooding, or acute medical crises, set severity="Emergency", safety_alert=true, and give immediate safety steps (never DIY).
3. MINOR DIY: For safe minor repairs (slow ceiling fan, dripping tap, loose door handle), set severity="Minor", pick the exact service_type (fan -> "electrician", tap -> "plumber", door -> "carpenter"), provide safe DIY steps, and set youtube_query.
4. VEHICLES: Bike/scooter/car puncture, battery jumpstart, engine/brake/clutch issues, oil change, or roadside breakdown -> "vehicle_mechanic" (tier 2). Car/bike washing -> "car_wash".
5. CARE: home nurse -> "home_nurse" (tier 3); caretaker -> "elderly_caretaker" (tier 3); physio -> "physiotherapist" (tier 3); nanny -> "babysitter" (tier 3); blood test -> "home_lab" (tier 3).
6. Use realistic INR (₹) ranges for Pune/Mumbai.
"""


def _extract_json(raw_text: str) -> Dict[str, Any]:
    cleaned = raw_text.strip()
    if cleaned.startswith("```"):
        cleaned = cleaned.split("\n", 1)[-1]
        if cleaned.endswith("```"):
            cleaned = cleaned.rsplit("```", 1)[0]
    start = cleaned.find("{")
    end = cleaned.rfind("}")
    if start != -1 and end != -1 and end > start:
        cleaned = cleaned[start : end + 1]
    return json.loads(cleaned)


def get_gemini_api_key() -> str:
    env_key = os.getenv("GEMINI_API_KEY", "").strip()
    if env_key and env_key != "your_google_ai_studio_api_key_here":
        return env_key
    if ROOT_API_KEY_FILE.exists():
        file_key = ROOT_API_KEY_FILE.read_text(encoding="utf-8").strip()
        if file_key:
            return file_key
    return ""


def check_quote_fairness(service_key: str, quoted_price: int) -> Dict[str, Any]:
    low, high, unit, label = FAIR_PRICE_BANDS.get(service_key, (400, 850, "job", "Local Service"))
    if quoted_price <= high:
        verdict, level = "Fair Market Price", "fair"
        message = f"₹{quoted_price} is within the typical Pune/Mumbai range (₹{low} – ₹{high} / {unit}) for {label}."
    elif quoted_price <= int(high * 1.25):
        verdict, level = "Slightly Above Average", "caution"
        message = f"₹{quoted_price} is slightly above the typical band (₹{low} – ₹{high} / {unit}). Ask for a parts breakdown."
    else:
        verdict, level = "Significantly Above Market Band", "overcharged"
        message = f"This quotation (₹{quoted_price}) is significantly higher than the typical local range (₹{low} – ₹{high} / {unit}) for {label}."
    return {
        "service_label": label, "quoted_price": quoted_price,
        "fair_min": low, "fair_max": high, "unit": unit,
        "verdict": verdict, "level": level, "message": message,
    }


def analyze_review_text(comment: str, rating: int) -> Dict[str, Any]:
    text = comment.lower()
    punctuality = "Negative" if any(w in text for w in ["late", "delay", "slow", "waiting"]) else "Positive"
    quality = "Negative" if any(w in text for w in ["bad", "worst", "broken", "rude", "poor"]) else "Positive"
    caps_ratio = sum(1 for c in comment if c.isupper()) / max(len(comment), 1)
    spam_hits = sum(1 for w in ["free", "discount", "call now", "best best", "100%", "!!!"] if w in text)
    spam_score = min(0.96, round(0.05 + (0.35 if caps_ratio > 0.5 and len(comment) > 12 else 0) + (spam_hits * 0.28), 2))
    return {
        "punctuality_sentiment": punctuality, "quality_sentiment": quality,
        "spam_score": spam_score, "status": "flagged" if spam_score >= 0.5 else "published",
    }


def _pre_llm_checks(query: str) -> Dict[str, Any] | None:
    q = query.strip().lower()
    if q in {"hi", "hello", "hey", "hii", "namaste", "yo"}:
        return {
            "is_service_query": False, "branch": "greeting", "service_type": "none",
            "severity": "Standard", "safety_alert": False, "required_tier": 0,
            "title": "Hi! I'm Kriplo AI.",
            "summary": "Tell me what you need—like a fan repair, leaking tap, bike/car mechanic, or verified home nurse—and I'll match pros in your city.",
            "steps": [], "youtube_url": "", "fair_price_min": 0, "fair_price_max": 0,
            "price_unit": "none", "source": "greeting (0 tokens)",
        }

    if any(kw in q for kw in EMERGENCY_KEYWORDS):
        is_tech = any(w in q for w in ["spark", "fire", "gas", "shock", "short"])
        return {
            "is_service_query": True, "branch": "repair" if is_tech else "care_personal",
            "service_type": "electrician" if is_tech else "home_nurse",
            "severity": "Emergency", "safety_alert": True, "required_tier": 3,
            "title": "Immediate Safety Alert — Do Not Attempt DIY",
            "summary": "High-risk electrical, gas, or medical hazard detected. Follow immediate safety steps and call emergency services.",
            "steps": [
                "Move everyone to safety; turn off main MCB or gas valve only if safe.",
                "Do not touch exposed wires, sparks, or attempt risky DIY repairs.",
                "Call Emergency Helpline 112 (Ambulance 108 / Fire 101) immediately.",
            ],
            "youtube_url": "", "fair_price_min": 0, "fair_price_max": 0,
            "price_unit": "emergency", "source": "safety_guardrail (0 tokens)",
        }

    is_service, conf, method = gatekeeper.classify(query)
    if not is_service:
        return {
            "is_service_query": False, "branch": "off_topic", "service_type": "none",
            "severity": "Blocked", "safety_alert": False, "required_tier": 0,
            "title": "Not a Local Service Request",
            "summary": f"Kriplo only handles local home repairs, vehicle mechanics, care, tutoring, cleaning, and pet services. Blocked locally ({int(conf*100)}% confidence) with 0 LLM tokens spent.",
            "steps": [], "youtube_url": "", "fair_price_min": 0, "fair_price_max": 0,
            "price_unit": "none", "source": f"{method} · 0 tokens",
        }
    return None


def _heuristic_fallback(query: str, note: str) -> Dict[str, Any]:
    q = query.lower()
    mapping = [
        ([r"\bcar wash\b", r"\bbike wash\b"], "car_wash", "care_personal", "Standard", 2, 300, 650, "wash"),
        ([r"\bmechanic\b", r"\bpuncture\b", r"\btyre\b", r"\btire\b", r"\bjumpstart\b", r"\bbike\b", r"\bscooter\b", r"\bactiva\b", r"\bcar battery\b", r"\bbrake\b", r"\bclutch\b", r"\bengine\b", r"\bbreakdown\b", r"\boil change\b"], "vehicle_mechanic", "repair", "Moderate", 2, 250, 700, "job"),
        ([r"\bwashing machine\b", r"\bwasher\b", r"\bfridge\b", r"\brefrigerator\b", r"\bgeyser\b", r"\bmicrowave\b", r"\bchimney\b", r"\bdishwasher\b", r"\btv\b"], "appliance_repair", "repair", "Moderate", 2, 350, 750, "job"),
        ([r"\bfan\b", r"\bswitch\b", r"\bswitchboard\b", r"\blight\b", r"\bbulb\b", r"\bwiring\b", r"\bmcb\b", r"\belectric\w*\b"], "electrician", "repair", "Minor", 2, 180, 480, "job"),
        ([r"\btap\b", r"\bpipe\b", r"\bleak\w*\b", r"\bplumb\w*\b", r"\bsink\b", r"\bdrain\b", r"\bflush\b"], "plumber", "repair", "Minor", 2, 350, 750, "job"),
        ([r"\bac\b", r"\bair conditioner\b", r"\bnot cooling\b", r"\bsplit ac\b"], "ac_repair", "repair", "Moderate", 2, 450, 900, "job"),
        ([r"\bro\b", r"\bpurifier\b", r"\bwater filter\b"], "ro_purifier", "repair", "Moderate", 2, 350, 700, "visit"),
        ([r"\bdoor\b", r"\bwood\w*\b", r"\bcupboard\b", r"\bhinge\b", r"\bcarpenter\b", r"\bfurniture\b"], "carpenter", "repair", "Moderate", 2, 350, 850, "job"),
        ([r"\bpaint\w*\b", r"\bwaterproof\w*\b", r"\bdamp\w*\b"], "painting", "repair", "Moderate", 2, 1500, 3500, "job"),
        ([r"\bnurse\b", r"\bdressing\b", r"\binjection\b", r"\biv\b"], "home_nurse", "care_personal", "Standard", 3, 450, 750, "visit"),
        ([r"\bphysio\w*\b", r"\bknee pain\b", r"\bback pain\b"], "physiotherapist", "care_personal", "Standard", 3, 550, 900, "session"),
        ([r"\belderly\b", r"\bcaretaker\b", r"\battendant\b"], "elderly_caretaker", "care_personal", "Standard", 3, 700, 1200, "day"),
        ([r"\bbaby\w*\b", r"\bnanny\b"], "babysitter", "care_personal", "Standard", 3, 650, 1100, "day"),
        ([r"\bblood\b", r"\blab test\b", r"\bsample\b"], "home_lab", "care_personal", "Standard", 3, 200, 450, "visit"),
        ([r"\btutor\b", r"\bcbse\b", r"\bmath\b", r"\bphysics\b", r"\bcoding\b", r"\bteacher\b"], "home_tutor", "care_personal", "Standard", 2, 350, 750, "session"),
        ([r"\bdog\b", r"\bpet\b", r"\bcat\b", r"\bvet\b", r"\bwalker\b"], "pet_care", "care_personal", "Standard", 2, 250, 600, "walk"),
        ([r"\bsofa\b", r"\btank\b"], "sofa_cleaning", "care_personal", "Standard", 1, 550, 1100, "job"),
        ([r"\bclean\w*\b"], "deep_cleaning", "care_personal", "Standard", 1, 900, 1900, "job"),
        ([r"\bpest\b", r"\bcockroach\b", r"\btermite\b", r"\bbedbug\b"], "pest_control", "care_personal", "Standard", 2, 650, 1400, "job"),
        ([r"\bcook\b", r"\bchef\b", r"\btiffin\b"], "home_cook", "care_personal", "Standard", 1, 3000, 5000, "month"),
        ([r"\bpacker\w*\b", r"\bmover\w*\b", r"\bshifting\b"], "packers_movers", "care_personal", "Standard", 2, 2500, 5500, "trip"),
        ([r"\bsalon\b", r"\bhaircut\b", r"\bspa\b", r"\bmakeup\b"], "salon_home", "care_personal", "Standard", 2, 550, 1200, "session"),
        ([r"\bdriver\b", r"\bchauffeur\b"], "driver", "care_personal", "Standard", 2, 300, 700, "trip"),
        ([r"\blaptop\b", r"\bmobile\b", r"\bcctv\b", r"\blocksmith\b", r"\bkey\b"], "tech_locksmith", "repair", "Moderate", 2, 400, 950, "job"),
    ]
    for patterns, stype, branch, sev, tier, pmin, pmax, unit in mapping:
        if any(re.search(pat, q) for pat in patterns):
            yt = f"https://www.youtube.com/results?search_query={quote_plus('fix ' + query + ' DIY')}" if sev == "Minor" else ""
            return {
                "is_service_query": True, "branch": branch, "service_type": stype,
                "severity": sev, "safety_alert": False, "required_tier": tier,
                "title": f"Recommended {stype.replace('_', ' ').title()}s in Your City",
                "summary": f"Matched verified {stype.replace('_', ' ')} specialists with local fair-price benchmarks. ({note})",
                "steps": [
                    "Check basic safety first (park safely / turn off power or valve).",
                    "Compare verified local specialists and price badges below.",
                ],
                "youtube_url": yt, "fair_price_min": pmin, "fair_price_max": pmax,
                "price_unit": unit, "source": f"fallback ({note})",
            }
    return {
        "is_service_query": True, "branch": "repair", "service_type": "appliance_repair",
        "severity": "Moderate", "safety_alert": False, "required_tier": 2,
        "title": "Recommended Appliance & Home Repair Techs",
        "summary": f"Compare verified professionals in your city below. ({note})",
        "steps": ["Compare price verdicts and completed jobs below."],
        "youtube_url": "", "fair_price_min": 350, "fair_price_max": 750,
        "price_unit": "job", "source": f"fallback ({note})",
    }


async def analyze_service_query(query: str, city: str = "Pune") -> Dict[str, Any]:
    pre = _pre_llm_checks(query)
    if pre:
        return pre

    api_key = get_gemini_api_key()
    model = os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite").strip()
    if not api_key:
        return _heuristic_fallback(query, "No API key")

    if api_key.startswith("AQ."):
        urls = [
            (f"vertex:{model}", f"https://aiplatform.googleapis.com/v1/publishers/google/models/{model}:generateContent?key={api_key}"),
            (f"gemini:{model}", f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={api_key}"),
        ]
    else:
        urls = [
            (f"gemini:{model}", f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={api_key}"),
        ]

    payload = {
        "systemInstruction": {"parts": [{"text": SYSTEM_PROMPT}]},
        "contents": [{"role": "user", "parts": [{"text": f"City: {city}. User request: {query}"}]}],
        "generationConfig": {"temperature": 0.2, "maxOutputTokens": 1200, "responseMimeType": "application/json"},
    }

    last_err = "Gemini request failed"
    try:
        async with httpx.AsyncClient(timeout=25.0) as client:
            for source_tag, url in urls:
                resp = await client.post(url, json=payload)
                if resp.status_code == 200:
                    data = resp.json()
                    parsed = _extract_json(data["candidates"][0]["content"]["parts"][0]["text"])
                    if not parsed.get("is_service_query", True) or parsed.get("branch") == "off_topic":
                        parsed["is_service_query"] = False
                        parsed["branch"] = "off_topic"
                        parsed["service_type"] = "none"
                        parsed["steps"] = []
                        parsed["fair_price_min"] = 0
                        parsed["fair_price_max"] = 0
                        parsed["youtube_url"] = ""
                    else:
                        if parsed.get("service_type") not in VALID_SERVICE_TYPES:
                            parsed["service_type"] = "electrician"
                        yt_q = parsed.pop("youtube_query", "")
                        parsed["youtube_url"] = (
                            f"https://www.youtube.com/results?search_query={quote_plus(yt_q)}" if yt_q else ""
                        )
                    parsed["source"] = source_tag
                    return parsed
                last_err = f"HTTP {resp.status_code}"
        return _heuristic_fallback(query, last_err)
    except Exception as exc:
        return _heuristic_fallback(query, f"Network/Parse: {type(exc).__name__}")
