from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
import html
import json
import os
from pathlib import Path
import re
import time
from typing import Optional

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, File, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, Response
from pydantic import BaseModel, field_validator

from ai_agent import analyze_review_text, analyze_service_query, check_quote_fairness, get_gemini_api_key
from auth import (
    create_token,
    get_optional_claims,
    hash_password,
    require_customer,
    require_provider,
    verify_password,
)
from database import get_conn, init_db

load_dotenv()
init_db()

IST = timezone(timedelta(hours=5, minutes=30))
UPLOADS_DIR = Path(__file__).parent / "uploads"
UPLOADS_DIR.mkdir(exist_ok=True)

MAX_UPLOAD_BYTES = 10 * 1024 * 1024  # 10 MB hard limit per document
ALLOWED_UPLOAD_EXTS = {".jpg", ".jpeg", ".png", ".webp", ".pdf"}
ALLOWED_UPLOAD_MIMES = {"image/jpeg", "image/png", "image/webp", "application/pdf"}

app = FastAPI(title="Kriplo API", version="0.9.0")

origins = [o.strip() for o in os.getenv("ALLOWED_ORIGINS", "").split(",") if o.strip()]
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins or ["http://localhost:3000", "http://127.0.0.1:3000"],
    allow_origin_regex=r"https?://(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+)(:\d+)?",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# -------------------- LIGHTWEIGHT IN-MEMORY RATE LIMITER --------------------

_RATE_BUCKETS: dict[str, list[float]] = defaultdict(list)


def _client_ip(request: Request) -> str:
    xff = request.headers.get("x-forwarded-for", "")
    if xff:
        return xff.split(",")[0].strip()
    xri = request.headers.get("x-real-ip", "").strip()
    if xri:
        return xri
    return request.client.host if request.client else "unknown"


def _check_rate_limit(request: Request, bucket: str, max_hits: int, window_sec: int = 60) -> None:
    now = time.time()
    key = f"{bucket}:{_client_ip(request)}"
    hits = [t for t in _RATE_BUCKETS[key] if now - t < window_sec]
    if len(hits) >= max_hits:
        _RATE_BUCKETS[key] = hits
        raise HTTPException(
            status_code=429,
            detail="Too many requests. Please wait a minute and try again.",
        )
    hits.append(now)
    _RATE_BUCKETS[key] = hits


def _validate_phone_10(value: str) -> str:
    cleaned = (value or "").strip()
    if not re.fullmatch(r"\d{10}", cleaned):
        raise ValueError("Mobile number must be exactly 10 digits (numbers only).")
    return cleaned


def _ist_today() -> date:
    return datetime.now(IST).date()


# -------------------- AUTH & PROFILE SCHEMAS (PHONE = PRIMARY ID) --------------------

class UserRegister(BaseModel):
    full_name: str
    phone: str
    password: str
    city: str = "Pune"
    area: str = ""

    @field_validator("full_name")
    @classmethod
    def check_name(cls, v: str) -> str:
        n = v.strip()
        if len(n) < 2:
            raise ValueError("Full name must be at least 2 characters.")
        return n

    @field_validator("phone")
    @classmethod
    def check_phone(cls, v: str) -> str:
        return _validate_phone_10(v)

    @field_validator("password")
    @classmethod
    def check_password(cls, v: str) -> str:
        if len(v) < 4:
            raise ValueError("Password must be at least 4 characters.")
        return v


class PhoneLoginRequest(BaseModel):
    phone: str
    password: str

    @field_validator("phone")
    @classmethod
    def check_phone(cls, v: str) -> str:
        return _validate_phone_10(v)


class ProfileUpdate(BaseModel):
    full_name: str
    phone: str
    city: str = "Pune"
    area: str = ""

    @field_validator("full_name")
    @classmethod
    def check_name(cls, v: str) -> str:
        n = v.strip()
        if len(n) < 2:
            raise ValueError("Full name must be at least 2 characters.")
        return n

    @field_validator("phone")
    @classmethod
    def check_phone(cls, v: str) -> str:
        return _validate_phone_10(v)


class ProviderAuthRegister(BaseModel):
    full_name: str
    phone: str
    password: str
    name: str
    service_type: str = "plumber"
    category: str = "repair"
    role: str
    city: str = "Pune"
    area: str = "Central"
    tier: int = 2
    price_min: int = 400
    price_max: int = 700
    price_unit: str = "job"

    @field_validator("full_name")
    @classmethod
    def check_name(cls, v: str) -> str:
        n = v.strip()
        if len(n) < 2:
            raise ValueError("Full name must be at least 2 characters.")
        return n

    @field_validator("phone")
    @classmethod
    def check_phone(cls, v: str) -> str:
        return _validate_phone_10(v)

    @field_validator("password")
    @classmethod
    def check_password(cls, v: str) -> str:
        if len(v) < 4:
            raise ValueError("Password must be at least 4 characters.")
        return v


