// GENERATED FILE. Do not edit by hand.
// Source: contract/schemas/*.schema.json. Regenerate: pnpm --filter @blsc/contract generate

/**
 * The four tape corners of the play area in the camera image, in order: top left, top right, bottom right, bottom left (as seen in the image).
 *
 * @minItems 4
 * @maxItems 4
 */
export type Corners = [Point, Point, Point, Point];
/**
 * A point in the camera image, normalized 0 to 1, origin top left: [x, y].
 *
 * @minItems 2
 * @maxItems 2
 *
 * Items: A number from 0 to 1.
 */
export type Point = [number, number];
/**
 * Image width and height in pixels: [width, height].
 *
 * @minItems 2
 * @maxItems 2
 */
export type FrameSize = [number, number];

/**
 * Every message type in the contract, keyed by its `type`.
 */
export interface ContractMessages {
  auth: Auth;
  auth_result: AuthResult;
  connections: Connections;
  corners_result: CornersResult;
  detections: Detections;
  error: ErrorMessage;
  explain_frame: ExplainFrame;
  hello: Hello;
  relearn_background: RelearnBackground;
  request_corners: RequestCorners;
  reset_mode: ResetMode;
  set_calibration: SetCalibration;
  set_detector: SetDetector;
  set_explain_view: SetExplainView;
  set_mode: SetMode;
  settings: Settings;
  status: Status;
  update_settings: UpdateSettings;
}
/**
 * Staff log in on the operator panel. The server checks the password and replies with auth_result. Only logged-in panels receive camera-derived images and may change settings (SPEC.md P-6). Panel → server.
 */
export interface Auth {
  /**
   * Contract version (SPEC.md C-2). Changes within a version are additive only.
   */
  v: 0;
  type: "auth";
  /**
   * The staff password (the server's PANEL_PASSWORD).
   */
  password: string;
}
/**
 * Whether an auth attempt succeeded (SPEC.md P-6). Server → the panel that sent auth.
 */
export interface AuthResult {
  /**
   * Contract version (SPEC.md C-2). Changes within a version are additive only.
   */
  v: 0;
  type: "auth_result";
  ok: boolean;
  /**
   * Why login failed, when ok is false.
   */
  message?: string;
}
/**
 * Which components are connected to the server, and each one's latest status message. Sent whenever this changes and at least every 2 seconds (S-4). Server → panel.
 */
export interface Connections {
  /**
   * Contract version (SPEC.md C-2). Changes within a version are additive only.
   */
  v: 0;
  type: "connections";
  /**
   * Seconds since the Unix epoch, with fractions.
   */
  t: number;
  components: {
    /**
     * Which component a client is. 'tool' covers developer stand-ins such as bots or the mouse source.
     */
    component: "vision" | "game" | "panel" | "server" | "tool";
    name?: string;
    connected: boolean;
    /**
     * Seconds since the Unix epoch, with fractions.
     */
    last_seen?: number;
    status?: Status;
  }[];
}
/**
 * Heartbeat and status report. Each component sends one at least every 2 seconds. The server uses it to report component health to the operator panel (S-4, P-5). Any client → server → panel.
 */
export interface Status {
  /**
   * Contract version (SPEC.md C-2). Changes within a version are additive only.
   */
  v: 0;
  type: "status";
  /**
   * Seconds since the Unix epoch, with fractions.
   */
  t: number;
  /**
   * Which component a client is. 'tool' covers developer stand-ins such as bots or the mouse source.
   */
  component: "vision" | "game" | "panel" | "server" | "tool";
  /**
   * True if the component is working normally.
   */
  ok: boolean;
  /**
   * Short human-readable explanation, especially when ok is false.
   */
  message?: string;
  /**
   * Vision only. Whether the frame source (camera or clip) is delivering frames.
   */
  camera_connected?: boolean;
  /**
   * Vision only. Whether exposure, focus and white balance could be locked (V-2).
   */
  camera_controls_locked?: boolean;
  /**
   * A short machine-readable name for a mode or detector, e.g. 'background' or 'constellation'.
   */
  detector?: string;
  /**
   * Vision only. Detectors available to switch to.
   *
   * Items: A short machine-readable name for a mode or detector, e.g. 'background' or 'constellation'.
   */
  detectors?: string[];
  /**
   * Vision only. Detections messages sent per second, averaged.
   */
  detection_rate?: number;
  /**
   * A short machine-readable name for a mode or detector, e.g. 'background' or 'constellation'.
   */
  mode?: string;
  /**
   * Game only. Modes available to switch to, with their metadata (G-2).
   */
  modes?: {
    /**
     * A short machine-readable name for a mode or detector, e.g. 'background' or 'constellation'.
     */
    id: string;
    name: string;
    category: "cooperative" | "competitive" | "game" | "puzzle";
    description?: string;
  }[];
  /**
   * Game only. Whether the how-it-works view is showing.
   */
  explain_view?: boolean;
}
/**
 * The tape corners vision found, or null with a reason if it could not find all four (V-7). Staff then accept (send set_calibration) or reject on the panel (P-4). Vision → panel and game.
 */
