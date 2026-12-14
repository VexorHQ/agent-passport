// Terminal 3 server adapter — NOT run yet.
// Activation checklist (builder/Junes): claim API key at the Terminal 3 claim page
// (docs: developers/adk/get-started/prerequisites/request-test-tokens), store it
// ONLY as server env T3N_API_KEY (never client-side, never in repo), then verify
// the exact SDK calls against the installed @terminal3/t3n-sdk version before
// enabling. Docs require: resolveTrustAnchor(env) passed to T3nClient (constructor
// throws without it), authenticate() returns the tenant did:t3n — never derive it.
export async function connectT3() {
  const key = process.env.T3N_API_KEY;
  if (!key) return { connected: false, reason: "T3N_API_KEY not set — local mode" };
  const sdk = await import("@terminal3/t3n-sdk");
  const env = process.env.T3N_ENV || "testnet";
  const trustAnchor = await sdk.resolveTrustAnchor(env);
  const client = new sdk.T3nClient({ trustAnchor });
  const did = await client.authenticate({ apiKey: key });
  return { connected: true, did: String(did) };
}
