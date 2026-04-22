import express from "express";
import cors from "cors";
import { config } from "./config";
import { aegisMiddleware } from "./middleware/aegis";
import insureRouter from "./routes/insure";
import quoteRouter  from "./routes/quote";
import statusRouter from "./routes/status";

const app = express();
app.use(cors());
app.use(express.json());

// ── Aegis x402 middleware ──────────────────────────────────────────────────
// Applied to all routes — intercepts X-PAYMENT headers automatically
app.use(aegisMiddleware);

// ── API Routes ────────────────────────────────────────────────────────────
app.use("/insure", insureRouter);
app.use("/quote",  quoteRouter);
app.use("/status", statusRouter);

app.get("/", (_req, res) => {
  res.json({
    service: "Aegis Facilitator",
    version: "0.1.0",
    description: "x402 insurance middleware for the Kite AI agentic economy",
    endpoints: {
      "GET  /":               "This response",
      "GET  /status":         "Protocol health and pool stats",
      "GET  /quote":          "?seller=0x..&amount=.. → premium quote",
      "POST /insure":         "Manually insure a payment",
    },
  });
});

app.listen(config.port, () => {
  console.log(`\n🛡️  Aegis Facilitator running on port ${config.port}`);
  console.log(`   Network : ${config.pierverseNetwork} (chain ${config.chainId})`);
  console.log(`   Pool    : ${config.aegisPoolAddress || "(not configured)"}`);
  console.log(`   Resolver: ${config.claimResolverAddress || "(not configured)"}\n`);
});

export default app;
