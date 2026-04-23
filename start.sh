#!/usr/bin/env sh
set -e

echo "Starting BioLab API + frontend..."
exec uvicorn app.main:app --host 0.0.0.0 --port 8000
