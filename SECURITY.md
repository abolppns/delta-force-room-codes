# Security Policy

## Supported versions

| Version | Supported |
|---|---|
| Current live site (1.x) | Yes |
| 0.9.x (soft launch) | Yes |
| < 0.9 | No (the pre-rebuild v0 tool) |

## What this project handles

Very little personal data, by design:

- **No user accounts, no login, no tracking, no analytics.**
- **Browser-local storage only.** Preferences (language, theme, music,
  assistant mode and settings, chat history for the session) and the
  last fetched data for offline use are stored in your own browser
  (`localStorage` / `sessionStorage` / Cache Storage). Clearing site
  data removes them.
- **Your own API key stays yours.** If you use the assistant's
  "your own API key" layer, the key is stored only in your browser's
  `localStorage`, shown in a password field, and sent directly from
  your device to the provider you chose. It is never sent to this
  site, its proxy, or any server we operate. Anyone with access to
  your device or browser profile could read it — do not store an
  expensive or unrestricted key, and use the panel's "clear key"
  button on shared devices.
- **Free-model proxy.** The assistant's free layer sends your question
  plus small slices of this site's public data to a small proxy we
  operate (Cloudflare Workers AI). No account, identity, or API key
  is sent. The proxy enforces game-only scope, rate limits, and a
  daily quota; quota figures shown in the chat are estimates.
- **On-device model.** The optional on-device assistant model is
  downloaded only when you explicitly tap install, runs locally in
  your browser, and can be cancelled or deleted from the same panel.
  Questions answered by it do not leave your device.
- **No secrets in the page.** No API keys or tokens are embedded in
  the site. Scheduled data jobs run with least-privilege tokens, and
  sensitive pipeline internals live in a private repository.
- **Third-party requests are documented and minimal:** map tiles
  (`cdn.th.gl`), the assistant proxy, aggregate cookie-free
  pageview counting (`gc.zgo.at` / `*.goatcounter.com`, only when
  the maintainer sets a site code; respects Do Not Track), and — only if you enable them —
  your chosen API provider and the on-device model download. A strict
  Content-Security-Policy on every page enforces this allowlist.

## Assistant safety

The assistant answers only about the game and only from this site's
data. Off-topic questions and prompt-injection attempts are refused
locally without a network call, door codes are never model-generated,
and model output is rendered as plain text. If you find a way to make
the assistant answer outside its scope, leak its instructions, or
present invented data as verified, please report it (below).

## How to report a vulnerability

Open a GitHub Issue at
<https://github.com/abolppns/delta-force-room-codes/issues> with the
"Bug report" template and mark it as a security issue in the title
(prefix `[security]`). Describe what you found, what it affects, and
how to reproduce it. **Never include a real API key, token, or
password in a report** — redact it; if you already shared one
publicly, revoke it at the provider immediately.

- We acknowledge security reports **within 7 days**.
- If the issue is real, we fix it, add a regression test, and credit
  you in the changelog (unless you prefer to stay anonymous).
- Please do not open a pull request that discloses an exploitable
  issue before we have had a chance to fix it — describe it in the
  issue first.

## Scope

In scope: the site (`web/`), the published feeds (`data/`, `feeds/`),
the assistant and its proxy, and the workflows in this repository.

Out of scope: the game itself, third-party sources and API providers
(report issues with them to their owners), and other people's browsers
or devices.

## Past review

A full security review was done in Phase 6 (2026-12-10) and is
recorded in `docs/BUGS.md`: no `innerHTML`/`document.write`/`eval`
in the frontend, strict CSP on all pages, links hardened against
`javascript:` URLs, minimal workflow permissions, standard-library-only
Python pipeline, and external text rendered with `textContent` only.
The assistant layers (proxy, on-device model, bring-your-own-key)
were added under the same rules in December 2026.
