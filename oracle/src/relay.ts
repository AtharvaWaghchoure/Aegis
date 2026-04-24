import { ethers } from "ethers";
import * as dotenv from "dotenv";
import * as path from "path";

dotenv.config({ path: path.join(__dirname, "../../.env") });

const CLAIM_RESOLVER_ABI = [
  "function attest(bytes32,bool,string) external",
  "function isPending(bytes32) view returns (bool)",
];

function getProvider() {
  return new ethers.JsonRpcProvider(
    process.env.KITE_RPC || "https://rpc-testnet.gokite.ai"
  );
}

function getOracleSigner() {
  const key = process.env.ORACLE_PRIVATE_KEY;
  if (!key) throw new Error("ORACLE_PRIVATE_KEY not set");
  return new ethers.Wallet(key, getProvider());
}

function getResolver(signer: ethers.Signer) {
  const addr = process.env.CLAIM_RESOLVER_ADDRESS;
  if (!addr) throw new Error("CLAIM_RESOLVER_ADDRESS not set");
  return new ethers.Contract(addr, CLAIM_RESOLVER_ABI, signer);
}

export interface AttestationParams {
  paymentHash: string;
  success:     boolean;
  evidence:    string;
}

/// Submit an oracle attestation to ClaimResolver on-chain.
/// Uses direct signing (not gasless) — the oracle wallet needs minimal ETH for gas.
export async function submitAttestation(params: AttestationParams): Promise<string> {
  const signer   = getOracleSigner();
  const resolver = getResolver(signer);

  // Check payment is still pending before submitting
  const pending = await resolver.isPending(params.paymentHash);
  if (!pending) {
    throw new Error(`Payment ${params.paymentHash} is not pending — skipping attestation`);
  }

  const tx = await resolver.attest(
    params.paymentHash,
    params.success,
    params.evidence.slice(0, 2000) // cap evidence size for gas
  );

  const receipt = await tx.wait(1);
  return receipt.hash;
}

/// Gasless attestation via EIP-3009 relay (Kite gasless.gokite.ai).
/// Used when the oracle wallet has no ETH. Falls back to direct signing.
export async function submitAttestationGasless(params: AttestationParams): Promise<string> {
  // For now delegate to direct signing — gasless implementation is post-v1
  // (requires encoding the attest calldata into a transferWithAuthorization flow
  // which needs PYUSD on the oracle wallet to pay via EIP-3009)
  return submitAttestation(params);
}