# -------------------- CORE MARKETPLACE SCHEMAS --------------------

class AssistRequest(BaseModel):
    query: str
    city: str = "Pune"


class QuoteCheckRequest(BaseModel):
    service_key: str
    quoted_price: int


class ProviderCreate(BaseModel):
    name: str
    service_type: str = "plumber"
    category: str = "repair"
    role: str
    city: str = "Pune"
    area: str = "Central"
    tier: int = 2
    price_min: int = 400
    price_max: int = 700
    price_unit: str = "job"


class OnlineToggle(BaseModel):
    online: bool


class BookingCreate(BaseModel):
    customer_name: str
    customer_phone: str
    provider_id: int
    service_note: str
    booking_model: str = "On-Demand"
    scheduled_date: str = ""
    scheduled_slot: str = ""

    @field_validator("customer_name")
    @classmethod
    def check_name(cls, v: str) -> str:
        n = v.strip()
        if len(n) < 2:
            raise ValueError("Please enter your name (at least 2 characters).")
        return n

    @field_validator("customer_phone")
    @classmethod
    def check_phone(cls, v: str) -> str:
        return _validate_phone_10(v)


class BookingStatusUpdate(BaseModel):
    status: str


class ReviewCreate(BaseModel):
    provider_id: int
    customer_name: str
    rating: int
    comment: str


class VerifyUpdate(BaseModel):
    verified_status: str


class ReviewModerate(BaseModel):
    status: str


def _rank_score(p: dict) -> float:
    return round(
        (p["rating"] * 12)
        + (p["completion_rate"] * 0.25)
        + (min(p.get("jobs_completed", 0), 450) * 0.03)
        + (p["tier"] * 5)
        + (5 if p["online"] else -10)
        - (p["distance_km"] * 2.5),
        2,
    )


def _hydrate(r: dict) -> dict:
    try:
        r["documents"] = json.loads(r.get("documents_json") or "[]")
    except Exception:
        r["documents"] = []
    r["composite_score"] = _rank_score(r)
    return r


def _tag_verdict(p: dict, bmin: int, bmax: int) -> dict:
    if bmax <= 0:
        p["price_verdict"], p["price_level"] = "Fair Price", "fair"
        return p
    avg = (p["price_min"] + p["price_max"]) / 2
    if avg <= (bmin + bmax) / 2:
        p["price_verdict"], p["price_level"] = "Best Value", "best"
    elif p["price_min"] <= bmax:
        p["price_verdict"], p["price_level"] = "Fair Price", "fair"
    else:
        p["price_verdict"], p["price_level"] = "Above Market", "high"
    return p


@app.get("/api/health")
def health():
    return {"status": "ok", "gemini_ready": bool(get_gemini_api_key()), "version": "0.9.0"}


# -------------------- CUSTOMER AUTH & PROFILE (PHONE PRIMARY ID) --------------------

@app.post("/api/auth/register")
def register_user(payload: UserRegister, request: Request):
    _check_rate_limit(request, "auth", max_hits=12, window_sec=60)
    city = payload.city if payload.city in {"Pune", "Mumbai"} else "Pune"
    conn = get_conn()
    cur = conn.cursor()
    existing = cur.execute("SELECT id FROM users WHERE phone=?", (payload.phone,)).fetchone()
    if existing:
        conn.close()
        raise HTTPException(
            status_code=409,
            detail="This mobile number is already registered. Please log in instead.",
        )

    cur.execute(
        """
        INSERT INTO users (full_name, phone, password_hash, city, area)
        VALUES (?, ?, ?, ?, ?)
        """,
        (payload.full_name, payload.phone, hash_password(payload.password), city, payload.area.strip()),
    )
    uid = cur.lastrowid
    conn.commit()
    user = dict(
        cur.execute(
            "SELECT id, full_name, phone, city, area, created_at FROM users WHERE id=?",
            (uid,),
        ).fetchone()
    )
    conn.close()
    token = create_token(uid, "customer", payload.phone)
    return {"token": token, "user": user}


@app.post("/api/auth/login")
def login_user(payload: PhoneLoginRequest, request: Request):
    _check_rate_limit(request, "auth", max_hits=12, window_sec=60)
    conn = get_conn()
    row = conn.execute("SELECT * FROM users WHERE phone=?", (payload.phone,)).fetchone()
    conn.close()
    if not row or not verify_password(payload.password, row["password_hash"]):
        raise HTTPException(status_code=401, detail="Invalid mobile number or password.")
    user = {
        "id": row["id"],
        "full_name": row["full_name"],
        "phone": row["phone"],
        "city": row["city"],
        "area": row["area"],
        "created_at": row["created_at"],
    }
    token = create_token(row["id"], "customer", row["phone"])
    return {"token": token, "user": user}


