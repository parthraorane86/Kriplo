import hashlib
import json
import secrets
import sqlite3
from pathlib import Path

DB_PATH = Path(__file__).parent / "kriplo.db"


def get_conn() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def _hash_seed_password(password: str) -> str:
    salt = secrets.token_hex(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), bytes.fromhex(salt), 120_000)
    return f"{salt}:{dk.hex()}"


def _default_docs_for_tier(tier: int, role: str) -> str:
    docs = [
        {"title": "Government ID (Aadhaar Masked)", "doc_type": "ID Proof", "id_no": "XXXX-XXXX-4821", "file_url": ""},
        {"title": "Live Selfie & Address Proof", "doc_type": "Address / KYC", "id_no": "KYC-VERIFIED", "file_url": ""},
    ]
    if tier >= 2:
        docs.append({"title": f"Skill Certificate ({role.split('·')[0].strip()})", "doc_type": "Tier 2 Certificate", "id_no": "CERT-MH-2025-881", "file_url": ""})
    if tier >= 3:
        docs.append({"title": "Police Clearance Certificate", "doc_type": "Tier 3 Police Check", "id_no": "PCC-MH-2025-1192", "file_url": ""})
        docs.append({"title": "Clinical / Care Registration", "doc_type": "Tier 3 Medical License", "id_no": "MNC-RN-77412", "file_url": ""})
    return json.dumps(docs)


