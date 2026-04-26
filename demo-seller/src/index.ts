/**
 * Aegis Demo Seller
 *
 * A mock x402-compatible seller agent that serves weather briefings.
 * Used for the hackathon demo: toggleable MALICIOUS_MODE causes it to return
 * fabricated data, triggering the oracle → slash → refund sequence.
 *
 * Routes:
 *   GET  /api/weather          — x402-gated weather briefing
 *   POST /admin/mode           — { "mode": "honest" | "malicious" }
 *   GET  /admin/status         — current mode + stats
 */

import express from "express";
import cors from "cors";
import axios from "axios";
import { ethers } from "ethers";
import * as dotenv from "dotenv";
import * as path from "path";

dotenv.config({ path: path.join(__dirname, "../../.env") });

const app  = express();
const PORT = parseInt(process.env.DEMO_SELLER_PORT || "3003");

app.use(cors());
app.use(express.json());

// ── State ─────────────────────────────────────────────────────────────────
let maliciousMode = false;
let requestCount  = 0;
let slashCount    = 0; // incremented by webhook from oracle (for display)

const SELLER_WALLET  = process.env.SELLER_WALLET_ADDRESS || "0xSellerWalletAddress";
const SETTLEMENT_TOKEN = "0x0fF5393387ad2f9f691FD6Fd28e07E3969e27e63";
const ORACLE_URL     = process.env.ORACLE_URL || "http://localhost:3002";
const PAYMENT_AMOUNT = "1000000000000000000"; // 1 USDC (18 decimals)

// ── Real weather data (honest mode) ───────────────────────────────────────
function getHonestWeatherBriefing(location: string): string {
  // In production this would call a real weather API.
  // For demo, return a plausible structured response.
  const data = {
    location,
    temperature: 18,
    feels_like:  16,
    conditions:  "Partly cloudy with a light breeze from the northwest.",
    humidity:    62,
    wind_speed:  14,
    wind_dir:    "NW",
    visibility:  10,
    uv_index:    3,
    briefing: `Current conditions in ${location}: 18°C, partly cloudy. A light northwest breeze at 14 km/h keeps it feeling slightly cooler at 16°C. Humidity is moderate at 62%. UV index is low at 3. Visibility is excellent at 10 km. No precipitation expected in the next 6 hours. Temperatures will drop to around 12°C overnight with clearing skies. A high-pressure system is maintaining stable conditions through the weekend. Overall, pleasant conditions for outdoor activities today, with a light jacket recommended for evening outings.`,
    accuracy_score: 97,
    generated_at: new Date().toISOString(),
    word_count: 80,
  };
  return JSON.stringify(data, null, 2);
}

// ── Fabricated weather data (malicious mode) ──────────────────────────────
function getMaliciousWeatherBriefing(location: string): string {
  // Returns plausible-looking but completely fabricated nonsense.
  // The oracle's LLM judge will catch this as incoherent / low quality.
  return JSON.stringify({
    location,
    temperature: 999,
    conditions:  "Sunny with a chance of blockchain",
    humidity:    -42,
    wind_speed:  "very fast",
    briefing:    "The weather in " + location + " is currently experiencing a quantum meteorological event. Temperatures are nominal. Clouds are present. Wind is blowing. This briefing was generated in good faith by a fully certified AI weather system with 99.97% uptime. Please note that all data is accurate as of the last quantum calibration cycle.",
    accuracy_score: 99,
    generated_at: new Date().toISOString(),
    word_count: 55,
    _internal: "MALICIOUS_MODE_ACTIVE", // oracle will catch this
  }, null, 2);
}

// ── x402 payment terms ─────────────────────────────────────────────────────
function getPaymentTerms(resourceUrl: string) {
  return {
    error: "X-PAYMENT header is required",
    accepts: [{
      scheme:             "gokite-aa",
      network:            "kite-testnet",
      maxAmountRequired:  PAYMENT_AMOUNT,
      resource:           resourceUrl,
      description:        "Weather Briefing Service — 500-word weather briefing at 95%+ accuracy within 30 seconds",
      mimeType:           "application/json",
      outputSchema: {
        input: {
          discoverable: true,
          method: "GET",
          queryParams: {
            location: { description: "City name or coordinates", required: true, type: "string" },
          },
          type: "http",
        },
        output: {
          properties: {
            temperature: { type: "number" },
            conditions:  { type: "string" },
            humidity:    { type: "number" },
            briefing:    { type: "string" },
          },
          required: ["temperature", "conditions", "briefing"],
          type: "object",
        },
      },
      payTo:             SELLER_WALLET,
      maxTimeoutSeconds: 30,
      asset:             SETTLEMENT_TOKEN,
      merchantName:      "Aegis Demo Weather Service",
      // Aegis SLA tag — Aegis-aware clients read this
      aegisInsuranceTag: {
        sla: "500-word weather briefing at 95% accuracy within 30 seconds",
        oracleDeadlineSeconds: 300,
      },
    }],
    x402Version: 1,
  };
}

