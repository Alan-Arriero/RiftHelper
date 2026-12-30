import test from 'node:test'
import assert from 'node:assert/strict'
import { newArena, stepArena, SPELLS } from '../src/components/practiceEngine.js'

function simulate(level, seconds) {
  const arena = newArena(level)
  const settings = { spells: ['veigarE'], centered: false, speed: 260 }
  for (let i = 0; i < seconds * 20; i++) stepArena(arena, 0.05, settings, () => {})
  return arena
}

test('Veigar E is available as a ring hazard', () => {
  assert.equal(SPELLS.find(spell => spell.id === 'veigarE')?.kind, 'ring')
  const arena = simulate(0, 1.6)
  assert.equal(arena.threats[0]?.kind, 'ring')
})

test('highest rank schedules overlapping casts', () => {
  const random = Math.random
  try {
    Math.random = () => 0
    const arena = simulate(9, 2.3)
    assert.ok(arena.threats.length >= 2)
  } finally {
    Math.random = random
  }
})
