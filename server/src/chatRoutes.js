// The chat route (rule 31): POST /api/chat + GET /api/chat/meta, mounted inside the api router
// behind withWorkspace (same Host/origin guards and 1 kB body limit as every page route). This lab
// is MOCK ONLY (config.js refuses Real) and the walkthrough lives in the browser, so the chat's
// mock turn returns a PLAN the page acts on — no model exists here at all. meta says exactly that:
// agent.configured is false with the honest reason, and no key can change it.
import { mockTurn } from './chatMock.js';
import { AGENT_LIMITS } from './chatAgent.js';

export function mountChat(api, { withWorkspace }) {
  api.get('/chat/meta', (_req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json({
      mode: 'mock',
      agent: { configured: false, model: null, reason: 'This lab is mock only: the chat is the lab\'s own offline interpreter, so no model key exists here. Mock chat needs no key.' },
      limits: { messageChars: AGENT_LIMITS.messageChars },
    });
  });

  api.post('/chat', withWorkspace((ws, req, res) => {
    const out = mockTurn({ message: req.body?.message });
    if (out.error) return res.status(out.error.status).json({ error: out.error.code, message: out.error.message });
    return res.json({ mode: 'mock', reply: out.reply, ok: out.ok, plan: out.plan });
  }));
}
