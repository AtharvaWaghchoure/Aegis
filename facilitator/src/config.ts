import * as dotenv from "dotenv";
import * as path from "path";

dotenv.config({ path: path.join(__dirname, "../../.env") });

function required(key: string): string {
  const val = process.env[key];
  if (!val) throw new Error(`Missing env var: ${key}`);
  return val;
}

export const config = {
  port: parseInt(process.env.PORT || "3001"),

  // Kite network
  kiteRpc:     process.env.KITE_RPC     || "https://rpc-testnet.gokite.ai",
  kiteBundler: process.env.KITE_BUNDLER || "https://bundler-service.staging.gokite.ai/rpc/",
  chainId:     parseInt(process.env.CHAIN_ID || "2368"),

  // Pieverse facilitator
  pierverseFacilitator: process.env.PIEVERSE_URL || "https://facilitator.pieverse.io",
  pierverseNetwork:     process.env.PIEVERSE_NETWORK || "kite-testnet",

  // Settlement token (x402 USDC on Kite testnet)
  settlementToken: process.env.SETTLEMENT_TOKEN || "0x0fF5393387ad2f9f691FD6Fd28e07E3969e27e63",

  // Aegis contracts (populated after deployment)
  aegisPoolAddress:     process.env.AEGIS_POOL_ADDRESS     || "",
  stakeRegistryAddress: process.env.STAKE_REGISTRY_ADDRESS || "",
  claimResolverAddress: process.env.CLAIM_RESOLVER_ADDRESS || "",

  // Facilitator signing key (has FACILITATOR_ROLE on ClaimResolver)
  facilitatorPrivateKey: process.env.FACILITATOR_PRIVATE_KEY || "",

  // Oracle service URL (internal)
  oracleUrl: process.env.ORACLE_URL || "http://localhost:3002",

  // Default premium rate fallback (bps) — overridden by StakeRegistry per seller
  defaultPremiumBps: parseInt(process.env.DEFAULT_PREMIUM_BPS || "150"),
};
