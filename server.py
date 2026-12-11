"""Small, dependency-free local authentication server for the Saniya Job Portal."""

from __future__ import annotations

import hashlib
import hmac
import json
import base64
import re
import sys
import os
import secrets
import sqlite3
import time
from http import HTTPStatus
from http.cookies import SimpleCookie
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlsplit


ROOT = Path(__file__).resolve().parent
DB_PATH = Path(os.environ.get("JOBPORTAL_DB_PATH", ROOT / "jobportal.sqlite3"))
UPLOAD_DIR = Path(os.environ.get("JOBPORTAL_UPLOAD_DIR", ROOT / "private_uploads")).resolve()
HOST = os.environ.get("JOBPORTAL_HOST", "127.0.0.1")
PORT = int(os.environ.get("PORT", "8000"))
COOKIE_SECURE = os.environ.get("JOBPORTAL_COOKIE_SECURE") == "1"
SESSION_SECONDS = 60 * 60 * 24 * 7
PBKDF2_ROUNDS = 310_000
MAX_BODY = 16_384
_dummy_salt = bytes.fromhex("2a5f839e7d281bfa3203a7f033136ba1")
_dummy_hash = hashlib.pbkdf2_hmac("sha256", b"not-a-user-password", _dummy_salt, PBKDF2_ROUNDS)
_login_attempts: dict[str, list[float]] = {}
_JOB_INPUTS = (
    ("python-developer", "Python Developer", "XYZ Solutions", "Pune", "Technology", "Python, Django, SQL", 600000, 1200000, "Full-time", "Fresher"),
    ("java-developer", "Java Developer", "Infosys", "Bengaluru", "Technology", "Java, Spring Boot, REST APIs", 700000, 1400000, "Full-time", "1-3 years"),
    ("full-stack-developer", "Full Stack Developer", "Nexa Labs", "Hyderabad", "Technology", "React, Node.js, PostgreSQL", 900000, 1800000, "Full-time", "1-3 years"),
    ("frontend-developer", "Frontend Developer", "PixelCraft", "Mumbai", "Technology", "HTML, CSS, JavaScript, accessibility", 600000, 1300000, "Full-time", "Fresher"),
    ("backend-developer", "Backend Developer", "CloudHarbor", "Pune", "Technology", "Python, APIs, PostgreSQL", 800000, 1600000, "Full-time", "1-3 years"),
    ("react-developer", "React Developer", "BrightByte", "Remote", "Technology", "React, TypeScript, CSS", 800000, 1700000, "Remote", "1-3 years"),
    ("web-developer", "Web Developer", "ABC Technologies", "Mumbai", "Technology", "HTML, CSS, JavaScript", 500000, 1000000, "Full-time", "Fresher"),
    ("software-engineer", "Software Engineer", "Tech Solutions", "Navi Mumbai", "Technology", "Data structures, testing, Git", 800000, 1600000, "Full-time", "1-3 years"),
    ("data-analyst", "Data Analyst", "Northstar Analytics", "Chennai", "Technology", "SQL, Excel, Power BI", 550000, 1100000, "Full-time", "Fresher"),
    ("data-scientist", "Data Scientist", "QuantaWorks", "Bengaluru", "Technology", "Python, statistics, machine learning", 1200000, 2400000, "Full-time", "3-5 years"),
    ("ai-ml-engineer", "AI/ML Engineer", "Aster AI", "Hyderabad", "Technology", "Python, PyTorch, model evaluation", 1400000, 2800000, "Full-time", "1-3 years"),
    ("cybersecurity-analyst", "Cybersecurity Analyst", "SecureGrid", "Delhi", "Technology", "Security monitoring, SIEM, networking", 800000, 1600000, "Full-time", "1-3 years"),
    ("cloud-engineer", "Cloud Engineer", "Nimbus Systems", "Remote", "Technology", "AWS, Docker, CI/CD", 1100000, 2200000, "Remote", "3-5 years"),
    ("computer-engineer", "Computer Engineer", "Vertex Devices", "Noida", "Engineering", "Computer hardware, Linux, troubleshooting", 500000, 1000000, "Full-time", "Fresher"),
    ("mechanical-engineer", "Mechanical Engineer", "ForgeWorks", "Pune", "Engineering", "CAD, manufacturing, quality", 500000, 950000, "Full-time", "1-3 years"),
    ("civil-engineer", "Civil Engineer", "UrbanSpan Infra", "Ahmedabad", "Engineering", "AutoCAD, site planning, estimation", 450000, 900000, "Full-time", "Fresher"),
    ("electrical-engineer", "Electrical Engineer", "VoltEdge Energy", "Chennai", "Engineering", "Power systems, circuit design, safety", 550000, 1100000, "Full-time", "1-3 years"),
    ("ui-ux-designer", "UI/UX Designer", "Mosaic Product Studio", "Mumbai", "Design", "Figma, prototyping, user research", 700000, 1400000, "Full-time", "1-3 years"),
    ("graphic-designer", "Graphic Designer", "Paperplane Creative", "Jaipur", "Design", "Illustrator, Photoshop, branding", 400000, 800000, "Full-time", "Fresher"),
    ("web-designer", "Web Designer", "Studio Loom", "Remote", "Design", "Figma, responsive design, CSS", 500000, 1000000, "Remote", "1-3 years"),
    ("digital-marketing-executive", "Digital Marketing Executive", "MarketSpring", "Mumbai", "Business", "SEO, analytics, campaign planning", 450000, 900000, "Full-time", "Fresher"),
    ("hr-executive", "HR Executive", "PeopleFirst Services", "Gurugram", "Business", "Recruitment, HR operations, communication", 400000, 800000, "Full-time", "Fresher"),
    ("business-analyst", "Business Analyst", "Cedar Consulting", "Bengaluru", "Business", "Requirements, SQL, process mapping", 800000, 1500000, "Full-time", "1-3 years"),
    ("sales-executive", "Sales Executive", "Pioneer Commerce", "Kolkata", "Business", "Client relationships, negotiation, CRM", 350000, 750000, "Full-time", "Fresher"),
    ("project-manager", "Project Manager", "BluePeak Digital", "Hyderabad", "Business", "Agile, planning, stakeholder management", 1200000, 2200000, "Full-time", "3-5 years"),
    ("content-writer", "Content Writer", "Wordsmith Media", "Remote", "Other", "Research, editing, SEO writing", 350000, 700000, "Remote", "Fresher"),
    ("customer-support-executive", "Customer Support Executive", "CareLoop", "Pune", "Other", "Customer service, written communication", 300000, 550000, "Full-time", "Fresher"),
    ("accountant", "Accountant", "Ledger & Co.", "Delhi", "Other", "Accounting, GST, Excel", 450000, 850000, "Full-time", "1-3 years"),
    ("product-design-intern", "Product Design Intern", "Mosaic Product Studio", "Mumbai", "Design", "Figma, visual design, curiosity", 180000, 300000, "Internship", "Internship"),
    ("remote-customer-success", "Remote Customer Success Associate", "BrightByte", "Remote", "Other", "Customer success, onboarding, communication", 500000, 900000, "Remote", "Fresher"),
)

