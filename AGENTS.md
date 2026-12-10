# AGENTS.md

Guidance for anyone, human or AI agent, contributing to this repository. Requirements live in `SPEC.md`. This file covers how we work.

## What we're building

A floor game for a science centre that is also a lesson in how computers see. Code that's easy to explain is part of the product.

## Principles

1. **Readable over clever.** Students and volunteers should be able to follow the code. Prefer plain names, short functions and comments that explain why.
2. **Respect the boundaries.** Vision reports what it sees and nothing more. The game owns calibration, interpretation and rules. The server only relays and stores configuration. Do not leak logic across these lines.
3. **The contract is the seam.** Components talk only through the message contract (`SPEC.md` section 6). Do not change it without updating the spec and the contract tests in the same change.
4. **Privacy is not negotiable.** Never write camera frames to disk, never send them off the machine, and never add logging that captures images.
5. **It runs unsupervised.** Assume nobody is watching. Handle disconnects, empty floors and bad input without crashing.
6. **Working before polished.** Presentation (visuals, explainer content, panel UI) will change after feedback from the science centre. Keep it simple and easy to replace.
7. **Small, reviewable changes.** One concern per pull request.

## Guardrails

- Every change comes with tests. Contract, calibration, detectors and mode logic all have automated tests (`SPEC.md` D-2).
- CI must pass before merge.
- Develop against stand-in inputs (mouse, bots, recorded clips). A ceiling camera is not required to contribute.
- If the spec is ambiguous or wrong, raise it and update `SPEC.md` rather than quietly working around it.
- No new dependencies without a reason stated in the pull request.

## Commands

To be filled in once tooling exists: install, run each component, run tests, lint.