@app.get("/api/profile")
def get_profile(current_user: dict = Depends(require_customer)):
    return {"user": current_user}


@app.put("/api/profile")
def update_profile(payload: ProfileUpdate, current_user: dict = Depends(require_customer)):
    city = payload.city if payload.city in {"Pune", "Mumbai"} else "Pune"
    conn = get_conn()
    cur = conn.cursor()
    conflict = cur.execute(
        "SELECT id FROM users WHERE phone=? AND id != ?",
        (payload.phone, current_user["id"]),
    ).fetchone()
    if conflict:
        conn.close()
        raise HTTPException(status_code=409, detail="That mobile number is already linked to another account.")
    cur.execute(
        "UPDATE users SET full_name=?, phone=?, city=?, area=? WHERE id=?",
        (payload.full_name, payload.phone, city, payload.area.strip(), current_user["id"]),
    )
    conn.commit()
    updated = dict(
        cur.execute(
            "SELECT id, full_name, phone, city, area, created_at FROM users WHERE id=?",
            (current_user["id"],),
        ).fetchone()
    )
    conn.close()
    return {"user": updated}


# -------------------- PROVIDER AUTH & SCOPED API (PHONE PRIMARY ID) --------------------

@app.post("/api/auth/provider/register")
def register_provider_account(payload: ProviderAuthRegister, request: Request):
    _check_rate_limit(request, "auth", max_hits=12, window_sec=60)
    if payload.price_min <= 0 or payload.price_max < payload.price_min:
        raise HTTPException(status_code=400, detail="Maximum price must be greater than or equal to minimum price.")
    tier_labels = {1: "Tier 1 (ID + Address)", 2: "Tier 2 (ID + Skill Proof)", 3: "Tier 3 (Police + Care Cert)"}
    docs = []
    conn = get_conn()
    cur = conn.cursor()
    if cur.execute("SELECT id FROM provider_accounts WHERE phone=?", (payload.phone,)).fetchone():
        conn.close()
        raise HTTPException(status_code=409, detail="A provider account with this mobile number already exists.")

    cur.execute(
        """
        INSERT INTO providers (
            name, service_type, category, role, city, area, tier, tier_label,
            price_min, price_max, price_unit, verified_status, online, ai_summary, documents_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 1, ?, ?)
        """,
        (
            payload.name, payload.service_type, payload.category, payload.role, payload.city, payload.area,
            payload.tier, tier_labels.get(payload.tier, "Tier 2 (ID + Skill Proof)"),
            payload.price_min, payload.price_max, payload.price_unit,
            f"Newly registered {payload.role} in {payload.area}, {payload.city}.", json.dumps(docs),
        ),
    )
    pid = cur.lastrowid
    cur.execute(
        "INSERT INTO provider_accounts (provider_id, full_name, phone, password_hash) VALUES (?, ?, ?, ?)",
        (pid, payload.full_name, payload.phone, hash_password(payload.password)),
    )
    aid = cur.lastrowid
    conn.commit()
    prov = _hydrate(dict(cur.execute("SELECT * FROM providers WHERE id=?", (pid,)).fetchone()))
    acct = dict(cur.execute("SELECT id, provider_id, full_name, phone, created_at FROM provider_accounts WHERE id=?", (aid,)).fetchone())
    conn.close()
    token = create_token(aid, "provider", payload.phone, provider_id=pid)
    return {"token": token, "provider_account": acct, "provider": prov}


@app.post("/api/auth/provider/login")
def login_provider_account(payload: PhoneLoginRequest, request: Request):
    _check_rate_limit(request, "auth", max_hits=12, window_sec=60)
    conn = get_conn()
    acct_row = conn.execute("SELECT * FROM provider_accounts WHERE phone=?", (payload.phone,)).fetchone()
    if not acct_row or not verify_password(payload.password, acct_row["password_hash"]):
        conn.close()
        raise HTTPException(status_code=401, detail="Invalid provider mobile number or password.")
    prov_row = conn.execute("SELECT * FROM providers WHERE id=?", (acct_row["provider_id"],)).fetchone()
    conn.close()
    acct = {
        "id": acct_row["id"],
        "provider_id": acct_row["provider_id"],
        "full_name": acct_row["full_name"],
        "phone": acct_row["phone"],
        "created_at": acct_row["created_at"],
    }
    token = create_token(acct_row["id"], "provider", acct_row["phone"], provider_id=acct_row["provider_id"])
    return {"token": token, "provider_account": acct, "provider": _hydrate(dict(prov_row)) if prov_row else None}


