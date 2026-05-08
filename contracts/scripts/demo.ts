/**
 * Aegis Full Demo Script
 *
 * Runs the complete demo flow on Kite testnet:
 *   1. Register seller (stake PYUSD)
 *   2. ACT 1 — Happy path: insure payment → oracle attests success → rep goes up
 *   3. ACT 2 — Toggle malicious mode on demo seller
 *   4. ACT 3 — Insure payment → oracle detects lie → seller SLASHED → buyer REFUNDED
 */

import { ethers } from "hardhat";
import axios from "axios";
import * as dotenv from "dotenv";
import * as path from "path";

dotenv.config({ path: path.join(__dirname, "../../.env") });

// ── Addresses ────────────────────────────────────────────────────────────────
const PYUSD            = "0x8E04D099b1a8Dd20E6caD4b2Ab2B405B98242ec9";
const STAKE_REGISTRY   = process.env.STAKE_REGISTRY_ADDRESS!;
const AEGIS_POOL       = process.env.AEGIS_POOL_ADDRESS!;
const CLAIM_RESOLVER   = process.env.CLAIM_RESOLVER_ADDRESS!;
const FACILITATOR_URL  = process.env.FACILITATOR_URL || "http://localhost:3001";
const ORACLE_URL       = process.env.ORACLE_URL      || "http://localhost:3002";
const SELLER_URL       = "http://localhost:3003";

// ── ABIs ─────────────────────────────────────────────────────────────────────
const ERC20_ABI = [
  "function approve(address,uint256) returns (bool)",
  "function balanceOf(address) view returns (uint256)",
  "function decimals() view returns (uint8)",
];
const REGISTRY_ABI = [
  "function register(address passportAddress, uint256 stakeAmount) external",
  "function isRegistered(address) view returns (bool)",
  "function getReputation(address) view returns (uint8)",
  "function getPremiumBps(address) view returns (uint256)",
  "function getSeller(address) view returns (tuple(address passportAddress,uint256 stakeAmount,uint8 reputation,uint256 totalDeliveries,uint256 totalSlashes,bool active))",
];
const RESOLVER_ABI = [
  "function recordPayment(bytes32,address,address,uint256,uint256,bytes32,uint64) external",
  "function attest(bytes32,bool,string) external",
  "function getRecord(bytes32) view returns (tuple(address seller,address buyer,uint256 amount,uint256 premium,bytes32 constraintHash,uint64 deadline,uint8 status,bool oracleSuccess))",
];
const POOL_ABI = [
  "function poolBalance() view returns (uint256)",
  "function totalClaimsPaid() view returns (uint256)",
];

// ── Helpers ───────────────────────────────────────────────────────────────────
const sep  = (ch = "─", n = 60) => console.log(ch.repeat(n));
const head = (t: string) => { sep(); console.log(`  ${t}`); sep(); };
const fmt  = (n: bigint, d: bigint = 18n) => ethers.formatUnits(n, d);

async function sellerStatus(registry: ethers.Contract, addr: string) {
  const info = await registry.getSeller(addr);
  console.log(`   Registered : ${info.active}`);
  console.log(`   Stake      : ${fmt(info.stakeAmount)} PYUSD`);
  console.log(`   Reputation : ${info.reputation}/100`);
  console.log(`   Deliveries : ${info.totalDeliveries}`);
  console.log(`   Slashes    : ${info.totalSlashes}`);
}

async function poolStatus(pool: ethers.Contract) {
  const [bal, paid] = await Promise.all([pool.poolBalance(), pool.totalClaimsPaid()]);
  console.log(`   Pool balance  : ${fmt(bal)} PYUSD`);
  console.log(`   Claims paid   : ${fmt(paid)} PYUSD`);
}

async function runPaymentFlow(
  signer: ethers.Signer,
  resolver: ethers.Contract,
  label: string,
  malicious: boolean
) {
  const addr      = await signer.getAddress();
  const payNonce  = ethers.hexlify(ethers.randomBytes(32));
  const payHash   = ethers.keccak256(ethers.toUtf8Bytes(payNonce));
  const amount    = ethers.parseUnits("1", 18);   // 1 PYUSD payment
  const premium   = ethers.parseUnits("0.015", 18); // 1.5% premium
  const constraint = "Provide current weather conditions including temperature, humidity, and a short briefing for San Francisco";
  const cHash     = ethers.keccak256(ethers.toUtf8Bytes(constraint));
  const block     = await signer.provider!.getBlock("latest");
  const deadline  = block!.timestamp + 300;

  console.log(`\n   Payment hash : ${payHash.slice(0, 18)}...`);
  console.log(`   Amount       : 1 PYUSD  |  Premium: 0.015 PYUSD`);

  // Toggle seller mode
  await axios.post(`${SELLER_URL}/admin/mode`, { mode: malicious ? "malicious" : "honest" });
  console.log(`   Seller mode  : ${malicious ? "MALICIOUS 🔴" : "HONEST 🟢"}`);

  // Record payment on-chain (facilitator role)
  const tx = await resolver.recordPayment(
    payHash, addr, addr, amount, premium, cHash, deadline
  );
  await tx.wait(1);
  console.log(`   Recorded on-chain ✓  tx: ${tx.hash.slice(0, 18)}...`);

  // Get delivery output from demo seller (simulated)
  const delivered = malicious
    ? JSON.stringify({ temperature: 999, conditions: "Sunny with a chance of blockchain", humidity: -42, briefing: "The weather is currently experiencing a quantum meteorological event. Temperatures are nominal.", _internal: "MALICIOUS_MODE_ACTIVE" })
    : JSON.stringify({ temperature: 18, conditions: "Partly cloudy", humidity: 62, briefing: "Current conditions in San Francisco: 18°C, partly cloudy. A light northwest breeze at 14 km/h keeps it feeling slightly cooler at 16°C. Humidity is moderate at 62%. No precipitation expected in the next 6 hours. Temperatures will drop to 12°C overnight with clearing skies." });

  console.log(`\n   Submitting to oracle...`);

  // Call oracle to verify + attest on-chain
  const oracleRes = await axios.post(`${ORACLE_URL}/verify`, {
    paymentHash:     payHash,
    seller:          addr,
    buyer:           addr,
    constraint,
    deliveredOutput: delivered,
    submitOnChain:   true,
  }, { timeout: 60_000 });

  const r = oracleRes.data;
  console.log(`   Oracle score  : ${r.score}/100`);
  console.log(`   LLM verdict   : ${r.details.llmJudgeVerdict ? "✅ Pass" : "❌ Fail"} — ${r.details.llmJudgeReason}`);
  console.log(`   Oracle result : ${r.success ? "✅ DELIVERY VERIFIED" : "❌ DELIVERY FAILED"}`);
  if (r.txHash) console.log(`   Attest tx     : ${r.txHash.slice(0, 18)}...`);

  return { payHash, success: r.success };
}