# 24 distinct services x 4-5 providers in BOTH Pune and Mumbai
SERVICE_CATALOG_TEMPLATES = [
    ("plumber", "repair", "Plumber", 2, "Tier 2 (ID + Trade)", "job", 350, 750, ["Tap & Valve Leakage", "Concealed Pipe & Motor", "Bathroom Fittings", "Drain & Tank Repair", "Kitchen Sink Plumbing"]),
    ("electrician", "repair", "Electrician", 2, "Tier 2 (ID + ITI Cert)", "job", 180, 480, ["Ceiling Fan & Capacitor", "MCB & Switchboard Faults", "Inverter & Backup Setup", "House Wiring & Lights", "Geyser & Power Socket"]),
    ("ac_repair", "repair", "AC Repair", 2, "Tier 2 (ID + Trade)", "job", 450, 900, ["Foam-Jet AC Servicing", "Split AC Gas Refill", "Inverter PCB Diagnostics", "Window AC Cooling Fix", "AC Installation & Unmount"]),
    ("appliance_repair", "repair", "Appliance Repair", 2, "Tier 2 (ID + Trade)", "job", 350, 750, ["Front-Load Washer Repair", "Double-Door Fridge Cooling", "Microwave & Chimney Fix", "Geyser Element & Thermostat", "Smart TV & Appliance Care"]),
    ("ro_purifier", "repair", "RO & Water Purifier", 2, "Tier 2 (ID + Trade)", "visit", 350, 700, ["RO Membrane & Filter Kit", "Kent/Aquaguard Service", "TDS Calibration & UV Lamp", "Complete Annual RO Care"]),
    ("deep_cleaning", "household", "Deep Cleaning", 1, "Tier 1 (ID + Address)", "job", 900, 1900, ["Full 2BHK Deep Clean", "Kitchen Degreasing Crew", "Bathroom Descaling Pack", "Move-In Empty Flat Clean"]),
    ("home_nurse", "care", "Home Nurse", 3, "Tier 3 (Police + Nursing)", "visit", 450, 750, ["Post-Op Wound Dressing", "IV Drip & Injections", "ICU-Trained Home Nurse", "Vitals & Elder Nursing"]),
    ("home_tutor", "education", "Home Tutor", 2, "Tier 2 (ID + Degree)", "session", 350, 750, ["Class 10 CBSE Math/Sci", "JEE/NEET Physics Mentor", "Python & Coding Tutor", "ICSE/State Board Tutor"]),
    ("carpenter", "repair", "Carpenter", 2, "Tier 2 (ID + Trade)", "job", 350, 850, ["Door Lock & Hinge Fix", "Modular Kitchen Channels", "Bed & Wardrobe Repair", "Custom Shelves & Woodwork", "Furniture Polish & Repair"]),
    ("painting", "repair", "Painting & Waterproofing", 2, "Tier 2 (ID + Portfolio)", "job", 1500, 3500, ["Single Room Repaint", "Wall Dampness Waterproofing", "Texture & Putty Touch-Up", "Full Flat Interior Paint"]),
    ("pest_control", "household", "Pest Control", 2, "Tier 2 (ID + License)", "job", 650, 1400, ["Herbal Cockroach Gel", "Anti-Termite Drill & Seal", "Bedbug Heat & Spray", "Full Flat General Pest"]),
    ("elderly_caretaker", "care", "Elderly Caretaker", 3, "Tier 3 (Police + Care Cert)", "day", 700, 1200, ["12-Hr Senior Attendant", "Post-Surgery Mobility Aid", "Medication & Companion", "24-Hr Live-In Caregiver"]),
    ("physiotherapist", "care", "Physiotherapist", 3, "Tier 3 (Police + Medical)", "session", 550, 900, ["Knee Replacement Rehab", "Back & Cervical Pain PT", "Stroke Mobility Therapy", "Sports Injury Physio"]),
    ("babysitter", "care", "Babysitter / Nanny", 3, "Tier 3 (Police + Child Care)", "day", 650, 1100, ["Infant & Newborn Nanny", "After-School Babysitter", "Full-Day Toddler Care", "Evening Event Babysitter"]),
    ("home_lab", "care", "Home Lab Tests", 3, "Tier 3 (Police + Lab Cert)", "visit", 200, 450, ["Fasting Blood Collection", "Full Body Health Panel", "Thyroid & HbA1c Pickup", "Senior Home Diagnostics"]),
    ("home_cook", "household", "Home Cook", 1, "Tier 1 (ID + Address)", "month", 3000, 5000, ["Maharashtrian & North Veg", "Healthy High-Protein Meals", "Morning & Dinner Tiffin", "Family Home-Style Cook"]),
    ("packers_movers", "household", "Packers & Movers", 2, "Tier 2 (ID + Fleet)", "trip", 2500, 5500, ["1BHK Local City Shift", "2BHK Foam-Wrapped Move", "Single Furniture Tempo", "Office & Hostel Shifting"]),
    ("sofa_cleaning", "household", "Sofa & Tank Cleaning", 1, "Tier 1 (ID + Address)", "job", 550, 1100, ["5-Seater Sofa Shampoo", "Overhead Water Tank Clean", "Carpet & Mattress Steam", "Dining Chair & Curtain Steam"]),
    ("pet_care", "pet", "Pet Care", 2, "Tier 2 (ID + Pet Cert)", "walk", 250, 600, ["Morning/Evening Dog Walk", "Doorstep Pet Bath & Trim", "Home-Visit Vet Vaccines", "Cage-Free Pet Sitting"]),
    ("salon_home", "grooming", "Salon at Home", 2, "Tier 2 (ID + Portfolio)", "session", 550, 1200, ["Haircut & Blowdry at Home", "Facial & Cleanup Kit", "Men's Grooming & Beard", "Bridal & Festive Makeup"]),
    ("driver", "grooming", "On-Demand Driver", 2, "Tier 2 (ID + Commercial DL)", "trip", 300, 700, ["Hourly City Errand Driver", "Pune–Mumbai Airport Drop", "Automatic/SUV Chauffeur", "Night-Safe Return Driver"]),
    ("car_wash", "grooming", "Car & Bike Wash", 2, "Tier 2 (ID + Equipment)", "wash", 300, 650, ["Foam Car Wash & Vacuum", "Interior Dry-Clean Detail", "Ceramic Wax & Polish", "Doorstep Superbike Wash"]),
    ("tech_locksmith", "repair", "Laptop, CCTV & Locksmith", 2, "Tier 2 (ID + Trade)", "job", 400, 950, ["Laptop Screen & SSD Fix", "Smart Lock & Key Maker", "CCTV 4-Cam Installation", "Inverter & Solar Servicing"]),
    ("vehicle_mechanic", "repair", "Bike & Car Mechanic", 2, "Tier 2 (ID + Garage Cert)", "job", 250, 700, ["Doorstep Puncture & Tyre", "Bike Servicing & Oil Change", "Battery Jumpstart & Swap", "Car Brake & AC Inspection", "24/7 Breakdown Rescue"]),
]

PUNE_AREAS = ["Kothrud", "Baner", "Wakad", "Hinjewadi", "Viman Nagar", "Aundh", "Pimpri-Chinchwad", "Hadapsar"]
MUMBAI_AREAS = ["Andheri West", "Bandra", "Powai", "Dadar", "Thane West", "Borivali", "Malad", "Chembur"]

PUNE_PREFIXES = ["Deccan", "Sahyadri", "Peshwa", "Kothrud", "Baner", "Wakad", "Pune", "Shree Sai", "Viman", "Aundh"]
MUMBAI_PREFIXES = ["Mumbai", "Bandra", "Powai", "Andheri", "Konkan", "Metro", "Harbour", "Thane", "Dadar", "SeaView"]
PERSON_NAMES = ["Rajesh Kulkarni", "Meera Deshmukh", "Vikram Pawar", "Sunita Kale", "Amit Joshi", "Sneha Patil", "Rohan Mehta", "Ananya Gokhale", "Prakash Shinde", "Kavita Rao"]


