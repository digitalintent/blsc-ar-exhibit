// GENERATED FILE. Do not edit by hand.
// Source: contract/schemas/*.schema.json. Regenerate: pnpm --filter @blsc/contract generate

/** The contract JSON Schemas, keyed by name. */
export const schemas = {
  "auth": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "$id": "https://github.com/digitalintent/blsc-ar-exhibit/contract/auth.schema.json",
    "title": "auth",
    "description": "Staff log in on the operator panel. The server checks the password and replies with auth_result. Only logged-in panels receive camera-derived images and may change settings (SPEC.md P-6). Panel → server.",
    "type": "object",
    "required": [
      "v",
      "type",
      "password"
    ],
    "properties": {
      "v": {
        "$ref": "common.schema.json#/$defs/version"
      },
      "type": {
        "const": "auth"
      },
      "password": {
        "description": "The staff password (the server's PANEL_PASSWORD).",
        "type": "string",
        "minLength": 1,
        "maxLength": 200
      }
    }
  },
  "auth_result": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "$id": "https://github.com/digitalintent/blsc-ar-exhibit/contract/auth_result.schema.json",
    "title": "auth_result",
    "description": "Whether an auth attempt succeeded (SPEC.md P-6). Server → the panel that sent auth.",
    "type": "object",
    "required": [
      "v",
      "type",
      "ok"
    ],
    "properties": {
      "v": {
        "$ref": "common.schema.json#/$defs/version"
      },
      "type": {
        "const": "auth_result"
      },
      "ok": {
        "type": "boolean"
      },
      "message": {
        "description": "Why login failed, when ok is false.",
        "type": "string",
        "maxLength": 500
      }
    }
  },
  "close_exhibit": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "$id": "https://github.com/digitalintent/blsc-ar-exhibit/contract/close_exhibit.schema.json",
    "title": "close_exhibit",
    "description": "Close the whole exhibit: the game, vision and the server (P-12). Only a panel may send it. Panel → server.",
    "type": "object",
    "required": [
      "v",
      "type"
    ],
    "properties": {
      "v": {
        "$ref": "common.schema.json#/$defs/version"
      },
      "type": {
        "const": "close_exhibit"
      }
    }
  },
  "common": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "$id": "https://github.com/digitalintent/blsc-ar-exhibit/contract/common.schema.json",
    "title": "Common definitions",
    "description": "Building blocks shared by every message schema. Not a message on its own.",
    "$defs": {
      "version": {
        "description": "Contract version (SPEC.md C-2). Changes within a version are additive only.",
        "type": "integer",
        "const": 0
      },
      "timestamp": {
        "description": "Seconds since the Unix epoch, with fractions.",
        "type": "number",
        "minimum": 0
      },
      "unit": {
        "description": "A number from 0 to 1.",
        "type": "number",
        "minimum": 0,
        "maximum": 1
      },
      "point": {
        "description": "A point in the camera image, normalized 0 to 1, origin top left: [x, y].",
        "type": "array",
        "prefixItems": [
          {
            "$ref": "#/$defs/unit"
          },
          {
            "$ref": "#/$defs/unit"
          }
        ],
        "minItems": 2,
        "maxItems": 2
      },
      "corners": {
        "description": "The four tape corners of the play area in the camera image, in order: top left, top right, bottom right, bottom left (as seen in the image).",
        "type": "array",
        "items": {
          "$ref": "#/$defs/point"
        },
        "minItems": 4,
        "maxItems": 4
      },
      "frameSize": {
        "description": "Image width and height in pixels: [width, height].",
        "type": "array",
        "prefixItems": [
          {
            "type": "integer",
            "minimum": 1
          },
          {
            "type": "integer",
            "minimum": 1
          }
        ],
        "minItems": 2,
        "maxItems": 2
      },
      "component": {
        "description": "Which component a client is. 'tool' covers developer stand-ins such as bots or the mouse source.",
        "type": "string",
        "enum": [
          "vision",
          "game",
          "panel",
          "server",
          "tool"
        ]
      },
      "id": {
        "description": "A short machine-readable name for a mode or detector, e.g. 'background' or 'constellation'.",
        "type": "string",
        "pattern": "^[a-z0-9][a-z0-9_-]*$",
        "maxLength": 64
      },
      "liveImage": {
        "description": "How the live camera image may appear in the how-it-works view (SPEC.md PR-4): the camera picture as is, blurred, only the detector's mask (no picture of people), or not at all. Vision applies this before any image leaves it.",
        "type": "string",
        "enum": [
          "raw",
          "blurred",
          "mask",
          "hidden"
        ]
      },
      "floorSize": {
        "description": "Size of the taped play area in metres. The game uses it for the floor's aspect ratio (SPEC.md G-1) and for distances.",
        "type": "object",
        "required": [
          "width",
          "height"
        ],
        "properties": {
          "width": {
            "type": "number",
            "exclusiveMinimum": 0,
            "maximum": 100
          },
          "height": {
            "type": "number",
            "exclusiveMinimum": 0,
            "maximum": 100
          }
        }
      },
      "floorRotation": {
        "description": "Degrees to turn the camera's view of the floor clockwise so the projection matches the floor as players see it, facing the wall. 0 keeps the camera's own top edge at the top. The floor size (width across, height up and down) is as seen on the wall, after turning.",
        "type": "integer",
        "enum": [
          0,
          90,
          180,
          270
        ]
      },
      "color": {
        "description": "A colour as #rrggbb.",
        "type": "string",
        "pattern": "^#[0-9a-fA-F]{6}$"
      },
      "trackPoint": {
        "description": "Which part of each person counts as where they are. 'middle' is the middle of their outline, right for a camera looking straight down. 'feet' is the lowest part of their outline in the picture, right for a camera at an angle: the middle of a standing person looks further from the camera than their feet are. 'feet' needs the camera the right way up.",
        "enum": [
          "middle",
          "feet"
        ]
      },
      "backgroundDetectorSettings": {
        "description": "Tuning for the background subtraction detector (SPEC.md V-4).",
        "type": "object",
        "required": [
          "threshold",
          "min_area"
        ],
        "properties": {
          "threshold": {
            "description": "How different a pixel must be from the learned empty floor to count as changed, 1 to 255.",
            "type": "integer",
            "minimum": 1,
            "maximum": 255
          },
          "min_area": {
            "description": "Smallest blob reported as a person, as a fraction of the image area. Smaller blobs are ignored as noise.",
            "type": "number",
            "minimum": 0,
            "maximum": 0.5
          }
        }
      },
      "camera": {
        "title": "CameraChoice",
        "description": "A camera on the exhibit computer. Numbers can change when cameras are plugged in or out, so vision looks for the name first and uses the number to tell apart two cameras with the same name (SPEC.md V-1).",
        "type": "object",
        "required": [
          "index",
          "name"
        ],
        "properties": {
          "index": {
            "description": "The camera's number, counting from 0.",
            "type": "integer",
            "minimum": 0,
            "maximum": 1000
          },
          "name": {
            "description": "What the computer calls the camera.",
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        }
      },
      "exhibitSettings": {
        "title": "ExhibitSettings",
        "description": "Every setting staff can change from the operator panel. The server stores them (SPEC.md S-3); defaults are in contract/defaults/settings.json.",
        "type": "object",
        "required": [
          "camera",
          "live_image",
          "floor",
          "floor_rotation",
          "tape_color",
          "explain_rate",
          "track_point",
          "background",
          "locked_mode",
          "tutorial",
          "floor_choices",
          "sound",
          "volume"
        ],
        "properties": {
          "camera": {
            "description": "The camera vision uses, or null if nobody has chosen one. Vision then uses the one it was started with (SPEC.md V-1).",
            "anyOf": [
              {
                "$ref": "#/$defs/camera"
              },
              {
                "type": "null"
              }
            ]
          },
          "live_image": {
            "$ref": "#/$defs/liveImage"
          },
          "floor": {
            "$ref": "#/$defs/floorSize"
          },
          "floor_rotation": {
            "$ref": "#/$defs/floorRotation"
          },
          "tape_color": {
            "description": "Colour of the corner tape, for automatic corner finding (SPEC.md V-7).",
            "$ref": "#/$defs/color"
          },
          "explain_rate": {
            "description": "Explain frames per second while the how-it-works view is on (SPEC.md C-4a).",
            "type": "number",
            "exclusiveMinimum": 0,
            "maximum": 15
          },
          "track_point": {
            "$ref": "#/$defs/trackPoint"
          },
          "background": {
            "$ref": "#/$defs/backgroundDetectorSettings"
          },
          "locked_mode": {
            "description": "Run only this mode, with no lobby, or null to let visitors choose (SPEC.md SH-10).",
            "anyOf": [
              {
                "$ref": "#/$defs/id"
              },
              {
                "type": "null"
              }
            ]
          },
          "tutorial": {
            "description": "Whether each new group gets the tutorial (SPEC.md SH-3).",
            "type": "boolean"
          },
          "floor_choices": {
            "description": "Whether visitors choose things by standing in circles. When off, the shell moves on and picks games by itself (SPEC.md SH-4).",
            "type": "boolean"
          },
          "sound": {
            "description": "Whether the exhibit makes sounds. Off is muted, and keeps the volume for later (SPEC.md SH-19a).",
            "type": "boolean"
          },
          "volume": {
            "description": "How loud the sounds are, as a percentage of the computer's own volume (SPEC.md SH-19a).",
            "type": "integer",
            "minimum": 0,
            "maximum": 100
          }
        }
      },
      "exhibitSettingsChange": {
        "title": "ExhibitSettingsChange",
        "description": "Some of the exhibit settings. Each setting given replaces the stored one whole (floor and background included); settings left out are unchanged.",
        "type": "object",
        "minProperties": 1,
        "properties": {
          "camera": {
            "description": "The camera vision uses, or null if nobody has chosen one. Vision then uses the one it was started with (SPEC.md V-1).",
            "anyOf": [
              {
                "$ref": "#/$defs/camera"
              },
              {
                "type": "null"
              }
            ]
          },
          "live_image": {
            "$ref": "#/$defs/liveImage"
          },
          "floor": {
            "$ref": "#/$defs/floorSize"
          },
          "floor_rotation": {
            "$ref": "#/$defs/floorRotation"
          },
          "tape_color": {
            "description": "Colour of the corner tape, for automatic corner finding (SPEC.md V-7).",
            "$ref": "#/$defs/color"
          },
          "explain_rate": {
            "description": "Explain frames per second while the how-it-works view is on (SPEC.md C-4a).",
            "type": "number",
            "exclusiveMinimum": 0,
            "maximum": 15
          },
          "track_point": {
            "$ref": "#/$defs/trackPoint"
          },
          "background": {
            "$ref": "#/$defs/backgroundDetectorSettings"
          },
          "locked_mode": {
            "description": "Run only this mode, with no lobby, or null to let visitors choose (SPEC.md SH-10).",
            "anyOf": [
              {
                "$ref": "#/$defs/id"
              },
              {
                "type": "null"
              }
            ]
          },
          "tutorial": {
            "description": "Whether each new group gets the tutorial (SPEC.md SH-3).",
            "type": "boolean"
          },
          "floor_choices": {
            "description": "Whether visitors choose things by standing in circles. When off, the shell moves on and picks games by itself (SPEC.md SH-4).",
            "type": "boolean"
          },
          "sound": {
            "description": "Whether the exhibit makes sounds. Off is muted, and keeps the volume for later (SPEC.md SH-19a).",
            "type": "boolean"
          },
          "volume": {
            "description": "How loud the sounds are, as a percentage of the computer's own volume (SPEC.md SH-19a).",
            "type": "integer",
            "minimum": 0,
            "maximum": 100
          }
        }
      }
    }
  },
  "connections": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "$id": "https://github.com/digitalintent/blsc-ar-exhibit/contract/connections.schema.json",
    "title": "connections",
    "description": "Which components are connected to the server, and each one's latest status message. Sent whenever this changes and at least every 2 seconds (S-4). Server → panel.",
    "type": "object",
    "required": [
      "v",
      "type",
      "t",
      "components"
    ],
    "properties": {
      "v": {
        "$ref": "common.schema.json#/$defs/version"
      },
      "type": {
        "const": "connections"
      },
      "t": {
        "$ref": "common.schema.json#/$defs/timestamp"
      },
      "components": {
        "type": "array",
        "items": {
          "type": "object",
          "required": [
            "component",
            "connected"
          ],
          "properties": {
            "component": {
              "$ref": "common.schema.json#/$defs/component"
            },
            "name": {
              "type": "string"
            },
            "connected": {
              "type": "boolean"
            },
            "last_seen": {
              "description": "When the server last heard from this client.",
              "$ref": "common.schema.json#/$defs/timestamp"
            },
            "status": {
              "description": "The latest status message from this client, if any.",
              "$ref": "status.schema.json"
            }
          }
        }
      }
    }
  },
  "corners_result": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "$id": "https://github.com/digitalintent/blsc-ar-exhibit/contract/corners_result.schema.json",
    "title": "corners_result",
    "description": "The tape corners vision found, or null with a reason if it could not find all four (V-7). Staff then accept (send set_calibration) or reject on the panel (P-4). Vision → panel and game.",
    "type": "object",
    "required": [
      "v",
      "type",
      "t",
      "corners"
    ],
    "properties": {
      "v": {
        "$ref": "common.schema.json#/$defs/version"
      },
      "type": {
        "const": "corners_result"
      },
      "t": {
        "$ref": "common.schema.json#/$defs/timestamp"
      },
      "corners": {
        "anyOf": [
          {
            "$ref": "common.schema.json#/$defs/corners"
          },
          {
            "type": "null"
          }
        ]
      },
      "message": {
        "description": "Why corners could not be found, when corners is null. With corners, a warning that they are a best guess staff should check.",
        "type": "string",
        "maxLength": 500
      },
      "marks": {
        "description": "When corners is null or a best guess: the patches of tape colour vision saw, so staff can see which corners it found and which it didn't.",
        "type": "array",
        "maxItems": 12,
        "items": {
          "$ref": "#/$defs/tapeMark"
        }
      }
    },
    "$defs": {
      "tapeMark": {
        "description": "A patch of tape colour. 'corner' is a clear corner, 'unclear' is a patch that isn't corner-shaped (or something else of that colour), 'small' is smaller than tape should look.",
        "type": "object",
        "required": [
          "x",
          "y",
          "kind"
        ],
        "properties": {
          "x": {
            "$ref": "common.schema.json#/$defs/unit"
          },
          "y": {
            "$ref": "common.schema.json#/$defs/unit"
          },
          "kind": {
            "enum": [
              "corner",
              "unclear",
              "small"
            ]
          }
        }
      }
    }
  },
  "detections": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "$id": "https://github.com/digitalintent/blsc-ar-exhibit/contract/detections.schema.json",
    "title": "detections",
    "description": "What the active detector found in one frame, in normalized image coordinates (SPEC.md C-3). Vision (or any stand-in source) → game. Detections have no identity between messages.",
    "type": "object",
    "required": [
      "v",
      "type",
      "t",
      "detector",
      "frame",
      "detections"
    ],
    "properties": {
      "v": {
        "$ref": "common.schema.json#/$defs/version"
      },
      "type": {
        "const": "detections"
      },
      "t": {
        "description": "Capture time of the frame.",
        "$ref": "common.schema.json#/$defs/timestamp"
      },
      "detector": {
        "description": "Name of the detector that produced these detections.",
        "$ref": "common.schema.json#/$defs/id"
      },
      "frame": {
        "$ref": "common.schema.json#/$defs/frameSize"
      },
      "detections": {
        "type": "array",
        "items": {
          "$ref": "#/$defs/detection"
        }
      }
    },
    "$defs": {
      "detection": {
        "description": "One thing the detector found. May carry extra optional fields (e.g. size, id, angle); consumers must ignore fields they do not recognise.",
        "type": "object",
        "required": [
          "kind",
          "x",
          "y",
          "confidence"
        ],
        "properties": {
          "kind": {
            "description": "What was detected. Only 'person' is used for MVP; 'marker', 'hand' and 'keypoint' are reserved.",
            "enum": [
              "person",
              "marker",
              "hand",
              "keypoint"
            ]
          },
          "x": {
            "$ref": "common.schema.json#/$defs/unit"
          },
          "y": {
            "$ref": "common.schema.json#/$defs/unit"
          },
          "confidence": {
            "description": "0 to 1 for probabilistic detectors, null for rule-based ones.",
            "anyOf": [
              {
                "$ref": "common.schema.json#/$defs/unit"
              },
              {
                "type": "null"
              }
            ]
          }
        }
      }
    }
  },
  "end_game": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "$id": "https://github.com/digitalintent/blsc-ar-exhibit/contract/end_game.schema.json",
    "title": "end_game",
    "description": "End the current game and show its result (P-9). Does nothing between games. Panel → game.",
    "type": "object",
    "required": [
      "v",
      "type"
    ],
    "properties": {
      "v": {
        "$ref": "common.schema.json#/$defs/version"
      },
      "type": {
        "const": "end_game"
      }
    }
  },
  "error": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "$id": "https://github.com/digitalintent/blsc-ar-exhibit/contract/error.schema.json",
    "title": "error_message",
    "description": "The server rejected a message from this client, and why. Clients show or log it and never reply to it. Server → one client. (Titled error_message so the generated TypeScript type does not shadow the built-in Error.)",
    "type": "object",
    "required": [
      "v",
      "type",
      "message"
    ],
    "properties": {
      "v": {
        "$ref": "common.schema.json#/$defs/version"
      },
      "type": {
        "const": "error"
      },
      "message": {
        "description": "What went wrong, in plain language.",
        "type": "string",
        "minLength": 1,
        "maxLength": 500
      },
      "rejected_type": {
        "description": "The type of the rejected message, if it had a known one.",
        "type": "string",
        "maxLength": 64
      }
    }
  },
  "explain_frame": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "$id": "https://github.com/digitalintent/blsc-ar-exhibit/contract/explain_frame.schema.json",
    "title": "explain_frame",
    "description": "A small image showing how the active detector sees the scene, for the how-it-works view (SPEC.md C-4a, G-9). Sent only while the view is on, at a low rate. The live-image privacy setting (PR-4) is applied before encoding. Never written to disk. Vision → game. Panels get preview_frame instead.",
    "type": "object",
    "required": [
      "v",
      "type",
      "t",
      "detector",
      "frame",
      "format",
      "image"
    ],
    "properties": {
      "v": {
        "$ref": "common.schema.json#/$defs/version"
      },
      "type": {
        "const": "explain_frame"
      },
      "t": {
        "$ref": "common.schema.json#/$defs/timestamp"
      },
      "detector": {
        "$ref": "common.schema.json#/$defs/id"
      },
      "frame": {
        "description": "Size of the encoded image in pixels (usually downscaled from the camera frame).",
        "$ref": "common.schema.json#/$defs/frameSize"
      },
      "format": {
        "enum": [
          "jpeg"
        ]
      },
      "image": {
        "description": "The encoded image, base64.",
        "type": "string",
        "contentEncoding": "base64",
        "minLength": 1
      }
    }
  },
  "go_to_lobby": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "$id": "https://github.com/digitalintent/blsc-ar-exhibit/contract/go_to_lobby.schema.json",
    "title": "go_to_lobby",
    "description": "Take the exhibit to the lobby (P-9). Does nothing while a mode is locked. Panel → game.",
    "type": "object",
    "required": [
      "v",
      "type"
    ],
    "properties": {
      "v": {
        "$ref": "common.schema.json#/$defs/version"
      },
      "type": {
        "const": "go_to_lobby"
      }
    }
  },
  "hello": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "$id": "https://github.com/digitalintent/blsc-ar-exhibit/contract/hello.schema.json",
    "title": "hello",
    "description": "Sent by every client as its first message after connecting, so the server knows which component it is. Any client → server.",
    "type": "object",
    "required": [
      "v",
      "type",
      "component"
    ],
    "properties": {
      "v": {
        "$ref": "common.schema.json#/$defs/version"
      },
      "type": {
        "const": "hello"
      },
      "component": {
        "$ref": "common.schema.json#/$defs/component"
      },
      "name": {
        "description": "Optional human-readable name, e.g. 'bots' or 'staff phone'.",
        "type": "string",
        "maxLength": 100
      }
    }
  },
  "preview_frame": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "$id": "https://github.com/digitalintent/blsc-ar-exhibit/contract/preview_frame.schema.json",
    "title": "preview_frame",
    "description": "A small camera picture with what the detector found marked on it, for staff setting up (SPEC.md P-14). Always the real picture: the live-image setting (PR-4) is about what visitors see. Sent only while a panel previews. Never written to disk. Vision → panels that have logged in and asked for a preview, and never the game.",
    "type": "object",
    "required": [
      "v",
      "type",
      "t",
      "detector",
      "frame",
      "format",
      "image"
    ],
    "properties": {
      "v": {
        "$ref": "common.schema.json#/$defs/version"
      },
      "type": {
        "const": "preview_frame"
      },
      "t": {
        "$ref": "common.schema.json#/$defs/timestamp"
      },
      "detector": {
        "$ref": "common.schema.json#/$defs/id"
      },
      "frame": {
        "description": "Size of the encoded image in pixels (usually downscaled from the camera frame).",
        "$ref": "common.schema.json#/$defs/frameSize"
      },
      "format": {
        "enum": [
          "jpeg"
        ]
      },
      "image": {
        "description": "The encoded image, base64.",
        "type": "string",
        "contentEncoding": "base64",
        "minLength": 1
      }
    }
  },
  "relearn_background": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "$id": "https://github.com/digitalintent/blsc-ar-exhibit/contract/relearn_background.schema.json",
    "title": "relearn_background",
    "description": "Re-learn the empty floor, e.g. after a lighting change or an object left on the floor (V-5, P-3). The floor should be empty when this is sent. Panel → vision.",
    "type": "object",
    "required": [
      "v",
      "type"
    ],
    "properties": {
      "v": {
        "$ref": "common.schema.json#/$defs/version"
      },
      "type": {
        "const": "relearn_background"
      }
    }
  },
  "request_corners": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "$id": "https://github.com/digitalintent/blsc-ar-exhibit/contract/request_corners.schema.json",
    "title": "request_corners",
    "description": "Ask vision to find the four tape corners in the current frame (V-7, P-4). Vision answers with corners_result. Panel → vision.",
    "type": "object",
    "required": [
      "v",
      "type"
    ],
    "properties": {
      "v": {
        "$ref": "common.schema.json#/$defs/version"
      },
      "type": {
        "const": "request_corners"
      }
    }
  },
  "reset_mode": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "$id": "https://github.com/digitalintent/blsc-ar-exhibit/contract/reset_mode.schema.json",
    "title": "reset_mode",
    "description": "Restart the current mode from the beginning (P-2). Panel → game.",
    "type": "object",
    "required": [
      "v",
      "type"
    ],
    "properties": {
      "v": {
        "$ref": "common.schema.json#/$defs/version"
      },
      "type": {
        "const": "reset_mode"
      }
    }
  },
  "set_calibration": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "$id": "https://github.com/digitalintent/blsc-ar-exhibit/contract/set_calibration.schema.json",
    "title": "set_calibration",
    "description": "Accepted calibration corners. The server stores them on disk (S-3) and the game computes its image-to-floor transform from them (G-1). The server re-sends the stored calibration to the game whenever the game connects. Panel → server → game.",
    "type": "object",
    "required": [
      "v",
      "type",
      "corners"
    ],
    "properties": {
      "v": {
        "$ref": "common.schema.json#/$defs/version"
      },
      "type": {
        "const": "set_calibration"
      },
      "corners": {
        "$ref": "common.schema.json#/$defs/corners"
      }
    }
  },
  "set_detector": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "$id": "https://github.com/digitalintent/blsc-ar-exhibit/contract/set_detector.schema.json",
    "title": "set_detector",
    "description": "Switch vision to another detector at runtime (V-6, P-3). Panel → vision.",
    "type": "object",
    "required": [
      "v",
      "type",
      "detector"
    ],
    "properties": {
      "v": {
        "$ref": "common.schema.json#/$defs/version"
      },
      "type": {
        "const": "set_detector"
      },
      "detector": {
        "$ref": "common.schema.json#/$defs/id"
      }
    }
  },
  "set_explain_view": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "$id": "https://github.com/digitalintent/blsc-ar-exhibit/contract/set_explain_view.schema.json",
    "title": "set_explain_view",
    "description": "Show or hide the camera view over the games (G-9, P-2). Panel → server and game. The server also sends it to vision, which starts or stops explain_frame messages to match: enabled there means that staff have the view on or a mode needs the pictures (status explain_frames_wanted).",
    "type": "object",
    "required": [
      "v",
      "type",
      "enabled"
    ],
    "properties": {
      "v": {
        "$ref": "common.schema.json#/$defs/version"
      },
      "type": {
        "const": "set_explain_view"
      },
      "enabled": {
        "type": "boolean"
      }
    }
  },
  "set_mode": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "$id": "https://github.com/digitalintent/blsc-ar-exhibit/contract/set_mode.schema.json",
    "title": "set_mode",
    "description": "Switch the game to another mode (P-2). Panel → game.",
    "type": "object",
    "required": [
      "v",
      "type",
      "mode"
    ],
    "properties": {
      "v": {
        "$ref": "common.schema.json#/$defs/version"
      },
      "type": {
        "const": "set_mode"
      },
      "mode": {
        "$ref": "common.schema.json#/$defs/id"
      }
    }
  },
  "set_preview": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "$id": "https://github.com/digitalintent/blsc-ar-exhibit/contract/set_preview.schema.json",
    "title": "set_preview",
    "description": "Start or stop sending camera pictures (preview_frame) to the panel that asks, without showing them on the wall (P-14). Panel → server. It ends when that panel disconnects. The server also sends it to vision: enabled there means at least one panel is previewing.",
    "type": "object",
    "required": [
      "v",
      "type",
      "enabled"
    ],
    "properties": {
      "v": {
        "$ref": "common.schema.json#/$defs/version"
      },
      "type": {
        "const": "set_preview"
      },
      "enabled": {
        "type": "boolean"
      }
    }
  },
  "settings": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "$id": "https://github.com/digitalintent/blsc-ar-exhibit/contract/settings.schema.json",
    "title": "settings",
    "description": "The current exhibit settings, all of them. The server sends this to every component when it connects and to everyone after any change (SPEC.md S-3). Server → all.",
    "type": "object",
    "required": [
      "v",
      "type",
      "settings"
    ],
    "properties": {
      "v": {
        "$ref": "common.schema.json#/$defs/version"
      },
      "type": {
        "const": "settings"
      },
      "settings": {
        "$ref": "common.schema.json#/$defs/exhibitSettings"
      }
    }
  },
  "status": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "$id": "https://github.com/digitalintent/blsc-ar-exhibit/contract/status.schema.json",
    "title": "status",
    "description": "Heartbeat and status report. Each component sends one at least every 2 seconds. The server uses it to report component health to the operator panel (S-4, P-5). Any client → server → panel.",
    "type": "object",
    "required": [
      "v",
      "type",
      "t",
      "component",
      "ok"
    ],
    "properties": {
      "v": {
        "$ref": "common.schema.json#/$defs/version"
      },
      "type": {
        "const": "status"
      },
      "t": {
        "$ref": "common.schema.json#/$defs/timestamp"
      },
      "component": {
        "$ref": "common.schema.json#/$defs/component"
      },
      "ok": {
        "description": "True if the component is working normally.",
        "type": "boolean"
      },
      "message": {
        "description": "Short human-readable explanation, especially when ok is false.",
        "type": "string",
        "maxLength": 500
      },
      "camera_connected": {
        "description": "Vision only. Whether the frame source (camera or clip) is delivering frames.",
        "type": "boolean"
      },
      "camera_starting": {
        "description": "Vision only. True while the camera is opening, warming up or learning the empty floor, so nobody can be found yet. This is normal and ends by itself. Left out when vision isn't using a camera.",
        "type": "boolean"
      },
      "camera_controls_locked": {
        "description": "Vision only. Whether exposure, focus and white balance could be locked (V-2).",
        "type": "boolean"
      },
      "cameras": {
        "description": "Vision only. The cameras plugged into the exhibit computer, for staff to choose from (P-13). Left out when vision isn't using a camera.",
        "type": "array",
        "items": {
          "$ref": "common.schema.json#/$defs/camera"
        }
      },
      "detector": {
        "description": "Vision only. The active detector.",
        "$ref": "common.schema.json#/$defs/id"
      },
      "detectors": {
        "description": "Vision only. Detectors available to switch to.",
        "type": "array",
        "items": {
          "$ref": "common.schema.json#/$defs/id"
        }
      },
      "detection_rate": {
        "description": "Vision only. Detections messages sent per second, averaged.",
        "type": "number",
        "minimum": 0
      },
      "mode": {
        "description": "Game only. The mode being played or introduced, or between games the last one that was.",
        "$ref": "common.schema.json#/$defs/id"
      },
      "modes": {
        "description": "Game only. Modes available to switch to, with their metadata (G-2).",
        "type": "array",
        "items": {
          "type": "object",
          "required": [
            "id",
            "name",
            "category"
          ],
          "properties": {
            "id": {
              "$ref": "common.schema.json#/$defs/id"
            },
            "name": {
              "type": "string",
              "minLength": 1
            },
            "category": {
              "enum": [
                "cooperative",
                "competitive",
                "game",
                "puzzle"
              ]
            },
            "description": {
              "type": "string"
            }
          }
        }
      },
      "explain_view": {
        "description": "Game only. Whether the camera view staff can switch on (set_explain_view) is showing.",
        "type": "boolean"
      },
      "explain_frames_wanted": {
        "description": "Game only. True while a mode, such as how it works, needs explain_frame messages to draw. The server then switches them on in vision, whether or not staff have the camera view on (SPEC.md C-4a).",
        "type": "boolean"
      },
      "shell_state": {
        "description": "Game only. What the shell around the games is doing (SPEC.md SH-1).",
        "enum": [
          "attract",
          "tutorial",
          "lobby",
          "intro",
          "playing",
          "wrap_up",
          "camera_lost"
        ]
      }
    }
  },
  "update_settings": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "$id": "https://github.com/digitalintent/blsc-ar-exhibit/contract/update_settings.schema.json",
    "title": "update_settings",
    "description": "Change some settings. Only logged-in panels may send this; the server stores the result and sends settings to everyone (SPEC.md S-3, P-6). Panel → server.",
    "type": "object",
    "required": [
      "v",
      "type",
      "settings"
    ],
    "properties": {
      "v": {
        "$ref": "common.schema.json#/$defs/version"
      },
      "type": {
        "const": "update_settings"
      },
      "settings": {
        "$ref": "common.schema.json#/$defs/exhibitSettingsChange"
      }
    }
  }
} as const;