def _build_seed_job(row: tuple, index: int) -> dict:
    job_id, title, company, location, category, skills, salary_min, salary_max, job_type, experience = row
    scope = {
        "Technology": "Build, test, and maintain reliable software and data products. Work with teammates to review changes, solve technical problems, and document delivery.",
        "Engineering": "Support the design, analysis, and safe delivery of engineering work. Coordinate with project teams, document decisions, and follow quality practices.",
        "Design": "Turn product and brand needs into clear, accessible experiences. Share work early, incorporate research and feedback, and maintain consistent design systems.",
        "Business": "Help teams plan and deliver measurable business outcomes. Coordinate with partners, maintain clear records, and communicate progress and risks.",
        "Other": "Provide dependable support for customers and internal teams. Prioritize clear communication, accurate documentation, and thoughtful follow-through.",
    }[category]
    return {
        "id": job_id, "title": title, "company": company, "company_logo": company[:1].upper(), "location": location,
        "category": category, "skills": skills, "description": f"Sample listing: {company} is seeking a {title} to join its {category.lower()} team. {scope}",
        "responsibilities": scope, "qualifications": f"Relevant experience or training in {category.lower()}; familiarity with {skills}; clear communication and collaborative work habits.",
        "salary_min": salary_min, "salary_max": salary_max, "salary": f"₹{salary_min // 100000}–{salary_max // 100000} LPA",
        "employment_type": job_type, "experience_level": experience, "experience_years": 0 if experience in ("Fresher", "Internship") else (1 if experience == "1-3 years" else 3),
        "remote": int(location == "Remote" or job_type == "Remote"), "is_demo": 1, "approval_status": "approved", "active": 1,
        "posted_at": int(time.time()) - index * 86400,
    }

SEED_JOBS = tuple(_build_seed_job(row, index) for index, row in enumerate(_JOB_INPUTS))
MAX_RESUME_BYTES = 5 * 1024 * 1024


class ClosingConnection(sqlite3.Connection):
    """Commit or roll back a database unit of work, then always release it."""

    def __exit__(self, exc_type, exc_value, traceback):
        try:
            return super().__exit__(exc_type, exc_value, traceback)
        finally:
            self.close()


def connect_db() -> sqlite3.Connection:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(DB_PATH, timeout=10, factory=ClosingConnection)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    return connection


def initialize_db() -> None:
    with connect_db() as db:
        db.executescript("""
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY,
                name TEXT NOT NULL,
                email TEXT NOT NULL UNIQUE,
                password_hash BLOB NOT NULL,
                password_salt BLOB NOT NULL,
                created_at INTEGER NOT NULL,
                role TEXT NOT NULL DEFAULT 'seeker',
                bio TEXT NOT NULL DEFAULT '',
                skills TEXT NOT NULL DEFAULT '',
                phone TEXT NOT NULL DEFAULT '',
                resume_name TEXT NOT NULL DEFAULT '',
                resume_path TEXT NOT NULL DEFAULT '',
                experience TEXT NOT NULL DEFAULT '',
                company_name TEXT NOT NULL DEFAULT '',
                company_website TEXT NOT NULL DEFAULT '',
                company_description TEXT NOT NULL DEFAULT ''
            );
            CREATE TABLE IF NOT EXISTS sessions (
                token_hash BLOB PRIMARY KEY,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                expires_at INTEGER NOT NULL
            );
            CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires_at);
            CREATE TABLE IF NOT EXISTS applications (
                id INTEGER PRIMARY KEY,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                job_id TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'Submitted',
                created_at INTEGER NOT NULL,
                UNIQUE(user_id, job_id)
            );
            CREATE TABLE IF NOT EXISTS saved_jobs (
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                job_id TEXT NOT NULL,
                saved_at INTEGER NOT NULL,
                PRIMARY KEY(user_id, job_id)
            );
            CREATE TABLE IF NOT EXISTS jobs (
                id TEXT PRIMARY KEY,
                title TEXT NOT NULL,
                company TEXT NOT NULL,
                location TEXT NOT NULL,
                category TEXT NOT NULL,
                skills TEXT NOT NULL DEFAULT '',
                description TEXT NOT NULL DEFAULT '',
                salary TEXT NOT NULL DEFAULT '',
                salary_min INTEGER NOT NULL DEFAULT 0,
                salary_max INTEGER NOT NULL DEFAULT 0,
                employment_type TEXT NOT NULL DEFAULT 'Full-time',
                experience_level TEXT NOT NULL DEFAULT 'Fresher',
                experience_years INTEGER NOT NULL DEFAULT 0,
                remote INTEGER NOT NULL DEFAULT 0,
                responsibilities TEXT NOT NULL DEFAULT '',
                qualifications TEXT NOT NULL DEFAULT '',
                company_logo TEXT NOT NULL DEFAULT '',
                is_demo INTEGER NOT NULL DEFAULT 0,
                approval_status TEXT NOT NULL DEFAULT 'approved',
                posted_at INTEGER NOT NULL DEFAULT 0,
                created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
                active INTEGER NOT NULL DEFAULT 1,
                created_at INTEGER NOT NULL
            );
            CREATE TABLE IF NOT EXISTS notifications (
                id INTEGER PRIMARY KEY,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                message TEXT NOT NULL,
                created_at INTEGER NOT NULL,
                read_at INTEGER
            );
            CREATE TABLE IF NOT EXISTS job_reports (
                id INTEGER PRIMARY KEY,
                job_id TEXT NOT NULL,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                reason TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'Open',
                created_at INTEGER NOT NULL
            );
        """)
        user_columns = {row[1] for row in db.execute("PRAGMA table_info(users)")}
        for column, definition in (
            ("role", "TEXT NOT NULL DEFAULT 'seeker'"),
            ("bio", "TEXT NOT NULL DEFAULT ''"),
            ("skills", "TEXT NOT NULL DEFAULT ''"),
            ("phone", "TEXT NOT NULL DEFAULT ''"),
            ("resume_name", "TEXT NOT NULL DEFAULT ''"),
            ("resume_path", "TEXT NOT NULL DEFAULT ''"),
            ("experience", "TEXT NOT NULL DEFAULT ''"),
            ("company_name", "TEXT NOT NULL DEFAULT ''"),
            ("company_website", "TEXT NOT NULL DEFAULT ''"),
            ("company_description", "TEXT NOT NULL DEFAULT ''"),
        ):
            if column not in user_columns:
                db.execute(f"ALTER TABLE users ADD COLUMN {column} {definition}")
        job_columns = {row[1] for row in db.execute("PRAGMA table_info(jobs)")}
        if "employment_type" not in job_columns:
            db.execute("ALTER TABLE jobs ADD COLUMN employment_type TEXT NOT NULL DEFAULT 'Full-time'")
        desired_columns = {
            "salary_min": "INTEGER NOT NULL DEFAULT 0", "salary_max": "INTEGER NOT NULL DEFAULT 0",
            "experience_level": "TEXT NOT NULL DEFAULT 'Fresher'", "experience_years": "INTEGER NOT NULL DEFAULT 0",
            "remote": "INTEGER NOT NULL DEFAULT 0", "responsibilities": "TEXT NOT NULL DEFAULT ''",
            "qualifications": "TEXT NOT NULL DEFAULT ''", "company_logo": "TEXT NOT NULL DEFAULT ''",
            "is_demo": "INTEGER NOT NULL DEFAULT 0", "approval_status": "TEXT NOT NULL DEFAULT 'approved'",
            "posted_at": "INTEGER NOT NULL DEFAULT 0", "employment_type": "TEXT NOT NULL DEFAULT 'Full-time'",
        }
        for column, definition in desired_columns.items():
            if column not in job_columns:
                db.execute(f"ALTER TABLE jobs ADD COLUMN {column} {definition}")
        for job in SEED_JOBS:
            db.execute("""INSERT OR IGNORE INTO jobs(id,title,company,company_logo,location,category,skills,description,responsibilities,qualifications,salary,salary_min,salary_max,employment_type,experience_level,experience_years,remote,is_demo,approval_status,posted_at,created_at)
                VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""", (job["id"], job["title"], job["company"], job["company_logo"], job["location"], job["category"], job["skills"], job["description"], job["responsibilities"], job["qualifications"], job["salary"], job["salary_min"], job["salary_max"], job["employment_type"], job["experience_level"], job["experience_years"], job["remote"], job["is_demo"], job["approval_status"], job["posted_at"], job["posted_at"]))
            db.execute("""UPDATE jobs SET company_logo=?,category=?,skills=?,description=?,responsibilities=?,qualifications=?,salary=?,salary_min=?,salary_max=?,employment_type=?,experience_level=?,experience_years=?,remote=?,is_demo=1,approval_status='approved',posted_at=?
                WHERE id=? AND created_by IS NULL""", (job["company_logo"], job["category"], job["skills"], job["description"], job["responsibilities"], job["qualifications"], job["salary"], job["salary_min"], job["salary_max"], job["employment_type"], job["experience_level"], job["experience_years"], job["remote"], job["posted_at"], job["id"]))


