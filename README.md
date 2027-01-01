# Overlap

Who might give you useful feedback on a project? Overlap is a Farcaster Mini App prototype that ranks a small set of people and shows why each one came up.

In [one test](tests/overlap-score.test.ts), a builder with a Neynar score of 0.62 ranks ahead of a trader with 0.98. The builder shares the viewer’s interests and offers to brainstorm. The viewer is looking for feedback.

## What changes when you switch roles?

Here are the first matches from two runs with the sample profiles. Both use Ethereum and Base. On the left I picked **Builder**. On the right I picked **Creator**.

<p align="center">
  <img src="docs/builder.png" width="48%" alt="Builder match. The viewer wants feedback and the match is open to brainstorming. They share interests in AI and Mini Apps.">
  <img src="docs/creator.png" width="48%" alt="Creator match. The viewer wants help with distribution and the match offers it. They share interests in content and memes.">
</p>

## Try a match

Use Node.js 22.11 or newer. No API credentials are needed for the browser preview.

```sh
npm ci
npm run dev
```

Open [the preview](http://127.0.0.1:3000/). Choose **Builder**, select **Continue**, then add **Base** alongside **ETH** and choose **See matches**. Read the first card. Select **Edit profile** and **Back**, switch from **Builder** to **Creator** and compare the reasons.

The browser preview skips the wallet step. The embedded Farcaster experience requires a wallet connection. Both start with [a fixed set of candidates](src/lib/seed-data.ts) and fill in interests and collaboration preferences from defaults.

## How a match is scored

[The ranking function](src/lib/scoring/overlap.ts) compares what each person wants with what the other offers, in both directions. It combines eight signals and picks up to five reasons for [the match card](src/components/match-card.tsx).

| Signal | Weight |
| --- | ---: |
| Roles and collaboration intent | 18% each |
| Topics | 16% |
| Ecosystems and interests | 14% each |
| Channels | 10% |
| Social graph | 6% |
| Recent activity | 4% |

An optional Neynar score adjusts the result by at most 8% in either direction. Without a score the multiplier is 1. Change a weight or a pairing in `compatibilityMap` and run `npm test` to see which rankings or explanations change.

## Build and check

`npm run check` runs ESLint, the test suite and a static Next.js export. The build fetches web fonts. To use Webpack for the export, run `npm run build -- --webpack`. The output goes to `out/`.

[The catalog](src/lib/catalog.ts) can enrich the sample at build time. `SNAPCHAIN_BASE_URL` supplies social data and `NEYNAR_API_KEY` enables the score adjustment. The exported site keeps that snapshot until the next build.

For your own deployment, set `NEXT_PUBLIC_APP_URL`. [The manifest generator](scripts/build-farcaster-manifest.mjs) reads `FARCASTER_HEADER`, `FARCASTER_PAYLOAD`, `FARCASTER_SIGNATURE` and `FARCASTER_WEBHOOK_URL` for the public Mini App manifest. Keep private keys and API credentials out of that file.

To check a locally served export, run `SMOKE_URL=http://127.0.0.1:5000 npm run smoke` with the matching local port.
