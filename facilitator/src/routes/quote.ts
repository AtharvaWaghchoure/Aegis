import { Router, Request, Response } from "express";
import { getStakeRegistry } from "../contracts";
import { config } from "../config";

const router = Router();

/// GET /quote?seller=0x...&amount=1000000000000000000
/// Returns the insurance premium for a given seller and payment amount.
router.get("/", async (req: Request, res: Response) => {
  const { seller, amount } = req.query as { seller?: string; amount?: string };

  if (!seller || !amount) {
    return res.status(400).json({ error: "seller and amount are required" });
  }

  try {
    const registry = getStakeRegistry();
    const [isReg, premiumBps, reputation] = await Promise.all([
      registry.isRegistered(seller),
      registry.getPremiumBps(seller),
      registry.getReputation(seller),
    ]);

    const amountBn  = BigInt(amount);
    const premium   = (amountBn * premiumBps) / 10_000n;

    return res.json({
      seller,
      amount,
      isRegistered:     isReg,
      reputation:       Number(reputation),
      premiumBps:       Number(premiumBps),
      premium:          premium.toString(),
      premiumFormatted: `${Number(premium) / 1e18} USDC`,
      coverageAmount:   amount,  // full refund if claim approved
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

export default router;