def _build_provider_rows(s_idx: int, template: tuple) -> list:
    stype, cat, label, tier, tlabel, unit, bmin, bmax, specs = template
    price_multipliers = [0.85, 1.0, 1.18, 1.38, 0.95]
    ratings = [4.6, 4.8, 4.9, 4.7, 4.8]
    completions = [94, 97, 99, 95, 96]
    jobs_list = [138, 265, 410, 192, 318]
    rows = []

    for city_idx, city in enumerate(["Pune", "Mumbai"]):
        areas = PUNE_AREAS if city == "Pune" else MUMBAI_AREAS
        prefixes = PUNE_PREFIXES if city == "Pune" else MUMBAI_PREFIXES
        city_bump = 1.0 if city == "Pune" else 1.12

        for i, spec in enumerate(specs):
            mult = price_multipliers[i % len(price_multipliers)] * city_bump
            pmin = int(round((bmin * mult) / 10.0) * 10)
            pmax = int(round((bmax * mult) / 10.0) * 10)
            area = areas[(s_idx + i) % len(areas)]
            dist = round(1.1 + ((s_idx + i * 2) % 28) * 0.15, 1)
            exp = 3 + ((s_idx + i) % 8)
            rating = ratings[(s_idx + i) % len(ratings)]
            comp = completions[(s_idx + i) % len(completions)]
            jobs = jobs_list[(s_idx + i) % len(jobs_list)] + (s_idx * 7)

            if stype in {"home_nurse", "home_tutor", "physiotherapist"}:
                pname = f"{PERSON_NAMES[(s_idx + i + city_idx * 3) % len(PERSON_NAMES)]} ({area})"
            else:
                pname = f"{prefixes[(s_idx + i) % len(prefixes)]} {label} {['Pro', 'Care', 'Express', 'Works', 'Hub'][i % 5]}"

            v_status = "pending" if (i == len(specs) - 1 and s_idx % 5 == 0) else "approved"
            role = f"{label} · {spec}"
            summary = f"Verified {label.lower()} in {area}, {city} specializing in {spec.lower()} ({jobs} jobs done)."
            rows.append((
                pname, stype, cat, role, city, area, rating, comp, jobs, dist, exp,
                tier, tlabel, pmin, pmax, unit, v_status, 1, summary, _default_docs_for_tier(tier, role)
            ))
    return rows


def _ensure_column(cur: sqlite3.Cursor, table: str, column: str, ddl: str) -> None:
    cols = {r[1] for r in cur.execute(f"PRAGMA table_info({table})").fetchall()}
    if column not in cols:
        cur.execute(f"ALTER TABLE {table} ADD COLUMN {column} {ddl}")


