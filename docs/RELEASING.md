# Releasing

The core package is published to npm with provenance from GitHub Actions.

## One-time setup (maintainer)

1. Open https://www.npmjs.com/package/econ-calendar/access
2. Under "Trusted publishing", add a publisher:
   - Publisher: GitHub Actions
   - Organization or user: `abodjmal2004`
   - Repository: `econ-calendar`
   - Workflow filename: `release.yml`
   - Environment: `npm`
3. In GitHub, create the `npm` environment under Settings -> Environments (no secrets needed).

After that, `release.yml` publishes without any token.

## Every release

```bash
pnpm -r test
pnpm -r build
git tag v0.1.1
git push origin v0.1.1
```

The workflow builds, tests, publishes `packages/core` with `--provenance`, and creates a GitHub release.

## Before Trusted Publishing is configured

Publish manually:

```bash
cd packages/core
npm stage publish --access public
npm stage approve <stage-id>
```

Approving needs a one-time password; the CLI prints a browser URL that also works without an authenticator app.
