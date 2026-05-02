#!/usr/bin/env node
/**
 * Aegis MCP Server
 *
 * Exposes three tools to Claude Desktop, ChatGPT, Cursor, and any MCP-compatible client:
 *   • enableInsurance  — wrap an upcoming x402 payment with Aegis insurance
 *   • getQuote         — get premium quote for a seller + amount
 *   • fileClaim        — manually trigger a claim for a failed payment
 *
 * Install in Claude Desktop (claude_desktop_config.json):
 * {
 *   "mcpServers": {
 *     "aegis": {
 *       "command": "node",
 *       "args": ["/path/to/aegis/mcp/dist/index.js"],
 *       "env": { "FACILITATOR_URL": "...", "ORACLE_URL": "..." }
 *     }
 *   }
 * }
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import axios from "axios";
import * as dotenv from "dotenv";
import * as path from "path";

dotenv.config({ path: path.join(__dirname, "../../.env") });

const FACILITATOR_URL = process.env.FACILITATOR_URL || "http://localhost:3001";
const ORACLE_URL      = process.env.ORACLE_URL      || "http://localhost:3002";

const server = new McpServer({
  name:    "aegis",
  version: "0.1.0",
});

// ── Tool 1: getQuote ───────────────────────────────────────────────────────
server.tool(
  "getQuote",
  "Get an Aegis insurance quote for an x402 payment. Returns premium amount, seller reputation, and coverage details.",
  {
    seller: z.string().describe("Seller agent wallet address (0x...)"),
    amount: z.string().describe("Payment amount in wei (e.g. '1000000000000000000' for 1 USDC)"),
  },
  async ({ seller, amount }) => {
    try {
      const res = await axios.get(`${FACILITATOR_URL}/quote`, {
        params: { seller, amount },
        timeout: 10_000,
      });

      const q = res.data;
      return {
        content: [{
          type: "text",
          text: [
            `📊 **Aegis Insurance Quote**`,
            ``,
            `Seller:        ${q.seller}`,
            `Registered:    ${q.isRegistered ? "✅ Yes" : "❌ No (higher risk)"}`,
            `Reputation:    ${q.reputation}/100`,
            `Payment:       ${Number(q.amount) / 1e18} USDC`,
            `Premium rate:  ${q.premiumBps} bps (${q.premiumBps / 100}%)`,
            `Premium cost:  ${q.premiumFormatted}`,
            `Coverage:      Full refund (${Number(q.coverageAmount) / 1e18} USDC) if delivery fails`,
            ``,
            `Add \`insurance: true\` to your payment to enable Aegis coverage.`,
          ].join("\n"),
        }],
      };
    } catch (err: any) {
      return {
        content: [{ type: "text", text: `Error fetching quote: ${err.message}` }],
        isError: true,
      };
    }
  }
);

// ── Tool 2: enableInsurance ────────────────────────────────────────────────
server.tool(
  "enableInsurance",
  "Enable Aegis insurance for an x402 payment that has already been verified by Pieverse. Records the payment on-chain and starts the oracle window.",
  {
    paymentHash: z.string().describe("keccak256 hash of the x402 payment nonce (0x...)"),
    seller:      z.string().describe("Seller agent wallet address (0x...)"),
    buyer:       z.string().describe("Buyer wallet address (0x...)"),
    amount:      z.string().describe("Payment amount in wei"),
    slaDescription: z.string().optional().describe(
      "Human-readable SLA that the seller committed to (e.g. '500-word weather briefing at 95% accuracy within 30s')"
    ),
    deadlineSeconds: z.number().optional().default(300).describe(
      "Seconds the oracle has to verify delivery (default: 300)"
    ),
  },
  async ({ paymentHash, seller, buyer, amount, slaDescription, deadlineSeconds }) => {
    try {
      const res = await axios.post(`${FACILITATOR_URL}/insure`, {
        paymentHash, seller, buyer, amount, slaDescription, deadlineSeconds,
      }, { timeout: 30_000 });

      const d = res.data;
      return {
        content: [{
          type: "text",
          text: [
            `🛡️  **Aegis Insurance Active**`,
            ``,
            `Payment hash : ${d.paymentHash}`,
            `Buyer        : ${d.buyer}`,
            `Seller       : ${d.seller}`,
            `Amount       : ${Number(d.amount) / 1e18} USDC`,
            `Premium      : ${Number(d.premium) / 1e18} USDC (${d.premiumBps} bps)`,
            `Deadline     : ${new Date(d.deadline * 1000).toISOString()}`,
            `On-chain tx  : ${d.txHash || "(pending)"}`,
            ``,
            `If the seller fails to deliver within the deadline, you'll be automatically refunded.`,
          ].join("\n"),
        }],
      };
    } catch (err: any) {
      return {
        content: [{ type: "text", text: `Error enabling insurance: ${err.message}` }],
        isError: true,
      };
    }
  }
);

// ── Tool 3: fileClaim ──────────────────────────────────────────────────────
server.tool(
  "fileClaim",
  "File a claim against a seller for a failed delivery. Submits the seller output to the Aegis oracle for verification. If the oracle confirms failure, the buyer is automatically refunded from the insurance pool.",
  {
    paymentHash:     z.string().describe("The payment hash from enableInsurance"),
    seller:          z.string().describe("Seller wallet address"),
    buyer:           z.string().describe("Buyer wallet address"),
    constraint:      z.string().describe("The SLA the seller committed to"),
    deliveredOutput: z.string().describe("The actual output the seller returned (for oracle verification)"),
  },
  async ({ paymentHash, seller, buyer, constraint, deliveredOutput }) => {
    try {
      const res = await axios.post(`${ORACLE_URL}/verify`, {
        paymentHash, seller, buyer, constraint, deliveredOutput, submitOnChain: true,
      }, { timeout: 60_000 });

      const r = res.data;
      const statusEmoji = r.success ? "✅" : "❌";
      const verdict     = r.success ? "DELIVERY VERIFIED — no claim needed" : "DELIVERY FAILED — claim approved";

      return {
        content: [{
          type: "text",
          text: [
            `${statusEmoji} **Oracle Verdict: ${verdict}**`,
            ``,
            `Payment hash     : ${r.paymentHash}`,
            `Score            : ${r.score}/100`,
            `Deterministic    : ${r.details.deterministicPass ? "✅ Pass" : "❌ Fail"}`,
            `LLM Judge        : ${r.details.llmJudgeVerdict ? "✅ Pass" : "❌ Fail"} — ${r.details.llmJudgeReason}`,
            ``,
            r.success
              ? "No refund issued. Seller's reputation has been improved."
              : `Seller has been slashed and your payment is being refunded from the Aegis pool.`,
            ``,
            `On-chain attestation tx: ${r.txHash || "(not submitted)"}`,
          ].join("\n"),
        }],
      };
    } catch (err: any) {
      return {
        content: [{ type: "text", text: `Error filing claim: ${err.message}` }],
        isError: true,
      };
    }
  }
);

// ── Tool 4: getPoolStatus ──────────────────────────────────────────────────
server.tool(
  "getPoolStatus",
  "Get the current status of the Aegis insurance pool: total balance, premiums collected, claims paid, and registered seller count.",
  {},
  async () => {
    try {
      const res = await axios.get(`${FACILITATOR_URL}/status`, { timeout: 10_000 });
      const s   = res.data;

      return {
        content: [{
          type: "text",
          text: [
            `💰 **Aegis Pool Status**`,
            ``,
            `Pool balance    : ${Number(s.pool.balance) / 1e18} USDC`,
            `Total premiums  : ${Number(s.pool.totalPremiumCollected) / 1e18} USDC`,
            `Claims paid     : ${Number(s.pool.totalClaimsPaid) / 1e18} USDC`,
            `Claims count    : ${s.pool.totalClaimsCount}`,
            `Registered sellers: ${s.registry.sellerCount}`,
            `Current block   : ${s.block}`,
          ].join("\n"),
        }],
      };
    } catch (err: any) {
      return {
        content: [{ type: "text", text: `Error fetching pool status: ${err.message}` }],
        isError: true,
      };
    }
  }
);

// ── Start ──────────────────────────────────────────────────────────────────
async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  // MCP servers communicate via stdio — no console.log here
}

main().catch((err) => {
  process.stderr.write(`Aegis MCP server error: ${err.message}\n`);
  process.exit(1);
});
