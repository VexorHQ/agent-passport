import { connectT3 } from "../server/t3-adapter.mjs";

// Public status probe: reports only whether the Terminal 3 tenant
// authenticates and its DID. Never returns the key or any secret.
export default async function handler(req, res) {
  try {
    const status = await connectT3();
    res.status(200).json(status);
  } catch (err) {
    res.status(502).json({ connected: false, reason: String(err && err.message || err).slice(0, 200) });
  }
}
