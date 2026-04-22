import { Request, Response, NextFunction } from "express";
import { ethers } from "ethers";
import axios from "axios";
import { config } from "../config";
import { getStakeRegistry, getSigner, getClaimResolver } from "../contracts";

export interface AegisPaymentContext {
  paymentHash: string;
  seller: string;
  buyer: string;
  amount: bigint;
  premium: bigint;
  constraintHash: string;
  deadline: number;
  premiumBps: number;
}

declare global {
  namespace Express {
    interface Request {
      aegis?: AegisPaymentContext;
    }
  }
}

/// Parses an x402 X-PAYMENT header and extracts the payment fields we need.
function parseXPayment(header: string): { nonce: string; from: string; to: string; value: string } | null {
  try {
    const decoded = Buffer.from(header, "base64").toString("utf-8");
    const parsed  = JSON.parse(decoded);
    const auth    = parsed.authorization || parsed;
    return {
      nonce: auth.nonce        || ethers.hexlify(ethers.randomBytes(32)),
      from:  auth.from         || auth.buyer || "",
      to:    auth.to           || auth.seller || auth.payTo || "",
      value: auth.value        || auth.amount || "0",
    };
  } catch {
    return null;
  }
}

/// Compute the Aegis premium for a seller based on their StakeRegistry reputation.
async function computePremium(seller: string, amount: bigint): Promise<{ premium: bigint; bps: number }> {
  try {
    const registry = getStakeRegistry();
    const bps: bigint = await registry.getPremiumBps(seller);
    const premium = (amount * bps) / 10_000n;
    return { premium, bps: Number(bps) };
  } catch {
    // Fallback if contract not reachable
    const bps = config.defaultPremiumBps;
    const premium = (amount * BigInt(bps)) / 10_000n;
    return { premium, bps };
  }
}

/// Main Aegis middleware. Intercepts requests containing an X-PAYMENT header,
/// verifies payment via Pieverse, injects insurance, and records on-chain.
export async function aegisMiddleware(req: Request, res: Response, next: NextFunction) {
  const xPayment = req.headers["x-payment"] as string | undefined;

  // Pass through if no X-PAYMENT header (not an x402 request)
  if (!xPayment) return next();

  const parsed = parseXPayment(xPayment);
  if (!parsed || !parsed.from || !parsed.to) return next();

  try {
    // ── Step 1: Verify payment with Pieverse ────────────────────────────────
    const verifyRes = await axios.post(
      `${config.pierverseFacilitator}/v2/verify`,
      {
        authorization: parsed,
        network: config.pierverseNetwork,
      },
      { timeout: 10_000 }
    );

    if (!verifyRes.data?.valid) {
      return res.status(402).json({ error: "Payment verification failed", details: verifyRes.data });
    }

    const amount = BigInt(parsed.value);
    const { premium, bps } = await computePremium(parsed.to, amount);

    // ── Step 2: Compute constraint hash from request context ────────────────
    // In production, the constraint is included in the x402 payment headers.
    // Here we derive it from the service's output schema or a default SLA.
    const constraintStr  = (req.headers["x-aegis-constraint"] as string) || "default-sla-v1";
    const constraintHash = ethers.keccak256(ethers.toUtf8Bytes(constraintStr));

    // ── Step 3: Generate paymentHash from Pieverse nonce ────────────────────
    const paymentHash = ethers.keccak256(ethers.toUtf8Bytes(parsed.nonce));
    const deadline    = Math.floor(Date.now() / 1000) + 300; // 5-minute oracle window

    // ── Step 4: Record on-chain via ClaimResolver ───────────────────────────
    if (config.claimResolverAddress && config.facilitatorPrivateKey) {
      const signer   = getSigner();
      const resolver = getClaimResolver(signer);

      try {
        const tx = await resolver.recordPayment(
          paymentHash,
          parsed.to,   // seller
          parsed.from, // buyer
          amount,
          premium,
          constraintHash,
          deadline
        );
        await tx.wait(1);
      } catch (chainErr: any) {
        // Log but don't block — payment still goes through
        console.error("[aegis] recordPayment tx failed:", chainErr.message);
      }
    }

    // ── Step 5: Settle via Pieverse ─────────────────────────────────────────
    const settleRes = await axios.post(
      `${config.pierverseFacilitator}/v2/settle`,
      {
        authorization: parsed,
        network: config.pierverseNetwork,
      },
      { timeout: 15_000 }
    );

    if (!settleRes.data?.success && !settleRes.data?.txHash) {
      return res.status(402).json({ error: "Payment settlement failed", details: settleRes.data });
    }

    // Attach context for downstream handlers
    req.aegis = {
      paymentHash,
      seller:         parsed.to,
      buyer:          parsed.from,
      amount,
      premium,
      constraintHash,
      deadline,
      premiumBps:     bps,
    };

    // Add Aegis receipt headers so the buyer knows they're insured
    res.setHeader("X-Aegis-Insured",     "true");
    res.setHeader("X-Aegis-PaymentHash", paymentHash);
    res.setHeader("X-Aegis-PremiumBps",  bps.toString());
    res.setHeader("X-Aegis-Deadline",    deadline.toString());

    return next();
  } catch (err: any) {
    console.error("[aegis] middleware error:", err.message);
    // Fail open — payment goes through without insurance rather than blocking it
    return next();
  }
}
