import { ethers } from "hardhat";

const PYUSD     = "0x8E04D099b1a8Dd20E6caD4b2Ab2B405B98242ec9";
const X402_TOKEN = "0x0fF5393387ad2f9f691FD6Fd28e07E3969e27e63";
const ERC20_ABI = [
  "function symbol() view returns (string)",
  "function decimals() view returns (uint8)",
  "function balanceOf(address) view returns (uint256)",
];

async function main() {
  const [signer] = await ethers.getSigners();
  const provider = signer.provider;

  const pyusd = new ethers.Contract(PYUSD, ERC20_ABI, provider);
  const x402  = new ethers.Contract(X402_TOKEN, ERC20_ABI, provider);

  const nativeBal = await provider.getBalance(signer.address);
  const [psym, pdec, pbal] = await Promise.all([pyusd.symbol(), pyusd.decimals(), pyusd.balanceOf(signer.address)]);
  const [xsym, xdec, xbal] = await Promise.all([x402.symbol(), x402.decimals(), x402.balanceOf(signer.address)]);

  console.log("Wallet      :", signer.address);
  console.log("Native KITE :", ethers.formatEther(nativeBal), "KITE");
  console.log(`PYUSD       : ${ethers.formatUnits(pbal, pdec)} ${psym}  (${PYUSD})`);
  console.log(`x402 token  : ${ethers.formatUnits(xbal, xdec)} ${xsym}  (${X402_TOKEN})`);
}

main().catch(console.error);
