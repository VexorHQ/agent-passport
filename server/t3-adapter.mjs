// Terminal 3 server adapter.
// Key claimed 15 Dec 2026 (20,000 test credits). The API key is the private
// key of the registered ETH wallet: it signs the login challenge locally and
// must ONLY live in server env T3N_API_KEY — never client-side, never in repo,
// never in chat. Verified against @terminal3/t3n-sdk 5.47.1 README/types:
// loadWasmComponent + fetchTrustedManifest(env) + EthSign handler +
// handshake() + authenticate(createEthAuthInput(address)) -> tenant did:t3n.
export async function connectT3() {
  const key = process.env.T3N_API_KEY;
  if (!key) return { connected: false, reason: "T3N_API_KEY not set — local mode" };
  const sdk = await import("@terminal3/t3n-sdk");
  const env = process.env.T3N_ENV || "testnet";
  const address = sdk.eth_get_address(key);
  const client = new sdk.T3nClient({
    trustAnchor: await sdk.fetchTrustedManifest(env),
    wasmComponent: await sdk.loadWasmComponent(),
    handlers: { EthSign: sdk.metamask_sign(address, undefined, key) },
  });
  await client.handshake();
  const did = await client.authenticate(sdk.createEthAuthInput(address));
  return { connected: true, did: String(did), address };
}
