"""Run vision: `uv run --directory vision python -m vision --help`."""

import argparse
import asyncio
import contextlib
import logging

from vision.app import VisionApp, run
from vision.detectors import DEFAULT_DETECTOR, detector_names
from vision.simulated import SimulatedFloor
from vision.sources import VideoFileSource


def main() -> None:
    parser = argparse.ArgumentParser(prog="vision", description=__doc__)
    parser.add_argument("--server", default="ws://127.0.0.1:8080/ws", help="server WebSocket URL")
    parser.add_argument(
        "--source",
        choices=["simulated", "file"],
        default="simulated",
        help="'simulated' makes up moving people; 'file' plays a video clip (needs --file)",
    )
    parser.add_argument("--file", help="video clip to play with --source file")
    parser.add_argument(
        "--no-loop", action="store_true", help="stop at the end of the clip instead of looping"
    )
    parser.add_argument(
        "--detector",
        choices=detector_names(),
        default=DEFAULT_DETECTOR,
        help="detector to start with (not used by the simulated source)",
    )
    parser.add_argument("--people", type=int, default=5, help="simulated people")
    parser.add_argument("--rate", type=float, default=30, help="frames processed per second")
    args = parser.parse_args()
    if args.source == "file" and not args.file:
        parser.error("--source file needs --file PATH")

    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    if args.source == "file":
        source = VideoFileSource(args.file, loop=not args.no_loop)
    else:
        source = SimulatedFloor(args.people)
    app = VisionApp(source, args.rate, detector=args.detector)
    try:
        with contextlib.suppress(KeyboardInterrupt):
            asyncio.run(run(app, args.server))
    finally:
        if isinstance(source, VideoFileSource):
            source.close()


if __name__ == "__main__":
    main()
