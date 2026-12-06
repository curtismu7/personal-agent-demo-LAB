// The Mock chat agent (rule 31): a fully OFFLINE interpreter over this lab's own walkthrough. This
// lab is a sequence diagram, not a server flow: the walkthrough lives in the browser (the stepper).
// The chat maps a message onto the lab's OWN hops (server/src/flowData.js HOPS) or the lab's own
// held-request simulation (the approval modal), and the page acts on the plan — jump to the hop,
// run the walkthrough, open the held-request modal. No model is called; netguard stays at zero.
import { AGENT_LIMITS } from './chatAgent.js';

const HELP = [
  'I am the member\'s mock assistant: I walk this lab\'s 12-step flow — how an AI assistant reaches a member\'s benefits through an MCP gateway — and I can open the simulated held-request approval.',
  'Say: "Show my benefits" (run the walkthrough from step 1), "How does the gateway check the token?" (hop to step 9), "What does the member approve?" (hop to step 6, consent), "Why does the assistant need a signed assertion?" (step 7, CIMD), "Show me a held request" (the simulated approval modal), "What happens if Protect flags me?" (the risk evaluation), or "What can you do?".',
].join(' ');

// One alias class per ask family, in the visitor's words. hop is the 1-based hop in HOPS.
const ALIASES = [
  { kind: 'hop', hop: 9, re: /gateway (check|validat)|how does the gateway|token (get )?check/i },
  { kind: 'hop', hop: 6, re: /what does the member approve|consent|protect|risk|flagg?ed|sign[- ]?in/i },
  { kind: 'hop', hop: 7, re: /signed assertion|cimd|client metadata|why does the assistant need|code exchange/i },
  { kind: 'hop', hop: 1, re: /where do (we|you) start|first step|401|no token/i },
  { kind: 'hop', hop: 10, re: /policy decision|fine[- ]?grained|authorize.{0,10}decision|deny/i },
  { kind: 'hop', hop: 12, re: /what does the assistant (hold|keep)|never the member|end (of|to) the (flow|walkthrough)|last step/i },
  { kind: 'held', re: /held request|approval|approve me|sensitive request|upgrade my seat|points/i },
  { kind: 'walkthrough', re: /benefits|show my|walkthrough|run (the|all)|full flow|twelve|12 steps/i },
];

export function interpret(message) {
  const m = String(message ?? '');
  const hit = ALIASES.find((a) => a.re.test(m));
  if (!hit) return { kind: 'help' };
  return { kind: hit.kind, hop: hit.hop ?? null };
}

/**
 * One mock chat turn: pure — no server state to run (the lab's only server state is the held
 * request's decision, which the page's modal drives). Returns a PLAN the page acts on:
 *   { reply, ok, plan: { action: 'walkthrough' | 'hop' | 'held', hop? } }
 * The page does the acting (stepper.goTo / modal), so the chat and the buttons share one mechanism.
 */
export function mockTurn({ message } = {}) {
  if (typeof message !== 'string') return { error: { status: 400, code: 'bad_message', message: 'message must be text.' } };
  if (message.length > AGENT_LIMITS.messageChars) return { error: { status: 400, code: 'bad_message', message: `A message longer than ${AGENT_LIMITS.messageChars} characters is refused.` } };
  const trimmed = message.trim();
  if (!trimmed) return { error: { status: 400, code: 'bad_message', message: 'The message is empty.' } };
  const plan = interpret(trimmed);
  if (plan.kind === 'help') return { reply: HELP, ok: false, plan: { action: 'none' } };

  if (plan.kind === 'held') {
    return {
      ok: true,
      reply: 'Opening the simulated held request: a sensitive ask the policy engine pauses for a human decision. Approve or Decline it in the modal — the decision is this workspace\'s only server state.',
      plan: { action: 'held' },
    };
  }
  if (plan.kind === 'walkthrough') {
    return {
      ok: true,
      plan: { action: 'walkthrough' },
      reply: 'Running the walkthrough from step 1: the assistant calls the tool with no token (401), discovers the resource and OAuth metadata, the browser signs in with CIMD and consent (Protect risk in the background), the signed exchange mints a token, the gateway validates it, the policy point decides, and only then does the benefits API answer. Watch the diagram step through.',
    };
  }
  // A hop ask: the page jumps to that hop's first message; the reply is the hop's own say (the
  // lab's wording, filled by the page's cast — the chat quotes the lab, it never paraphrases).
  return { ok: true, plan: { action: 'hop', hop: plan.hop }, reply: `Jumping to step ${plan.hop} — the lab's own walkthrough text for that hop is on the track above the diagram.` };
}
