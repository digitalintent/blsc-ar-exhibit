/**
 * How long things take in the shell, in seconds. First guesses from
 * docs/shell-design.md ("Starting values"), kept together so they're easy to
 * tune on site.
 */

/** Someone must be on the floor this long to leave attract. */
export const STEP_ON_SECONDS = 0.5;
/** The tutorial moves on by itself after this long. */
export const TUTORIAL_SECONDS = 30;
/** With no game chosen for this long, the lobby picks the next one. */
export const LOBBY_SECONDS = 60;
export const INTRO_SECONDS = 5;
export const WRAP_UP_SECONDS = 10;

/** With nobody on the floor, the tutorial, lobby and intro go back to attract after this long. */
export const MENU_EMPTY_SECONDS = 5;
/** With nobody on the floor, a game pauses after this long and starts counting down. */
export const GAME_EMPTY_SECONDS = 3;
/** The countdown, before a game everyone has left goes to its wrap-up. */
export const LEAVING_SECONDS = 10;
/** After staff start something on an empty floor, people get this long to step on. */
export const STAFF_STEP_ON_SECONDS = 30;
/** A game paused by a lost camera carries on if it's back within this long. */
export const CAMERA_BACK_WITHIN_SECONDS = 30;

/**
 * When the camera comes back, wait this long to see whether anyone is still
 * there. The first picture or two can miss people.
 */
export const LOOK_FOR_PEOPLE_SECONDS = 1;

/**
 * After the page loads, give vision this long to send its first detections
 * before saying the camera is lost. A reload shouldn't flash that screen.
 */
export const FIRST_DETECTIONS_WITHIN_SECONDS = 5;

/** Standing in a circle this long chooses it. It drains at the same speed. */
export const DWELL_SECONDS = 2;
/** The red ring goes back to its spot after losing its wearer for this long. */
export const RING_LOST_SECONDS = 2;

/** With choosing on the floor turned off, the tutorial and lobby move on sooner. */
export const TUTORIAL_WITHOUT_CHOICES_SECONDS = 10;
export const LOBBY_WITHOUT_CHOICES_SECONDS = 8;
