import assert from "node:assert/strict";
import { createTrackingLink, isTrackingTarget, readTrackingLink, trackingRowKey, type TrackingTarget } from "../src/lib/trackingLink";

const oldKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
process.env.SUPABASE_SERVICE_ROLE_KEY = "tracking-link-test-key";
try {
  const id = "12345678-abcd-4321-aaaa-000000000001";
  const expiresAt = Date.now() + 60_000;
  assert.equal(readTrackingLink(null), null);
  assert.equal(isTrackingTarget({ type: "admin", id }), false);
  assert.equal(isTrackingTarget({ type: "session", id: "bad-id" }), false);

  for (const type of ["assignment", "session", "submission"] as const) {
    const target: TrackingTarget = { type, id };
    const token = createTrackingLink(target, expiresAt);
    assert.deepEqual(readTrackingLink(token), { ...target, expiresAt });
    assert.ok(!Buffer.from(token, "base64url").includes(id));
    assert.notEqual(token, createTrackingLink(target, expiresAt));

    const modified = Buffer.from(token, "base64url");
    modified[30] ^= 1;
    assert.equal(readTrackingLink(modified.toString("base64url")), null);
    assert.equal(readTrackingLink(createTrackingLink(target, Date.now() - 1)), null);
  }

  const session: TrackingTarget = { type: "session", id };
  const token = createTrackingLink(session);
  assert.ok(readTrackingLink(token));
  assert.notEqual(trackingRowKey(session), trackingRowKey({ type: "submission", id }));
  process.env.SUPABASE_SERVICE_ROLE_KEY = "different-tracking-link-test-key";
  assert.equal(readTrackingLink(token), null);
} finally {
  if (oldKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  else process.env.SUPABASE_SERVICE_ROLE_KEY = oldKey;
}
console.log("Tracking link tests passed.");
