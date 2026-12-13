"""Dedicated ORVYN resource-indexing worker process."""
import asyncio
import fcntl
import logging
import os
from pathlib import Path

# Importing the app registers the resource worker callback and shared data path.
import main  # noqa: F401
from resources import run_worker_forever

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")

if __name__ == "__main__":
    # Deployments can briefly overlap; a volume-backed lock prevents two workers
    # from indexing the same SQLite-backed archive queue concurrently.
    data_dir = Path(os.environ.get("DATA_DIR", "/data/sessions"))
    data_dir.mkdir(parents=True, exist_ok=True)
    lock_handle = (data_dir / ".orvyn-resource-worker.lock").open("a+")
    try:
        fcntl.flock(lock_handle.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        logging.info("Another ORVYN archive worker already owns the queue; exiting.")
        raise SystemExit(0)
    asyncio.run(run_worker_forever())
