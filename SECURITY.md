# Security Policy

OwnRead handles your AI provider API keys, so we take security reports seriously.

## Reporting a vulnerability

Please **do not open a public issue**. Instead, report it privately through
[GitHub Security Advisories](https://github.com/wooj1nBot/ownread/security/advisories/new).

Include, if you can:

- What an attacker could do (for example, read stored keys or inject script into pages)
- Steps to reproduce, or a minimal proof of concept
- The OwnRead version and browser you tested

You can expect an initial response within a few days. Once a fix is released, we are happy to credit you in the release notes.

## Scope

- Exposure of API keys stored in `chrome.storage.local`
- Script injection through translated content (OwnRead never uses `innerHTML` for model output)
- Privilege-boundary bypasses between web pages and the extension's background worker
- Requests sent anywhere other than the provider endpoint you configured

## Supported versions

Security fixes are released for the latest version only.
