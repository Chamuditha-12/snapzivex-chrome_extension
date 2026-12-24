# Snapzivex
[![Release](https://img.shields.io/badge/Release-v0.1.0--beta.1-blue)](https://github.com/Chamuditha-12/snapzivex-chrome_extension/releases/tag/v0.1.0-beta.1)

> One click. Multiple minds.

[![CI](https://github.com/Chamuditha-12/snapzivex-chrome_extension/actions/workflows/ci.yml/badge.svg)](https://github.com/Chamuditha-12/snapzivex-chrome_extension/actions/workflows/ci.yml)

Snapzivex is a lightweight Chrome extension for comparing Claude and DeepSeek responses to screenshots of authorized practice pages. An explicit toolbar click captures the visible portion of the active tab. In analysis mode, a local backend sends requests to the configured providers concurrently and the extension displays each outcome in a compact Liquid Glass popup.

## Features

- Origin-level screenshot approval and checks for editable fields, embedded content, and common private routes.
- Local JPEG preview with dimensions and size. Preview works without a backend connection or AI credits.
- Independent mock and live provider modes, with labeled mock results and per-provider failures.
- Automatic popup opening and a toolbar fallback for pending results.
- Scrollable, copyable responses and light, dark, and system themes.

## Screenshots

The popup below shows mock responses for a synthetic JavaScript practice page.

![Snapzivex popup with Claude and DeepSeek mock responses](docs/images/mock-results.png)

![Synthetic JavaScript lesson shown during screenshot verification](docs/images/synthetic-lesson.png)

## Architecture and stack

```text
Toolbar click → Manifest V3 worker → consent + active-document checks → JPEG
  ├─ Preview mode → local popup
  └─ Analysis mode → authenticated loopback Express API
                       ├─ Claude Messages API or mock
                       └─ DeepSeek Chat Completions API or mock
                     → session result → toolbar popup
```

The extension uses vanilla JavaScript, HTML, CSS, and Chrome's action, tabs, scripting, alarms, and storage APIs. The backend uses Node.js, Express, Helmet, Express Rate Limit, and the Anthropic and OpenAI JavaScript SDKs.

| Path | Contents |
| --- | --- |
| `manifest.json`, `assets/` | Extension metadata and icons |
| `src/` | Service worker, popup, setup, shared diagnostics, and UI components |
| `backend/` | Authenticated API, validation, and provider adapters |
| `tests/` | Automated checks, a synthetic practice server, and the Chrome integration benchmark |
| `.github/workflows/ci.yml` | Push and pull-request checks |

## Install and run

Requirements are Chrome 127+, Node.js 24 LTS, and npm. The beta is installed as an unpacked extension. Analysis requires the backend from the same release. The extension ZIP contains the browser files and MIT license. Use the source checkout for the backend.

1. From the source root, install dependencies and create the local configuration. In PowerShell:

   ```powershell
   npm --prefix backend ci
   Copy-Item backend/.env.example backend/.env
   node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
   ```

   On macOS or Linux, use `cp backend/.env.example backend/.env`. Put the generated value in `BACKEND_ACCESS_TOKEN` in `backend/.env`, then run `npm --prefix backend start`. Keep the terminal open during analysis. Press Ctrl+C to stop the backend.

2. Open `chrome://extensions`, enable **Developer mode**, and choose **Load unpacked**. Select the extracted extension folder or the source root containing `manifest.json`. Pin Snapzivex to the toolbar.
3. Start the synthetic site in a separate terminal with `node tests/practice-server.mjs`. Open `http://127.0.0.1:8080/lesson`.
4. In Snapzivex options, approve `http://127.0.0.1:8080`. Enter the access token in **Backend connection** and click **Connect backend**. For local preview, the backend connection step can be skipped.
5. Click the toolbar icon on the lesson page. In default mock mode, both cards should show **Mock result**. Click **Copy** on either card to copy its response. Dismiss the popup using Chrome's usual controls.

### Environment variables

| Variable | Default or meaning |
| --- | --- |
| `HOST`, `PORT` | `127.0.0.1`, `3000`. Use these for the packaged extension. |
| `BACKEND_ACCESS_TOKEN` | Required 64-character hexadecimal token from the setup command |
| `AI_MOCK_MODE` | Defaults to mock mode. Set to `false` to allow live providers. |
| `CLAUDE_MOCK_MODE`, `DEEPSEEK_MOCK_MODE` | Set a provider switch to `true` to keep it mocked while the global switch is `false`. |
| `CLAUDE_API_KEY`, `DEEPSEEK_API_KEY` | Required for each enabled live provider |
| `CLAUDE_MODEL`, `DEEPSEEK_MODEL` | Screenshot defaults are `claude-haiku-5-5` and `deepseek-flash`. |
| `DEEPSEEK_THINKING`, `DEEPSEEK_REASONING_EFFORT` | Default `enabled` and `high`. See provider docs for options. |
| `SNAPZIVEX_DEV_LOGS` | Set to `1` for backend stage timings. Defaults to off. |

### Mock and live analysis

Mock mode sends the screenshot to the local backend and returns labeled synthetic responses without contacting providers. For live mode, put authorized keys in the ignored `backend/.env`, set `AI_MOCK_MODE=false`, set the desired live provider switches to `false`, and restart the backend. Each live provider requires account access and sufficient credit. A failed provider can appear alongside a successful response from the other provider.

The extension captures JPEG. The backend also accepts inline PNG for API clients. Model capabilities and IDs are documented by [Claude](https://platform.claude.com/docs/en/models/overview) and [DeepSeek](https://api-docs.deepseek.com/guides/vision/).

### Local screenshot verification

1. In extension options, approve your synthetic origin and turn on **Local screenshot preview**.
2. Open the lesson in the active tab and click the toolbar icon. The popup should show the visible area, JPEG dimensions, and JPEG file size in KiB. The image should be readable.
3. Dismiss the popup. Try another path on the same origin to verify approval is reused. Try `http://127.0.0.1:8080/sensitive` to verify the editable-field block.
4. Turn preview off before resuming analysis.

## Testing

```text
npm --prefix backend test
npm --prefix backend audit
node tests/benchmarks/screenshot-flow.mjs
```

The browser command uses a disposable Chrome profile, reserved test URLs fulfilled by local fixtures, and mock providers by default. Set `SNAPZIVEX_CHROME_BINARY` to an alternate local Chrome executable if necessary. Set `SNAPZIVEX_BENCH_SCREENSHOTS=1` to save the two synthetic documentation screenshots to the ignored `screenshots/` directory. Only set `SNAPZIVEX_BENCH_LIVE=1` when both accounts are authorized for a paid synthetic screenshot request and have sufficient credit.

For backend diagnostics, set `SNAPZIVEX_DEV_LOGS=1` and restart the backend. Enable **Verbose** in Chrome's worker and popup consoles. Match records by request ID to compare stage timings. The logs omit screenshots, keys, URLs, and results.

## Troubleshooting and beta limits

| Symptom | Resolution |
| --- | --- |
| The backend reports port 3000 is occupied | Stop the other process only if you control it. Restart Snapzivex on the packaged extension's configured loopback address. |
| Backend authorization fails | Re-enter the generated token in options. Chrome clears it when the extension reloads or the session ends. |
| The popup does not open automatically | Click the **OK** or **!** badge on the original tab within two minutes. If the result has expired, dismiss the notice and click again. |
| The page is blocked | Use a visible HTML page on an approved HTTPS or HTTP loopback origin, with plain synthetic content. |
| The screenshot is too large | Reduce the Chrome window size. The extension caps the data URL at 5 MiB and the API caps JSON at 6 MiB. |
| A provider fails or times out | Review its card, model, credential, balance, and service availability. The server gives providers a 20-second deadline. |
| Rate limited | Wait a minute. The API permits ten requests per minute per client IP, including health checks. |

Only the visible viewport is captured. Results are session-only and unopened results expire. This is a local beta. Live calls and account billing need separate verification on the operator's accounts. AI responses can be inaccurate.

## Privacy and responsible use

Approve only test origins you are authorized to use and review the visible tab before each click. Origin approval applies across all paths, queries, and fragments on the same scheme, host, and port. Keep personal information, credentials, confidential material, and restricted assessments out of captures. Details are in [PRIVACY.md](PRIVACY.md).

See [CONTRIBUTING.md](CONTRIBUTING.md) for development, [SECURITY.md](SECURITY.md) for reporting, and [CHANGELOG.md](CHANGELOG.md) for release history.

## License

[MIT](LICENSE).
