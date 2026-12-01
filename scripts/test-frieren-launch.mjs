import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';

// Connect to the installed desktop process through its supported local interface.
const endpoint = 'http://127.0.0.1:27420';
let ready = false;
for (let attempt = 0; attempt < 45 && !ready; attempt++) {
  try { ready = (await fetch(endpoint + '/health')).ok; } catch {}
  if (!ready) await sleep(1000);
}
assert.ok(ready, 'Installed desktop did not expose its health endpoint');
async function call(name, args = {}) {
  const response = await fetch(endpoint + '/mcp', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({jsonrpc:'2.0', id:1, method:'tools/call', params:{name,arguments:args}}),
  });
  assert.ok(response.ok, 'MCP HTTP status ' + response.status);
  const reply = await response.json();
  assert.ok(!reply.error && !reply.result.isError, JSON.stringify(reply));
  return JSON.parse(reply.result.content[0].text);
}
assert.ok((await call('list_cats')).cats.some(c => c.id === 'frieren'));
assert.equal((await call('switch_cat', {id:'frieren'})).activeCatId, 'frieren');
assert.equal((await call('list_cats')).activeCatId, 'frieren');
console.log('Installed desktop started, listed Frieren and switched to the new character.');
