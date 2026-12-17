# Contributing

Use Node.js 24 LTS and follow [README.md](README.md) to install the backend and load the unpacked extension.

- Keep the existing module boundaries and prefer browser APIs and built-in Node.js tooling.
- Run `npm --prefix backend ci` and `npm --prefix backend test` before submitting a pull request.
- Run `node tests/benchmarks/screenshot-flow.mjs` for changes to capture, setup, the service worker, or popup behavior.
- Use mock providers and synthetic pages. Keep local configuration, real screenshots, keys, and test outputs out of Git.
- Describe the affected behavior and report the checks you actually ran.

Report private security concerns using [SECURITY.md](SECURITY.md).