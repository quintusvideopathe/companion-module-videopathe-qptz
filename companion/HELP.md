## QPTZ

This module drives **QPTZ**, the game-controller PTZ camera controller by Videopathe (Panasonic, Sony VISCA, BirdDog, PTZOptics, Canon, ONVIF…), through its local HTTP / WebSocket API.

### Compatibility

Module **1.0.0** requires Companion **5.0 or later** (module API 2.1). It includes layered buttons, dial gauges, saved preset images, the Dashboard view and trajectory progress.

Existing buttons from earlier local builds keep their camera and scene selections. A variable typed as `$(…)` in a dropdown becomes an expression automatically.

### Connection

- **Host**: enter `127.0.0.1` when QPTZ runs on the same computer as Companion, or the IP address / host name of the computer running QPTZ. A new connection waits for a host address before contacting QPTZ. An upgrade from a local build that defaulted to loopback preserves that address.
- **Port**: `2234` by default (QPTZ → Settings → API).
- State (active camera, presets, tally, image settings…) is pushed live over the WebSocket; commands are plain HTTP requests. Only the variables and feedbacks that change are updated.
- If QPTZ is closed, the connection shows the error, logs it once, and retries: after 1 s, then less and less often, at most every 30 s. A command QPTZ refuses is logged and does not change the connection status.

### Actions

- **Camera**: select a camera, next / previous camera.
- **Preset**: recall or store a preset on the active camera or a given camera; store mode (the next recall stores instead); undo the last store (within a minute of overwriting a known preset, QPTZ moves back to the old position, stores it again, then returns to the current framing — Panasonic or calibrated cameras).
- **PTZ: move (hold)** / **Lens: zoom / focus (hold)**: start a move on press — pair it with **PTZ: stop** on release (the presets already do this).
- **PTZ: nudge**: a short move (150 ms by default) — ideal for rotary encoders: each detent moves the camera a little.
- **Camera action**: home, AF auto / manual / one-push, iris, gain, white balance, tally, next / previous preset, power.
- **Speed**: global pan / tilt speed, faster / slower, one axis (pan, tilt, zoom, focus), precision mode.
- **Tally**: force program / preview / off on a camera, or hand it back to the mixer.
- **Trajectory**: play / stop a trajectory, stop.
- **Image** (vision engineer): raise / lower or set a setting (iris, master / R / G / B pedestal, R / B gain, gain, shutter, ND, colour temperature, chroma, detail, gamma, knee…), switch auto iris / detail / white clip, auto white / black balance. Works on the active camera or any camera.
- **View**: Control / Vision / Dashboard screen, monitor mode (single camera, multiview, side by side, wipe), multiview layout.
- **Colour matching**: choose the compared cameras (left = active camera or a given one, right = reference) and the wipe position (set or move — great on a dial), for the interface monitor or the display output.
- **Display output**: open / close, what it shows (same as the interface, single camera, multiview, side by side, wipe), its layout, its camera.
- **DeckLink output**: start / stop the output on a Blackmagic DeckLink or UltraStudio card and choose its format (720p, 1080i, 1080p, 2160p, 23.98 to 60). Cards are numbered in QPTZ's order, counting only the cards able to play out (`1` = the first). Each card is set like a display in the QPTZ **Output** panel (what it shows, names, tally, picture tools); the format sets the picture size and rate. A card held by another output is refused.
- **Show**: recall a scene (presets / trajectories on several cameras at once), rundown (GO, previous cue, replay, back to the start, play cue n), protection of the cameras on air (off, gentle, defer, locked, or cycle). "Defer": a preset, path or Home aimed at a camera on air waits until it leaves air, then starts.
- **STOP all cameras**.

Camera fields accept a camera number. To follow a variable, switch the field to an expression (for example `$(internal:custom_cam)`). Text fields such as the preset number accept variables directly.

### Optional preset thumbnails

1. Update both QPTZ (preset-image API support) and this module, then enable **Show saved preset thumbnails on buttons** in the connection settings. It is off by default.
2. The ready-made recall buttons include the image feedback. **Presets (active camera)** follows the selected camera; **Presets per camera** (one group per camera) stays on that camera. On Companion 5 the active-camera buttons draw the picture as an image element with the preset number under it, and show the plain title when there is no picture. **Last recalled preset (image)** follows its latest recall, including recalls from QPTZ, a controller, a scene or Companion.
3. For a button already on your page, add **Preset: saved thumbnail** in its Feedbacks tab. Select the same camera and preset as its recall action. Use preset **0** to show that camera's last recalled preset. You can disable the image on an individual button and optionally show the preset number, CAM / QPTZ mode and name below it. Leave the label option off to keep your own text.

Images come from the saved captures already visible in QPTZ, for both CAM and QPTZ recall modes (the same preset bank). An imported camera reference is used when no ordinary capture is saved. A new/replaced capture, an import, an undo or a camera change updates the picture automatically; a recall updates the last-preset image. Recalling a preset does not take a new live capture. Missing/deleted images and old QPTZ versions keep the button's normal appearance.

The module fetches only the pictures used by feedbacks. QPTZ converts them to small PNGs fitting within 72×72 while preserving framing; image data is not broadcast in every WebSocket state update. Images are cached, with at most four requests at once. No extra camera connection is opened.

