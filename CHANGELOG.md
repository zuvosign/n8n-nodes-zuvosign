# Changelog

## 0.1.0

First version.

- ZuvoSign node: Send PDF, Send From Template, Get, Get Many, Send Reminder, Cancel and Download File for signature
  requests; Get Many for templates; Verify for signed PDFs. Usable as a tool by the AI Agent node.
- ZuvoSign Trigger: starts a workflow when a request is sent, viewed, signed, completed, declined, cancelled or
  expired. Every delivery is checked against its own secret, then the request is read again from ZuvoSign.
- Credentials: an API key, or Connect with OAuth 2 (PKCE, nothing to copy).
