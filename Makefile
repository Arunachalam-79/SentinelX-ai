.PHONY: install dev-api dev-ui build test seed
install:   ; cd backend && python3 -m pip install -r requirements.txt && cd ../frontend && npm install
dev-api:   ; cd backend && python3 -m uvicorn app.main:app --reload --port 8000
dev-ui:    ; cd frontend && npm run dev
build:     ; cd frontend && npm run build
test:      ; cd backend && python3 -m pytest -q && cd ../frontend && npm test
seed:      ; cd backend && python3 -m app.seed --reset
