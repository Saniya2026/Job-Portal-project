# Local authentication setup

This project now has a small Python standard-library server for local development. It stores accounts in a SQLite database in the project directory. Passwords are stored as salted PBKDF2-HMAC-SHA256 hashes; login uses an opaque, HttpOnly, SameSite cookie backed by server-side sessions.

The portal supports seeker and employer registration, role-specific workspaces, 30 clearly labeled sample listings, and search by title/company/skills, location, category, employment type, experience, salary range, and remote status. Job listings include role details and skills. Employers can maintain a company profile, post/edit/close jobs, download applicant resumes, and update application stages. Seekers can save/apply/withdraw, maintain their profile, privately upload a PDF resume, receive application notifications, report a listing, and view skill-matched suggestions. Administrators can manage account roles, approve/reject listings, review reports, and view portal activity. All listings and landing-page counts are read from SQLite; sample listings are for demonstration and are not claims of live vacancies.

## Run the portal

1. Open a terminal in the project directory.
2. Run `python server.py` (on some Windows systems, use `py server.py`).
3. Open `http://127.0.0.1:8000`.
4. Choose **Get started** and select **Job seeker** or **Employer**. Registration signs the new account in and opens the matching workspace.

To create an administrator, stop the server and run `python server.py create-admin`. The command prompts for a name, email, and password without placing credentials in source code. Restart the server afterward.

Do not open the pages through VS Code Live Server. Live Server serves only static files and cannot handle the `/api/auth/*` endpoints or protect `dashboard.html`.

Existing local accounts are migrated to the seeker role. Admins can change accounts between seeker and employer. Resume files are private PDF files limited to 5 MB and are only served to the owner or the employer who received that application. Password reset and email verification are not configured. No testimonial or placement claims are fabricated; metrics show database counts.

## Deployment

This backend is intended for local development. The existing static Vercel deployment will not run `server.py`; production use needs a Python-capable host, HTTPS, persistent database storage, secure-cookie configuration, and deployment-specific operational protections. Do not deploy the local SQLite setup as a multi-instance or serverless production auth service.
