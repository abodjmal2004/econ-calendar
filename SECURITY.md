# Security policy

## Supported versions

Only the latest published version of each package receives security fixes.

## Reporting a vulnerability

Do not open a public issue for security problems. Email bda444693@gmail.com with:

- A description of the issue and its impact
- Steps to reproduce, or a proof of concept
- The affected package and version

You will get a reply within 72 hours. Once a fix is ready, a new version is published and the advisory is disclosed after users had time to update.

## Scope

The library parses third-party HTML and JSON. Treat calendar data as untrusted input: the parsers never execute content and only extract text, but a malicious feed could still contain surprising values. The bot never runs commands from messages.
