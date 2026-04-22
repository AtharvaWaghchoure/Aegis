import { Router, Request, Response } from "express";
import { getAegisPool, getStakeRegistry, getProvider } from "../contracts";

const router = Router();

/// GET /status — protocol health and pool stats
router.get("/", async (_req: Request, res: Response) => {
  try {
    const provider  = getProvider();
    const pool      = getAegisPool(provider);
    const registry  = getStakeRegistry(provider);

    const [poolBalance, totalPremium, totalPaid, totalClaims, sellerCount, block] = await Promise.all([
      pool.poolBalance(),
      pool.totalPremiumCollected(),
      pool.totalClaimsPaid(),
      pool.totalClaimsCount(),
      registry.getSellerCount(),
      provider.getBlockNumber(),
    ]);

    return res.json({
      ok: true,
      block,
      pool: {
        balance:               poolBalance.toString(),
        totalPremiumCollected: totalPremium.toString(),
        totalClaimsPaid:       totalPaid.toString(),
        totalClaimsCount:      Number(totalClaims),
      },
      registry: {
        sellerCount: Number(sellerCount),
      },
    });
  } catch (err: any) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});

export default router;