### Ready-made buttons

Ready-made buttons in these categories:

- **Cameras** — one button per camera, coloured like in QPTZ when selected.
- **Presets (active camera)** — 16 recall buttons lit on the last recalled preset (yellow text when locked in QPTZ), store mode, and an UNDO button lit while a store can be undone.
- **PTZ (hold)** — 8 directions, zoom, focus, home, STOP.
- **Dials (Stream Deck +)** — pan, tilt, zoom, focus, iris, speed and camera dials (rotary actions enabled). The speed dial shows a gauge.
- **Lens & exposure**, **Speed** (with per-axis speed dials and their gauges).
- **Tally** — program on / off per camera, red / green with the live tally.
- **Trajectories (active camera)** — 1 to 8, lit while playing, and stop.
- **Views** — Control / Vision / Dashboard, monitor modes, multiview layouts.
- **Display output** — open / close, what it shows.
- **DeckLink output** — start / stop each of the first four cards, showing its format.
- **Colour matching** — one "reference" button per camera, wipe position dial with a gauge.
- **Vision (active camera)** — dials showing the value: iris (press = auto iris), master pedestal, R / B gain, R / B pedestal, gain, shutter, each with a gauge of the setting in its range; AWB, ABB, auto iris.
- **Vision dials (per camera)** — an iris dial and a master pedestal dial for every camera (like an RCP), with a gauge, coloured by tally.
- **Show: scenes** — one button per scene, showing its name.
- **Show: rundown** — GO (shows the next cue, greyed at the end), previous, replay, reset, current cue display, cues 1 to 12 lit when current.
- **Show: on-air protection** — free / gentle / defer / locked, and a cycle button.
- **Health** — cameras offline / in fault (red when something is wrong), one state button per camera with its response time.

Buttons with a gauge or a picture use Companion 5 layers and include a flat preset alternative. Image-setting gauges use the range reported by QPTZ 2026.11 or later and fill in once QPTZ has read the setting.

### Feedbacks

Connected to QPTZ, camera selected / online / in standby, last preset recalled, auto focus, precision mode, store mode, tally (program / preview, or an automatic red / green colour), tally forced from QPTZ, trajectory playing, Control / Vision / Dashboard screen, monitor mode, multiview layout, compared camera, display output open, what the output shows, image setting on (auto iris…), on-air protection mode, a move waiting for a camera to leave air, a preset store that can be undone, preset locked in QPTZ, current cue, rundown finished, a camera offline or in fault, camera hardware fault.

### Value feedbacks (Companion 5)

For button elements (gauge value, image, text) and feedback-based local variables: **saved preset thumbnail** (PNG, for an image element), **image setting level** (0–100 % of its range), **image setting** (raw value), **speed** (%), **wipe position** (%), **tally of a camera** (program / preview / off), **trajectory progress** (0–100 % of the trajectory playing, empty otherwise; QPTZ 2026.12). Example: a local variable `level` from _Value: image setting level_, and a gauge with the expression `$(local:level)`.

### Variables

- General: `active_camera`, `active_camera_name`, `active_last_preset`, `active_tally`, `active_trajectory`, `active_trajectory_progress` (%), `camera_count`, `speed`, `speed_pan`, `speed_tilt`, `speed_zoom`, `speed_focus`, `precision`, `store_mode`, `gamepads`, `main_view` (control / vision / dashboard), `monitor`, `layout`, `compare_left`, `compare_right`, `compare_split`, `mixer_status`.
- Display output: `output_status`, `output_display`, `output_mode`, `output_layout`, `output_compare_left`, `output_compare_right`, `output_compare_split`.
- DeckLink output: `decklink_count`, then `decklink_1_name`, `decklink_1_status` (playing / stopped / busy), `decklink_1_format` (1080i 50…) for cards 1 to 4. Feedback **DeckLink output is playing**.
- Show: `scene_count`, `scene_N_name`, `cue_current` (0 = not started), `cue_count`, `cue_title`, `cue_next`, `on_air_protection`, `preset_undo` (e.g. `2·5`: camera 2, preset 5).
- Health: `cameras_offline`, `camera_faults`.
- Per camera: `cam_N_name`, `cam_N_status` (online / offline / standby), `cam_N_last_preset`, `cam_N_tally`, `cam_N_trajectory`, `cam_N_trajectory_progress` (%), `cam_N_fault` (hardware fault reported by the camera, empty when fine), `cam_N_latency` (ms).
- Image settings, for the active camera (`active_iris`…) and for each camera (`cam_N_iris`…): `iris`, `master_ped`, `r_gain`, `b_gain`, `r_ped`, `g_ped`, `b_ped`, `gain`, `shutter`, `nd`, `color_temp`, `picture_level`, `chroma`, `master_detail`, `gamma`, `knee_point`, `white_clip`.

Image values are those QPTZ knows: they are read while a camera is shown in QPTZ (Vision screen, image panel, settings strip) and after every change made from QPTZ, a controller or Companion.

### Safety

QPTZ stops any camera that stops receiving orders. If the WebSocket connection carrying a move drops, QPTZ stops that move.
