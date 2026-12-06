# Repository Guidelines

## Scope and architecture

- Maintain one Next.js App Router application with React, strict TypeScript, Material UI and PostgreSQL. Keep application scope to the store catalog and its administration.
- Organize UI by feature under `src/features`, application composition under `src/app`, common contracts under `src/shared` and Node/PostgreSQL concerns under `src/server`.
- Keep UI, HTTP validation, authorization, and persistence responsibilities focused. Use explicit English identifiers, `@/` for application imports, direct MUI component paths, and Spanish user-facing text and accessibility labels.
- Use versioned additive SQL migrations. Never edit an applied migration. Keep SQL parameterized, transactions short, and the connection pool bounded. Preserve decimal price precision and the distinction between zero stock and untracked stock.
- Authorize every protected route on the server. Store session token hashes in PostgreSQL, set HttpOnly cookies, and check the origin of browser mutations. Keep credentials and real environment files out of Git and logs.
- Preserve transactional audit history, per-actor idempotency keys, unique active SKUs, and optimistic record versions. Keep password hashes and secrets out of API responses and audit snapshots.
- Treat the browser-only demo as synthetic data. Document any demo behavior that differs from production in the manual.

## Implementation and checks

- Use focused functions and meaningful errors. Avoid broad ESLint or Sonar exclusions, generic abstraction layers, and additional dependencies without a concrete benefit.
- Keep the UI responsive, keyboard operable and accessible. Use associated labels, clear empty and failure states, and named icon controls.
- Use the npm version bundled with the pinned Node runtime. Keep `package-lock.json` synchronized and run `npm audit` after dependency changes.
- Format with `npm run format`. Run `npm run format:check`, `npm run lint`, `npm run typecheck`, `npm run build`, and `npm test` against an isolated PostgreSQL instance. Verify affected UI flows in a browser.
- Keep the standalone non-root image multi-stage and digest-pinned. Preserve the health endpoint, read-only application filesystem, small build context, and runtime resource limits.
- Keep `README.md`, `docs/api-routes.md`, environment examples, and `docs/manual` aligned with runtime behavior. Manual screenshots belong under `docs/manual/capturas` and stay out of the Docker context.
- Increment `package.json` SemVer for a new release and keep `package-lock.json` aligned. Use the version in Settings and GitLab image tags. Never overwrite a published tag.
- Review `git diff --check` and the staged contents before committing. Use English imperative Conventional Commit messages.
