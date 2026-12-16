# Security

## Reporting a problem

Please report security issues privately through GitHub's
[private vulnerability reporting](https://docs.github.com/en/code-security/security-advisories/guidance-on-reporting-and-writing-information-about-vulnerabilities/privately-reporting-a-security-vulnerability)
on this repository rather than opening a public issue. Include steps to reproduce and the
version or commit you tested.

## Scope

Petri is one Node server that runs a shared pool and serves the page. There are no accounts and
no passwords. Each browser makes a random visitor key that keeps its designer names and daily
treats its own; copying that key to another browser carries the names along. Designer names, the
families people release and their history are public.

## Protections

- Visitor keys are only stored as hashes.
- Every request is checked on the server: genes are clamped to fixed ranges, designer names are
  reduced to lowercase letters and digits and checked against a list of names that are not
  allowed, and creature names must be ones the designer can produce.
- Releases and treats are limited per visitor and per network, per day, and every network has
  a cap on API requests per minute. An IPv6 network is the /64 block a home or server is
  usually given, so switching addresses inside it does not get around the limits. Behind
  Cloudflare the real visitor address is used, not the proxy's.
- Slow or stalled requests are cut off.
- The API only accepts small JSON bodies with a custom header, which other sites cannot send
  from a visitor's browser.
- The number of live viewers is capped overall and per network, and viewers that fall far
  behind are disconnected.
- Saved data is checked field by field when the server starts and when the page reads it.
- Pages are served with a strict Content Security Policy and other security headers. Text from
  the pool is always written to the page as plain text, never as HTML.
- The page makes no requests to other sites: its scripts, styles and font are all served by
  the same server.
