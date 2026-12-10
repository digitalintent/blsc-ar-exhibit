"""Run vision: `uv run --directory vision python -m vision --help`."""

import argparse
import asyncio
import contextlib
import logging

from vision.app import VisionApp, run
from vision.simulated import SimulatedFloor


def main() -> None:
    parser = argparse.ArgumentParser(prog="vision", description=__doc__)
    parser.add_argument("--server", default="ws://127.0.0.1:8080/ws", help="server WebSocket URL")
    parser.add_argument(
        "--source",
        choices=["simulated"],
        default="simulated",
        help="where frames come from (only 'simulated' exists so far)",
    )
    parser.add_argument("--people", type=int, default=5, help="simulated people")
    parser.add_argument("--rate", type=float, default=30, help="detections per second")
    args = parser.parse_args()

    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    app = VisionApp(SimulatedFloor(args.people), args.rate)
    with contextlib.suppress(KeyboardInterrupt):
        asyncio.run(run(app, args.server))


if __name__ == "__main__":
    main()
