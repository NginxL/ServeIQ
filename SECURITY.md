# Security Policy

## Supported versions

Only the `main` branch is maintained. Fixes are released to `main` and, when
applicable, to a tagged release.

## Reporting a vulnerability

**Do not open a public issue for a security problem.** Public issues expose
exploitable details before a fix exists.

Use GitHub's private report flow:

1. Go to the repository's **Security** tab.
2. Click **Report a vulnerability**.
3. Describe the problem, affected files/routes, impact, and steps to reproduce.

If private reporting is unavailable, email babarnaseer716@gmail.com with the
subject `ServeIQ security report`.

We aim to acknowledge within 72 hours and to agree a disclosure timeline with
you before any public mention. Please give us a reasonable window to fix the
issue first.

## What to include

- Affected version or commit.
- Route or file (for example `src/utils/helper/authHelper.ts`).
- Impact: what an attacker can read, change, or do.
- Reproduction steps or a minimal proof of concept.

## Known work in progress

A full read-only system audit is tracked in [SYSTEM_AUDIT_REPORT.md](./SYSTEM_AUDIT_REPORT.md).
Sensitive findings from that audit are handled as private advisories, not
public issues. Do not assume a listed problem is already fixed.

## Safe contributions

Never include real credentials, customer data, database dumps, or `.env.local`
in an issue, pull request, or screenshot. Redact tokens and personal data.
