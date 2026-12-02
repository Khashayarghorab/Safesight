// No email content or credentials are logged or stored by this Worker.
const encoder = new TextEncoder();
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const response = (status, text) => new Response(text, {
  status, headers: { 'Cache-Control': 'no-store', 'Content-Type': 'text/plain' }
});

async function verified(request, body, secret) {
  const id = request.headers.get('svix-id');
  const timestamp = request.headers.get('svix-timestamp');
  const signatures = request.headers.get('svix-signature');
  if (!id || !timestamp || !/^\d+$/.test(timestamp) || !signatures ||
      Math.abs(Date.now() / 1000 - Number(timestamp)) > 300) return false;
  try {
    const raw = Uint8Array.from(atob(secret.replace(/^whsec_/, '')), c => c.charCodeAt(0));
    const key = await crypto.subtle.importKey('raw', raw,
      { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
    const signed = encoder.encode(`${id}.${timestamp}.${body}`);
    for (const part of signatures.split(' ')) {
      const [version, signature] = part.split(',');
      if (version !== 'v1' || !signature) continue;
      const bytes = Uint8Array.from(atob(signature), c => c.charCodeAt(0));
      if (await crypto.subtle.verify('HMAC', key, bytes, signed)) return true;
    }
  } catch { return false; }
  return false;
}

export async function handle(request, env, send = fetch) {
  const url = new URL(request.url);
  if (url.pathname === '/health' && request.method === 'GET') return response(200, 'ok');
  if (url.pathname !== '/webhook') return response(404, 'Not found');
  if (request.method !== 'POST') return response(405, 'Method not allowed');
  if (!env.RESEND_API_KEY || !env.RESEND_WEBHOOK_SECRET || !env.FORWARDED_MESSAGES ||
      !uuid.test(env.RESEND_INBOX_ID || '') || !env.FORWARD_TO) return response(503, 'Not configured');
  if (Number(request.headers.get('Content-Length')) > 262144) return response(413, 'Too large');
  const body = await request.text();
  if (encoder.encode(body).length > 262144) return response(413, 'Too large');
  if (!await verified(request, body, env.RESEND_WEBHOOK_SECRET)) return response(401, 'Invalid signature');
  let event;
  try { event = JSON.parse(body); } catch { return response(400, 'Invalid JSON'); }
  const data = event.data;
  if (event.type !== 'inbox.email.received' || data?.inbox_id !== env.RESEND_INBOX_ID ||
      data?.email?.direction !== 'inbound') return response(200, 'Ignored');
  if (!uuid.test(data.thread_id || '') || !uuid.test(data.email_id || '') ||
      data.email.id !== data.email_id) return response(400, 'Invalid message');
  const dedupe = `gmail-forward:${data.inbox_id}:${data.email_id}`;
  try {
    if (await env.FORWARDED_MESSAGES.get(dedupe)) return response(200, 'Already forwarded');
    const endpoint = `https://api.resend.com/inboxes/${data.inbox_id}/threads/${data.thread_id}/emails/${data.email_id}/forward`;
    const result = await send(endpoint, {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`,
        'Content-Type': 'application/json', 'Idempotency-Key': dedupe },
      body: JSON.stringify({ to: [env.FORWARD_TO] }),
      signal: AbortSignal.timeout(20000)
    });
    if (!result.ok) {
      console.error('Resend forwarding failed', result.status);
      return response(502, 'Forwarding failed; retry required');
    }
    await env.FORWARDED_MESSAGES.put(dedupe, 'sent', { expirationTtl: 5184000 });
    return response(200, 'Forwarded');
  } catch {
    console.error('Forwarding temporarily unavailable');
    return response(503, 'Forwarding unavailable; retry required');
  }
}

export default { fetch(request, env) { return handle(request, env); } };