export interface CornersResult {
  /**
   * Contract version (SPEC.md C-2). Changes within a version are additive only.
   */
  v: 0;
  type: "corners_result";
  /**
   * Seconds since the Unix epoch, with fractions.
   */
  t: number;
  corners: Corners | null;
  /**
   * Why corners could not be found, when corners is null. With corners, a warning that they are a best guess staff should check.
   */
  message?: string;
  /**
   * When corners is null or a best guess: the patches of tape colour vision saw, so staff can see which corners it found and which it didn't. 'corner' is a clear corner, 'unclear' is a patch that isn't corner-shaped (or something else of that colour), 'small' is too small to count.
   *
   * @maxItems 12
   */
  marks?:
    | []
    | [
        {
          /**
           * A number from 0 to 1.
           */
          x: number;
          /**
           * A number from 0 to 1.
           */
          y: number;
          kind: "corner" | "unclear" | "small";
        }
      ]
    | [
        {
          /**
           * A number from 0 to 1.
           */
          x: number;
          /**
           * A number from 0 to 1.
           */
          y: number;
          kind: "corner" | "unclear" | "small";
        },
        {
          /**
           * A number from 0 to 1.
           */
          x: number;
          /**
           * A number from 0 to 1.
           */
          y: number;
          kind: "corner" | "unclear" | "small";
        }
      ]
    | [
        {
          /**
           * A number from 0 to 1.
           */
          x: number;
          /**
           * A number from 0 to 1.
           */
          y: number;
          kind: "corner" | "unclear" | "small";
        },
        {
          /**
           * A number from 0 to 1.
           */
          x: number;
          /**
           * A number from 0 to 1.
           */
          y: number;
          kind: "corner" | "unclear" | "small";
        },
        {
          /**
           * A number from 0 to 1.
           */
          x: number;
          /**
           * A number from 0 to 1.
           */
          y: number;
          kind: "corner" | "unclear" | "small";
        }
      ]
    | [
        {
          /**
           * A number from 0 to 1.
           */
          x: number;
          /**
           * A number from 0 to 1.
           */
          y: number;
          kind: "corner" | "unclear" | "small";
        },
        {
          /**
           * A number from 0 to 1.
           */
          x: number;
          /**
           * A number from 0 to 1.
           */
          y: number;
          kind: "corner" | "unclear" | "small";
        },
        {
          /**
           * A number from 0 to 1.
           */
          x: number;
          /**
           * A number from 0 to 1.
           */
          y: number;
          kind: "corner" | "unclear" | "small";
        },
        {
          /**
           * A number from 0 to 1.
           */
          x: number;
          /**
           * A number from 0 to 1.
           */
          y: number;
          kind: "corner" | "unclear" | "small";
        }
      ]
    | [
        {
          /**
           * A number from 0 to 1.
           */
          x: number;
          /**
           * A number from 0 to 1.
           */
          y: number;
          kind: "corner" | "unclear" | "small";
        },
        {
          /**
           * A number from 0 to 1.
           */
          x: number;
          /**
           * A number from 0 to 1.
           */
          y: number;
          kind: "corner" | "unclear" | "small";
        },
        {
          /**
           * A number from 0 to 1.
           */
          x: number;
          /**
           * A number from 0 to 1.
           */
          y: number;
          kind: "corner" | "unclear" | "small";
        },
        {
          /**
           * A number from 0 to 1.
           */
          x: number;
          /**
           * A number from 0 to 1.
           */
          y: number;
          kind: "corner" | "unclear" | "small";
        },
        {
          /**
           * A number from 0 to 1.
           */
          x: number;
          /**
           * A number from 0 to 1.
           */
          y: number;
          kind: "corner" | "unclear" | "small";
        }
      ]
    | [
        {
          /**
           * A number from 0 to 1.
           */
          x: number;
          /**
           * A number from 0 to 1.
           */
          y: number;
          kind: "corner" | "unclear" | "small";
        },
        {
          /**
           * A number from 0 to 1.
           */
          x: number;
          /**
           * A number from 0 to 1.
           */
          y: number;
          kind: "corner" | "unclear" | "small";
        },
        {
          /**
           * A number from 0 to 1.
           */
          x: number;
          /**
           * A number from 0 to 1.
           */
          y: number;
          kind: "corner" | "unclear" | "small";
        },
        {
          /**
           * A number from 0 to 1.
           */
          x: number;
          /**
           * A number from 0 to 1.
           */
          y: number;
          kind: "corner" | "unclear" | "small";
        },
        {
          /**
           * A number from 0 to 1.
           */
          x: number;
          /**
           * A number from 0 to 1.
           */
          y: number;
          kind: "corner" | "unclear" | "small";
        },
        {
          /**
           * A number from 0 to 1.
           */
          x: number;
          /**
           * A number from 0 to 1.
           */
          y: number;
          kind: "corner" | "unclear" | "small";
        }
      ]
    | [
        {
          /**
           * A number from 0 to 1.
           */
          x: number;
          /**
           * A number from 0 to 1.
           */
          y: number;
          kind: "corner" | "unclear" | "small";
        },
        {
          /**
           * A number from 0 to 1.
           */
          x: number;
          /**
           * A number from 0 to 1.
           */
          y: number;
          kind: "corner" | "unclear" | "small";
        },
        {
          /**
           * A number from 0 to 1.
           */
          x: number;
          /**
           * A number from 0 to 1.
           */
          y: number;
          kind: "corner" | "unclear" | "small";
        },
        {
          /**
           * A number from 0 to 1.
           */
          x: number;
          /**
           * A number from 0 to 1.
           */
          y: number;
          kind: "corner" | "unclear" | "small";
        },
        {
          /**
           * A number from 0 to 1.
           */
          x: number;
          /**
           * A number from 0 to 1.
           */
          y: number;
          kind: "corner" | "unclear" | "small";
        },
        {
          /**
           * A number from 0 to 1.
           */
          x: number;
          /**
           * A number from 0 to 1.
           */
          y: number;
          kind: "corner" | "unclear" | "small";
        },
        {
          /**
           * A number from 0 to 1.
           */
          x: number;
          /**
           * A number from 0 to 1.
           */
          y: number;
          kind: "corner" | "unclear" | "small";
        }
      ]
    | [
        {
          /**
           * A number from 0 to 1.
           */
          x: number;
          /**
           * A number from 0 to 1.
           */
          y: number;
          kind: "corner" | "unclear" | "small";
        },
        {
          /**
           * A number from 0 to 1.
           */
          x: number;
          /**
           * A number from 0 to 1.
           */
          y: number;
          kind: "corner" | "unclear" | "small";
        },
        {
          /**
           * A number from 0 to 1.
           */
          x: number;
          /**
           * A number from 0 to 1.
           */
          y: number;
          kind: "corner" | "unclear" | "small";
        },
        {
          /**
           * A number from 0 to 1.
           */
          x: number;
          /**
           * A number from 0 to 1.
           */
          y: number;
          kind: "corner" | "unclear" | "small";
        },
        {
          /**
           * A number from 0 to 1.
           */
          x: number;
          /**
           * A number from 0 to 1.
           */
          y: number;
          kind: "corner" | "unclear" | "small";
        },
        {
          /**
           * A number from 0 to 1.
           */
          x: number;
          /**
           * A number from 0 to 1.
           */
          y: number;
          kind: "corner" | "unclear" | "small";
        },
        {
          /**
           * A number from 0 to 1.
           */
          x: number;
          /**
           * A number from 0 to 1.
           */
          y: number;
          kind: "corner" | "unclear" | "small";
        },
        {
          /**
           * A number from 0 to 1.
           */
          x: number;
          /**
           * A number from 0 to 1.
           */
          y: number;
          kind: "corner" | "unclear" | "small";
        }
      ]
    | [
        {
          /**
           * A number from 0 to 1.
           */
          x: number;
          /**
           * A number from 0 to 1.
           */
          y: number;
          kind: "corner" | "unclear" | "small";
        },
        {
          /**
           * A number from 0 to 1.
           */
          x: number;
          /**
           * A number from 0 to 1.
           */
          y: number;
          kind: "corner" | "unclear" | "small";
        },
        {
          /**
           * A number from 0 to 1.
           */
          x: number;
          /**
           * A number from 0 to 1.
           */
          y: number;
          kind: "corner" | "unclear" | "small";
        },
        {
          /**
           * A number from 0 to 1.
           */
          x: number;
          /**
           * A number from 0 to 1.
           */
          y: number;
          kind: "corner" | "unclear" | "small";
        },
        {
          /**
           * A number from 0 to 1.
           */
          x: number;
          /**
           * A number from 0 to 1.
           */
          y: number;
          kind: "corner" | "unclear" | "small";
        },
        {
          /**
           * A number from 0 to 1.
           */
          x: number;
          /**
           * A number from 0 to 1.
           */
          y: number;
          kind: "corner" | "unclear" | "small";
        },
        {
          /**
           * A number from 0 to 1.
           */
          x: number;
          /**
           * A number from 0 to 1.
           */
          y: number;
          kind: "corner" | "unclear" | "small";
        },
        {
          /**
           * A number from 0 to 1.
           */
          x: number;
          /**
           * A number from 0 to 1.
           */
          y: number;
          kind: "corner" | "unclear" | "small";
        },
        {
          /**
           * A number from 0 to 1.
           */
          x: number;
          /**
           * A number from 0 to 1.
           */
          y: number;
          kind: "corner" | "unclear" | "small";
        }
      ]
    | [
        {
          /**
           * A number from 0 to 1.
           */
          x: number;
          /**
           * A number from 0 to 1.
           */
          y: number;
          kind: "corner" | "unclear" | "small";
        },
        {
          /**
           * A number from 0 to 1.
           */
          x: number;
          /**
           * A number from 0 to 1.
           */
          y: number;
          kind: "corner" | "unclear" | "small";
        },
        {
          /**
           * A number from 0 to 1.
           */
          x: number;
          /**
           * A number from 0 to 1.
           */
          y: number;
          kind: "corner" | "unclear" | "small";
        },
        {
          /**
           * A number from 0 to 1.
           */
          x: number;
          /**
           * A number from 0 to 1.
           */
          y: number;
          kind: "corner" | "unclear" | "small";
        },
        {
          /**
           * A number from 0 to 1.
           */
          x: number;
          /**
           * A number from 0 to 1.
           */
          y: number;
          kind: "corner" | "unclear" | "small";
        },
        {
          /**
           * A number from 0 to 1.
           */
          x: number;
          /**
           * A number from 0 to 1.
           */
          y: number;
          kind: "corner" | "unclear" | "small";
        },
        {
          /**
           * A number from 0 to 1.
           */
          x: number;
          /**
           * A number from 0 to 1.
           */
          y: number;
          kind: "corner" | "unclear" | "small";
        },
        {
          /**
           * A number from 0 to 1.
           */
          x: number;
          /**
           * A number from 0 to 1.
           */
          y: number;
          kind: "corner" | "unclear" | "small";
        },
        {
          /**
           * A number from 0 to 1.
           */
          x: number;
          /**
           * A number from 0 to 1.
           */
          y: number;
          kind: "corner" | "unclear" | "small";
        },
        {
          /**
           * A number from 0 to 1.
           */
          x: number;
          /**
           * A number from 0 to 1.
           */
          y: number;
          kind: "corner" | "unclear" | "small";
        }
      ]
    | [
        {
          /**
           * A number from 0 to 1.
           */
          x: number;
          /**
           * A number from 0 to 1.
           */
          y: number;
          kind: "corner" | "unclear" | "small";
        },
        {
          /**
           * A number from 0 to 1.
           */
          x: number;
          /**
           * A number from 0 to 1.
           */
          y: number;
          kind: "corner" | "unclear" | "small";
        },
        {
          /**
           * A number from 0 to 1.
           */
          x: number;
          /**
           * A number from 0 to 1.
           */
          y: number;
          kind: "corner" | "unclear" | "small";
        },
        {
          /**
           * A number from 0 to 1.
           */
          x: number;
          /**
           * A number from 0 to 1.
           */
          y: number;
          kind: "corner" | "unclear" | "small";
        },
        {
          /**
           * A number from 0 to 1.
           */
          x: number;
          /**
           * A number from 0 to 1.
           */
          y: number;
          kind: "corner" | "unclear" | "small";
        },
        {
          /**
           * A number from 0 to 1.
           */
          x: number;
          /**
           * A number from 0 to 1.
           */
          y: number;
          kind: "corner" | "unclear" | "small";
        },
        {
          /**
           * A number from 0 to 1.
           */
          x: number;
          /**
           * A number from 0 to 1.
           */
          y: number;
          kind: "corner" | "unclear" | "small";
        },
        {
          /**
           * A number from 0 to 1.
           */
          x: number;
          /**
           * A number from 0 to 1.
           */
          y: number;
          kind: "corner" | "unclear" | "small";
        },
        {
          /**
           * A number from 0 to 1.
           */
          x: number;
          /**
           * A number from 0 to 1.
           */
          y: number;
          kind: "corner" | "unclear" | "small";
        },
        {
          /**
           * A number from 0 to 1.
           */
          x: number;
          /**
           * A number from 0 to 1.
           */
          y: number;
          kind: "corner" | "unclear" | "small";
        },
        {
          /**
           * A number from 0 to 1.
           */
          x: number;
          /**
           * A number from 0 to 1.
           */
          y: number;
          kind: "corner" | "unclear" | "small";
        }
      ]
    | [
        {
          /**
           * A number from 0 to 1.
           */
          x: number;
          /**
           * A number from 0 to 1.
           */
          y: number;
          kind: "corner" | "unclear" | "small";
        },
        {
          /**
           * A number from 0 to 1.
           */
          x: number;
          /**
           * A number from 0 to 1.
           */
          y: number;
          kind: "corner" | "unclear" | "small";
        },
        {
          /**
           * A number from 0 to 1.
           */
          x: number;
          /**
           * A number from 0 to 1.
           */
          y: number;
          kind: "corner" | "unclear" | "small";
        },
        {
          /**
           * A number from 0 to 1.
           */
          x: number;
          /**
           * A number from 0 to 1.
           */
          y: number;
          kind: "corner" | "unclear" | "small";
        },
        {
          /**
           * A number from 0 to 1.
           */
          x: number;
          /**
           * A number from 0 to 1.
           */
          y: number;
          kind: "corner" | "unclear" | "small";
        },
        {
          /**
           * A number from 0 to 1.
           */
          x: number;
          /**
           * A number from 0 to 1.
           */
          y: number;
          kind: "corner" | "unclear" | "small";
        },
        {
          /**
           * A number from 0 to 1.
           */
          x: number;
          /**
           * A number from 0 to 1.
           */
          y: number;
          kind: "corner" | "unclear" | "small";
        },
        {
          /**
           * A number from 0 to 1.
           */
          x: number;
          /**
           * A number from 0 to 1.
           */
          y: number;
          kind: "corner" | "unclear" | "small";
        },
        {
          /**
           * A number from 0 to 1.
           */
          x: number;
          /**
           * A number from 0 to 1.
           */
          y: number;
          kind: "corner" | "unclear" | "small";
        },
        {
          /**
           * A number from 0 to 1.
           */
          x: number;
          /**
           * A number from 0 to 1.
           */
          y: number;
          kind: "corner" | "unclear" | "small";
        },
        {
          /**
           * A number from 0 to 1.
           */
          x: number;
          /**
           * A number from 0 to 1.
           */
          y: number;
          kind: "corner" | "unclear" | "small";
        },
        {
          /**
           * A number from 0 to 1.
           */
          x: number;
          /**
           * A number from 0 to 1.
           */
          y: number;
          kind: "corner" | "unclear" | "small";
        }
      ];
}
/**
 * What the active detector found in one frame, in normalized image coordinates (SPEC.md C-3). Vision (or any stand-in source) → game. Detections have no identity between messages.
 */
