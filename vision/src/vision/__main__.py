"""Run vision: `uv run --directory vision python -m vision --help`."""

import argparse
import asyncio
import contextlib
import logging
import os
from pathlib import Path

from vision.app import CameraHung, VisionApp, run
from vision.camera import (
    CameraSource,
    OpenCapture,
    connected_cameras,
    list_cameras,
    open_camera,
)
from vision.detectors import DEFAULT_DETECTOR, detector_names
from vision.simulated import SimulatedFloor
from vision.sources import FrameSource, VideoFileSource


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="vision", description=__doc__)
    parser.add_argument("--server", default="ws://127.0.0.1:8080/ws", help="server WebSocket URL")
    parser.add_argument(
        "--source",
        choices=["simulated", "camera", "file"],
        default="simulated",
        help=(
            "'simulated' makes up moving people; 'camera' reads a USB camera or webcam"
            " (see --camera); 'file' plays a video clip (needs --file)"
        ),
    )
    parser.add_argument(
        "--camera",
        type=int,
        default=0,
        help=(
            "which camera to use with --source camera, counting from 0 (default 0),"
            " until staff choose one on the panel"
        ),
    )
    parser.add_argument(
        "--width", type=int, default=1280, help="camera picture width to ask for (default 1280)"
    )
    parser.add_argument(
        "--height", type=int, default=720, help="camera picture height to ask for (default 720)"
    )
    parser.add_argument(
        "--list-cameras",
        action="store_true",
        help="try cameras 0 to 5, say which work and at what size, then exit",
    )
    parser.add_argument(
        "--save-camera-list",
        metavar="PATH",
        help="write the number and name of each camera plugged in to a file, for the installer",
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
    return parser


def make_source(
    args: argparse.Namespace, open_capture: OpenCapture = open_camera
) -> FrameSource | SimulatedFloor:
    """The frame source the command line asked for."""
    if args.source == "camera":
        # Not opened yet: the server says which camera staff chose (vision/app.py).
        size = (args.width, args.height)
        return CameraSource(args.camera, size, open_capture=open_capture, open_now=False)
    if args.source == "file":
        return VideoFileSource(args.file, loop=not args.no_loop)
    return SimulatedFloor(args.people)


def save_camera_list(path: str) -> None:
    """One camera a line: its number, a tab and its name. The installer reads this."""
    lines = [f"{camera['index']}\t{camera['name']}\n" for camera in connected_cameras()]
    # "utf-8-sig" marks the file as UTF-8, which the installer needs for accents.
    Path(path).write_text("".join(lines), encoding="utf-8-sig")


def main(argv: list[str] | None = None, open_capture: OpenCapture = open_camera) -> None:
    parser = build_parser()
    args = parser.parse_args(argv)
    if args.source == "file" and not args.file:
        parser.error("--source file needs --file PATH")
    if args.width < 1 or args.height < 1:
        parser.error("--width and --height must be positive")

    if args.save_camera_list:
        save_camera_list(args.save_camera_list)
        return
    if args.list_cameras:
        print(f"Looking for cameras, asking each for {args.width}x{args.height}...")
        for line in list_cameras(size=(args.width, args.height), open_capture=open_capture):
            print(line)
        print("Choose one on the panel, under Setup.")
        return

    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    source = make_source(args, open_capture)
    try:
        app = VisionApp(source, args.rate, detector=args.detector)
        with contextlib.suppress(KeyboardInterrupt):
            asyncio.run(run(app, args.server))
    except CameraHung as error:
        logging.getLogger("vision").error("%s. Exiting, so vision can be started again.", error)
        logging.shutdown()
        # Leave at once: a normal exit would try to tidy up a camera that is
        # stuck, and could get stuck too. The supervisor restarts us (R-2).
        os._exit(1)
    finally:
        if not isinstance(source, SimulatedFloor):
            source.close()  # let go of the camera, and unlock its controls


if __name__ == "__main__":
    main()
