// Vercel serverless function: keeps GROQ_API_KEY on the server. The browser never sees the key.
const ENDPOINT = 'https://api.groq.com/openai/v1/chat/completions';
const hits = new Map();
const limited = ip => { const now = Date.now(); const a = (hits.get(ip) || []).filter(t => now - t < 60000); a.push(now); hits.set(ip, a); return a.length > 40; };
const send = (res, code, obj) => { res.statusCode = code; res.setHeader('Content-Type', 'application/json'); res.setHeader('Cache-Control', 'no-store'); res.end(JSON.stringify(obj)); };
async function readBody(req) { if (req.body && typeof req.body === 'object') return req.body; let s = ''; for await (const c of req) { s += c; if (s.length > 400000) break; } try { return JSON.parse(s || '{}'); } catch { return null; } }
const clean = m => {
  if (!m || !['system', 'user', 'assistant', 'tool'].includes(m.role)) return null;
  const o = { role: m.role, content: typeof m.content === 'string' ? m.content.slice(0, 12000) : null };
  if (m.role === 'assistant' && Array.isArray(m.tool_calls)) o.tool_calls = m.tool_calls.slice(0, 6).map(t => ({ id: String(t.id), type: 'function', function: { name: String(t.function?.name), arguments: String(t.function?.arguments || '{}').slice(0, 2000) } }));
  if (m.role === 'tool') o.tool_call_id = String(m.tool_call_id);
  return o;
};
export default async function handler(req, res) {
  const key = process.env.GROQ_API_KEY;
  if (req.method === 'GET') return send(res, 200, { ok: true, configured: Boolean(key) });
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
  if (!key) return send(res, 503, { error: 'AI agent is not configured: set GROQ_API_KEY in the Vercel project settings.' });
  const ip = String(req.headers?.['x-forwarded-for'] || 'local').split(',')[0].trim();
  if (limited(ip)) return send(res, 429, { error: 'Too many requests. Please wait a minute.' });
  const body = await readBody(req);
  if (!body || !Array.isArray(body.messages) || body.messages.length === 0 || body.messages.length > 40) return send(res, 400, { error: 'Invalid request.' });
  const messages = body.messages.map(clean); if (messages.some(m => !m)) return send(res, 400, { error: 'Invalid message.' });
  if (JSON.stringify(messages).length > 80000) return send(res, 413, { error: 'Request too large.' });
  const payload = { model: process.env.GROQ_MODEL || 'llama-3.3-70b-versatile', messages, temperature: 0.2, max_tokens: 1400 };
  if (Array.isArray(body.tools) && body.tools.length && body.tools.length <= 8) { payload.tools = body.tools.map(t => ({ type: 'function', function: { name: String(t.function.name), description: String(t.function.description || '').slice(0, 500), parameters: t.function.parameters || { type: 'object', properties: {} } } })); payload.tool_choice = 'auto'; }
  try {
    const r = await fetch(ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` }, body: JSON.stringify(payload) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return send(res, r.status === 429 ? 429 : 502, { error: j?.error?.message || `Groq API error (${r.status})` });
    const m = j.choices?.[0]?.message || {};
    return send(res, 200, { message: { role: 'assistant', content: m.content ?? null, ...(m.tool_calls ? { tool_calls: m.tool_calls } : {}) }, usage: j.usage || null });
  } catch (e) { return send(res, 502, { error: 'Could not reach the AI service.' }); }
}
