"""Vision component for the BLSC floor game (SPEC.md 7.1).

Vision reports what the active detector sees, in normalized image
coordinates. It knows nothing about the floor, the game or how the camera
is mounted. All interpretation happens in the game.
"""

CONTRACT_VERSION = 0
"""Contract version carried in every message as "v" (SPEC.md C-2)."""
