# Snapzivex privacy

Snapzivex captures the visible tab after you explicitly click the toolbar on an approved origin. Approvals apply to a scheme, host, and port. The extension checks eligibility around capture and blocks incognito, common private routes, non-HTML pages, and pages with editable fields or embedded documents. Visible text and images can still contain personal information. Use only authorized synthetic pages and review the visible area before clicking.

Local preview keeps the screenshot in Chrome. Pending previews and results use session storage for toolbar recovery. They are consumed when opened and expire after two minutes if unopened. The extension does not create screenshot files during normal use.

Analysis sends the screenshot to the configured loopback backend. Mock responses are generated locally. Each enabled, image-capable live provider receives the screenshot and a fixed analysis prompt. Provider handling and retention depend on your account terms and settings. Consult [Anthropic's Privacy Center](https://privacy.anthropic.com/) and the [DeepSeek privacy policy](https://cdn.deepseek.com/policies/en-US/deepseek-privacy-policy.html).

The extension stores approved origins locally and the backend access token in Chrome session storage. It stores your theme locally. Provider keys stay in the backend environment. Diagnostic stage records contain timing, status, and a request ID. They omit screenshot data, provider answers, tokens, and URLs.

Use **Revoke permission** to remove origin approval and **Disconnect** to clear the token. Remove the extension to clear its local settings.