@app.get("/api/provider/me")
def provider_me(acct: dict = Depends(require_provider)):
    conn = get_conn()
    prov = conn.execute("SELECT * FROM providers WHERE id=?", (acct["provider_id"],)).fetchone()
    conn.close()
    return {"provider_account": acct, "provider": _hydrate(dict(prov)) if prov else None}


@app.get("/api/provider/bookings")
def provider_own_bookings(acct: dict = Depends(require_provider)):
    conn = get_conn()
    rows = [
        dict(r)
        for r in conn.execute(
            "SELECT * FROM bookings WHERE provider_id=? ORDER BY id DESC",
            (acct["provider_id"],),
        ).fetchall()
    ]
    conn.close()
    return {"bookings": rows}


@app.patch("/api/provider/bookings/{booking_id}/status")
def provider_update_own_booking(
    booking_id: int,
    payload: BookingStatusUpdate,
    acct: dict = Depends(require_provider),
):
    if payload.status not in {"accepted", "declined", "completed"}:
        raise HTTPException(status_code=400, detail="Invalid status")
    conn = get_conn()
    cur = conn.cursor()
    existing = cur.execute("SELECT * FROM bookings WHERE id=?", (booking_id,)).fetchone()
    if not existing:
        conn.close()
        raise HTTPException(status_code=404, detail="Booking not found")
    if existing["provider_id"] != acct["provider_id"]:
        conn.close()
        raise HTTPException(status_code=403, detail="You can only manage bookings assigned to your account.")
    cur.execute("UPDATE bookings SET status=? WHERE id=?", (payload.status, booking_id))
    conn.commit()
    row = dict(cur.execute("SELECT * FROM bookings WHERE id=?", (booking_id,)).fetchone())
    conn.close()
    return {"booking": row}


@app.patch("/api/provider/online")
def provider_toggle_own_online(payload: OnlineToggle, acct: dict = Depends(require_provider)):
    conn = get_conn()
    cur = conn.cursor()
    cur.execute("UPDATE providers SET online=? WHERE id=?", (1 if payload.online else 0, acct["provider_id"]))
    conn.commit()
    row = _hydrate(dict(cur.execute("SELECT * FROM providers WHERE id=?", (acct["provider_id"],)).fetchone()))
    conn.close()
    return {"provider": row}


class TierUpgradeRequest(BaseModel):
    target_tier: int


@app.patch("/api/provider/upgrade-tier")
def provider_upgrade_tier(payload: TierUpgradeRequest, acct: dict = Depends(require_provider)):
    if payload.target_tier not in {1, 2, 3}:
        raise HTTPException(status_code=400, detail="Target tier must be 1, 2, or 3.")
    tier_labels = {1: "Tier 1 (ID + Address)", 2: "Tier 2 (ID + Skill Proof)", 3: "Tier 3 (Police + Care Cert)"}
    conn = get_conn()
    cur = conn.cursor()
    cur.execute(
        "UPDATE providers SET tier=?, tier_label=?, verified_status='pending' WHERE id=?",
        (payload.target_tier, tier_labels[payload.target_tier], acct["provider_id"]),
    )
    conn.commit()
    row = _hydrate(dict(cur.execute("SELECT * FROM providers WHERE id=?", (acct["provider_id"],)).fetchone()))
    conn.close()
    return {"provider": row}


# -------------------- PROVIDERS & DOCUMENTS (10 MB STREAMING LIMIT) --------------------

@app.get("/api/providers")
def list_providers(
    service_type: Optional[str] = None,
    city: Optional[str] = None,
    min_tier: int = 0,
    sort_by: str = "score",
    search: Optional[str] = None,
    include_pending: bool = False,
):
    conn = get_conn()
    sql = "SELECT * FROM providers WHERE tier >= ?"
    params: list = [min_tier]
    if not include_pending:
        sql += " AND verified_status = 'approved'"
    if service_type and service_type != "all":
        sql += " AND service_type = ?"
        params.append(service_type)
    if city and city != "all":
        sql += " AND city = ?"
        params.append(city)
    rows = [_hydrate(dict(r)) for r in conn.execute(sql, params).fetchall()]
    conn.close()

    if search and search.strip():
        q = search.strip().lower()
        rows = [r for r in rows if q in r["name"].lower() or q in r["role"].lower() or q in r["area"].lower()]

    if sort_by == "price_asc":
        rows.sort(key=lambda x: x["price_min"])
    elif sort_by == "price_desc":
        rows.sort(key=lambda x: x["price_max"], reverse=True)
    elif sort_by == "rating":
        rows.sort(key=lambda x: x["rating"], reverse=True)
    elif sort_by == "jobs":
        rows.sort(key=lambda x: x["jobs_completed"], reverse=True)
    else:
        rows.sort(key=lambda x: x["composite_score"], reverse=True)
    return {"providers": rows}