export interface Detections {
  /**
   * Contract version (SPEC.md C-2). Changes within a version are additive only.
   */
  v: 0;
  type: "detections";
  /**
   * Seconds since the Unix epoch, with fractions.
   */
  t: number;
  /**
   * A short machine-readable name for a mode or detector, e.g. 'background' or 'constellation'.
   */
  detector: string;
  frame: FrameSize;
  detections: Detection[];
}
/**
 * One thing the detector found. May carry extra optional fields (e.g. size, id, angle); consumers must ignore fields they do not recognise.
 */
export interface Detection {
  /**
   * What was detected. Only 'person' is used for MVP; 'marker', 'hand' and 'keypoint' are reserved.
   */
  kind: "person" | "marker" | "hand" | "keypoint";
  /**
   * A number from 0 to 1.
   */
  x: number;
  /**
   * A number from 0 to 1.
   */
  y: number;
  /**
   * 0 to 1 for probabilistic detectors, null for rule-based ones.
   */
  confidence: number | null;
}
/**
 * The server rejected a message from this client, and why. Clients show or log it and never reply to it. Server → one client. (Titled error_message so the generated TypeScript type does not shadow the built-in Error.)
 */
export interface ErrorMessage {
  /**
   * Contract version (SPEC.md C-2). Changes within a version are additive only.
   */
  v: 0;
  type: "error";
  /**
   * What went wrong, in plain language.
   */
  message: string;
  /**
   * The type of the rejected message, if it had a known one.
   */
  rejected_type?: string;
}
/**
 * A small image showing how the active detector sees the scene, for the how-it-works view (SPEC.md C-4a, G-9). Sent only while the view is on, at a low rate. The live-image privacy setting (PR-4) is applied before encoding. Never written to disk. Vision → game, and authenticated panels only.
 */
