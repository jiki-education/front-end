# Development Commands

## Core Commands

- `./bin/dev` - Start development server on port 3061
- `pnpm typecheck` - Check TypeScript types (run from monorepo root)
- `pnpm run lint` - Run ESLint for code quality checks
- `pnpm run format` - Format code with Prettier
- `pnpm run format:check` - Check code formatting without changing files
- `pnpm run build` - Build production bundle (CAUTION: can break dev server)
- `pnpm run start` - Start production server

## Testing Commands

### Unit/Integration Tests

- `pnpm test` - Run unit tests once
- `pnpm test:watch` - Run unit tests in watch mode
- `pnpm typecheck` - Run after tests to check for TypeScript errors

### E2E Tests (Playwright)

- `pnpm test:e2e` - Run all Playwright E2E tests
- `pnpm test:e2e:headed` - Run Playwright tests with visible browser
- `pnpm test:e2e:debug` - Run Playwright tests in debug mode
- `pnpm test:e2e auth-flows.test.ts network-error.test.ts` - Run specific test files

### Production Tests

- `pnpm test:production` - Build the app with OpenNext, serve it with `wrangler dev` on port 3082 and run `tests/production/` against it. The build writes to `.next`, so stop any dev server running in the same checkout first (see `testing.md`)

### Setup

- `pnpm exec playwright install chromium` - Install Chromium browser for Playwright E2E tests (required after fresh clone)

## Code Quality Commands

### Dead Code Detection

- `npx knip` - Run knip to detect unused code, dependencies, and exports across the codebase
- `npx tsx scripts/analyze-exports.ts [file]` - Analyze specific file for unused exports and class members
- `/cleanup [target]` - Claude Code slash command for automated dead code cleanup (requires approval before changes)

## Package Management

This project uses pnpm with workspaces for monorepo management:

- `pnpm install` - Install dependencies (including workspace packages)
- `pnpm add [package]` - Add new dependency
- `pnpm remove [package]` - Remove dependency
- `pnpm prepare` - Set up Husky git hooks (runs automatically after install)

## Development Server

The dev server runs on port 3061 by default:

- URL: http://localhost:3061
- Uses webpack (Turbopack disabled due to pnpm workspace compatibility issues)
- Hot module replacement enabled

### Important Notes

- **Build Command**: Avoid using `pnpm run build` during development as it can cause the dev server to break with ENOENT errors for buildManifest.js.tmp files
- **Turbopack**: Currently disabled due to incompatibility with pnpm workspaces and the interpreters package. Using webpack instead
- **Type Checking**: Always use `pnpm typecheck` (from monorepo root) for type checking instead of the build command
- **Type checking the app**: `app` has no `typecheck` script, so the root `pnpm typecheck` checks the other packages only. Run `npx tsc --noEmit` in `app/` (the pre-commit hook does). It needs the gitignored files in `lib/generated/`, which `./bin/dev` writes. In a fresh worktree, run the `*:generate` scripts in `package.json` plus `scripts/generate-interpreter-i18n-cache.js` and `scripts/generate-levels-i18n-cache.js` first.
