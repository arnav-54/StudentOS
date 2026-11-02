#!/bin/bash
# Start StudentOS AI/ML Microservice
DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" && pwd )"
source "$DIR/.venv/bin/activate"
export HF_HUB_OFFLINE=1
export TRANSFORMERS_OFFLINE=1
echo "🚀 Starting StudentOS AI/ML Microservice on http://localhost:8000..."
uvicorn main:app --app-dir "$DIR" --host 0.0.0.0 --port 8000