export interface ExplainFrame {
  /**
   * Contract version (SPEC.md C-2). Changes within a version are additive only.
   */
  v: 0;
  type: "explain_frame";
  /**
   * Seconds since the Unix epoch, with fractions.
   */
  t: number;
  /**
   * A short machine-readable name for a mode or detector, e.g. 'background' or 'constellation'.
   */
  detector: string;
  frame: FrameSize;
  format: "jpeg";
  /**
   * The encoded image, base64.
   */
  image: string;
}
/**
 * Sent by every client as its first message after connecting, so the server knows which component it is. Any client → server.
 */
export interface Hello {
  /**
   * Contract version (SPEC.md C-2). Changes within a version are additive only.
   */
  v: 0;
  type: "hello";
  /**
   * Which component a client is. 'tool' covers developer stand-ins such as bots or the mouse source.
   */
  component: "vision" | "game" | "panel" | "server" | "tool";
  /**
   * Optional human-readable name, e.g. 'bots' or 'staff phone'.
   */
  name?: string;
}
/**
 * Re-learn the empty floor, e.g. after a lighting change or an object left on the floor (V-5, P-3). The floor should be empty when this is sent. Panel → vision.
 */
export interface RelearnBackground {
  /**
   * Contract version (SPEC.md C-2). Changes within a version are additive only.
   */
  v: 0;
  type: "relearn_background";
}
/**
 * Ask vision to find the four tape corners in the current frame (V-7, P-4). Vision answers with corners_result. Panel → vision.
 */
