# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html) (0.x rules during initial development).

## [Unreleased]

## [0.1.1] - 2026-11-28

### Added
- Added `-v` / `--version` CLI flag to print the current version from `package.json`.
- Extended `scripts/sync-manifests.mjs` (including `--check`) to synchronize and drift-check frontend version strings in `src/web/app.js` and `src/web/index.html`.
- Added local release preparation script `scripts/release.mjs` (`npm run release:prep -- patch|minor|X.Y.Z`), `CHANGELOG.md`, and `docs/RELEASING.md`.
- Added GitHub Actions workflows for CI (`.github/workflows/ci.yml`) and automated tagged releases with Skill ZIP uploads and GitHub Pages live demo refresh (`.github/workflows/release.yml`).

### Fixed
- Removed legacy `allowedYearKeywords` from `summary.json`'s `narrativeBank`, keeping only `suggestedYearKeywords` so agent-authored year seals are not constrained to a fixed shortlist.
- Simplified the copied rewrite prompt in the web sidebar and the DSH handoff prompt so they no longer expose internal file names or schema instructions.

## [0.1.0] - 2026-11-28

### Added
- Initial MIT open-source release of Silicon Buddy Wrapped.
- Read-only local scanner across 28 coding agent harnesses with zero external dependencies and Node.js >= 18.18 support.
- 9 story cards, 5 art themes, 8 embedded CC-BY studio tracks, 16+4 SBTI personas, 30fps story video export, and poster/receipt exports.
- Multi-machine redacted `.sbw.json` export & merge and built-in Agent Checkup (Beta).
- Multi-harness packaging for Claude Code, Codex, DSH, and standalone Skill ZIP releases, plus interactive GitHub Pages demo.

[Unreleased]: https://github.com/lonelymoon87/silicon-buddy-wrapped/compare/v0.1.1...HEAD
[0.1.1]: https://github.com/lonelymoon87/silicon-buddy-wrapped/compare/v0.1.0...v0.1.1
[0.1.0]: https://github.com/lonelymoon87/silicon-buddy-wrapped/releases/tag/v0.1.0
