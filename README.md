
![Logo](https://dev-to-uploads.s3.amazonaws.com/uploads/articles/h7ztibyjsr3cbhu4srtj.png)

# Lexonella

> Web application for laboratory management — built with a plain HTML/CSS/JavaScript frontend, a [FastAPI](https://fastapi.tiangolo.com/) backend, [PostgreSQL](https://www.postgresql.org/) for relational data, and [MinIO](https://min.io/) for file storage.

---

## Table of Contents

- [Overview](#overview)
- [Tech Stack](#tech-stack)
- [Project Structure](#project-structure)
- [Quick Start (Docker — recommended)](#quick-start-docker--recommended)
- [Local Installation (without Docker)](#local-installation-without-docker)
- [Server Deployment](#server-deployment)
- [Environment Variables](#environment-variables)
- [Running Migrations](#running-migrations)
- [Features](#features)
- [API Reference](#api-reference)
- [Troubleshooting](#troubleshooting)
- [Roadmap](#roadmap)

---

## Overview

Lexonella brings together the core workflows of a research lab in a single interface:

| Module | What it does |
|---|---|
| **Projects** | Organize studies, research lines, or work sets |
| **Subjects** | Register the individuals or sources samples come from |
| **Samples** | Track biological samples linked to subjects and projects |
| **Isolates** | Register isolates derived from samples |
| **Experiments** | Log and query experimental runs |
| **Protocols** | Store, categorize, and share lab procedures with file attachments |
| **UI Settings** | Customize logo, wallpaper, color theme, and branding |
| **Dashboard** | Configurable overview of lab metrics |

---

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | HTML5, CSS3, Vanilla JavaScript |
| Backend | Python 3.11+, FastAPI, Uvicorn |
| Database | PostgreSQL 14+ (via `asyncpg`) |
| File storage | MinIO (S3-compatible) |
| Containerization | Docker, Docker Compose |

---

## Project Structure

```
lexonella/
├── index.html
├── assets/
│   ├── app.js
│   ├── style.css
│   ├── print.css
│   ├── enhancements.js
│   └── enhancements.css
├── app/
│   ├── main.py
│   ├── config.py
│   ├── database.py
│   ├── storage.py
│   ├── migrations/
│   │   ├── base_biolab_schema.sql
│   │   └── ui_protocols_migration.sql
│   └── routers/
│       ├── projects.py
│       ├── subjects.py
│       ├── samples.py
│       ├── isolates.py
│       ├── experiments.py
│       ├── files.py
│       ├── protocols.py
│       └── ui_settings.py
├── requirements.txt
├── .env.example
├── Dockerfile
├── docker-compose.yml
└── start.sh
```

---

## Quick Start (Docker — recommended)

This spins up PostgreSQL, MinIO, and the API together in under a minute.

**Prerequisites:** [Docker](https://docs.docker.com/get-docker/) and [Docker Compose](https://docs.docker.com/compose/install/)

```bash
# 1. Clone and enter the project
git clone https://github.com/your-org/lexonella.git
cd lexonella

# 2. Copy the environment file (defaults work out of the box)
cp .env.example .env

# 3. Build and start all services
docker compose up -d --build

# 4. Apply database migrations (run once after first startup)
docker compose exec -T postgres psql -U postgres -d biolab \
  < app/migrations/base_biolab_schema.sql

docker compose exec -T postgres psql -U postgres -d biolab \
  < app/migrations/ui_protocols_migration.sql
```

Once everything is running, open:

| Service | URL |
|---|---|
| **Lexonella** | http://localhost:8000 |
| **API health check** | http://localhost:8000/health |
| **MinIO console** | http://localhost:9001 |

> **MinIO default credentials:** user `minioadmin` / password `minioadmin`

---

## Local Installation (without Docker)

Use this path if you prefer running services directly on your machine.

### Prerequisites

- Python 3.11 or 3.12
- PostgreSQL 14+
- MinIO (binary or package)

### Step 1 — Create a virtual environment

```bash
# Linux / macOS
python3 -m venv .venv
source .venv/bin/activate

# Windows PowerShell
python -m venv .venv
.venv\Scripts\Activate.ps1
```

### Step 2 — Install Python dependencies

```bash
pip install -r requirements.txt
```

### Step 3 — Start PostgreSQL and create the database

```bash
# If psql is available:
createdb biolab

# Or from within psql:
# CREATE DATABASE biolab;
```

### Step 4 — Start MinIO

Download the [MinIO binary](https://min.io/download) and run:

```bash
minio server ./minio-data --console-address ':9001'
```

| Service | URL |
|---|---|
| MinIO API | http://localhost:9000 |
| MinIO console | http://localhost:9001 |

### Step 5 — Configure environment variables

```bash
cp .env.example .env
```

Edit `.env` so the endpoints point to `localhost`:

```env
APP_NAME=Lexonella API
DEBUG=true
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/biolab
MINIO_ENDPOINT=localhost:9000
MINIO_ACCESS_KEY=minioadmin
MINIO_SECRET_KEY=minioadmin
MINIO_BUCKET=biolab
MINIO_SECURE=false
```

### Step 6 — Apply migrations

```bash
psql postgresql://postgres:postgres@localhost:5432/biolab \
  -f app/migrations/base_biolab_schema.sql

psql postgresql://postgres:postgres@localhost:5432/biolab \
  -f app/migrations/ui_protocols_migration.sql
```

### Step 7 — Run the application

```bash
# Using the helper script
chmod +x start.sh && ./start.sh

# Or directly
uvicorn app.main:app --host 0.0.0.0 --port 8000
```

Open http://localhost:8000 in your browser.

---

## Server Deployment

### With Docker Compose (recommended)

```bash
# Copy project to server
scp -r lexonella user@your-server:/opt/lexonella

# On the server
cd /opt/lexonella
cp .env.example .env          # edit passwords before going to production
docker compose up -d --build

# Apply migrations
docker compose exec -T postgres psql -U postgres -d biolab \
  < app/migrations/base_biolab_schema.sql
docker compose exec -T postgres psql -U postgres -d biolab \
  < app/migrations/ui_protocols_migration.sql

# Verify
curl http://127.0.0.1:8000/health
```

### Nginx reverse proxy

Put Nginx in front of Uvicorn when you want to expose Lexonella on a domain:

```nginx
server {
    listen 80;
    server_name your-domain.com;

    client_max_body_size 100M;

    location / {
        proxy_pass         http://127.0.0.1:8000;
        proxy_set_header   Host              $host;
        proxy_set_header   X-Real-IP         $remote_addr;
        proxy_set_header   X-Forwarded-For   $proxy_add_x_forwarded_for;
        proxy_set_header   X-Forwarded-Proto $scheme;
    }
}
```

```bash
sudo nginx -t && sudo systemctl reload nginx
```

### HTTPS with Let's Encrypt

```bash
sudo apt install certbot python3-certbot-nginx
sudo certbot --nginx -d your-domain.com
```

### Running without Docker on a server

If you prefer a bare-metal setup, use `systemd` to keep the process alive:

```ini
# /etc/systemd/system/lexonella.service
[Unit]
Description=Lexonella FastAPI
After=network.target

[Service]
User=www-data
WorkingDirectory=/opt/lexonella
EnvironmentFile=/opt/lexonella/.env
ExecStart=/opt/lexonella/.venv/bin/uvicorn app.main:app --host 0.0.0.0 --port 8000
Restart=always

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable lexonella
sudo systemctl start lexonella
sudo systemctl status lexonella
```

---

## Environment Variables

| Variable | Default | Description |
|---|---|---|
| `APP_NAME` | `Lexonella API` | Application name shown in the API docs |
| `DEBUG` | `false` | Enable debug mode |
| `DATABASE_URL` | `postgresql://postgres:postgres@postgres:5432/biolab` | PostgreSQL connection string |
| `MINIO_ENDPOINT` | `minio:9000` | MinIO API endpoint (no `http://` prefix) |
| `MINIO_ACCESS_KEY` | `minioadmin` | MinIO access key |
| `MINIO_SECRET_KEY` | `minioadmin` | MinIO secret key |
| `MINIO_BUCKET` | `biolab` | Bucket name for all stored files |
| `MINIO_SECURE` | `false` | Use TLS for MinIO connection |

> **Running locally?** Replace `postgres` and `minio` hostnames with `localhost`.

---

## Running Migrations

Migrations must be applied **in order**, once, after the database is created:

```bash
# With Docker Compose
docker compose exec -T postgres psql -U postgres -d biolab \
  < app/migrations/base_biolab_schema.sql

docker compose exec -T postgres psql -U postgres -d biolab \
  < app/migrations/ui_protocols_migration.sql

# Without Docker (local psql)
psql $DATABASE_URL -f app/migrations/base_biolab_schema.sql
psql $DATABASE_URL -f app/migrations/ui_protocols_migration.sql
```

---

## Features

### Dashboard

The home screen shows an overview of all lab entities. You can reorder, hide, or show widgets, adjust which metrics are displayed, and save your layout preferences.

### Projects

Projects represent studies or research lines. Each project has a name, a PI (`pi_name`), an optional description, and a status field.

### Subjects

Subjects are the individuals or sources from which samples originate. They are linked to a project and can carry an anonymized code, origin type, collection date, and notes.

### Samples

When creating a sample you can select an existing project and subject, or create them inline without leaving the form. Fields include sample type, collector, collection location, and date.

### Isolates

Isolates are registered and queried through the dedicated module, linked to their parent sample.

### Experiments

The experiments module logs runs and allows filtering and querying across all registered experiments.

### Protocols

Protocols act as a versioned repository of lab procedures:
- Create and nest **categories** (folder-like hierarchy)
- Attach documents (PDF, DOCX, etc.) to each protocol entry
- Download or remove attachments at any time
- Full-text search across all protocols

### Visual customization

From the settings panel you can:
- Switch the color theme and accent
- Upload a custom **logo** and **wallpaper**
- Change the brand title and subtitle

All preferences are persisted in the database.

---

## API Reference

Interactive docs are available at **http://localhost:8000/docs** when the server is running.

| Method | Path | Description |
|---|---|---|
| `GET` | `/health` | Service health check |
| `GET` | `/` | Serve the frontend |
| `GET` | `/ui-settings/` | Get UI preferences |
| `PUT` | `/ui-settings/` | Update UI preferences |
| `POST` | `/ui-settings/assets/logo` | Upload logo |
| `POST` | `/ui-settings/assets/wallpaper` | Upload wallpaper |
| `GET` | `/projects/` | List projects |
| `POST` | `/projects/` | Create project |
| `GET` | `/subjects/` | List subjects |
| `POST` | `/subjects/` | Create subject |
| `GET` | `/samples/` | List samples |
| `POST` | `/samples/` | Create sample |
| `GET` | `/isolates/` | List isolates |
| `POST` | `/isolates/` | Create isolate |
| `GET` | `/experiments/` | List experiments |
| `POST` | `/experiments/` | Create experiment |
| `GET` | `/protocols/` | List protocols |
| `POST` | `/protocols/` | Create protocol |
| `GET` | `/protocols/categories` | List categories |
| `POST` | `/protocols/categories` | Create category |
| `POST` | `/protocols/{id}/upload` | Attach a file to a protocol |
| `GET` | `/protocols/{id}/documents` | List attachments |
| `GET` | `/protocols/documents/{doc_id}/download` | Download attachment |

---

## Troubleshooting

**The API starts but the page is blank**
Confirm that `index.html` is at the project root and that the `assets/` folder exists. FastAPI must be serving the `/assets` static mount correctly.

**Database connection error**
Check that `DATABASE_URL` is correct, PostgreSQL is running, the `biolab` database exists, and both migration files have been applied.

**MinIO / file upload errors**
Verify `MINIO_ENDPOINT`, the access/secret keys, and that port `9000` is reachable. Make sure the configured bucket can be created or accessed.

**Protocol attachments fail silently**
MinIO must be online and the `protocols` + `protocol_documents` tables must exist. Run the second migration (`ui_protocols_migration.sql`) if you haven't already.

**Visual customization doesn't persist**
The `lab_ui_settings` table must exist (check that both migrations ran). Also verify that the `/ui-settings/` endpoint responds with HTTP 200.

---

## Roadmap

Planned improvements for future versions:

- Automatic migrations on startup
- User authentication and session management
- Multi-laboratory profiles
- Role-based access control
- Formal protocol versioning
- Scheduled PostgreSQL and MinIO backups
- Structured logging
- Production HTTPS deployment guide

---

## License

This project is licensed under the [MIT License](LICENSE).
