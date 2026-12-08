
# Snapzivex

> One click. Multiple minds.

![Version](https://img.shields.io/badge/version-0.1.0-blue)
![Platform](https://img.shields.io/badge/platform-Chrome-green)
![Manifest](https://img.shields.io/badge/manifest-V3-orange)
![Status](https://img.shields.io/badge/status-in%20development-yellow)

## Overview

Snapzivex is a lightweight Chrome extension designed to
analyze browser screenshots using multiple AI models
and display their responses in a unified popup interface.

## Planned Features

- One-click screenshot capture
- Parallel AI processing
- Multi-model response comparison
- Compact toolbar popup
- Light and dark themes
- Multilingual support
- Privacy-conscious screenshot processing
- Configurable AI providers
- Clear error and loading states

## Technology Stack

- HTML5
- CSS3
- Vanilla JavaScript
- Chrome Extension Manifest V3
- Chrome Tabs API
- Chrome Storage API
- AI APIs

## Project Structure

```text
snapzivex/
├── manifest.json
├── README.md
├── .gitignore
├── assets/
│   └── icons/
├── src/
│   ├── popup/
│   ├── background/
│   ├── components/
│   ├── services/
│   ├── styles/
│   └── utils/
└── tests/
```

## Local development

1. Install the backend dependencies with `npm --prefix backend ci`.
2. Configure the ignored `backend/.env` using `backend/.env.example` as a template and run `npm --prefix backend start`.
3. Load this repository as an unpacked extension in `chrome://extensions`.
4. In Snapzivex options, enter `https://ugvle.ucsc.cmb.ac.lk/` and approve screenshot sharing for that origin. Use the backend access token from `backend/.env` to connect. Existing per-page approvals require a one-time re-approval because origin approval covers more pages.
5. On an authorized practice page, click the toolbar icon. The compact popup shows the results or the reason analysis stopped. If Chrome blocks automatic opening, click **OK** or **!** on the source tab within two minutes. Hover over **!** to read the error.

Origin approval covers all paths, query strings and fragments on the same scheme, host and port. HTTPS and HTTP loopback origins are eligible. Use only authorized dummy practice pages. Snapzivex blocks common private LMS routes, editable fields and embedded frames. An ordinary page can still display private text, so check the visible page before clicking.

Chrome keeps the backend token for the current browser session. If the popup reports a missing token after a Chrome restart or extension reload, click **Open Snapzivex settings** and connect again. The approved test origins are saved separately.

For live analysis, put your authorized provider keys only in `backend/.env`. Set `AI_MOCK_MODE=false` and set any existing `CLAUDE_MOCK_MODE` and `DEEPSEEK_MOCK_MODE` entries to `false`. Use `CLAUDE_MODEL=claude-haiku-5-5` and `DEEPSEEK_MODEL=deepseek-flash` for screenshot analysis. Restart the backend to apply the settings. Set `AI_MOCK_MODE=true` to mock both providers.

Run `npm --prefix backend test` for automated checks and `node tests/benchmarks/screenshot-flow.mjs` for an isolated Chrome run. The browser test intercepts the LMS origin with synthetic pages and uses mock providers by default. Set `SNAPZIVEX_BENCH_LIVE=1` in the shell to send one synthetic page capture through the configured live providers.

Set `SNAPZIVEX_DEV_LOGS=1` in `backend/.env` and restart the backend to see its diagnostic records. In `chrome://extensions`, open Snapzivex's service worker inspector and enable **Verbose** in its Console. Inspect the open popup to see its render record. Match the same `requestId` across the three consoles. Each record includes a UTC timestamp, stage duration in milliseconds, PASS or FAIL, and the relevant source file. Provider records show mock or live mode, and failures include a safe message and HTTP status when available. Stage logs contain no request bodies, URLs, tokens, screenshots, or generated answers.

For a manual smoke test, keep mock mode enabled and pin Snapzivex to the toolbar. Open an authorized synthetic practice page and click the icon once. The two cards should appear after processing and show **Mock result**. Close the popup, navigate to another approved practice page, and click again. Confirm that setup stays closed and the badge clears after the popup opens. If Chrome leaves an **OK** or **!** badge, click it to read the saved content. If a stale popup says the result expired, close it and click the toolbar again to start a fresh analysis.

## Privacy

Screenshot processing requires informed user consent.
Clicking the toolbar icon on an approved page requests capture and analysis. In live mode the local backend shares the screenshot with configured image-capable providers.

API credentials must not be committed to the repository.

## Responsible Use

Snapzivex is intended for research, programming,
accessibility, practice exercises and permitted learning
activities. AI-generated responses may contain errors.

## Development Status

Currently under active development.

## Contributing

Contributions, suggestions and bug reports are welcome.

## License

License information will be added before public release.
