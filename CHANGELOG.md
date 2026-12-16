# Changelog

## 1.0.0

First Bitfocus submission. Requires Companion 5.0 or later.

- **Dashboard** screen: the "View: Control / Vision / Dashboard screen" action and feedback can show the Dashboard of QPTZ 2026.12, with a ready-made button.
- **Trajectory progress**: "Value: trajectory progress" feedback (0–100 %, for gauges) and the `active_trajectory_progress` / `cam_N_trajectory_progress` variables.

- The host field is empty on a new connection and validates hostnames and IP addresses. Network activity begins after a valid host is entered. An upgrade script keeps `127.0.0.1` for existing connections configured to use the former default.
- Only the variables that changed are sent to Companion, and a state update from QPTZ only re-checks the feedbacks that read what changed (QPTZ sends its state up to 10 times a second).
- Retries after a lost connection slow down to at most every 30 s, with one warning and one failure status per outage. A command QPTZ refuses is logged while the connection stays online.
- Requests are cancelled when Companion aborts the running actions.
- Actions and feedbacks are typed from their option schema.
- Development setup matches the Companion module template (API 2.1, Node 26): Husky, lint-staged, GitHub workflows, `.gitattributes`, `.prettierignore`, and the template's ESLint, TypeScript and Yarn settings. `yarn test` builds the module first, so it passes on a fresh checkout.

- Module API 2.1 for Companion 5: default export entrypoint, presets as sections and groups, Companion parses variables and expressions in options.
- Companion 5 layered presets with gauges and the preset picture, value feedbacks.
- Upgrade script: a camera or scene typed as `$(…)` in a dropdown becomes an expression.

- Optional saved preset thumbnails (CAM and QPTZ) on recall buttons, per-camera buttons and a last-recalled-preset image.