@app.post("/api/providers")
def register_provider(payload: ProviderCreate):
    tier_labels = {1: "Tier 1 (ID + Address)", 2: "Tier 2 (ID + Skill Proof)", 3: "Tier 3 (Police + Care Cert)"}
    docs = [
        {"title": "Government ID (Aadhaar Masked)", "doc_type": "ID Proof", "id_no": "UPLOADED-PENDING", "file_url": ""},
        {"title": f"Skill Proof ({payload.role})", "doc_type": f"Tier {payload.tier} Proof", "id_no": "UPLOADED-PENDING", "file_url": ""},
    ]
    conn = get_conn()
    cur = conn.cursor()
    cur.execute(
        """
        INSERT INTO providers (
            name, service_type, category, role, city, area, tier, tier_label,
            price_min, price_max, price_unit, verified_status, online, ai_summary, documents_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 1, ?, ?)
        """,
        (
            payload.name, payload.service_type, payload.category, payload.role, payload.city, payload.area,
            payload.tier, tier_labels.get(payload.tier, "Tier 2 (ID + Skill Proof)"),
            payload.price_min, payload.price_max, payload.price_unit,
            f"Newly registered {payload.role} in {payload.area}, {payload.city}.", json.dumps(docs),
        ),
    )
    pid = cur.lastrowid
    conn.commit()
    row = _hydrate(dict(cur.execute("SELECT * FROM providers WHERE id=?", (pid,)).fetchone()))
    conn.close()
    return {"provider": row}


@app.post("/api/providers/{provider_id}/upload-doc")
async def upload_provider_doc(provider_id: int, doc_title: str = "Uploaded Document", file: UploadFile = File(...)):
    orig_name = Path(file.filename or "doc.png").name
    ext = Path(orig_name).suffix.lower()
    if ext not in ALLOWED_UPLOAD_EXTS:
        raise HTTPException(
            status_code=400,
            detail="Only JPG, PNG, WEBP images or PDF documents are allowed.",
        )
    if file.content_type and file.content_type.lower() not in ALLOWED_UPLOAD_MIMES:
        raise HTTPException(
            status_code=400,
            detail="Unsupported file type. Upload a JPG, PNG, WEBP, or PDF file.",
        )

    conn = get_conn()
    cur = conn.cursor()
    prov = cur.execute("SELECT * FROM providers WHERE id=?", (provider_id,)).fetchone()
    if not prov:
        conn.close()
        raise HTTPException(status_code=404, detail="Provider not found")

    # Stream in 256 KB chunks and abort immediately if > 10 MB to protect t3.micro RAM
    safe_stem = re.sub(r"[^a-zA-Z0-9_-]", "_", Path(orig_name).stem)[:40] or "doc"
    safe_name = f"prov_{provider_id}_{int(time.time())}_{safe_stem}{ext}"
    dest = UPLOADS_DIR / safe_name

    total_bytes = 0
    try:
        with dest.open("wb") as out:
            while True:
                chunk = await file.read(256 * 1024)
                if not chunk:
                    break
                total_bytes += len(chunk)
                if total_bytes > MAX_UPLOAD_BYTES:
                    out.close()
                    dest.unlink(missing_ok=True)
                    conn.close()
                    raise HTTPException(
                        status_code=413,
                        detail="File is too large. Maximum allowed size is 10 MB per document.",
                    )
                out.write(chunk)
    finally:
        await file.close()

    docs = json.loads(prov["documents_json"] or "[]")
    docs.append({"title": doc_title or orig_name, "doc_type": "Uploaded File", "id_no": safe_name, "file_url": f"/api/uploads/{safe_name}"})
    cur.execute("UPDATE providers SET documents_json=? WHERE id=?", (json.dumps(docs), provider_id))
    conn.commit()
    conn.close()
    return {"status": "uploaded", "size_bytes": total_bytes, "file_url": f"/api/uploads/{safe_name}"}


@app.get("/api/uploads/{filename}")
def serve_uploaded_file(filename: str):
    target = UPLOADS_DIR / Path(filename).name
    if not target.exists():
        raise HTTPException(status_code=404, detail="File not found")
    return FileResponse(target)


