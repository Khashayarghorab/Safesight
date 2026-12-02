import test from 'node:test';
import assert from 'node:assert/strict';
import { handle } from './worker.mjs';

const inbox = 'ff21a3b3-d3c1-4737-82f3-eb8c7b0e7c2c';
const thread = '11111111-1111-4111-8111-111111111111';
const email = '22222222-2222-4222-8222-222222222222';
const secret = btoa('local-test-signing-secret-not-a-real-key');
const event = { type: 'inbox.email.received', data: {
  inbox_id: inbox, thread_id: thread, email_id: email,
  email: { id: email, direction: 'inbound' }
} };
function environment() {
  const sent = new Map();
  return { RESEND_API_KEY: 'local-test-only', RESEND_WEBHOOK_SECRET: `whsec_${secret}`,
    RESEND_INBOX_ID: inbox, FORWARD_TO: 'owner@example.test',
    FORWARDED_MESSAGES: { get: async k => sent.get(k), put: async (k,v) => sent.set(k,v) } };
}
async function signed(payload = event, age = 0) {
  const body = JSON.stringify(payload);
  const timestamp = String(Math.floor(Date.now() / 1000) - age);
  const id = 'msg_local_test';
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(atob(secret)),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const signature = new Uint8Array(await crypto.subtle.sign('HMAC', key,
    new TextEncoder().encode(`${id}.${timestamp}.${body}`)));
  return new Request('https://worker.example/webhook', { method: 'POST', body,
    headers: { 'svix-id': id, 'svix-timestamp': timestamp,
      'svix-signature': `v1,${btoa(String.fromCharCode(...signature))}` } });
}
test('signed inbound mail forwards to fixed owner and deduplicates replays', async () => {
  const env = environment(); let calls = 0;
  const send = async (url, options) => {
    calls++;
    assert.equal(url, `https://api.resend.com/inboxes/${inbox}/threads/${thread}/emails/${email}/forward`);
    assert.deepEqual(JSON.parse(options.body), { to: ['owner@example.test'] });
    assert.equal(options.headers['Idempotency-Key'], `gmail-forward:${inbox}:${email}`);
    return new Response('{}', { status: 200 });
  };
  assert.equal((await handle(await signed(), env, send)).status, 200);
  assert.equal(await (await handle(await signed(), env, send)).text(), 'Already forwarded');
  assert.equal(calls, 1);
});
test('rejects unsigned, tampered, old, and future requests without forwarding', async () => {
  const send = () => assert.fail('must not forward');
  const unsigned = new Request('https://worker.example/webhook', { method: 'POST', body: '{}' });
  assert.equal((await handle(unsigned, environment(), send)).status, 401);
  for (const age of [301, -301]) assert.equal((await handle(await signed(event, age), environment(), send)).status, 401);
  const original = await signed();
  const tampered = new Request(original.url, { method: 'POST', headers: original.headers, body: '{}' });
  assert.equal((await handle(tampered, environment(), send)).status, 401);
});
test('ignores other inboxes and outgoing messages', async () => {
  const send = () => assert.fail('must not forward');
  const wrongInbox = structuredClone(event); wrongInbox.data.inbox_id = thread;
  const outgoing = structuredClone(event); outgoing.data.email.direction = 'outbound';
  const otherType = structuredClone(event); otherType.type = 'inbox.email.sent';
  for (const payload of [wrongInbox, outgoing, otherType]) {
    assert.equal(await (await handle(await signed(payload), environment(), send)).text(), 'Ignored');
  }
});
test('returns failure and permits retry when Resend fails', async () => {
  const env = environment();
  assert.equal((await handle(await signed(), env, async () => new Response('', { status: 429 }))).status, 502);
  assert.equal(await (await handle(await signed(), env, async () => new Response('{}'))).text(), 'Forwarded');
});
test('fails closed without configuration and never accepts caller-selected IDs', async () => {
  assert.equal((await handle(await signed(), {}, () => assert.fail())).status, 503);
  const invalid = structuredClone(event); invalid.data.thread_id = '../../other';
  assert.equal((await handle(await signed(invalid), environment(), () => assert.fail())).status, 400);
});
