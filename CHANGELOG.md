# Changelog

## 0.1.0-beta.1

First public beta candidate for Chrome Manifest V3.

- Compare parallel Claude and DeepSeek responses with independent mock modes and provider error handling.
- Capture the visible area of approved synthetic sites and diagnose it locally without provider calls.
- Copy responses from the compact, theme-aware popup and recover pending results from the toolbar if Chrome declines automatic opening.
- Reject replayed authenticated request IDs and compressed analysis bodies. Report missing provider keys and validate the backend access token at startup.
- Add mock-mode CI, release documentation, and isolated browser regression coverage.

Chrome uses numeric manifest version `0.1.0` with display version `0.1.0-beta.1`.