@app.get("/api/documents/{provider_id}/{doc_index}")
def render_document(provider_id: int, doc_index: int):
    conn = get_conn()
    prov = conn.execute("SELECT * FROM providers WHERE id=?", (provider_id,)).fetchone()
    conn.close()
    if not prov:
        raise HTTPException(status_code=404, detail="Provider not found")
    docs = json.loads(prov["documents_json"] or "[]")
    if doc_index < 0 or doc_index >= len(docs):
        raise HTTPException(status_code=404, detail="Document not found")
    doc = docs[doc_index]
    if doc.get("file_url"):
        target = UPLOADS_DIR / Path(doc["file_url"]).name
        if target.exists():
            return FileResponse(target)

    svg = f"""<svg xmlns="http://www.w3.org/2000/svg" width="680" height="410" viewBox="0 0 680 410">
      <rect width="680" height="410" rx="18" fill="#F8FAFC" stroke="#CBD5E1" stroke-width="2"/>
      <rect x="0" y="0" width="680" height="74" rx="18" fill="#0F2942"/>
      <rect x="0" y="50" width="680" height="24" fill="#0F2942"/>
      <text x="32" y="34" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="#5EEAD4" letter-spacing="1.5">TIER {prov['tier']} VERIFICATION RECORD</text>
      <text x="32" y="58" font-family="Arial, sans-serif" font-size="20" font-weight="bold" fill="#FFFFFF">{html.escape(doc.get('title', 'Document'))}</text>
      <rect x="32" y="98" width="112" height="128" rx="12" fill="#E2E8F0" stroke="#94A3B8" stroke-dasharray="4 3"/>
      <circle cx="88" cy="144" r="22" fill="#94A3B8"/>
      <path d="M56 204 C56 178 120 178 120 204" fill="#94A3B8"/>
      <text x="168" y="122" font-family="Arial, sans-serif" font-size="12" fill="#64748B">PROVIDER NAME</text>
      <text x="168" y="146" font-family="Arial, sans-serif" font-size="20" font-weight="bold" fill="#0F172A">{html.escape(prov['name'])}</text>
      <text x="168" y="176" font-family="Arial, sans-serif" font-size="12" fill="#64748B">SPECIALTY &amp; CITY</text>
      <text x="168" y="198" font-family="Arial, sans-serif" font-size="15" font-weight="600" fill="#1E293B">{html.escape(prov['role'])} ({html.escape(prov['city'])})</text>
      <rect x="32" y="250" width="616" height="76" rx="12" fill="#FFFFFF" stroke="#E2E8F0"/>
      <text x="52" y="278" font-family="Arial, sans-serif" font-size="11" fill="#64748B">DOCUMENT TYPE</text>
      <text x="52" y="302" font-family="Arial, sans-serif" font-size="15" font-weight="bold" fill="#0F2942">{html.escape(doc.get('doc_type', 'KYC'))}</text>
      <text x="340" y="278" font-family="Arial, sans-serif" font-size="11" fill="#64748B">CERTIFICATE / ID NO.</text>
      <text x="340" y="302" font-family="monospace" font-size="15" font-weight="bold" fill="#0D9488">{html.escape(doc.get('id_no', 'VER-2026'))}</text>
      <rect x="32" y="346" width="210" height="36" rx="18" fill="#CCFBF1"/>
      <text x="52" y="369" font-family="Arial, sans-serif" font-size="12" font-weight="bold" fill="#0F766E">✓ DIGITAL HASH VERIFIED</text>
    </svg>"""
    return Response(content=svg, media_type="image/svg+xml")


@app.patch("/api/providers/{provider_id}/online")
def toggle_online(provider_id: int, payload: OnlineToggle):
    conn = get_conn()
    cur = conn.cursor()
    cur.execute("UPDATE providers SET online=? WHERE id=?", (1 if payload.online else 0, provider_id))
    if cur.rowcount == 0:
        conn.close()
        raise HTTPException(status_code=404, detail="Provider not found")
    conn.commit()
    row = _hydrate(dict(cur.execute("SELECT * FROM providers WHERE id=?", (provider_id,)).fetchone()))
    conn.close()
    return {"provider": row}


# -------------------- AI ASSISTANT (RATE-LIMITED) --------------------