export interface RequestCorners {
  /**
   * Contract version (SPEC.md C-2). Changes within a version are additive only.
   */
  v: 0;
  type: "request_corners";
}
/**
 * Restart the current mode from the beginning (P-2). Panel → game.
 */
export interface ResetMode {
  /**
   * Contract version (SPEC.md C-2). Changes within a version are additive only.
   */
  v: 0;
  type: "reset_mode";
}
/**
 * Accepted calibration corners. The server stores them on disk (S-3) and the game computes its image-to-floor transform from them (G-1). The server re-sends the stored calibration to the game whenever the game connects. Panel → server → game.
 */
export interface SetCalibration {
  /**
   * Contract version (SPEC.md C-2). Changes within a version are additive only.
   */
  v: 0;
  type: "set_calibration";
  corners: Corners;
}
/**
 * Switch vision to another detector at runtime (V-6, P-3). Panel → vision.
 */
export interface SetDetector {
  /**
   * Contract version (SPEC.md C-2). Changes within a version are additive only.
   */
  v: 0;
  type: "set_detector";
  /**
   * A short machine-readable name for a mode or detector, e.g. 'background' or 'constellation'.
   */
  detector: string;
}
/**
 * Show or hide the how-it-works view (G-9, P-2). Vision starts or stops sending explain_frame messages to match. Panel → game and vision.
 */