def init_db() -> None:
    conn = get_conn()
    cur = conn.cursor()

    # Mobile number (10-digit phone) is the unique primary login ID for customers
    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            full_name TEXT NOT NULL,
            phone TEXT NOT NULL UNIQUE,
            password_hash TEXT NOT NULL,
            city TEXT NOT NULL DEFAULT 'Pune',
            area TEXT NOT NULL DEFAULT '',
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
        """
    )

    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS providers (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            service_type TEXT NOT NULL,
            category TEXT NOT NULL,
            role TEXT NOT NULL,
            city TEXT NOT NULL,
            area TEXT NOT NULL DEFAULT '',
            rating REAL NOT NULL DEFAULT 4.8,
            completion_rate INTEGER NOT NULL DEFAULT 95,
            jobs_completed INTEGER NOT NULL DEFAULT 120,
            distance_km REAL NOT NULL DEFAULT 2.0,
            experience_years INTEGER NOT NULL DEFAULT 5,
            tier INTEGER NOT NULL DEFAULT 2,
            tier_label TEXT NOT NULL,
            price_min INTEGER NOT NULL,
            price_max INTEGER NOT NULL,
            price_unit TEXT NOT NULL DEFAULT 'job',
            verified_status TEXT NOT NULL DEFAULT 'approved',
            online INTEGER NOT NULL DEFAULT 1,
            ai_summary TEXT NOT NULL,
            documents_json TEXT NOT NULL DEFAULT '[]'
        )
        """
    )

    # Mobile number (10-digit phone) is the unique primary login ID for providers
    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS provider_accounts (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            provider_id INTEGER NOT NULL UNIQUE,
            full_name TEXT NOT NULL DEFAULT '',
            phone TEXT NOT NULL UNIQUE,
            password_hash TEXT NOT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (provider_id) REFERENCES providers(id)
        )
        """
    )

    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS bookings (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER,
            customer_name TEXT NOT NULL,
            customer_phone TEXT NOT NULL,
            provider_id INTEGER NOT NULL,
            provider_name TEXT NOT NULL,
            service_note TEXT NOT NULL,
            booking_model TEXT NOT NULL,
            scheduled_date TEXT NOT NULL DEFAULT '',
            scheduled_slot TEXT NOT NULL DEFAULT '',
            estimated_price TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'pending',
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES users(id),
            FOREIGN KEY (provider_id) REFERENCES providers(id)
        )
        """
    )

    # Safe live-DB migrations for existing EC2 kriplo.db
    _ensure_column(cur, "bookings", "user_id", "INTEGER")
    _ensure_column(cur, "bookings", "scheduled_date", "TEXT NOT NULL DEFAULT ''")
    _ensure_column(cur, "bookings", "scheduled_slot", "TEXT NOT NULL DEFAULT ''")
    _ensure_column(cur, "provider_accounts", "full_name", "TEXT NOT NULL DEFAULT ''")

    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS reviews (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            provider_id INTEGER NOT NULL,
            provider_name TEXT NOT NULL,
            customer_name TEXT NOT NULL,
            rating INTEGER NOT NULL,
            comment TEXT NOT NULL,
            punctuality_sentiment TEXT NOT NULL,
            quality_sentiment TEXT NOT NULL,
            spam_score REAL NOT NULL DEFAULT 0.05,
            status TEXT NOT NULL DEFAULT 'published',
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
        """
    )

    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS ai_logs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            query TEXT NOT NULL,
            branch TEXT NOT NULL,
            severity TEXT NOT NULL,
            source TEXT NOT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
        """
    )

    for s_idx, template in enumerate(SERVICE_CATALOG_TEMPLATES):
        stype = template[0]
        if cur.execute("SELECT COUNT(*) FROM providers WHERE service_type=?", (stype,)).fetchone()[0] == 0:
            rows = _build_provider_rows(s_idx, template)
            cur.executemany(
                """
                INSERT INTO providers (
                    name, service_type, category, role, city, area, rating, completion_rate,
                    jobs_completed, distance_km, experience_years, tier, tier_label,
                    price_min, price_max, price_unit, verified_status, online, ai_summary, documents_json
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                rows,
            )

    # Seed a default demo provider account (phone: 9822001122 / password: kriplo123 -> provider_id 1)
    if cur.execute("SELECT COUNT(*) FROM provider_accounts").fetchone()[0] == 0:
        first_prov = cur.execute("SELECT id, name FROM providers ORDER BY id ASC LIMIT 1").fetchone()
        if first_prov:
            cur.execute(
                "INSERT INTO provider_accounts (provider_id, full_name, phone, password_hash) VALUES (?, ?, ?, ?)",
                (first_prov["id"], first_prov["name"], "9822001122", _hash_seed_password("kriplo123")),
            )

    if cur.execute("SELECT COUNT(*) FROM bookings").fetchone()[0] == 0:
        cur.executemany(
            """
            INSERT INTO bookings (customer_name, customer_phone, provider_id, provider_name, service_note, booking_model, estimated_price, status)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            [
                ("Sneha Patil", "9822011223", 1, "Deccan Plumber Pro", "Bathroom sink pipe leaking (Pune)", "On-Demand", "₹300 – ₹640 / job", "pending"),
                ("Rohan Joshi", "9823455667", 6, "Mumbai Plumber Pro", "Kitchen tap replacement (Mumbai)", "On-Demand", "₹330 – ₹710 / job", "accepted"),
            ],
        )

    if cur.execute("SELECT COUNT(*) FROM reviews").fetchone()[0] == 0:
        cur.executemany(
            """
            INSERT INTO reviews (
                provider_id, provider_name, customer_name, rating, comment,
                punctuality_sentiment, quality_sentiment, spam_score, status
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            [
                (1, "Deccan Plumber Pro", "Amit S.", 5, "Arrived on time in Kothrud and fixed the bathroom tap cleanly.", "Positive", "Positive", 0.04, "published"),
                (6, "Mumbai Plumber Pro", "Neha K.", 4, "Arrived 15 mins late in Bandra but fixed the pipe perfectly.", "Negative", "Positive", 0.07, "published"),
                (1, "Deccan Plumber Pro", "PromoBot99", 5, "BEST BEST BEST 100% CALL NOW FREE DISCOUNT!!!", "Positive", "Positive", 0.94, "flagged"),
            ],
        )

    conn.commit()
    conn.close()
