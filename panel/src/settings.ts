/**
 * The settings form (SPEC.md C-4b): filling it from the server's settings,
 * checking what staff typed, and working out which settings changed.
 *
 * The limits here match contract/schemas/common.schema.json. The server
 * checks them again, so these checks are only for clear messages.
 */
import type { CameraChoice, ExhibitSettings, ExhibitSettingsChange } from "@blsc/contract";

/** What the form fields hold: text, exactly as typed. */
export interface SettingsForm {
  /** See `cameraValue`. Empty when nobody has chosen one. */
  camera: string;
  live_image: string;
  floor_width: string;
  floor_height: string;
  floor_rotation: string;
  tape_color: string;
  explain_rate: string;
  track_point: string;
  tutorial: string;
  /** A mode id, or empty when visitors choose. */
  locked_mode: string;
  floor_choices: string;
  sound: string;
  volume: string;
  threshold: string;
  min_area: string;
}

export type FieldName = keyof SettingsForm;

export const FIELDS: readonly FieldName[] = [
  "camera",
  "live_image",
  "floor_width",
  "floor_height",
  "floor_rotation",
  "tape_color",
  "explain_rate",
  "track_point",
  "tutorial",
  "locked_mode",
  "floor_choices",
  "sound",
  "volume",
  "threshold",
  "min_area",
];

export type FormErrors = Partial<Record<FieldName, string>>;

export type FormResult =
  { ok: true; settings: ExhibitSettings } | { ok: false; errors: FormErrors };

/** The live image choices (PR-4), with what each one means for visitors. */
export const LIVE_IMAGE_CHOICES: { value: ExhibitSettings["live_image"]; label: string }[] = [
  { value: "raw", label: "Camera picture as is" },
  { value: "blurred", label: "Blurred camera picture" },
  { value: "mask", label: "Detector mask only (no picture of people)" },
  { value: "hidden", label: "Not shown" },
];

/** The floor rotation choices, in degrees clockwise. */
export const FLOOR_ROTATION_CHOICES: {
  value: ExhibitSettings["floor_rotation"];
  label: string;
}[] = [
  { value: 0, label: "As the camera sees it" },
  { value: 90, label: "A quarter turn clockwise" },
  { value: 180, label: "Upside down" },
  { value: 270, label: "A quarter turn anticlockwise" },
];

/** Which part of a person is tracked. */
export const TRACK_POINT_CHOICES: { value: ExhibitSettings["track_point"]; label: string }[] = [
  { value: "middle", label: "Their middle (camera looks straight down)" },
  { value: "feet", label: "Their feet (camera at an angle)" },
];

/** Choices for a setting that is on or off. */
export const ON_OFF_CHOICES = [
  { value: "on", label: "On" },
  { value: "off", label: "Off" },
] as const;

export const SOUND_CHOICES = [
  { value: "on", label: "On" },
  { value: "off", label: "Muted" },
] as const;

/**
 * The mode that checks markers line up with people. Visitors never see it, so
 * it isn't offered as a game. The game's status doesn't say which modes are
 * hidden, so the panel names it here.
 */
export const MARKER_CHECK_MODE = "dots";

/** Which game to lock the exhibit to (SH-10): the games, and whatever is locked now. */
export function lockChoices(
  modes: readonly { id: string; name: string }[],
  locked: string | null,
): { value: string; label: string }[] {
  const choices = modes
    .filter(({ id }) => id !== MARKER_CHECK_MODE || id === locked)
    .map(({ id, name }) => ({ value: id, label: `Only ${name}` }));
  if (locked !== null && !modes.some(({ id }) => id === locked)) {
    choices.push({ value: locked, label: `Only ${locked} (not found)` });
  }
  return [{ value: "", label: "Visitors choose" }, ...choices];
}

/** A camera as a dropdown value, which has to be text. Empty for none chosen. */
export function cameraValue(camera: CameraChoice | null): string {
  return camera ? JSON.stringify([camera.index, camera.name]) : "";
}

