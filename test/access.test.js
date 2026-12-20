import test from 'node:test';
import assert from 'node:assert/strict';
import { canSee } from '../lib/agency.js';
test('exclusive listing overrides office defaults', () => {
  const p = { agentId: 'a', exclusive: true };
  assert.equal(canSee({id:'b'}, {}, p), false);
  assert.equal(canSee({id:'a'}, {}, p), true);
  assert.equal(canSee({role:'owner'}, {}, p), true);
});