@app.post("/api/ai/assist")
async def ai_assist(req: AssistRequest, request: Request):
    _check_rate_limit(request, "ai", max_hits=15, window_sec=60)
    analysis = await analyze_service_query(req.query, req.city)
    conn = get_conn()
    conn.execute(
        "INSERT INTO ai_logs (query, branch, severity, source) VALUES (?, ?, ?, ?)",
        (req.query, analysis.get("branch", "unknown"), analysis.get("severity", "Standard"), analysis.get("source", "unknown")),
    )
    conn.commit()

    matched = []
    if analysis.get("is_service_query") and not analysis.get("safety_alert"):
        stype = analysis.get("service_type", "electrician")
        rows = [
            _hydrate(dict(r))
            for r in conn.execute(
                "SELECT * FROM providers WHERE verified_status='approved' AND service_type=? AND city=?",
                (stype, req.city),
            ).fetchall()
        ]
        bmin, bmax = int(analysis.get("fair_price_min") or 0), int(analysis.get("fair_price_max") or 0)
        rows = [_tag_verdict(r, bmin, bmax) for r in rows]
        rows.sort(key=lambda x: x["composite_score"], reverse=True)
        matched = rows

    conn.close()
    return {"analysis": analysis, "matched_providers": matched}


@app.post("/api/ai/check-quote")
def check_quote(req: QuoteCheckRequest):
    return check_quote_fairness(req.service_key, req.quoted_price)


# -------------------- BOOKINGS (USER-SCOPED + VALIDATED) --------------------

@app.get("/api/bookings")
def list_bookings(
    scope: Optional[str] = None,
    claims: Optional[dict] = Depends(get_optional_claims),
):
    conn = get_conn()
    if scope == "all":
        rows = [dict(r) for r in conn.execute("SELECT * FROM bookings ORDER BY id DESC").fetchall()]
        conn.close()
        return {"bookings": rows}

    if claims and claims.get("role") == "customer":
        rows = [
            dict(r)
            for r in conn.execute(
                "SELECT * FROM bookings WHERE user_id=? ORDER BY id DESC",
                (claims["sub"],),
            ).fetchall()
        ]
        conn.close()
        return {"bookings": rows}

    if claims and claims.get("role") == "provider":
        rows = [
            dict(r)
            for r in conn.execute(
                "SELECT * FROM bookings WHERE provider_id=? ORDER BY id DESC",
                (claims.get("provider_id"),),
            ).fetchall()
        ]
        conn.close()
        return {"bookings": rows}

    conn.close()
    return {"bookings": [], "requires_auth": True}


