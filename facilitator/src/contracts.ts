import { ethers } from "ethers";
import { config } from "./config";

// Minimal ABIs — only the functions we call
const CLAIM_RESOLVER_ABI = [
  "function recordPayment(bytes32,address,address,uint256,uint256,bytes32,uint64) external",
  "function isPending(bytes32) view returns (bool)",
  "function getRecord(bytes32) view returns (tuple(address seller, address buyer, uint256 amount, uint256 premium, bytes32 constraintHash, uint64 deadline, uint8 status, bool oracleSuccess))",
];

const STAKE_REGISTRY_ABI = [
  "function getPremiumBps(address seller) view returns (uint256)",
  "function isRegistered(address seller) view returns (bool)",
  "function getReputation(address seller) view returns (uint8)",
  "function getSellerCount() view returns (uint256)",
  "function getSeller(address) view returns (tuple(address passportAddress, uint256 stakeAmount, uint8 reputation, uint256 totalDeliveries, uint256 totalSlashes, bool active))",
];

const AEGIS_POOL_ABI = [
  "function poolBalance() view returns (uint256)",
  "function getPayment(bytes32) view returns (tuple(address buyer, address seller, uint256 amount, uint256 premium, bytes32 constraintHash, uint64 deadline, bool settled, bool refunded))",
  "function totalPremiumCollected() view returns (uint256)",
  "function totalClaimsPaid() view returns (uint256)",
  "function totalClaimsCount() view returns (uint256)",
];

const ERC20_ABI = [
  "function balanceOf(address) view returns (uint256)",
  "function transfer(address, uint256) returns (bool)",
  "function approve(address, uint256) returns (bool)",
  "function transferFrom(address, address, uint256) returns (bool)",
];

export function getProvider() {
  return new ethers.JsonRpcProvider(config.kiteRpc);
}

export function getSigner() {
  if (!config.facilitatorPrivateKey) throw new Error("FACILITATOR_PRIVATE_KEY not set");
  return new ethers.Wallet(config.facilitatorPrivateKey, getProvider());
}

export function getClaimResolver(signerOrProvider?: ethers.Signer | ethers.Provider) {
  const conn = signerOrProvider || getProvider();
  return new ethers.Contract(config.claimResolverAddress, CLAIM_RESOLVER_ABI, conn);
}

export function getStakeRegistry(signerOrProvider?: ethers.Signer | ethers.Provider) {
  const conn = signerOrProvider || getProvider();
  return new ethers.Contract(config.stakeRegistryAddress, STAKE_REGISTRY_ABI, conn);
}

export function getAegisPool(signerOrProvider?: ethers.Signer | ethers.Provider) {
  const conn = signerOrProvider || getProvider();
  return new ethers.Contract(config.aegisPoolAddress, AEGIS_POOL_ABI, conn);
}

export function getSettlementToken(signerOrProvider?: ethers.Signer | ethers.Provider) {
  const conn = signerOrProvider || getProvider();
  return new ethers.Contract(config.settlementToken, ERC20_ABI, conn);
}
