# The Sick Rose — HTML reference

This folder preserves the browser game from `b511070` for comparison. New game work starts in [Unity/Project](../../Unity/Project/) on `main`. See [NOW.md](../../NOW.md) for the current target.

## Run locally

From the repository root, use a Node.js environment with npm.

```sh
cd Reference/HTML
npm ci
npm run dev
```

Open the local address Vite prints. The browser stores watch tapes locally. They are separate from Unity bookmarks and checkpoints.

## Check the browser version

From this directory, run the following.

```sh
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

The Vite build goes to `Reference/HTML/dist`. The repository's Vercel configuration publishes this reference. The [pre-move snapshot](https://github.com/RileyTheRiler/TheThing/tree/html-reference-pre-unity) retains the original directory layout. Unity's [M17 replay comparison](../../Unity/Phase2.md) uses its own pinned input.
