import { ethers } from "hardhat";
import * as dotenv from "dotenv";
import * as path from "path";

dotenv.config({ path: path.join(__dirname, "../../.env") });

const ERC20_ABI = [
  "function balanceOf(address) view returns (uint256)",
  "function decimals() view returns (uint8)",
  "function symbol() view returns (string)",
  "function approve(address spender, uint256 amount) returns (bool)",
  "function allowance(address owner, address spender) view returns (uint256)",
];

const POOL_ABI = [
  "function deposit(uint256 amount) external",
  "function poolBalance() view returns (uint256)",
];

async function main() {
  const [deployer] = await ethers.getSigners();
  const settlementToken = process.env.SETTLEMENT_TOKEN!;
  const poolAddress     = process.env.AEGIS_POOL_ADDRESS!;

  console.log("Wallet  :", deployer.address);

  const token = new ethers.Contract(settlementToken, ERC20_ABI, deployer);
  const pool  = new ethers.Contract(poolAddress, POOL_ABI, deployer);

  const [bal, dec, sym] = await Promise.all([
    token.balanceOf(deployer.address),
    token.decimals(),
    token.symbol(),
  ]);

  console.log(`Balance : ${ethers.formatUnits(bal, dec)} ${sym}`);

  if (bal === 0n) {
    console.log("\n⚠️  No tokens found. Get testnet USDC from the faucet:");
    console.log("   https://faucet.gokite.ai");
    console.log("   or: https://testnet.kitescan.ai/address/" + settlementToken);
    process.exit(0);
  }

  // Seed with 50 USDC (or half of balance, whichever is smaller)
  const seedAmount = bal / 2n < ethers.parseUnits("50", dec)
    ? bal / 2n
    : ethers.parseUnits("50", dec);

  console.log(`\nSeeding pool with ${ethers.formatUnits(seedAmount, dec)} ${sym}...`);

  // Approve
  const allowance = await token.allowance(deployer.address, poolAddress);
  if (allowance < seedAmount) {
    const approveTx = await token.approve(poolAddress, seedAmount);
    await approveTx.wait(1);
    console.log("Approved ✓");
  }

  // Deposit
  const depositTx = await pool.deposit(seedAmount);
  await depositTx.wait(1);
  console.log("Deposited ✓  tx:", depositTx.hash);

  const newBalance = await pool.poolBalance();
  console.log(`\nPool balance: ${ethers.formatUnits(newBalance, dec)} ${sym} ✅`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
