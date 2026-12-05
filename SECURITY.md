# Security

## Reporting a problem

Please report security issues privately through GitHub's
[private vulnerability reporting](https://docs.github.com/en/code-security/security-advisories/guidance-on-reporting-and-writing-information-about-vulnerabilities/privately-reporting-a-security-vulnerability)
on this repository rather than opening a public issue. Include steps to reproduce and the
version or commit you tested.

## Scope

Petri is a static web page. The pool runs in each visitor's browser, there are no accounts, and
nothing a visitor enters is sent to a server.

## Protections

- Designer names are reduced to lowercase letters and digits before they are used anywhere.
- Text from the simulation is always written to the page as plain text, never as HTML.
- Every gene from a design is clamped to a fixed range before it enters the pool.
- The page loads no third-party scripts. The only outside request is for the web font.
