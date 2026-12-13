"""Dedicated ORVYN resource-indexing worker process."""
import asyncio
import logging

# Importing the app registers the resource worker callback and shared data path.
import main  # noqa: F401
from resources import run_worker_forever

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")

if __name__ == "__main__":
    asyncio.run(run_worker_forever())
