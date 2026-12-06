// The chat route (rule 31): POST /api/chat + GET /api/chat/meta, inside the api router. This lab is
// MOCK ONLY: the interpreter returns a plan the page acts on (walkthrough / hop / held request) and
// meta says no model key exists. The lab's own wording: a hop reply never paraphrases HOPS.
import test from 'node:test';
import assert from 'node:assert/strict';
import { withServer } from './helpers.js';

const post = (base, body, ws = 'chat-1') => fetch(`${base}/api/chat`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-workspace': ws }, body: JSON.stringify(body) });

test('the chat meta endpoint is mock-only and honest about having no agent key', async () => {
  await withServer(async (base) => {
    const r = await fetch(`${base}/api/chat/meta`);
    const j = await r.json();
    assert.equal(r.status, 200);
    assert.equal(j.mode, 'mock');
    assert.equal(j.agent.configured, false);
    assert.match(j.agent.reason, /mock only/i);
    assert.ok(!('key' in j.agent));
    assert.equal(j.limits.messageChars, 2000);
    // Even a planted key cannot flip this lab: it has no Real mode at all.
    process.env.PERSONAL_AGENT_DEMO_ANTHROPIC_API_KEY = 'sk-plant';
    try {
      const j2 = await (await fetch(`${base}/api/chat/meta`)).json();
      assert.equal(j2.agent.configured, false);
      assert.ok(!JSON.stringify(j2).includes('sk-plant'));
    } finally { delete process.env.PERSONAL_AGENT_DEMO_ANTHROPIC_API_KEY; }
  });
});

test('a benefits ask plans the walkthrough from step 1 and names the flow in the lab\'s words', async () => {
  await withServer(async (base) => {
    const j = await (await post(base, { message: 'Show my benefits' })).json();
    assert.equal(j.mode, 'mock');
    assert.equal(j.ok, true);
    assert.equal(j.plan.action, 'walkthrough');
    assert.match(j.reply, /walkthrough|step 1|gateway/i);
  });
});

test('a hop ask plans a jump to the lab\'s own hop (gateway check → hop 9, consent → hop 6)', async () => {
  await withServer(async (base) => {
    const j1 = await (await post(base, { message: 'How does the gateway check the token?' })).json();
    assert.equal(j1.plan.action, 'hop');
    assert.equal(j1.plan.hop, 9);
    const j2 = await (await post(base, { message: 'What does the member approve?' })).json();
    assert.equal(j2.plan.hop, 6);
  });
});

test('a held-request ask plans the approval modal (the lab\'s existing generic held-request path)', async () => {
  await withServer(async (base) => {
    const j = await (await post(base, { message: 'Show me a held request' })).json();
    assert.equal(j.plan.action, 'held');
    assert.match(j.reply, /held|approv/i);
    // The plan does not decide: the workspace's decision state is untouched by the chat.
    const hold = await (await fetch(`${base}/api/hold`, { headers: { 'x-workspace': 'chat-1' } })).json();
    assert.ok(!hold.decision);
  });
});

test('unmatched text answers 200 with the lab help (never a 500)', async () => {
  await withServer(async (base) => {
    const r = await post(base, { message: 'book a flight to mars' });
    assert.equal(r.status, 200);
    const j = await r.json();
    assert.match(j.reply, /benefits|held|walkthrough/i);
    assert.equal(j.plan.action, 'none');
  });
});

test('bad and empty messages are 400 bad_message; a body over the api limit is 413 (the lab\'s own guard)', async () => {
  await withServer(async (base) => {
    assert.equal((await post(base, { message: '' })).status, 400);
    assert.equal((await post(base, {})).status, 400);
    // This lab's api router caps bodies at 1 kB, so a 2001-char message never reaches the chat:
    // the shared 2000-char limit stands, and the lab's own 413 answers first.
    assert.equal((await post(base, { message: 'x'.repeat(2001) })).status, 413);
    assert.equal((await post(base, { message: 'ok' })).status, 200);
  });
});

test('the chat makes no outbound request: netguard attempts stay at zero across turns', async () => {
  const { installNetguard } = await import('../src/netguard.js');
  const g = installNetguard();
  const before = g.attempts.length;
  await withServer(async (base) => {
    await post(base, { message: 'Show my benefits' });
    await post(base, { message: 'What does the member approve?' });
    await post(base, { message: 'Show me a held request' });
    await post(base, { message: 'gibberish' });
    assert.equal(g.attempts.length - before, 0);
  });
  g.restore();
});