function readCamera(value: string): CameraChoice | null | undefined {
  if (value === "") return null;
  try {
    const [index, name] = JSON.parse(value) as [unknown, unknown];
    return typeof index === "number" && typeof name === "string" ? { index, name } : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The cameras to choose from (P-13): the ones vision lists, and whatever is
 * chosen now. Vision goes by the name if a camera's number has changed, so the
 * chosen one is matched the same way here.
 */
export function cameraChoices(
  cameras: readonly CameraChoice[],
  chosen: CameraChoice | null,
): { value: string; label: string }[] {
  const inUse =
    chosen &&
    (cameras.find(({ index, name }) => index === chosen.index && name === chosen.name) ??
      cameras.find(({ name }) => name === chosen.name));
  const choices = cameras.map((camera) => {
    const twins = cameras.filter(({ name }) => name === camera.name).length > 1;
    return {
      value: cameraValue(camera === inUse ? chosen : camera),
      label: twins ? `${camera.name} (camera ${camera.index})` : camera.name,
    };
  });
  if (!chosen) return [{ value: "", label: "Not chosen yet" }, ...choices];
  if (!inUse) {
    choices.unshift({ value: cameraValue(chosen), label: `${chosen.name} (not plugged in)` });
  }
  return choices;
}

export function toForm(settings: ExhibitSettings): SettingsForm {
  return {
    camera: cameraValue(settings.camera),
    live_image: settings.live_image,
    floor_width: String(settings.floor.width),
    floor_height: String(settings.floor.height),
    floor_rotation: String(settings.floor_rotation),
    tape_color: settings.tape_color,
    explain_rate: String(settings.explain_rate),
    track_point: settings.track_point,
    tutorial: settings.tutorial ? "on" : "off",
    locked_mode: settings.locked_mode ?? "",
    floor_choices: settings.floor_choices ? "on" : "off",
    sound: settings.sound ? "on" : "off",
    volume: String(settings.volume),
    threshold: String(settings.background.threshold),
    min_area: String(settings.background.min_area),
  };
}

/** Check the form. Every problem is reported at once, next to its field. */
export function readForm(form: SettingsForm): FormResult {
  const errors: FormErrors = {};

  const camera = readCamera(form.camera);
  if (camera === undefined) errors.camera = "Choose a camera from the list.";

  const liveImage = LIVE_IMAGE_CHOICES.find((c) => c.value === form.live_image)?.value;
  if (!liveImage) errors.live_image = "Choose how the camera image may appear.";

  const rotation = FLOOR_ROTATION_CHOICES.find(
    (c) => String(c.value) === form.floor_rotation,
  )?.value;
  if (rotation === undefined) errors.floor_rotation = "Choose how to turn the floor picture.";

  const trackPoint = TRACK_POINT_CHOICES.find((c) => c.value === form.track_point)?.value;
  if (!trackPoint) errors.track_point = "Choose which part of a person to track.";

  const width = number(form, "floor_width", errors, { above: 0, max: 100 });
  const height = number(form, "floor_height", errors, { above: 0, max: 100 });
  const rate = number(form, "explain_rate", errors, { above: 0, max: 15 });
  const threshold = number(form, "threshold", errors, { min: 1, max: 255, whole: true });
  const minArea = number(form, "min_area", errors, { min: 0, max: 0.5 });

  const volume = number(form, "volume", errors, { min: 0, max: 100, whole: true });

  const color = form.tape_color.trim();
  if (!/^#[0-9a-fA-F]{6}$/.test(color)) errors.tape_color = "Use a colour like #0050ff.";

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    settings: {
      camera: camera!,
      live_image: liveImage!,
      floor: { width: width!, height: height! },
      floor_rotation: rotation!,
      tape_color: color.toLowerCase(),
      explain_rate: rate!,
      track_point: trackPoint!,
      tutorial: form.tutorial === "on",
      locked_mode: form.locked_mode || null,
      floor_choices: form.floor_choices === "on",
      sound: form.sound === "on",
      volume: volume!,
      background: { threshold: threshold!, min_area: minArea! },
    },
  };
}

/**
 * The settings that differ from the current ones, ready for update_settings.
 * Each top-level setting is sent whole (floor and background included),
 * because the server replaces each one whole.
 */
export function changedSettings(
  current: ExhibitSettings,
  edited: ExhibitSettings,
): ExhibitSettingsChange {
  const change: Record<string, unknown> = {};
  for (const key of Object.keys(edited) as (keyof ExhibitSettings)[]) {
    if (!sameValue(current[key], edited[key])) change[key] = edited[key];
  }
  return change as ExhibitSettingsChange;
}

/** Compare two setting values. Settings are plain numbers, strings and small objects. */
function sameValue(a: unknown, b: unknown): boolean {
  if (typeof a === "string" && typeof b === "string") return a.toLowerCase() === b.toLowerCase();
  if (typeof a === "object" && a !== null && typeof b === "object" && b !== null) {
    const keysA = Object.keys(a);
    const keysB = Object.keys(b);
    return (
      keysA.length === keysB.length &&
      keysA.every((k) =>
        sameValue((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]),
      )
    );
  }
  return a === b;
}

export type FieldChange =
  { ok: true; change: ExhibitSettingsChange } | { ok: false; error: string };

/** What to send when staff change one field. The change is empty if it's the same as before. */
export function changeField(current: ExhibitSettings, field: FieldName, text: string): FieldChange {
  const result = readForm({ ...toForm(current), [field]: text });
  if (!result.ok) return { ok: false, error: result.errors[field] ?? "Can't save this setting." };
  return { ok: true, change: changedSettings(current, result.settings) };
}

interface Limits {
  /** Smallest allowed value. */
  min?: number;
  /** The value must be greater than this. */
  above?: number;
  max: number;
  whole?: boolean;
}

/** Read one number field, or record why it isn't valid. */
function number(
  form: SettingsForm,
  field: FieldName,
  errors: FormErrors,
  limits: Limits,
): number | undefined {
  const text = form[field].trim();
  const value = Number(text);
  if (text === "" || !Number.isFinite(value)) {
    errors[field] = "Enter a number.";
    return undefined;
  }
  if (limits.whole && !Number.isInteger(value)) {
    errors[field] = "Enter a whole number.";
  } else if (limits.min !== undefined && (value < limits.min || value > limits.max)) {
    errors[field] = `Enter a number from ${limits.min} to ${limits.max}.`;
  } else if (limits.above !== undefined && (value <= limits.above || value > limits.max)) {
    errors[field] = `Enter a number above ${limits.above} and up to ${limits.max}.`;
  } else {
    return value;
  }
  return undefined;
}