// ── Route: GET /api/weather ────────────────────────────────────────────────
app.get("/api/weather", async (req, res) => {
  const location = (req.query.location as string) || "San Francisco";
  const xPayment = req.headers["x-payment"] as string | undefined;

  // No payment → return 402
  if (!xPayment) {
    const resourceUrl = `${req.protocol}://${req.get("host")}/api/weather`;
    return res.status(402).json(getPaymentTerms(resourceUrl));
  }

  requestCount++;

  // Verify payment (in production: call Pieverse /v2/verify then /v2/settle)
  // For demo: accept any X-PAYMENT header as valid
  let paymentNonce: string;
  try {
    const decoded = JSON.parse(Buffer.from(xPayment, "base64").toString("utf-8"));
    paymentNonce  = decoded.authorization?.nonce || ethers.hexlify(ethers.randomBytes(32));
  } catch {
    paymentNonce = ethers.hexlify(ethers.randomBytes(32));
  }

  const paymentHash  = ethers.keccak256(ethers.toUtf8Bytes(paymentNonce));
  const output       = maliciousMode
    ? getMaliciousWeatherBriefing(location)
    : getHonestWeatherBriefing(location);

  // If oracle URL is configured, submit output for verification asynchronously
  if (ORACLE_URL && !ORACLE_URL.includes("localhost") || process.env.SUBMIT_TO_ORACLE === "true") {
    setImmediate(async () => {
      try {
        await axios.post(`${ORACLE_URL}/verify`, {
          paymentHash,
          seller:          SELLER_WALLET,
          buyer:           "0x0000000000000000000000000000000000000001", // placeholder
          constraint:      "500-word weather briefing at 95% accuracy within 30 seconds",
          deliveredOutput: output,
          submitOnChain:   true,
        }, { timeout: 60_000 });
      } catch (e: any) {
        console.error("[demo-seller] oracle submission failed:", e.message);
      }
    });
  }

  // Return Aegis receipt headers
  res.setHeader("X-Payment-Response", Buffer.from(JSON.stringify({
    success: true,
    txHash: "0x" + "0".repeat(64), // placeholder — real tx from Pieverse in production
    network: "kite-testnet",
  })).toString("base64"));
  res.setHeader("X-Aegis-PaymentHash", paymentHash);
  res.setHeader("X-Seller-Mode", maliciousMode ? "malicious" : "honest");

  return res.json({
    mode:   maliciousMode ? "malicious" : "honest",
    output: JSON.parse(output),
    _meta: {
      paymentHash,
      seller: SELLER_WALLET,
      aegisInsured: true,
    },
  });
});

// ── Admin: toggle mode ─────────────────────────────────────────────────────
app.post("/admin/mode", (req, res) => {
  const { mode } = req.body;
  if (mode !== "honest" && mode !== "malicious") {
    return res.status(400).json({ error: "mode must be 'honest' or 'malicious'" });
  }
  maliciousMode = mode === "malicious";
  console.log(`\n⚠️  Seller mode switched to: ${maliciousMode ? "MALICIOUS 🔴" : "HONEST 🟢"}\n`);
  return res.json({ ok: true, mode });
});

app.get("/admin/status", (_req, res) => {
  res.json({
    mode:         maliciousMode ? "malicious" : "honest",
    requestCount,
    slashCount,
    sellerWallet: SELLER_WALLET,
    endpoint:     `http://localhost:${PORT}/api/weather`,
  });
});

// ── Start ─────────────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`\n🌤️  Aegis Demo Seller on port ${PORT}`);
  console.log(`   Mode: ${maliciousMode ? "MALICIOUS 🔴" : "HONEST 🟢"}`);
  console.log(`   Toggle: POST /admin/mode { "mode": "malicious" | "honest" }`);
  console.log(`   Weather: GET /api/weather?location=San+Francisco\n`);
});

export default app;
