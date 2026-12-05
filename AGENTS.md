# Repository Rules

## Git & CI Rules

- Never poll, watch, or wait for GitHub Actions or CI/CD workflows to complete after pushing code.
- Once `git push` succeeds, report the commit hash and end the turn immediately.
