import { Router, Request, Response } from "express";
import { ethers } from "ethers";
import { z } from "zod";
import { config } from "../config";
import { getStakeRegistry, getAegisPool, getClaimResolver, getSigner } from "../contracts";

const router = Router();

const InsureSchema = z.object({
  paymentHash:    z.string().regex(/^0x[0-9a-fA-F]{64}$/),
  seller:         z.string().regex(/^0x[0-9a-fA-F]{40}$/),
  buyer:          z.string().regex(/^0x[0-9a-fA-F]{40}$/),
  amount:         z.string(),          // wei string
  constraintHash: z.string().optional(),
  slaDescription: z.string().optional(), // human-readable, hashed to constraintHash
  deadlineSeconds: z.number().optional().default(300),
});

/// POST /insure
/// Called by the demo flow (and MCP server) to manually trigger insurance for a payment.
router.post("/", async (req: Request, res: Response) => {
  const body = InsureSchema.safeParse(req.body);
  if (!body.success) {
    return res.status(400).json({ error: "Invalid request", details: body.error.flatten() });
  }

  const { paymentHash, seller, buyer, amount, slaDescription, deadlineSeconds } = body.data;

  try {
    const registry = getStakeRegistry();
    const isReg    = await registry.isRegistered(seller);
    const premiumBps: bigint = await registry.getPremiumBps(seller);
    const amountBn  = BigInt(amount);
    const premium   = (amountBn * premiumBps) / 10_000n;

    const constraintStr  = slaDescription || body.data.constraintHash || "default-sla-v1";
    const constraintHash = body.data.constraintHash
      ? body.data.constraintHash
      : ethers.keccak256(ethers.toUtf8Bytes(constraintStr));

    const deadline = Math.floor(Date.now() / 1000) + deadlineSeconds;

    const signer   = getSigner();
    const resolver = getClaimResolver(signer);

    const tx = await resolver.recordPayment(
      paymentHash,
      seller,
      buyer,
      amountBn,
      premium,
      constraintHash,
      deadline
    );
    const receipt = await tx.wait(1);

    return res.json({
      ok: true,
      paymentHash,
      seller,
      buyer,
      amount,
      premium:        premium.toString(),
      premiumBps:     premiumBps.toString(),
      constraintHash,
      deadline,
      sellerRegistered: isReg,
      txHash:         receipt?.hash,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

export default router;