def hash_password(password: str, salt: bytes | None = None) -> tuple[bytes, bytes]:
    salt = salt or secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, PBKDF2_ROUNDS)
    return digest, salt


class PortalHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def end_headers(self) -> None:
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Referrer-Policy", "strict-origin-when-cross-origin")
        self.send_header("Content-Security-Policy", "default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; script-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; upgrade-insecure-requests")
        self.send_header("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
        self.send_header("X-Permitted-Cross-Domain-Policies", "none")
        if self.headers.get("X-Forwarded-Proto", "").lower() == "https":
            self.send_header("Strict-Transport-Security", "max-age=63072000; includeSubDomains; preload")
        super().end_headers()

    def log_message(self, format: str, *args) -> None:
        # Do not log request bodies or credentials.
        super().log_message(format, *args)

    def _json(self, status: int, payload: dict, extra_headers: list[tuple[str, str]] | None = None) -> None:
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        for key, value in extra_headers or []:
            self.send_header(key, value)
        self.end_headers()
        self.wfile.write(body)

    def _body(self, max_bytes: int = MAX_BODY) -> dict:
        if self.headers.get_content_type() != "application/json":
            raise ValueError("Send form data as JSON.")
        length = int(self.headers.get("Content-Length", "0"))
        if length <= 0 or length > max_bytes:
            raise ValueError("Invalid request size.")
        data = json.loads(self.rfile.read(length))
        if not isinstance(data, dict):
            raise ValueError("Invalid request data.")
        return data

    def _cookie_token(self) -> str | None:
        cookies = SimpleCookie()
        try:
            cookies.load(self.headers.get("Cookie", ""))
        except Exception:
            return None
        morsel = cookies.get("saniya_session")
        return morsel.value if morsel else None

    def _current_user(self) -> sqlite3.Row | None:
        token = self._cookie_token()
        if not token:
            return None
        token_hash = hashlib.sha256(token.encode("ascii", errors="ignore")).digest()
        now = int(time.time())
        with connect_db() as db:
            return db.execute("""
                SELECT users.id, users.name, users.email, users.role, users.bio, users.skills, users.phone, users.resume_name, users.resume_path, users.company_name, users.company_website, users.company_description
                FROM sessions JOIN users ON users.id = sessions.user_id
                WHERE sessions.token_hash = ? AND sessions.expires_at > ?
            """, (token_hash, now)).fetchone()

    def _api_user(self, roles: tuple[str, ...] | None = None) -> sqlite3.Row | None:
        user = self._current_user()
        if not user:
            self._json(HTTPStatus.UNAUTHORIZED, {"error": "Please log in to continue."})
            return None
        if roles and user["role"] not in roles:
            self._json(HTTPStatus.FORBIDDEN, {"error": "Your account does not have permission for this action."})
            return None
        return user

    def _job(self, job_id: str) -> dict | None:
        with connect_db() as db:
            row = db.execute("SELECT * FROM jobs WHERE id = ? AND active = 1", (job_id,)).fetchone()
        return dict(row) if row else None

    def _job_listing(self, row: sqlite3.Row) -> dict:
        return dict(row)

    def _dashboard_for(self, user: sqlite3.Row) -> str:
        return {"employer": "/employer.html", "admin": "/admin.html"}.get(user["role"], "/dashboard.html")

    def _send_resume(self, stored_path: str, display_name: str) -> None:
        if not stored_path:
            self._json(HTTPStatus.NOT_FOUND, {"error": "No resume has been uploaded."})
            return
        candidate = Path(stored_path)
        path = candidate.resolve() if candidate.is_absolute() else (ROOT / candidate).resolve()
        allowed_roots = (UPLOAD_DIR, (ROOT / "private_uploads").resolve())
        if not any(root in path.parents for root in allowed_roots) or not path.is_file():
            self._json(HTTPStatus.NOT_FOUND, {"error": "Resume file not found."})
            return
        payload = path.read_bytes()
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", "application/pdf")
        self.send_header("Content-Length", str(len(payload)))
        self.send_header("Content-Disposition", f'attachment; filename="{re.sub(r"[^A-Za-z0-9._-]", "_", display_name or "resume.pdf")}"')
        self.send_header("Cache-Control", "private, no-store")
        self.end_headers()
        self.wfile.write(payload)

    def _same_origin(self) -> bool:
        origin = self.headers.get("Origin")
        if not origin:
            return True
        parsed_origin = urlsplit(origin)
        expected_scheme = self.headers.get("X-Forwarded-Proto", "http")
        return parsed_origin.netloc == self.headers.get("Host") and parsed_origin.scheme == expected_scheme

    def _set_session(self, user_id: int) -> str:
        token = secrets.token_urlsafe(32)
        token_hash = hashlib.sha256(token.encode("ascii")).digest()
        expires = int(time.time()) + SESSION_SECONDS
        with connect_db() as db:
            db.execute("DELETE FROM sessions WHERE expires_at <= ?", (int(time.time()),))
            db.execute("INSERT INTO sessions(token_hash, user_id, expires_at) VALUES (?, ?, ?)", (token_hash, user_id, expires))
        attributes = f"saniya_session={token}; Path=/; HttpOnly; SameSite=Lax; Max-Age={SESSION_SECONDS}"
        if COOKIE_SECURE or self.headers.get("X-Forwarded-Proto", "").lower() == "https":
            attributes += "; Secure"
        return attributes

    def _clear_session(self) -> str:
        token = self._cookie_token()
        if token:
            token_hash = hashlib.sha256(token.encode("ascii", errors="ignore")).digest()
            with connect_db() as db:
                db.execute("DELETE FROM sessions WHERE token_hash = ?", (token_hash,))
        attributes = "saniya_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0"
        if COOKIE_SECURE or self.headers.get("X-Forwarded-Proto", "").lower() == "https":
            attributes += "; Secure"
        return attributes

    def do_GET(self) -> None:
        path = urlsplit(self.path).path
        if path == "/api/auth/session":
            user = self._current_user()
            if user:
                self._json(HTTPStatus.OK, {"authenticated": True, "user": {"name": user["name"], "email": user["email"], "role": user["role"]}, "dashboard": self._dashboard_for(user)})
            else:
                self._json(HTTPStatus.OK, {"authenticated": False})
            return
        if path == "/api/jobs":
            params = parse_qs(urlsplit(self.path).query)
            q = params.get("q", [""])[0].strip().lower()
            location = params.get("location", [""])[0].strip().lower()
            category = params.get("category", [""])[0].strip().lower()
            skills = params.get("skills", [""])[0].strip().lower()
            employment_type = params.get("type", [""])[0].strip().lower()
            experience = params.get("experience", [""])[0].strip().lower()
            minimum_salary = params.get("minSalary", [""])[0].strip()
            maximum_salary = params.get("maxSalary", [""])[0].strip()
            remote = params.get("remote", [""])[0].strip().lower()
            clauses = ["active = 1", "approval_status = 'approved'"]
            values: list[str] = []
            for value in (q,):
                if value:
                    clauses.append("(lower(title) LIKE ? OR lower(company) LIKE ? OR lower(skills) LIKE ? OR lower(description) LIKE ?)")
                    values.extend([f"%{value}%"] * 4)
            if location:
                clauses.append("lower(location) LIKE ?"); values.append(f"%{location}%")
            if category:
                clauses.append("lower(category) = ?"); values.append(category)
            if skills:
                clauses.append("lower(skills) LIKE ?"); values.append(f"%{skills}%")
            if employment_type:
                clauses.append("lower(employment_type) = ?"); values.append(employment_type)
            if experience:
                clauses.append("lower(experience_level) = ?"); values.append(experience)
            if minimum_salary.isdigit():
                clauses.append("salary_max >= ?"); values.append(int(minimum_salary) * 100000)
            if maximum_salary.isdigit():
                clauses.append("salary_min <= ?"); values.append(int(maximum_salary) * 100000)
            if remote in ("1", "true", "yes"):
                clauses.append("remote = 1")
            with connect_db() as db:
                jobs = db.execute(f"SELECT * FROM jobs WHERE {' AND '.join(clauses)} ORDER BY posted_at DESC, created_at DESC", values).fetchall()
            self._json(HTTPStatus.OK, {"jobs": [self._job_listing(job) for job in jobs]})
            return
        if path == "/api/stats":
            with connect_db() as db:
                jobs = db.execute("SELECT count(*) FROM jobs WHERE active = 1 AND approval_status='approved'").fetchone()[0]
                companies = db.execute("SELECT count(DISTINCT lower(company)) FROM jobs WHERE active = 1 AND approval_status='approved'").fetchone()[0]
                employers = db.execute("SELECT count(*) FROM users WHERE role = 'employer'").fetchone()[0]
                applications = db.execute("SELECT count(*) FROM applications").fetchone()[0]
                placements = db.execute("SELECT count(*) FROM applications WHERE status = 'Hired'").fetchone()[0]
            self._json(HTTPStatus.OK, {"jobs": jobs, "companies": companies, "employers": employers, "applications": applications, "placements": placements})
            return
        if path == "/api/companies":
            with connect_db() as db:
                rows = db.execute("SELECT company, count(*) AS openings FROM jobs WHERE active = 1 AND approval_status='approved' GROUP BY company ORDER BY openings DESC, company").fetchall()
            self._json(HTTPStatus.OK, {"companies": [dict(row) for row in rows]})
            return
        if path == "/api/categories":
            with connect_db() as db:
                rows = db.execute("SELECT category, count(*) AS openings FROM jobs WHERE active = 1 AND approval_status='approved' GROUP BY category ORDER BY openings DESC, category").fetchall()
            self._json(HTTPStatus.OK, {"categories": [dict(row) for row in rows]})
            return
        if path == "/api/profile":
            user = self._api_user()
            if user:
                self._json(HTTPStatus.OK, {"name": user["name"], "email": user["email"], "role": user["role"], "bio": user["bio"], "skills": user["skills"], "phone": user["phone"], "resumeName": user["resume_name"]})
            return
        if path == "/api/employer/profile":
            user = self._api_user(("employer", "admin"))
            if user:
                self._json(HTTPStatus.OK, {"name": user["name"], "email": user["email"], "companyName": user["company_name"], "companyWebsite": user["company_website"], "companyDescription": user["company_description"]})
            return
        if path == "/api/applications":
            user = self._api_user(("seeker",))
            if user:
                with connect_db() as db:
                    rows = db.execute("SELECT id, job_id, status, created_at FROM applications WHERE user_id = ? ORDER BY created_at DESC", (user["id"],)).fetchall()
                applications = [{**dict(row), "job": self._job(row["job_id"])} for row in rows]
                self._json(HTTPStatus.OK, {"applications": applications})
            return
        if path == "/api/saved-jobs":
            user = self._api_user(("seeker",))
            if user:
                with connect_db() as db:
                    rows = db.execute("SELECT job_id, saved_at FROM saved_jobs WHERE user_id = ? ORDER BY saved_at DESC", (user["id"],)).fetchall()
                self._json(HTTPStatus.OK, {"savedJobs": [{**dict(row), "job": self._job(row["job_id"])} for row in rows if self._job(row["job_id"])]})
            return
        if path == "/api/notifications":
            user = self._api_user(("seeker",))
            if user:
                with connect_db() as db:
                    rows = db.execute("SELECT id,message,created_at,read_at FROM notifications WHERE user_id=? ORDER BY created_at DESC LIMIT 20", (user["id"],)).fetchall()
                self._json(HTTPStatus.OK, {"notifications": [dict(row) for row in rows]})
            return
        if path == "/api/employer/jobs":
            user = self._api_user(("employer", "admin"))
            if user:
                with connect_db() as db:
                    rows = db.execute("SELECT * FROM jobs WHERE created_by = ? ORDER BY created_at DESC", (user["id"],)).fetchall()
                self._json(HTTPStatus.OK, {"jobs": [dict(row) for row in rows]})
            return
        if path == "/api/employer/applications":
            user = self._api_user(("employer", "admin"))
            if user:
                with connect_db() as db:
                    rows = db.execute("""SELECT a.id,a.job_id,a.status,a.created_at,u.name AS applicant_name,u.email AS applicant_email,u.resume_path,u.resume_name,j.title AS job_title
                        FROM applications a JOIN jobs j ON j.id=a.job_id JOIN users u ON u.id=a.user_id
                        WHERE j.created_by=? ORDER BY a.created_at DESC""", (user["id"],)).fetchall()
                self._json(HTTPStatus.OK, {"applications": [dict(row) for row in rows]})
            return
        if path.startswith("/api/employer/applications/") and path.endswith("/resume"):
            employer = self._api_user(("employer", "admin"))
            if employer:
                try:
                    application_id = int(path.split("/")[4])
                except (ValueError, IndexError):
                    self._json(HTTPStatus.BAD_REQUEST, {"error": "Invalid application."})
                    return
                with connect_db() as db:
                    applicant = db.execute("""SELECT u.resume_path,u.resume_name FROM applications a
                        JOIN jobs j ON j.id=a.job_id JOIN users u ON u.id=a.user_id
                        WHERE a.id=? AND j.created_by=?""", (application_id, employer["id"])).fetchone()
                if not applicant:
                    self._json(HTTPStatus.NOT_FOUND, {"error": "Application or resume not found."})
                else:
                    self._send_resume(applicant["resume_path"], applicant["resume_name"])
            return
        if path == "/api/admin/summary":
            user = self._api_user(("admin",))
            if user:
                with connect_db() as db:
                    users = [dict(row) for row in db.execute("SELECT id,name,email,role,created_at FROM users ORDER BY created_at DESC").fetchall()]
                    jobs = [dict(row) for row in db.execute("SELECT * FROM jobs ORDER BY created_at DESC").fetchall()]
                    applications = db.execute("SELECT count(*) FROM applications").fetchone()[0]
                    reports = [dict(row) for row in db.execute("SELECT r.id,r.job_id,r.reason,r.status,r.created_at,u.name AS reporter,j.title AS job_title FROM job_reports r JOIN users u ON u.id=r.user_id LEFT JOIN jobs j ON j.id=r.job_id ORDER BY r.created_at DESC").fetchall()]
                    employers = db.execute("SELECT count(*) FROM users WHERE role='employer'").fetchone()[0]
                    by_category = [dict(row) for row in db.execute("SELECT category,count(*) AS openings FROM jobs WHERE active=1 AND approval_status='approved' GROUP BY category ORDER BY openings DESC").fetchall()]
                self._json(HTTPStatus.OK, {"users": users, "jobs": jobs, "applications": applications, "reports": reports, "employers": employers, "categories": by_category})
            return
        if path == "/api/resume":
            user = self._api_user(("seeker", "admin"))
            if user:
                self._send_resume(user["resume_path"], user["resume_name"])
            return
        if path in ("/dashboard.html", "/employer.html", "/admin.html"):
            user = self._current_user()
            if not user:
                self.send_response(HTTPStatus.SEE_OTHER)
                self.send_header("Location", "/login.html")
                self.send_header("Cache-Control", "no-store")
                self.end_headers()
                return
            if path != self._dashboard_for(user):
                self.send_response(HTTPStatus.SEE_OTHER)
                self.send_header("Location", self._dashboard_for(user))
                self.send_header("Cache-Control", "no-store")
                self.end_headers()
                return
            self.path = path
            super().do_GET()
            return
        if path in ("/", "/index.html", "/login.html", "/register.html", "/style.css", "/script.js", "/dashboard.js", "/employer.js", "/admin.js"):
            self.path = "/index.html" if path == "/" else path
            super().do_GET()
            return
        self.send_error(HTTPStatus.NOT_FOUND)

    def do_POST(self) -> None:
        path = urlsplit(self.path).path
        if not self._same_origin():
            self._json(HTTPStatus.FORBIDDEN, {"error": "This request was rejected."})
            return
        if path == "/api/auth/logout":
            self._json(HTTPStatus.OK, {"ok": True}, [("Set-Cookie", self._clear_session())])
            return
        if path == "/api/resume":
            user = self._api_user(("seeker",))
            if not user:
                return
            try:
                data = self._body((MAX_RESUME_BYTES * 4 // 3) + 2048)
            except (ValueError, json.JSONDecodeError, UnicodeDecodeError):
                self._json(HTTPStatus.BAD_REQUEST, {"error": "Invalid resume upload."})
                return
            filename = str(data.get("filename", "resume.pdf"))
            encoded = data.get("content", "")
            try:
                resume = base64.b64decode(encoded, validate=True)
            except (ValueError, TypeError):
                resume = b""
            if not filename.lower().endswith(".pdf") or not resume.startswith(b"%PDF-") or len(resume) > MAX_RESUME_BYTES:
                self._json(HTTPStatus.BAD_REQUEST, {"error": "Upload a valid PDF resume up to 5 MB."})
                return
            safe_name = re.sub(r"[^A-Za-z0-9._-]+", "_", Path(filename).name).strip("._")[:100] or "resume.pdf"
            private_dir = UPLOAD_DIR / "resumes"
            private_dir.mkdir(parents=True, exist_ok=True)
            stored = private_dir / f"{secrets.token_hex(20)}.pdf"
            stored.write_bytes(resume)
            with connect_db() as db:
                db.execute("UPDATE users SET resume_name=?,resume_path=? WHERE id=?", (safe_name, str(stored.resolve()), user["id"]))
            self._json(HTTPStatus.CREATED, {"ok": True, "resumeName": safe_name})
            return
        if path == "/api/employer/jobs":
            user = self._api_user(("employer", "admin"))
            if not user:
                return
            try:
                data = self._body()
            except (ValueError, json.JSONDecodeError, UnicodeDecodeError):
                self._json(HTTPStatus.BAD_REQUEST, {"error": "Invalid job details."})
                return
            fields = {key: str(data.get(key, "")).strip() for key in ("title", "company", "location", "category", "skills", "description", "salary", "employmentType", "experienceLevel", "responsibilities", "qualifications", "salaryMin", "salaryMax")}
            if any(not fields[key] for key in ("title", "company", "location", "category", "description")) or any(len(value) > 5000 for value in fields.values()):
                self._json(HTTPStatus.BAD_REQUEST, {"error": "Complete the required job fields and keep descriptions under 5,000 characters."})
                return
            if any(value and not value.isdigit() for value in (fields["salaryMin"], fields["salaryMax"])):
                self._json(HTTPStatus.BAD_REQUEST, {"error": "Salary range must use whole numbers in lakhs per year."})
                return
            job_id = secrets.token_urlsafe(12)
            salary_min = int(fields["salaryMin"] or 0) * 100000
            salary_max = int(fields["salaryMax"] or 0) * 100000
            remote = int(fields["location"].lower() == "remote" or fields["employmentType"].lower() == "remote")
            with connect_db() as db:
                db.execute("""INSERT INTO jobs(id,title,company,location,category,skills,description,salary,salary_min,salary_max,employment_type,experience_level,experience_years,remote,responsibilities,qualifications,approval_status,posted_at,created_by,created_at)
                    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""", (job_id, fields["title"], fields["company"], fields["location"], fields["category"], fields["skills"], fields["description"], fields["salary"] or (f"₹{fields['salaryMin']}–{fields['salaryMax']} LPA" if fields["salaryMin"] and fields["salaryMax"] else "Salary not specified"), salary_min, salary_max, fields["employmentType"] or "Full-time", fields["experienceLevel"] or "Fresher", int(re.match(r"\d+", fields["experienceLevel"]).group()) if re.match(r"\d+", fields["experienceLevel"]) else 0, remote, fields["responsibilities"] or fields["description"], fields["qualifications"], "approved", int(time.time()), user["id"], int(time.time())))
            self._json(HTTPStatus.CREATED, {"ok": True, "jobId": job_id})
            return
        if path in ("/api/applications", "/api/saved-jobs"):
            user = self._api_user(("seeker",))
            if not user:
                return
            try:
                data = self._body()
            except (ValueError, json.JSONDecodeError, UnicodeDecodeError):
                self._json(HTTPStatus.BAD_REQUEST, {"error": "Invalid request data."})
                return
            job_id = data.get("jobId")
            if not isinstance(job_id, str) or not self._job(job_id):
                self._json(HTTPStatus.NOT_FOUND, {"error": "That job listing could not be found."})
                return
            try:
                with connect_db() as db:
                    if path == "/api/applications":
                        db.execute("INSERT INTO applications(user_id, job_id, created_at) VALUES (?, ?, ?)", (user["id"], job_id, int(time.time())))
                    else:
                        db.execute("INSERT INTO saved_jobs(user_id, job_id, saved_at) VALUES (?, ?, ?)", (user["id"], job_id, int(time.time())))
            except sqlite3.IntegrityError:
                message = "You have already applied for this job." if path == "/api/applications" else "This job is already saved."
                self._json(HTTPStatus.CONFLICT, {"error": message})
                return
            self._json(HTTPStatus.CREATED, {"ok": True})
            return
        if path == "/api/reports":
            user = self._api_user(("seeker",))
            if not user:
                return
            try:
                data = self._body()
            except (ValueError, json.JSONDecodeError, UnicodeDecodeError):
                self._json(HTTPStatus.BAD_REQUEST, {"error": "Invalid report details."})
                return
            job_id = str(data.get("jobId", "")); reason = str(data.get("reason", "")).strip()
            if not job_id or len(reason) < 8 or len(reason) > 500 or not self._job(job_id):
                self._json(HTTPStatus.BAD_REQUEST, {"error": "Choose a listed job and provide a report reason (8–500 characters)."})
                return
            with connect_db() as db:
                db.execute("INSERT INTO job_reports(job_id,user_id,reason,created_at) VALUES(?,?,?,?)", (job_id, user["id"], reason, int(time.time())))
            self._json(HTTPStatus.CREATED, {"ok": True})
            return
        if path not in ("/api/auth/login", "/api/auth/register"):
            self.send_error(HTTPStatus.NOT_FOUND)
            return
        try:
            data = self._body()
        except (ValueError, json.JSONDecodeError, UnicodeDecodeError):
            self._json(HTTPStatus.BAD_REQUEST, {"error": "Please check the submitted details."})
            return

        email = str(data.get("email", "")).strip().lower()
        password = data.get("password")
        name = str(data.get("name", "")).strip()
        role = str(data.get("role", "seeker")).strip().lower()
        if not isinstance(password, str) or len(password) < 8 or len(password) > 256:
            self._json(HTTPStatus.BAD_REQUEST, {"error": "Password must be between 8 and 256 characters."})
            return
        if "register" in path and (len(name) < 2 or len(name) > 100):
            self._json(HTTPStatus.BAD_REQUEST, {"error": "Enter a name between 2 and 100 characters."})
            return
        if "register" in path and role not in ("seeker", "employer"):
            self._json(HTTPStatus.BAD_REQUEST, {"error": "Choose a valid account type."})
            return
        if len(email) > 254 or not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", email):
            self._json(HTTPStatus.BAD_REQUEST, {"error": "Enter a valid email address."})
            return

        if path.endswith("register"):
            password_hash, salt = hash_password(password)
            try:
                with connect_db() as db:
                    cursor = db.execute("INSERT INTO users(name,email,password_hash,password_salt,created_at,role) VALUES(?,?,?,?,?,?)", (name, email, password_hash, salt, int(time.time()), role))
                    user_id = cursor.lastrowid
            except sqlite3.IntegrityError:
                self._json(HTTPStatus.CONFLICT, {"error": "An account with this email already exists. Try logging in."})
                return
            cookie = self._set_session(user_id)
            self._json(HTTPStatus.CREATED, {"ok": True, "dashboard": f"/{'employer' if role == 'employer' else 'dashboard'}.html"}, [("Set-Cookie", cookie)])
            return

        now = time.time()
        client = self.client_address[0]
        recent = [attempt for attempt in _login_attempts.get(client, []) if now - attempt < 600]
        if len(recent) >= 10:
            self._json(HTTPStatus.TOO_MANY_REQUESTS, {"error": "Too many sign-in attempts. Please try again in a few minutes."})
            return
        _login_attempts[client] = recent
        with connect_db() as db:
            user = db.execute("SELECT id, role, password_hash, password_salt FROM users WHERE email = ?", (email,)).fetchone()
        if user:
            expected, _ = hash_password(password, user["password_salt"])
            accepted = hmac.compare_digest(expected, user["password_hash"])
        else:
            candidate = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), _dummy_salt, PBKDF2_ROUNDS)
            hmac.compare_digest(candidate, _dummy_hash)
            accepted = False
        if not accepted:
            _login_attempts[client].append(now)
            self._json(HTTPStatus.UNAUTHORIZED, {"error": "Email or password is incorrect."})
            return
        _login_attempts.pop(client, None)
        cookie = self._set_session(user["id"])
        self._json(HTTPStatus.OK, {"ok": True, "dashboard": self._dashboard_for(user)}, [("Set-Cookie", cookie)])

    def do_PUT(self) -> None:
        if not self._same_origin():
            self._json(HTTPStatus.FORBIDDEN, {"error": "This request was rejected."})
            return
        path = urlsplit(self.path).path
        if path == "/api/profile":
            user = self._api_user()
            if not user:
                return
            try:
                data = self._body()
            except (ValueError, json.JSONDecodeError, UnicodeDecodeError):
                self._json(HTTPStatus.BAD_REQUEST, {"error": "Invalid profile details."})
                return
            name = str(data.get("name", "")).strip()
            bio = str(data.get("bio", "")).strip()
            skills = str(data.get("skills", "")).strip()
            phone = str(data.get("phone", "")).strip()
            if not 2 <= len(name) <= 100 or len(bio) > 1000 or len(skills) > 1000 or len(phone) > 30:
                self._json(HTTPStatus.BAD_REQUEST, {"error": "Check the profile fields and try again."})
                return
            with connect_db() as db:
                db.execute("UPDATE users SET name=?,bio=?,skills=?,phone=? WHERE id=?", (name, bio, skills, phone, user["id"]))
            self._json(HTTPStatus.OK, {"ok": True, "name": name})
            return
        if path == "/api/employer/profile":
            user = self._api_user(("employer", "admin"))
            if not user:
                return
            try:
                data = self._body()
            except (ValueError, json.JSONDecodeError, UnicodeDecodeError):
                self._json(HTTPStatus.BAD_REQUEST, {"error": "Invalid company profile."})
                return
            company_name = str(data.get("companyName", "")).strip()
            website = str(data.get("companyWebsite", "")).strip()
            description = str(data.get("companyDescription", "")).strip()
            parsed = urlsplit(website) if website else None
            if len(company_name) > 120 or len(description) > 1500 or len(website) > 250 or (website and (parsed.scheme != "https" or not parsed.netloc)):
                self._json(HTTPStatus.BAD_REQUEST, {"error": "Check the company name, website URL, and description."})
                return
            with connect_db() as db:
                db.execute("UPDATE users SET company_name=?,company_website=?,company_description=? WHERE id=?", (company_name, website, description, user["id"]))
            self._json(HTTPStatus.OK, {"ok": True})
            return
        if path.startswith("/api/employer/applications/"):
            employer = self._api_user(("employer", "admin"))
            if not employer:
                return
            try:
                application_id = int(path.rsplit("/", 1)[1])
                data = self._body()
            except (ValueError, json.JSONDecodeError, UnicodeDecodeError):
                self._json(HTTPStatus.BAD_REQUEST, {"error": "Invalid application update."})
                return
            status = str(data.get("status", ""))
            if status not in ("Submitted", "Reviewing", "Shortlisted", "Interview", "Rejected", "Hired"):
                self._json(HTTPStatus.BAD_REQUEST, {"error": "Choose a valid application status."})
                return
            with connect_db() as db:
                application = db.execute("SELECT user_id,job_id FROM applications WHERE id=? AND job_id IN (SELECT id FROM jobs WHERE created_by=?)", (application_id, employer["id"])).fetchone()
                result = db.execute("UPDATE applications SET status=? WHERE id=? AND job_id IN (SELECT id FROM jobs WHERE created_by=?)", (status, application_id, employer["id"]))
                if result.rowcount and application:
                    title = db.execute("SELECT title FROM jobs WHERE id=?", (application["job_id"],)).fetchone()[0]
                    db.execute("INSERT INTO notifications(user_id,message,created_at) VALUES(?,?,?)", (application["user_id"], f"Your application for {title} is now {status.lower()}.", int(time.time())))
            if not result.rowcount:
                self._json(HTTPStatus.NOT_FOUND, {"error": "Application not found."})
            else:
                self._json(HTTPStatus.OK, {"ok": True, "status": status})
            return
        if path.startswith("/api/employer/jobs/"):
            employer = self._api_user(("employer", "admin"))
            if not employer:
                return
            job_id = path.rsplit("/", 1)[1]
            try:
                data = self._body()
            except (ValueError, json.JSONDecodeError, UnicodeDecodeError):
                self._json(HTTPStatus.BAD_REQUEST, {"error": "Invalid job details."})
                return
            keys = ("title", "company", "location", "category", "skills", "description", "salary", "employmentType", "experienceLevel", "responsibilities", "qualifications", "salaryMin", "salaryMax")
            fields = {key: str(data.get(key, "")).strip() for key in keys}
            if any(not fields[k] for k in ("title", "company", "location", "category", "description")):
                self._json(HTTPStatus.BAD_REQUEST, {"error": "Complete the required job fields."})
                return
            if any(value and not value.isdigit() for value in (fields["salaryMin"], fields["salaryMax"])):
                self._json(HTTPStatus.BAD_REQUEST, {"error": "Salary range must use whole numbers in lakhs per year."})
                return
            with connect_db() as db:
                result = db.execute("""UPDATE jobs SET title=?,company=?,location=?,category=?,skills=?,description=?,salary=?,salary_min=?,salary_max=?,employment_type=?,experience_level=?,responsibilities=?,qualifications=?,remote=?
                    WHERE id=? AND created_by=?""", (fields["title"], fields["company"], fields["location"], fields["category"], fields["skills"], fields["description"], fields["salary"] or "Salary not specified", int(fields["salaryMin"] or 0)*100000, int(fields["salaryMax"] or 0)*100000, fields["employmentType"] or "Full-time", fields["experienceLevel"] or "Fresher", fields["responsibilities"] or fields["description"], fields["qualifications"], int(fields["location"].lower() == "remote" or fields["employmentType"].lower() == "remote"), job_id, employer["id"]))
            if not result.rowcount:
                self._json(HTTPStatus.NOT_FOUND, {"error": "Job listing not found."})
            else:
                self._json(HTTPStatus.OK, {"ok": True})
            return
        if path.startswith("/api/admin/users/"):
            admin = self._api_user(("admin",))
            if not admin:
                return
            try:
                target_id = int(path.rsplit("/", 1)[1]); data = self._body()
            except (ValueError, json.JSONDecodeError, UnicodeDecodeError):
                self._json(HTTPStatus.BAD_REQUEST, {"error": "Invalid account update."})
                return
            role = data.get("role")
            if role not in ("seeker", "employer"):
                self._json(HTTPStatus.BAD_REQUEST, {"error": "Admin accounts are managed from the server command line."})
                return
            with connect_db() as db:
                result = db.execute("UPDATE users SET role=? WHERE id=? AND role!='admin'", (role, target_id))
            self._json(HTTPStatus.OK if result.rowcount else HTTPStatus.NOT_FOUND, {"ok": bool(result.rowcount)})
            return
        if path.startswith("/api/admin/reports/"):
            if not self._api_user(("admin",)):
                return
            try:
                report_id = int(path.rsplit("/", 1)[1]); data = self._body()
            except (ValueError, json.JSONDecodeError, UnicodeDecodeError):
                self._json(HTTPStatus.BAD_REQUEST, {"error": "Invalid report update."})
                return
            status = data.get("status")
            if status not in ("Open", "Resolved", "Dismissed"):
                self._json(HTTPStatus.BAD_REQUEST, {"error": "Choose a valid report status."})
                return
            with connect_db() as db:
                result = db.execute("UPDATE job_reports SET status=? WHERE id=?", (status, report_id))
            self._json(HTTPStatus.OK if result.rowcount else HTTPStatus.NOT_FOUND, {"ok": bool(result.rowcount)})
            return
        if path.startswith("/api/admin/jobs/"):
            if not self._api_user(("admin",)):
                return
            job_id = path.rsplit("/", 1)[1]
            try:
                data = self._body()
            except (ValueError, json.JSONDecodeError, UnicodeDecodeError):
                self._json(HTTPStatus.BAD_REQUEST, {"error": "Invalid job update."})
                return
            approval = data.get("approvalStatus")
            if approval not in ("approved", "pending", "rejected"):
                self._json(HTTPStatus.BAD_REQUEST, {"error": "Choose approved, pending, or rejected."})
                return
            with connect_db() as db:
                result = db.execute("UPDATE jobs SET approval_status=? WHERE id=?", (approval, job_id))
            self._json(HTTPStatus.OK if result.rowcount else HTTPStatus.NOT_FOUND, {"ok": bool(result.rowcount)})
            return
        if path != "/api/profile":
            self.send_error(HTTPStatus.NOT_FOUND)
            return
        self.send_error(HTTPStatus.NOT_FOUND)

    def do_DELETE(self) -> None:
        if not self._same_origin():
            self._json(HTTPStatus.FORBIDDEN, {"error": "This request was rejected."})
            return
        path = urlsplit(self.path).path
        if path.startswith("/api/employer/jobs/"):
            employer = self._api_user(("employer", "admin"))
            if not employer:
                return
            job_id = path.rsplit("/", 1)[1]
            with connect_db() as db:
                result = db.execute("UPDATE jobs SET active=0 WHERE id=? AND created_by=?", (job_id, employer["id"]))
            self._json(HTTPStatus.OK if result.rowcount else HTTPStatus.NOT_FOUND, {"ok": bool(result.rowcount)})
            return
        if path.startswith("/api/admin/jobs/"):
            if not self._api_user(("admin",)):
                return
            job_id = path.rsplit("/", 1)[1]
            with connect_db() as db:
                result = db.execute("UPDATE jobs SET active=0 WHERE id=?", (job_id,))
            self._json(HTTPStatus.OK if result.rowcount else HTTPStatus.NOT_FOUND, {"ok": bool(result.rowcount)})
            return
        user = self._api_user()
        if not user:
            return
        if path.startswith("/api/applications/"):
            try:
                application_id = int(path.removeprefix("/api/applications/"))
            except ValueError:
                self._json(HTTPStatus.BAD_REQUEST, {"error": "Invalid application."})
                return
            with connect_db() as db:
                result = db.execute("DELETE FROM applications WHERE id = ? AND user_id = ?", (application_id, user["id"]))
            if result.rowcount == 0:
                self._json(HTTPStatus.NOT_FOUND, {"error": "Application not found."})
            else:
                self._json(HTTPStatus.OK, {"ok": True})
            return
        if path.startswith("/api/saved-jobs/"):
            job_id = path.removeprefix("/api/saved-jobs/")
            with connect_db() as db:
                result = db.execute("DELETE FROM saved_jobs WHERE job_id = ? AND user_id = ?", (job_id, user["id"]))
            if result.rowcount == 0:
                self._json(HTTPStatus.NOT_FOUND, {"error": "Saved job not found."})
            else:
                self._json(HTTPStatus.OK, {"ok": True})
            return
        self.send_error(HTTPStatus.NOT_FOUND)


def main() -> None:
    initialize_db()
    if len(sys.argv) > 1 and sys.argv[1] == "create-admin":
        import getpass
        name = input("Admin name: ").strip()
        email = input("Admin email: ").strip().lower()
        password = getpass.getpass("Admin password (minimum 12 characters): ")
        if len(name) < 2 or not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", email) or len(password) < 12:
            raise SystemExit("Provide a valid name, email, and password of at least 12 characters.")
        password_hash, salt = hash_password(password)
        try:
            with connect_db() as db:
                db.execute("INSERT INTO users(name,email,password_hash,password_salt,created_at,role) VALUES(?,?,?,?,?,'admin')", (name, email, password_hash, salt, int(time.time())))
        except sqlite3.IntegrityError:
            raise SystemExit("That email already has an account. An administrator must be provisioned separately.")
        print("Admin account created. Run python server.py to start the portal.")
        return
    server = ThreadingHTTPServer((HOST, PORT), PortalHandler)
    print(f"Saniya Job Portal running at http://{HOST}:{PORT}")
    print(f"Account database: {DB_PATH}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nServer stopped.")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