export interface SetExplainView {
  /**
   * Contract version (SPEC.md C-2). Changes within a version are additive only.
   */
  v: 0;
  type: "set_explain_view";
  enabled: boolean;
}
/**
 * Switch the game to another mode (P-2). Panel → game.
 */
export interface SetMode {
  /**
   * Contract version (SPEC.md C-2). Changes within a version are additive only.
   */
  v: 0;
  type: "set_mode";
  /**
   * A short machine-readable name for a mode or detector, e.g. 'background' or 'constellation'.
   */
  mode: string;
}
/**
 * The current exhibit settings, all of them. The server sends this to every component when it connects and to everyone after any change (SPEC.md S-3). Server → all.
 */
export interface Settings {
  /**
   * Contract version (SPEC.md C-2). Changes within a version are additive only.
   */
  v: 0;
  type: "settings";
  settings: ExhibitSettings;
}
/**
 * Every setting staff can change from the operator panel. The server stores them (SPEC.md S-3); defaults are in contract/defaults/settings.json.
 */
export interface ExhibitSettings {
  /**
   * How the live camera image may appear in the how-it-works view (SPEC.md PR-4): the camera picture as is, blurred, only the detector's mask (no picture of people), or not at all. Vision applies this before any image leaves it.
   */
  live_image: "raw" | "blurred" | "mask" | "hidden";
  /**
   * Show attract mode after nobody has been on the floor for this long (SPEC.md G-5).
   */
  attract_after_seconds: number;
  floor: FloorSize;
  /**
   * Degrees to turn the camera's view of the floor clockwise so the projection matches the floor as players see it, facing the wall. 0 keeps the camera's own top edge at the top. The floor size (width across, height up and down) is as seen on the wall, after turning.
   */
  floor_rotation: 0 | 90 | 180 | 270;
  /**
   * A colour as #rrggbb.
   */
  tape_color: string;
  /**
   * Explain frames per second while the how-it-works view is on (SPEC.md C-4a).
   */
  explain_rate: number;
  /**
   * Which part of each person counts as where they are. 'middle' is the middle of their outline, right for a camera looking straight down. 'feet' is the lowest part of their outline in the picture, right for a camera at an angle: the middle of a standing person looks further from the camera than their feet are. 'feet' needs the camera the right way up.
   */
  track_point: "middle" | "feet";
  background: BackgroundDetectorSettings;
}
/**
 * Size of the taped play area in metres. The game uses it for the floor's aspect ratio (SPEC.md G-1) and for distances.
 */
