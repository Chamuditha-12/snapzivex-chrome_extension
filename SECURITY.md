# Security policy

Security reports are welcome for the current beta. Use **Security → Report a vulnerability** in the GitHub repository if private reporting is enabled. If that option is unavailable, open a public issue asking for a private channel and omit sensitive details. Include the version, affected component, and a minimal synthetic description.

Keep the backend on loopback with a randomly generated access token. Keep provider keys in the ignored `backend/.env` or the backend process environment. If a credential is exposed, revoke it with its issuer and replace it before continuing. Review dependency advisories with `npm --prefix backend audit`.

The manifest grants temporary active-tab access and scripting for page inspection, storage for consent and session state, alarms for result expiry, and host access to the loopback API. The backend authenticates before JSON parsing and applies input size limits, request rate limits, and provider deadlines. Snapzivex is a single-user local beta.