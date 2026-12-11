"""Background subtraction: learn the empty floor, then look for what changed (SPEC.md V-4).

The idea in four steps:

1. Learn. While the floor is empty, average a few frames into a picture of
   the empty floor: the "background".
2. Compare. For each new frame, measure how different every pixel is from
   the background. Pixels that changed by more than `threshold` (an exhibit
   setting) are marked as "something is here".
3. Tidy. Remove tiny specks of noise from the marks and fill small holes.
4. Group. Neighbouring marked pixels form blobs. Each blob big enough
   (`min_area`, another setting) is reported as a person at its centre.

It works on a copy of the frame shrunk to WORK_WIDTH pixels wide. People
are big compared with a pixel, so nothing is lost, and it is many times
quicker on a modest computer.

Two things make it cope with a real room:

- Lighting. If the whole room gets a little brighter or darker, every pixel
  changes. Before comparing, we measure the typical (median) colour of both
  pictures and scale the background to match, so only real changes stand out.
- Slow drift. Where nothing is detected, the background very slowly follows
  the camera, so it keeps up with gradual changes such as daylight. Where
  something is detected it does not change at all, so a person standing still
  never fades into the floor. An object left behind stays too, until staff
  press "re-learn background" (SPEC.md V-5).
"""

import logging

import cv2
import numpy as np

from vision.detectors.base import Detector, as_bgr, blob_centres

log = logging.getLogger("vision")

# How many frames to average into the empty floor. One second at 30 frames
# per second: long enough to smooth out camera noise.
LEARN_FRAMES = 30

# How quickly the background follows slow changes where nothing is detected:
# each frame moves it this fraction of the way towards what the camera sees.
# At 30 frames per second that takes about half a minute.
ADAPT_RATE = 0.001

# Frames are shrunk to this width before anything else. Positions are
# reported as fractions of the image, so this doesn't change them.
WORK_WIDTH = 320

# Blur size in pixels. A light blur first means single noisy pixels can't
# look like a change.
BLUR = (5, 5)


class BackgroundDetector(Detector):
    name = "background"

    def __init__(self, settings: dict) -> None:
        super().__init__(settings)
        self.background: np.ndarray | None = None
        self._learning_total: np.ndarray | None = None
        self._learned_frames = 0

    def relearn(self) -> bool:
        """Forget the empty floor and learn it again from the next frames."""
        self.background = None
        self._learning_total = None
        self._learned_frames = 0
        return True

    def status_note(self) -> str | None:
        if self.background is None:
            return f"learning the empty floor ({self._learned_frames} of {LEARN_FRAMES} frames)"
        return None

    def detect(self, frame: np.ndarray) -> list[dict]:
        image = smooth(frame)
        if self.background is not None and image.shape != self.background.shape:
            log.warning("The frame size changed, so re-learning the empty floor")
            self.relearn()
        if self.background is None:
            # Nobody can be found until we know what the empty floor looks like.
            self._learn(image)
            return []

        gain = lighting_gain(image, self.background)
        mask = self._changed(image, gain)
        self._follow_slow_changes(image, gain, mask)
        return blob_centres(mask, self.settings["background"]["min_area"])

    def explain(self, frame: np.ndarray, detections: list[dict]) -> np.ndarray:
        """The changed pixels, as `detect` sees them (all empty while learning).

        The mask is WORK_WIDTH pixels wide; vision stretches it to fit.
        """
        image = smooth(frame)
        if self.background is None or image.shape != self.background.shape:
            return np.zeros(image.shape[:2], dtype=np.uint8)
        return self._changed(image, lighting_gain(image, self.background))

    def _learn(self, image: np.ndarray) -> None:
        """Add one frame to the average of the empty floor."""
        if self._learning_total is None or self._learning_total.shape != image.shape:
            self._learning_total = np.zeros_like(image)
            self._learned_frames = 0
        self._learning_total += image
        self._learned_frames += 1
        if self._learned_frames >= LEARN_FRAMES:
            self.background = self._learning_total / self._learned_frames
            self._learning_total = None
            log.info("Learned the empty floor")

    def _changed(self, image: np.ndarray, gain: np.ndarray) -> np.ndarray:
        """255 where the frame differs from the empty floor, 0 elsewhere."""
        assert self.background is not None
        expected = self.background * gain
        # How much each pixel changed, in whichever colour channel changed most.
        # A red shirt on a grey floor may barely change brightness, but it
        # changes the red channel a lot.
        blue, green, red = cv2.split(cv2.absdiff(image, expected))
        difference = cv2.max(cv2.max(blue, green), red)
        threshold = self.settings["background"]["threshold"]
        _, mask = cv2.threshold(difference, threshold, 255, cv2.THRESH_BINARY)
        return tidy(mask.astype(np.uint8))

    def _follow_slow_changes(self, image: np.ndarray, gain: np.ndarray, mask: np.ndarray) -> None:
        """Nudge the background towards the frame, but only where nothing was found."""
        assert self.background is not None
        # Stay well clear of people: their blurry edges are not floor.
        near_something = cv2.dilate(mask, kernel_for(mask), iterations=2)
        floor_only = cv2.bitwise_not(near_something)
        # Divide out the room's overall lighting, which `lighting_gain` handles.
        target = image / gain
        # OpenCV's accumulateWeighted does, for each pixel where floor_only is set:
        #     background = (1 - ADAPT_RATE) * background + ADAPT_RATE * target
        cv2.accumulateWeighted(target, self.background, ADAPT_RATE, mask=floor_only)


def smooth(frame: np.ndarray) -> np.ndarray:
    """The frame shrunk, lightly blurred and as decimals, ready to compare."""
    frame = as_bgr(frame)
    height, width = frame.shape[:2]
    if width > WORK_WIDTH:
        work_height = max(1, round(height * WORK_WIDTH / width))
        frame = cv2.resize(frame, (WORK_WIDTH, work_height), interpolation=cv2.INTER_AREA)
    return cv2.GaussianBlur(frame, BLUR, 0).astype(np.float32)


def lighting_gain(image: np.ndarray, background: np.ndarray) -> np.ndarray:
    """How much brighter the room is now than when the floor was learned, per colour.

    Uses the median, the middle value, of each colour channel. People cover
    only a small part of the floor, so the median is the floor's colour and
    people don't change it. 1.0 means no change, 1.1 means 10% brighter.
    """
    # Every 8th pixel is plenty for a typical value, and much quicker.
    now = np.median(image[::8, ::8].reshape(-1, 3), axis=0)
    learned = np.median(background[::8, ::8].reshape(-1, 3), axis=0)
    # +1 so a black floor can't divide by zero.
    return ((now + 1) / (learned + 1)).astype(np.float32)


def tidy(mask: np.ndarray) -> np.ndarray:
    """Remove specks and fill small holes in a mask.

    "Opening" shrinks every marked area a little and grows it back, so specks
    smaller than the brush disappear. "Closing" does the opposite, so small
    gaps inside a person (a stripe on a shirt that matches the floor) fill in.
    """
    kernel = kernel_for(mask)
    mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, kernel)
    return cv2.morphologyEx(mask, cv2.MORPH_CLOSE, kernel)


def kernel_for(mask: np.ndarray) -> np.ndarray:
    """A round brush for tidying, scaled to the image: 3 pixels across at 320 wide.

    Small on purpose: a bigger brush would also close the gap between two
    people standing side by side, and they'd be counted as one.
    """
    size = max(3, mask.shape[1] // 100) | 1  # | 1 makes it odd, so it has a middle
    return cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (size, size))
