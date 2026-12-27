import { enclosingScope } from "../ast";
import { buildFinding, everyLanguage, same, type Concept, type Finding } from "../concept";
import { payments } from "../payment-retry";

export const missingIdempotency: Concept = {
  id: "missing-idempotency",
  title: "Missing idempotency",
  scene: "Someone pays once. The first request reaches Stripe, but the reply gets lost, so this code tries once more. Ask how many of them Stripe can create.",
  giveaway: /idempoten|duplicate|double|twice|दो बार|same request|वही request/iu,

  detect(file, fileName) {
    const findings: Finding[] = [];
    for (const { node, parents, makes, attempt, key } of payments(file)) {
      if (!attempt || (key !== "missing" && key !== "changing")) continue;
      findings.push(
        buildFinding(file, fileName, enclosingScope(parents), {
          conceptId: this.id,
          key: makes,
          focus: node,
          block: attempt,
          calls: [],
          terms: ["Stripe", "idempotency key", "idempotencyKey", "retry", makes],
          detail: { makes, key },
        }),
      );
    }
    return findings;
  },

  lesson(finding, language) {
    const makes = finding.detail.makes!;
    const missing = finding.detail.key === "missing";
    return {
      question: everyLanguage({
        hinglish: `Pehli request Stripe tak pahunch gayi, par jawab raaste mein kho gaya. Yeh code dobara try karta hai. Stripe kitne ${makes}s bana sakta hai?`,
        hindi: same(`पहली request Stripe तक पहुँच गई, पर जवाब रास्ते में खो गया। यह code दोबारा try करता है। Stripe कितने ${makes}s बना सकता है?`),
        english: same(`The first request reaches Stripe, but the reply gets lost. This code tries once more. How many ${makes}s can Stripe create?`),
      })[language],
      numeric: { units: [makes, `${makes}s`], answer: 2, close: [] },
      facts: [
        "A lost reply looks like a failure, although Stripe may already have done the work. A duplicate is possible, never guaranteed. A fresh key on a retry does not prevent duplicates.",
        missing
          ? `The retry sends no idempotency key, so Stripe can treat it as a new request and create 2 ${makes}s.`
          : `The idempotency key changes on every attempt, so Stripe can treat the retry as a new request and create 2 ${makes}s.`,
        `With the same idempotency key on both attempts, Stripe returns the first result, even if that was an error, instead of creating another ${makes}.`,
        "Make the key once per purchase, before the first attempt, and save it with the order so it survives a restart. Stripe may forget a key after 24 hours.",
        ...(makes === "payment intent" ? ["An extra payment intent takes no money until it is confirmed, but each one can be confirmed and charged."] : []),
      ],
      explanation: everyLanguage({
        hinglish: `2 ban sakte hain. Stripe ko nahi pata ki yeh wahi request hai${missing ? "" : ", kyunki key har baar badal jaati hai"}. Har attempt mein same idempotencyKey bhejo, toh Stripe pehla result hi lauta dega.`,
        hindi: {
          text: `2 बन सकते हैं। Stripe को नहीं पता कि यह वही request है${missing ? "" : ", क्योंकि key हर बार बदल जाती है"}। हर attempt में same idempotencyKey भेजो, तो Stripe पहला result ही लौटा देगा।`,
          speech: `दो बन सकते हैं। Stripe को नहीं पता कि यह वही request है${missing ? "" : ", क्योंकि key हर बार बदल जाती है"}। हर attempt में same idempotency key भेजो, तो Stripe पहला result ही लौटा देगा।`,
        },
        english: {
          text: `It can create 2. Stripe cannot tell this is the same request${missing ? "" : ", because the key changes each time"}. Send the same idempotencyKey on every attempt and Stripe returns the first result.`,
          speech: `It can create two. Stripe cannot tell this is the same request${missing ? "" : ", because the key changes each time"}. Send the same idempotency key on every attempt and Stripe returns the first result.`,
        },
      })[language],
      notes: [{
        line: finding.focus.line,
        text: (missing
          ? { hinglish: "idempotency key nahi hai", hindi: "idempotency key नहीं है", english: "no idempotency key" }
          : { hinglish: "har try par nayi key", hindi: "हर try पर नई key", english: "new key on every try" })[language],
        strong: true,
      }],
      challenge: {
        hinglish: {
          title: "Ab tum try karo: retry ko safe banao.",
          goal: "Goal: har attempt mein same key",
          fixed: `Ho gaya! Ab retry ko pehla ${makes} hi wapas milega.`,
          stillThere: "Har attempt mein same key nahi jaa rahi. Key ko retry se pehle banao, ya order id use karo.",
          removed: "Halo ko is order ki ek pakki key nahi dikhi. Stripe call rakho aur doosre argument mein { idempotencyKey } bhejo, jaise order id se bani key.",
        },
        hindi: {
          title: "अब तुम try करो: retry को safe बनाओ।",
          goal: "Goal: हर attempt में same key",
          fixed: `हो गया! अब retry को पहला ${makes} ही वापस मिलेगा।`,
          stillThere: "हर attempt में same key नहीं जा रही। Key को retry से पहले बनाओ, या order id use करो।",
          removed: "Halo को इस order की एक पक्की key नहीं दिखी। Stripe call रखो और दूसरे argument में { idempotencyKey } भेजो, जैसे order id से बनी key।",
        },
        english: {
          title: "Your turn: make the retry safe.",
          goal: "Goal: same key on every attempt",
          fixed: `Done! A retry now gets the first ${makes} back.`,
          stillThere: "The attempts do not share a key. Create it before the retry, or build it from the order id.",
          removed: "Halo could not see one key for this order. Keep the Stripe call and pass { idempotencyKey } as its second argument, for example built from the order id.",
        },
      }[language],
    };
  },

  stillDoesTheJob: (file, finding) =>
    payments(file).some(
      ({ parents, makes, key }) => makes === finding.detail.makes && enclosingScope(parents).name === finding.scopeName && key === "stable",
    ),
};
