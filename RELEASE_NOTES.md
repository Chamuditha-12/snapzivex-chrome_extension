# Snapzivex v0.1.0 Beta

**One click. Multiple minds.**

Snapzivex captures the visible part of an approved practice page and compares Claude and DeepSeek responses in a compact Chrome popup. This is the first public beta for local testing and feedback.

- Compare provider responses in the same popup, copy responses, and choose light, dark, or system theme.
- Preview an authorized screenshot locally with its dimensions and size.
- Start in mock mode without API keys or AI credits. Enable providers individually when your accounts have access and credit.
- Recover pending results through the toolbar if Chrome declines automatic popup opening.

### Installation

Extract `snapzivex-v0.1.0-beta.1-extension.zip`. In Chrome 127 or newer, open `chrome://extensions`, enable Developer mode, and load the extracted folder. Analysis requires the matching local Node.js backend. Get the source for tag `v0.1.0-beta.1` and follow [README.md](https://github.com/Chamuditha-12/snapzivex-chrome_extension/blob/v0.1.0-beta.1/README.md) for backend configuration and synthetic practice pages.

### Verification and limitations

Local Node.js tests and the Chrome mock integration suite were executed for this beta. Live Claude and DeepSeek calls require authorized keys and sufficient credit and were not verified for this release. Capture covers the visible viewport. Use approved synthetic sites and review the page before clicking.

Licensed under MIT.
