import type { Finding } from "./concept";
import { detect } from "./registry";

interface Sample {
  code: string;
  /** Prisma schema, for a concept that also needs one. */
  schema?: string;
}

/** A little code per concept, so a recall question never needs the learner's old code. */
const SAMPLES: Readonly<Record<string, Sample>> = {
  "n-plus-one": {
    code: `async function listPosts() {
  const posts = await db.post.findMany();
  for (const post of posts) {
    post.author = await db.user.findUnique({
      where: { id: post.authorId },
    });
  }
  return posts;
}`,
  },
  "sql-injection": {
    code: `async function searchBooks(title) {
  return db.query(
    "SELECT * FROM books WHERE title = '" + title + "'",
  );
}`,
  },
  "swallowed-error": {
    code: `async function sendInvite(email) {
  try {
    await mailer.send(email, "You are invited");
  } catch (error) {}
  return { invited: true };
}`,
  },
  "sequential-requests": {
    code: `async function loadForecasts(cities) {
  const forecasts = [];
  for (const city of cities) {
    const reply = await fetch("/city/" + city);
    forecasts.push(reply);
  }
  return forecasts;
}`,
  },
  "race-condition": {
    code: `async function bookLastSeat(id) {
  const show = await db.show.findUnique({ where: { id } });
  if (show.stock <= 0) return false;
  await db.show.update({
    where: { id },
    data: { stock: show.stock - 1 },
  });
  return true;
}`,
  },
  "missing-index": {
    code: `async function bookingsOf(guestId) {
  return db.booking.findMany({ where: { guestId } });
}`,
    schema: `model Booking {
  id      String @id
  guestId String
}`,
  },
  "missing-idempotency": {
    code: `async function payForTicket(amount) {
  return retry(() =>
    stripe.charges.create({ amount, currency: "inr" }),
  );
}`,
  },
};

export const hasSample = (conceptId: string): boolean => conceptId in SAMPLES;

/** Found by the same detector as real code, so the question, facts and grading are the usual ones. */
export function sampleFinding(conceptId: string): Finding {
  const { code, schema } = SAMPLES[conceptId]!;
  return detect(code, "recall.js", schema)!.find((finding) => finding.conceptId === conceptId)!;
}
