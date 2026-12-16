# companion-module-videopathe-qptz

Bitfocus Companion module for **QPTZ** (Videopathe): select cameras, recall / store presets, drive PTZ moves from buttons and Stream Deck + dials, tally, trajectories, scenes and rundown, views (Control / Vision / Dashboard), display and DeckLink outputs, colour matching and image settings (vision engineer), with live feedback.

See [companion/HELP.md](./companion/HELP.md) for the user documentation and [CHANGELOG.md](./CHANGELOG.md) for the changes.

## Requirements

- Companion **5.0 or later**: the module uses `@companion-module/base` 2.1 and the Node 26 runtime.
- QPTZ with its API enabled (QPTZ → Settings → API, port 2234 by default).

The module talks to QPTZ on `http://<host>:2234` (commands) and `ws://<host>:2234/ws` (state pushed by QPTZ).

## Development

```bash
corepack enable
yarn install
yarn build      # compile src/ to dist/
yarn lint
yarn test       # build, then run the tests in test/ (no QPTZ and no camera needed)
yarn package    # build the package to import in Companion
```

The tests run the built module against a local stand-in for QPTZ: configuration errors, connection lifecycle, retries, only-changed variables and feedbacks, DeckLink outputs, preset thumbnails and upgrade scripts.
