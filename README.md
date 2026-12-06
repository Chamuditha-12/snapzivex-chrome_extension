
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
4. In Snapzivex options, add the exact URLs of test pages you have permission to share, approve screenshot sharing, and connect using the backend access token.
5. On an approved page, click the toolbar icon. The compact results popup opens when analysis finishes. If Chrome blocks automatic opening, the **OK** badge lets you open the same result briefly.

Use dedicated test pages without credentials, confidential material, editable fields, or embedded frames. URL approvals apply to individual HTTPS pages or HTTP loopback pages. URLs with queries or fragments are ineligible.

For live analysis, put your authorized replacement provider keys only in `backend/.env`. Set `AI_MOCK_MODE=false`, `CLAUDE_MOCK_MODE=false`, and `DEEPSEEK_MOCK_MODE=false`, and configure an image-capable Claude model and `deepseek-flash`. Restart the backend to apply the settings. Keep mock mode enabled for tests.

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