export interface FloorSize {
  width: number;
  height: number;
}
/**
 * Tuning for the background subtraction detector (SPEC.md V-4).
 */
export interface BackgroundDetectorSettings {
  /**
   * How different a pixel must be from the learned empty floor to count as changed, 1 to 255.
   */
  threshold: number;
  /**
   * Smallest blob reported as a person, as a fraction of the image area. Smaller blobs are ignored as noise.
   */
  min_area: number;
}
/**
 * Change some settings. Only logged-in panels may send this; the server stores the result and sends settings to everyone (SPEC.md S-3, P-6). Panel → server.
 */
export interface UpdateSettings {
  /**
   * Contract version (SPEC.md C-2). Changes within a version are additive only.
   */
  v: 0;
  type: "update_settings";
  settings: ExhibitSettingsChange;
}
/**
 * Some of the exhibit settings. Each setting given replaces the stored one whole (floor and background included); settings left out are unchanged.
 */
export interface ExhibitSettingsChange {
  /**
   * How the live camera image may appear in the how-it-works view (SPEC.md PR-4): the camera picture as is, blurred, only the detector's mask (no picture of people), or not at all. Vision applies this before any image leaves it.
   */
  live_image?: "raw" | "blurred" | "mask" | "hidden";
  /**
   * Show attract mode after nobody has been on the floor for this long (SPEC.md G-5).
   */
  attract_after_seconds?: number;
  floor?: FloorSize;
  /**
   * Degrees to turn the camera's view of the floor clockwise so the projection matches the floor as players see it, facing the wall. 0 keeps the camera's own top edge at the top. The floor size (width across, height up and down) is as seen on the wall, after turning.
   */
  floor_rotation?: 0 | 90 | 180 | 270;
  /**
   * A colour as #rrggbb.
   */
  tape_color?: string;
  /**
   * Explain frames per second while the how-it-works view is on (SPEC.md C-4a).
   */
  explain_rate?: number;
  /**
   * Which part of each person counts as where they are. 'middle' is the middle of their outline, right for a camera looking straight down. 'feet' is the lowest part of their outline in the picture, right for a camera at an angle: the middle of a standing person looks further from the camera than their feet are. 'feet' needs the camera the right way up.
   */
  track_point?: "middle" | "feet";
  background?: BackgroundDetectorSettings;
}
