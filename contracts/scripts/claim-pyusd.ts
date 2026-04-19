import { ethers } from "hardhat";

const PYUSD = "0x8E04D099b1a8Dd20E6caD4b2Ab2B405B98242ec9";
const ABI = [
  "function claim() external",
  "function claimTo(address to) external",
  "function balanceOf(address) view returns (uint256)",
  "function decimals() view returns (uint8)",
  "function symbol() view returns (string)",
];

async function main() {
  const [signer] = await ethers.getSigners();
  const token = new ethers.Contract(PYUSD, ABI, signer);

  const [sym, dec] = await Promise.all([token.symbol(), token.decimals()]);
  const before = await token.balanceOf(signer.address);
  console.log(`Before: ${ethers.formatUnits(before, dec)} ${sym}`);

  console.log("Claiming PYUSD...");
  const tx = await token.claim();
  await tx.wait(1);
  console.log("Tx:", tx.hash);

  const after = await token.balanceOf(signer.address);
  console.log(`After : ${ethers.formatUnits(after, dec)} ${sym} ✅`);
}

main().catch(console.error);
