/** Match the behaviour, independently of tool names or the domain of the example. */
export function mechanism(text: string) {
  const reset = /\b(?:reset|restart|cancel|reschedule)\w*\b.{0,32}\b(?:timer|timeout|delay)\b/i;
  const quiet = /\b(?:silence|inactivity|quiet period|pause in|stops? (?:typing|scrolling)|(?:typing|scrolling|events?|input) stops?)\b/i;
  const repeated = /\b(?:each|every|another|new|last) (?:\w+ )?(?:event|input|change|keystroke|keypress|call|update|click)\b/i;
  const stream = /\b(?:typing|scrolling|events?|keystrokes?|inputs?|clicks?|updates?)\b/i;
  if ((reset.test(text) && (quiet.test(text) || repeated.test(text))) ||
      (quiet.test(text) && stream.test(text) && /\b(?:wait|only|until|after)\b/i.test(text))) return "Debouncing";
  if (/\b(?:operation|request|transaction|deduplication|idempotency)[ _-]?(?:id|identifier|key)\b/i.test(text) &&
      /\b(?:duplicat\w*|retries|retry|replay\w*|repeated)\b/i.test(text) &&
      /\b(?:return|reuse|store|save|ignore|reject|skip|prevent|avoid)\w*\b/i.test(text)) return "Idempotency";
}

/** The same rules inform drafting and checking. Only fixed instructions enter the system prompt. */
export function precision(topic: string, context: string) {
  if (/debounc/i.test(topic)) return "For trailing debounce, each new event restarts the wait. Work runs after a quiet interval. Throttling instead caps frequency during continuous input. Use the actual event, action and timing when given. Do not invent network calls.";
  if (/throttl/i.test(topic)) return "Throttling caps frequency during a stream of events. A wait restarted by each event until the stream goes quiet is debouncing.";
  if (identityTopic.test(topic)) return "Distinguish a logical operation from a delivery attempt. If using IDs, explicitly reuse the same operation key across retries and duplicate submissions, including double clicks. Generate a different key only for a genuinely new operation. A per-attempt trace ID cannot deduplicate. Enforce the key atomically with the effect. A duplicate can reuse a committed result. While the original is pending, behavior depends on the design; do not assume locking.";
  if (/\b(?:redis|cach(?:e|ing)|ttl)\b/i.test(topic)) {
    const inventory = /\b(?:inventory|stock counts?|oversell\w*|last (?:item|unit)|out of stock)\b/i.test(context);
    return "For cache expiry, the value becomes unavailable. Application logic may fetch and refill it on the next miss. Invalidation can add a read on a miss, not every later read. Never promise cache consistency." +
      (inventory ? " Distinguish displayed availability from purchase. A shorter TTL cannot prevent overselling. Enforce stock atomically in the authoritative store." : "");
  }
  if (topic === "Language models") return "Explain next-token prediction. A token can be part of a word or punctuation. Show how context changes the odds without guaranteeing a prediction.";
  return "";
}

const identityTopic = /idempoten|deduplicat|duplicate (?:request|prevention)/i;
const identifier = /\b(?:key|id|identifier|uuid)\b|आईडी|कुंजी/i;
const attempt = /\b(?:attempts?|retr(?:y|ies)|clicks?|submissions?|tries)\b|कोशिश|प्रयास|क्लिक/i;
const fresh = /\b(?:fresh|unique|different|new|distinct|regenerate\w*|rotate\w*)\b|नया|नई|अलग|नयी|नए/i;
const stable = /\b(?:same|stable|reuse\w*|unchanged|identical|original|persist\w*)\b|वही|एक ही|उसी|एक जैसा/i;