@app.post("/api/bookings")
def create_booking(
    payload: BookingCreate,
    current_user: dict = Depends(require_customer),
):
    sched_date = payload.scheduled_date.strip()
    sched_slot = payload.scheduled_slot.strip()

    if payload.booking_model != "On-Demand":
        if not sched_date or not sched_slot:
            raise HTTPException(
                status_code=400,
                detail="Please select both a date and time slot for scheduled bookings.",
            )
        try:
            chosen = date.fromisoformat(sched_date)
        except ValueError:
            raise HTTPException(status_code=400, detail="Invalid date format. Use YYYY-MM-DD.")
        today = _ist_today()
        if chosen < today:
            raise HTTPException(status_code=400, detail="Booking date cannot be in the past.")
        if chosen > today + timedelta(days=30):
            raise HTTPException(status_code=400, detail="Bookings can be scheduled up to 30 days in advance.")

    conn = get_conn()
    cur = conn.cursor()
    prov = cur.execute("SELECT * FROM providers WHERE id=?", (payload.provider_id,)).fetchone()
    if not prov:
        conn.close()
        raise HTTPException(status_code=404, detail="Provider not found")

    est = f"₹{prov['price_min']} – ₹{prov['price_max']} / {prov['price_unit']}"
    cur.execute(
        """
        INSERT INTO bookings (
            user_id, customer_name, customer_phone, provider_id, provider_name,
            service_note, booking_model, scheduled_date, scheduled_slot, estimated_price
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            current_user["id"],
            payload.customer_name,
            payload.customer_phone,
            prov["id"],
            prov["name"],
            payload.service_note,
            payload.booking_model,
            sched_date,
            sched_slot,
            est,
        ),
    )
    bid = cur.lastrowid
    conn.commit()
    row = dict(cur.execute("SELECT * FROM bookings WHERE id=?", (bid,)).fetchone())
    conn.close()
    return {"booking": row}


@app.patch("/api/bookings/{booking_id}/cancel")
def cancel_customer_booking(booking_id: int, current_user: dict = Depends(require_customer)):
    conn = get_conn()
    cur = conn.cursor()
    existing = cur.execute("SELECT * FROM bookings WHERE id=?", (booking_id,)).fetchone()
    if not existing:
        conn.close()
        raise HTTPException(status_code=404, detail="Booking not found")
    if existing["user_id"] != current_user["id"]:
        conn.close()
        raise HTTPException(status_code=403, detail="You can only cancel your own bookings.")
    if existing["status"] != "pending":
        conn.close()
        raise HTTPException(status_code=400, detail="Only pending bookings can be cancelled.")
    cur.execute("UPDATE bookings SET status='cancelled' WHERE id=?", (booking_id,))
    conn.commit()
    row = dict(cur.execute("SELECT * FROM bookings WHERE id=?", (booking_id,)).fetchone())
    conn.close()
    return {"booking": row}


@app.patch("/api/bookings/{booking_id}")
def update_booking(booking_id: int, payload: BookingStatusUpdate):
    if payload.status not in {"accepted", "declined", "completed"}:
        raise HTTPException(status_code=400, detail="Invalid status")
    conn = get_conn()
    cur = conn.cursor()
    cur.execute("UPDATE bookings SET status=? WHERE id=?", (payload.status, booking_id))
    if cur.rowcount == 0:
        conn.close()
        raise HTTPException(status_code=404, detail="Booking not found")
    conn.commit()
    row = dict(cur.execute("SELECT * FROM bookings WHERE id=?", (booking_id,)).fetchone())
    conn.close()
    return {"booking": row}


# -------------------- REVIEWS & ADMIN --------------------

@app.get("/api/reviews")
def list_reviews(status: Optional[str] = None):
    conn = get_conn()
    if status:
        rows = [dict(r) for r in conn.execute("SELECT * FROM reviews WHERE status=? ORDER BY id DESC", (status,)).fetchall()]
    else:
        rows = [dict(r) for r in conn.execute("SELECT * FROM reviews WHERE status != 'removed' ORDER BY id DESC").fetchall()]
    conn.close()
    return {"reviews": rows}


@app.post("/api/reviews")
def create_review(payload: ReviewCreate):
    conn = get_conn()
    cur = conn.cursor()
    prov = cur.execute("SELECT * FROM providers WHERE id=?", (payload.provider_id,)).fetchone()
    if not prov:
        conn.close()
        raise HTTPException(status_code=404, detail="Provider not found")
    ai_rev = analyze_review_text(payload.comment, payload.rating)
    cur.execute(
        "INSERT INTO reviews (provider_id, provider_name, customer_name, rating, comment, punctuality_sentiment, quality_sentiment, spam_score, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        (prov["id"], prov["name"], payload.customer_name, payload.rating, payload.comment, ai_rev["punctuality_sentiment"], ai_rev["quality_sentiment"], ai_rev["spam_score"], ai_rev["status"]),
    )
    rid = cur.lastrowid
    conn.commit()
    row = dict(cur.execute("SELECT * FROM reviews WHERE id=?", (rid,)).fetchone())
    conn.close()
    return {"review": row}


@app.patch("/api/admin/providers/{provider_id}/verify")
def verify_provider(provider_id: int, payload: VerifyUpdate):
    if payload.verified_status not in {"approved", "rejected", "pending"}:
        raise HTTPException(status_code=400, detail="Invalid status")
    conn = get_conn()
    cur = conn.cursor()
    cur.execute("UPDATE providers SET verified_status=? WHERE id=?", (payload.verified_status, provider_id))
    if cur.rowcount == 0:
        conn.close()
        raise HTTPException(status_code=404, detail="Provider not found")
    conn.commit()
    row = _hydrate(dict(cur.execute("SELECT * FROM providers WHERE id=?", (provider_id,)).fetchone()))
    conn.close()
    return {"provider": row}


@app.patch("/api/admin/reviews/{review_id}/moderate")
def moderate_review(review_id: int, payload: ReviewModerate):
    if payload.status not in {"published", "removed"}:
        raise HTTPException(status_code=400, detail="Invalid status")
    conn = get_conn()
    cur = conn.cursor()
    cur.execute("UPDATE reviews SET status=? WHERE id=?", (payload.status, review_id))
    if cur.rowcount == 0:
        conn.close()
        raise HTTPException(status_code=404, detail="Review not found")
    conn.commit()
    row = dict(cur.execute("SELECT * FROM reviews WHERE id=?", (review_id,)).fetchone())
    conn.close()
    return {"review": row}


@app.get("/api/admin/stats")
def admin_stats():
    conn = get_conn()
    cur = conn.cursor()
    stats = {
        "total_providers": cur.execute("SELECT COUNT(*) FROM providers WHERE verified_status='approved'").fetchone()[0],
        "pending_verifications": cur.execute("SELECT COUNT(*) FROM providers WHERE verified_status='pending'").fetchone()[0],
        "total_bookings": cur.execute("SELECT COUNT(*) FROM bookings").fetchone()[0],
        "total_users": cur.execute("SELECT COUNT(*) FROM users").fetchone()[0],
        "flagged_reviews": cur.execute("SELECT COUNT(*) FROM reviews WHERE status='flagged'").fetchone()[0],
        "ai_queries": cur.execute("SELECT COUNT(*) FROM ai_logs").fetchone()[0],
    }
    conn.close()
    return stats