// ── Main ──────────────────────────────────────────────────────────────────────
async function main() {
  const [signer] = await ethers.getSigners();
  const addr     = await signer.getAddress();
  const provider = signer.provider!;

  const token    = new ethers.Contract(PYUSD, ERC20_ABI, signer);
  const registry = new ethers.Contract(STAKE_REGISTRY, REGISTRY_ABI, signer);
  const resolver = new ethers.Contract(CLAIM_RESOLVER, RESOLVER_ABI, signer);
  const pool     = new ethers.Contract(AEGIS_POOL, POOL_ABI, provider);
  const dec      = 18n;

  // ── STEP 1: Register seller ────────────────────────────────────────────────
  head("STEP 1 — Register Seller");

  const alreadyRegistered = await registry.isRegistered(addr);
  if (alreadyRegistered) {
    console.log("  Already registered. Skipping.");
  } else {
    const stakeAmount = ethers.parseUnits("10", 18);
    console.log(`  Staking 10 PYUSD to join Aegis network...`);
    const approveTx = await token.approve(STAKE_REGISTRY, stakeAmount);
    await approveTx.wait(1);
    console.log(`  Approved ✓`);
    const registerTx = await registry.register(addr, stakeAmount);
    await registerTx.wait(1);
    console.log(`  Registered ✓  tx: ${registerTx.hash.slice(0, 18)}...`);
  }

  console.log("\n  Seller state:");
  await sellerStatus(registry, addr);
  console.log("\n  Pool state:");
  await poolStatus(pool);

  // ── STEP 2: Happy path ────────────────────────────────────────────────────
  head("STEP 2 — ACT 1: Happy Path (honest seller)");
  await runPaymentFlow(signer, resolver, "happy", false);

  console.log("\n  Seller state after honest delivery:");
  await sellerStatus(registry, addr);

  // ── STEP 3: Malicious path ────────────────────────────────────────────────
  head("STEP 3 — ACT 2 & 3: Malicious Seller → SLASH");
  console.log("\n  ⚠️  Switching seller to MALICIOUS mode...\n");

  const buyerBalBefore = await token.balanceOf(addr);
  const stakeBefore    = (await registry.getSeller(addr)).stakeAmount;
  const repBefore      = await registry.getReputation(addr);

  await runPaymentFlow(signer, resolver, "slash", true);

  // Wait a beat for chain to settle
  await new Promise(r => setTimeout(r, 3000));

  const buyerBalAfter = await token.balanceOf(addr);
  const stakeAfter    = (await registry.getSeller(addr)).stakeAmount;
  const repAfter      = await registry.getReputation(addr);

  sep("═");
  console.log("\n  💥  SLASH RESULTS:\n");
  console.log(`  Stake    : ${fmt(stakeBefore)} → ${fmt(stakeAfter)} PYUSD  (lost ${fmt(stakeBefore - stakeAfter)} PYUSD)`);
  console.log(`  Reputation : ${repBefore} → ${repAfter}  (−${Number(repBefore) - Number(repAfter)} points)`);
  console.log(`  Buyer refund : +${fmt(buyerBalAfter - buyerBalBefore)} PYUSD returned to wallet`);

  console.log("\n  Pool state after claim:");
  await poolStatus(pool);

  sep("═");
  console.log("\n  ✅  Demo complete.");
  console.log(`\n  Explorer links:`);
  console.log(`  StakeRegistry : https://testnet.kitescan.ai/address/${STAKE_REGISTRY}`);
  console.log(`  AegisPool     : https://testnet.kitescan.ai/address/${AEGIS_POOL}`);
  console.log(`  ClaimResolver : https://testnet.kitescan.ai/address/${CLAIM_RESOLVER}`);
  sep("═");
}

main().catch(console.error);
