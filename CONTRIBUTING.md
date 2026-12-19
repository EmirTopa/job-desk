# Contributing to Job Desk

Start from an up-to-date main branch. Fork the repository if you don't have write access. Keep each pull request focused on one change.

```sh
git switch main
git pull --ff-only
git switch -c feature/short-description
npm ci --ignore-scripts
```

Use Node 24 LTS. Branch prefixes such as `feature/`, `fix/`, `docs/` and `refactor/` help reviewers understand the change.

## Protect personal data

Use a separate temporary `JOB_DESK_HOME` outside the checkout for manual tests. Never commit a real CV, career notes, job history, local paths, exports or credentials. Use fictional data in screenshots. Inspect staged changes before pushing. Automated checks cover common patterns and cannot recognise every personal detail.

## Before opening a pull request

Run `npm run check` for formatting, syntax and privacy checks and `npm test` for the main suite. For local model changes, run `npm run setup:ai` and set `JOB_DESK_TEST_AI=1` before testing. This downloads the pinned model. Include reproduction steps and test results in the pull request.

Push your branch and open a pull request targeting main. Wait for CI and one approving review from a collaborator with write access. Resolve discussions and request a fresh review after substantive updates. Use squash merge. The repository administrator can bypass the review requirement through a pull request if no reviewer is available. The other protections still apply.

Report vulnerabilities through [private disclosure](SECURITY.md).