/** Reject contradictory advice even when the verifier approves it. Check only the endorsed quiz choice. */
export function misleading(topic: string, reply: string, initial = false) {
  if (/debounc/i.test(topic) && /(?:\bis (?:called )?|यह |इसे )(?:event )?throttling\b/i.test(reply)) return true;
  if (/cache|redis/i.test(topic) && /(?:every request|हर request).{0,35}database/i.test(reply) && /invalidat/i.test(reply)) return true;
  if (!identityTopic.test(topic) || !identifier.test(reply)) return false;
  for (const clause of reply.split(/[.!?।;\n]|,?\s+(?:but|लेकिन)\s+/i)) {
    if (!identifier.test(clause) || !attempt.test(clause) || !fresh.test(clause)) continue;
    if (/\b(?:never|avoid|do not|don't|must not|cannot|would fail)\b|मत|नहीं/i.test(clause)) continue;
    if (/\b(?:same|stable) (?:unique )?(?:request |operation |idempotency )?(?:key|id)\b/i.test(clause) &&
        !/\b(?:new|different|fresh)\b/i.test(clause)) continue;
    if (/\b(?:each|every|per|for|on) (?:a |the |each |every )?(?:\w+ ){0,2}(?:attempts?|retr(?:y|ies)|clicks?|submissions?)\b|हर|प्रति/i.test(clause)) return true;
  }
  return initial && !reply.split(/[.!?।;\n]/).some(sentence => stable.test(sentence) && identifier.test(sentence));
}

/** A question can change a premise. Keep the writer, verifier and local checks on the same case. */
export function followUpRule(topic: string, question: string) {
  if (identityTopic.test(topic) && /\b(?:time[ds]?\s*out|lost (?:response|reply)|no response)\b|टाइमआउट/i.test(question)) {
    return {
      guidance: "A client timeout leaves the outcome unknown. Explicitly distinguish a commit with a lost reply (return the saved result) from rollback before commit (no saved effect or record, so the operation can run). Reuse the same operation ID for retries in both cases. Do not infer the state of an in-flight request.",
      accepts: (text: string) => {
        const unknown = /unknown|uncertain|can't tell|cannot tell|does(?:n't| not) (?:tell|mean|prove)|(?:may|might|could) (?:or may not|have)|पता नहीं|तय नहीं|साफ़? नहीं|हो सकता/i;
        const committed = /\b(?:committed|succeeded|completed|already (?:paid|saved|processed))\b|commit हो|सफल/i;
        const absent = /\b(?:no (?:saved |earlier |prior )?(?:record|result|effect|entry)|nothing (?:was |got )?saved|(?:didn't|did not|never) (?:save|commit)|not committed|rolled back|rollback)\b|(?:record|result|save|commit|दर्ज).{0,15}नहीं|नहीं.{0,12}(?:बचा|हुआ)/i;
        const contradictory = /(?:before saving|rolled back|rollback|failed to commit)[^.!?।;]{0,125}(?:finds?|returns?|reads?) (?:the )?(?:earlier|previous|saved) (?:record|result)/i;
        return unknown.test(text) && committed.test(text) && absent.test(text) && !contradictory.test(text) &&
          text.split(/[.!?।;]/).some(sentence => stable.test(sentence) && identifier.test(sentence));
      },
    };
  }
  if (/debounc/i.test(topic) && /slow|fast|speed|pace|gap|interval|pause|धीरे|तेज़?|रुक/i.test(question)) {
    return {
      guidance: "Compare the gap between consecutive events with the debounce delay. Explicitly explain both a longer gap (work can fire before the next event) and a shorter gap (reset and wait). Use the stated threshold if available. Total elapsed typing time says nothing about individual gaps.",
      accepts: (text: string) => {
        const gap = /\b(?:gap|gaps|pauses?|apart|between|spacing|intervals?)\b|बीच|अंतर|रुक/i;
        const longer = /longer|greater|more than|exceed|above|over \d|से (?:ज़्यादा|ज्यादा|अधिक|लंब)|[>]/i;
        const shorter = /shorter|less than|under \d|below|within|before (?:the timer|expiry|\d)|से (?:कम|छोट)|\d+\s*(?:ms|seconds?|मिलीसेकंड) से पहले|[<]/i;
        return gap.test(text) && longer.test(text) && shorter.test(text);
      },
    };
  }
}

/** A transaction alone does not establish a particular synchronization strategy. */
export function unsupportedLock(topic: string, source: string, claim: string) {
  const lock = /\b(?:locks?|locked|locking|mutex|select for update)\b|लॉक/i;
  return identityTopic.test(topic) && !lock.test(source) && lock.test(claim);
}
