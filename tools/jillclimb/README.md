# Match ranking

Replay sixteen groups of synthetic profiles. Vary activity, complementary intent and external quality signals. Compare the TypeScript ranker with the Jillclimb guest, including the score breakdown, explanation codes, quality cap and overlap labels.

The same profiles are scored in reverse order to guard against position bias. The fixture checks that strong social signals alone do not beat structural matches in these groups. It uses invented profiles, without a database, social API, accounts or messages.

## Run the check

Use Node 24 from the repository root. Install the locked development dependencies with `npm ci` first.

```sh
node tools/jillclimb/engine.mjs --setup
npm run replay:jillclimb
```

Setup verifies the JavaScript wrapper and Wasm from [OpenAI’s Jillclimb demo](https://jillclimb.openai.chatgpt.site/) by SHA-256. Replays use the verified cache offline. Set `JILLCLIMB_DIR` to use a directory containing the exact pinned pair. If either hash changes, stop and review both artifacts. Never commit the binaries or session snapshots.

## Try another decision

Each observation supplies `top`, `score`, `margin` over the runner-up, and `reasons`. Return `defer`, `compare` or `show`. This example reserves `show` for high overlap with a comfortable lead.

Save one JavaScript function expression in a separate file such as `../trial.js`.

```js
x => x.score < 0.56 ? 'defer' : x.score < 0.72 || x.margin < 0.15 ? 'compare' : 'show'
```

Run `npm run replay:jillclimb -- --candidate ../trial.js`. Keep the policy hash and plan hash with the tested Git revision. Changed decisions are reported as differences. A bad action, a mismatched reference result or a resource failure exits nonzero.

Each decision starts from a fresh [Jillclimb](https://github.com/openai/jillclimb) checkpoint. The policy has no host callbacks. Only the trusted adapter and rule sources run in Node. The child process has a 20-second timeout per job and bounded output. The demo reports fuel on return, so the fuel check cannot interrupt a running instruction. Use reviewed local experiments only.
