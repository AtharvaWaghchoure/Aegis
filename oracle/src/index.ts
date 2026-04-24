import express from "express";
import cors from "cors";
import { z } from "zod";
import * as dotenv from "dotenv";
import * as path from "path";
import { verify, VerificationRequest } from "./verifier";
import { submitAttestation } from "./relay";

dotenv.config({ path: path.join(__dirname, "../../.env") });

const app  = express();
const PORT = parseInt(process.env.ORACLE_PORT || "3002");

app.use(cors());
app.use(express.json({ limit: "1mb" }));

// ── Schema ────────────────────────────────────────────────────────────────
const VerifySchema = z.object({
  paymentHash:     z.string().regex(/^0x[0-9a-fA-F]{64}$/),
  seller:          z.string().regex(/^0x[0-9a-fA-F]{40}$/),
  buyer:           z.string().regex(/^0x[0-9a-fA-F]{40}$/),
  constraint:      z.string().min(1),
  deliveredOutput: z.string(),
  expectedSchema:  z.object({}).passthrough().optional(),
  submitOnChain:   z.boolean().optional().default(true),
});

// ── POST /verify — run verification and optionally attest on-chain ─────────
app.post("/verify", async (req, res) => {
  const body = VerifySchema.safeParse(req.body);
  if (!body.success) {
    return res.status(400).json({ error: "Invalid request", details: body.error.flatten() });
  }

  const { submitOnChain, ...verifyReq } = body.data;

  try {
    console.log(`[oracle] Verifying payment ${verifyReq.paymentHash.slice(0, 10)}...`);
    const result = await verify(verifyReq as VerificationRequest);

    let txHash: string | null = null;
    if (submitOnChain) {
      try {
        txHash = await submitAttestation({
          paymentHash: result.paymentHash,
          success:     result.success,
          evidence:    result.evidence,
        });
        console.log(`[oracle] Attestation tx: ${txHash} | success=${result.success}`);
      } catch (relayErr: any) {
        console.error("[oracle] On-chain relay failed:", relayErr.message);
      }
    }

    return res.json({ ...result, txHash });
  } catch (err: any) {
    console.error("[oracle] verify error:", err.message);
    return res.status(500).json({ error: err.message });
  }
});

// ── POST /attest — manually submit an attestation (admin use) ─────────────
app.post("/attest", async (req, res) => {
  const { paymentHash, success, evidence } = req.body;
  if (!paymentHash || typeof success !== "boolean") {
    return res.status(400).json({ error: "paymentHash and success are required" });
  }

  try {
    const txHash = await submitAttestation({ paymentHash, success, evidence: evidence || "" });
    return res.json({ ok: true, txHash, paymentHash, success });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// ── GET /health ───────────────────────────────────────────────────────────
app.get("/health", (_req, res) => {
  res.json({
    ok: true,
    service: "Aegis Oracle",
    anthropicKey: Boolean(process.env.GROQ_API_KEY),
    oracleKey:    Boolean(process.env.ORACLE_PRIVATE_KEY),
    resolver:     process.env.CLAIM_RESOLVER_ADDRESS || "(not set)",
  });
});

app.listen(PORT, () => {
  console.log(`\n🔭  Aegis Oracle running on port ${PORT}`);
  console.log(`   Anthropic key : ${process.env.GROQ_API_KEY ? "set ✓" : "MISSING ✗"}`);
  console.log(`   Oracle key    : ${process.env.ORACLE_PRIVATE_KEY ? "set ✓" : "MISSING ✗"}\n`);
});

export default app;
