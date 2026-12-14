FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY main.py telegram_bots.py resources.py hybrid_storage.py mcp_server.py oauth.py worker.py .
RUN useradd --create-home --uid 10001 appuser && mkdir -p /data/sessions && chown -R appuser:appuser /data
EXPOSE 8000
CMD ["sh", "-c", "mkdir -p /data/sessions; chown -R appuser:appuser /data; su -s /bin/sh appuser -c 'python worker.py' & exec su -s /bin/sh appuser -c 'uvicorn main:app --host 0.0.0.0 --port ${PORT:-8000}'"]
