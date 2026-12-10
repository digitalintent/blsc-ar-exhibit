"""Simulated people wandering around the floor (SPEC.md D-1).

Lets the whole system run without a camera. People drift around and bounce
off the edges of the image. Positions are normalized image coordinates, the
same as a real detector reports.
"""

import random
from dataclasses import dataclass

# How fast simulated people move, in image widths per second.
MAX_SPEED = 0.15


@dataclass
class Person:
    x: float
    y: float
    vx: float
    vy: float


class SimulatedFloor:
    """A few people moving around. Call `step` once per frame."""

    def __init__(self, people: int, rng: random.Random | None = None) -> None:
        self.rng = rng or random.Random()
        self.people = [self._random_person() for _ in range(people)]

    def step(self, seconds: float) -> list[dict]:
        """Move everyone forward in time and return their detections."""
        for person in self.people:
            person.x, person.vx = _move(person.x, person.vx, seconds)
            person.y, person.vy = _move(person.y, person.vy, seconds)
            # Wander: nudge direction a little now and then.
            if self.rng.random() < 0.02:
                person.vx, person.vy = self._random_velocity()
        return [
            {"kind": "person", "x": round(p.x, 4), "y": round(p.y, 4), "confidence": None}
            for p in self.people
        ]

    def _random_person(self) -> Person:
        return Person(self.rng.random(), self.rng.random(), *self._random_velocity())

    def _random_velocity(self) -> tuple[float, float]:
        return (
            self.rng.uniform(-MAX_SPEED, MAX_SPEED),
            self.rng.uniform(-MAX_SPEED, MAX_SPEED),
        )


def _move(position: float, velocity: float, seconds: float) -> tuple[float, float]:
    """Move along one axis, bouncing off 0 and 1."""
    position += velocity * seconds
    if position < 0:
        return -position, -velocity
    if position > 1:
        return 2 - position, -velocity
    return position, velocity
