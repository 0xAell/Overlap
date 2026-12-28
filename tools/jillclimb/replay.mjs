// Synthetic discovery fixtures never resolve a user or call a social API.
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { buildSync } from 'esbuild'
import { call, comparePolicy, replay } from './engine.mjs'

const config = {
  absWorkingDir: fileURLToPath(new URL('../../', import.meta.url)),
  entryPoints: ['src/lib/scoring/overlap.ts'],
  bundle: true,
  platform: 'neutral',
  mainFields: ['module', 'main'],
  target: 'es2022',
  write: false,
  legalComments: 'none',
}
const { rankMatches } = await import(
  'data:text/javascript;base64,' +
    Buffer.from(buildSync({ ...config, format: 'esm' }).outputFiles[0].contents).toString('base64')
)
const setup = [buildSync({ ...config, format: 'iife', globalName: 'scorer' }).outputFiles[0].text]

const viewer = {
  discovery: {
    roles: ['builder'],
    ecosystems: ['base'],
    interests: ['ai', 'mini_apps'],
    seeking: ['dev'],
    offering: ['feedback'],
  },
  activity: { channels: ['miniapps'], followingFids: [1, 2, 3] },
}
const cases = []
for (const signal of [null, 0, 0.5, 1]) {
  for (const intent of [false, true]) {
    for (const active of [false, true]) {
      const activity = {
        activeDays7d: active ? 7 : 0,
        activeDays30d: active ? 25 : 0,
        castsLast7d: active ? 14 : 0,
        repliesLast7d: active ? 10 : 0,
        followingFids: active ? [1, 2] : [],
        channels: active ? ['miniapps'] : [],
        extractedInterests: active ? ['ai', 'mini_apps'] : [],
        extractedEcosystems: active ? ['base'] : [],
      }
      const discovery = {
        ...viewer.discovery,
        seeking: intent ? ['feedback'] : ['designer'],
        offering: intent ? ['build'] : ['distribution'],
      }
      const similar = { id: 'structure', discovery, activity, neynarScore: signal }
      const social = {
        id: 'social',
        discovery: {
          roles: ['trader'],
          ecosystems: ['solana'],
          interests: ['trading'],
          seeking: ['distribution'],
          offering: ['distribution'],
        },
        activity: { ...activity, followingFids: [1, 2, 3] },
        neynarScore: 1,
      }
      const partial = {
        id: 'intent',
        discovery: {
          ...discovery,
          roles: ['creator'],
          interests: ['ai'],
          seeking: ['feedback'],
          offering: ['build'],
        },
        activity,
        neynarScore: 0.5,
      }
      cases.push([social, similar, partial])
    }
  }
}
function rank(profile, group, score = scorer.rankMatches) {
  return score(profile, group).map(({ candidate, score, overlapLabel, reasons, breakdown }) => ({
    id: candidate.id,
    score,
    overlapLabel,
    breakdown,
    reasons: reasons.map((r) => r.code),
  }))
}
const { rows, ...evidence } = replay({
  setup,
  branches: cases.map((candidates, i) => ({
    name: 'group-' + i,
    expr: call(rank, viewer, candidates),
    then: call(rank, viewer, [...candidates].reverse()),
  })),
})
const observations = rows.map(({ value, next }, i) => {
  assert.deepEqual(value, rank(viewer, cases[i], rankMatches))
  assert.deepEqual([...next].sort(byId), [...value].sort(byId))
  for (const [p, x] of value.entries()) {
    assert.ok(x.score >= 0 && x.score <= 1 && (p === 0 || x.score <= value[p - 1].score))
    assert.equal(
      x.overlapLabel,
      x.score >= 0.72 ? 'High overlap' : x.score >= 0.56 ? 'Strong overlap' : 'Warm overlap',
    )
    assert.ok(x.reasons.length <= 5)
    assert.ok(x.breakdown.qualityMultiplier >= 0.92 && x.breakdown.qualityMultiplier <= 1.08)
  }
  const winner = value[0]
  assert.notEqual(winner.id, 'social')
  return {
    top: winner.id,
    score: winner.score,
    margin: winner.score - value[1].score,
    reasons: winner.reasons,
  }
})
function byId(a, b) {
  return a.id.localeCompare(b.id)
}
const policy = comparePolicy(observations, ['show', 'compare', 'defer'], (x) =>
  x.score < 0.56 ? 'defer' : x.margin < 0.1 ? 'compare' : 'show',
)
console.log(JSON.stringify({ evidence, observations, policy }))
