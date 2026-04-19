import { ethers, upgrades } from "hardhat";
import * as fs from "fs";
import * as path from "path";

// Kite testnet settlement token (PYUSD — has free claim() on testnet)
const SETTLEMENT_TOKEN = process.env.SETTLEMENT_TOKEN || "0x8E04D099b1a8Dd20E6caD4b2Ab2B405B98242ec9";

async function main() {
  const [deployer] = await ethers.getSigners();
  console.log("Deploying Aegis contracts with:", deployer.address);
  console.log("Balance:", ethers.formatEther(await ethers.provider.getBalance(deployer.address)), "ETH");

  // ── 1. Deploy StakeRegistry ──────────────────────────────────────────────
  console.log("\n[1/3] Deploying StakeRegistry...");
  const StakeRegistry = await ethers.getContractFactory("StakeRegistry");
  const stakeRegistry = await upgrades.deployProxy(
    StakeRegistry,
    [SETTLEMENT_TOKEN, deployer.address],
    { initializer: "initialize", kind: "uups" }
  );
  await stakeRegistry.waitForDeployment();
  const stakeRegistryAddr = await stakeRegistry.getAddress();
  console.log("StakeRegistry proxy:", stakeRegistryAddr);

  // ── 2. Deploy AegisPool ───────────────────────────────────────────────────
  console.log("\n[2/3] Deploying AegisPool...");
  const AegisPool = await ethers.getContractFactory("AegisPool");
  const aegisPool = await upgrades.deployProxy(
    AegisPool,
    [SETTLEMENT_TOKEN, deployer.address],
    { initializer: "initialize", kind: "uups" }
  );
  await aegisPool.waitForDeployment();
  const aegisPoolAddr = await aegisPool.getAddress();
  console.log("AegisPool proxy:", aegisPoolAddr);

  // ── 3. Deploy ClaimResolver ───────────────────────────────────────────────
  console.log("\n[3/3] Deploying ClaimResolver...");
  const ClaimResolver = await ethers.getContractFactory("ClaimResolver");
  const claimResolver = await upgrades.deployProxy(
    ClaimResolver,
    [aegisPoolAddr, stakeRegistryAddr, SETTLEMENT_TOKEN, deployer.address],
    { initializer: "initialize", kind: "uups" }
  );
  await claimResolver.waitForDeployment();
  const claimResolverAddr = await claimResolver.getAddress();
  console.log("ClaimResolver proxy:", claimResolverAddr);

  // ── 4. Wire roles ──────────────────────────────────────────────────────────
  console.log("\nWiring roles...");

  const RESOLVER_ROLE    = ethers.keccak256(ethers.toUtf8Bytes("RESOLVER_ROLE"));
  const FACILITATOR_ROLE = ethers.keccak256(ethers.toUtf8Bytes("FACILITATOR_ROLE"));
  const ORACLE_ROLE      = ethers.keccak256(ethers.toUtf8Bytes("ORACLE_ROLE"));

  // ClaimResolver needs RESOLVER_ROLE on AegisPool and StakeRegistry
  let tx = await (aegisPool as any).grantRole(RESOLVER_ROLE, claimResolverAddr);
  await tx.wait();
  console.log("  AegisPool.RESOLVER_ROLE → ClaimResolver ✓");

  tx = await (stakeRegistry as any).grantRole(RESOLVER_ROLE, claimResolverAddr);
  await tx.wait();
  console.log("  StakeRegistry.RESOLVER_ROLE → ClaimResolver ✓");

  // Deployer gets FACILITATOR_ROLE + ORACLE_ROLE — same key can run all services
  tx = await (claimResolver as any).grantRole(FACILITATOR_ROLE, deployer.address);
  await tx.wait();
  console.log("  ClaimResolver.FACILITATOR_ROLE → deployer ✓");

  tx = await (claimResolver as any).grantRole(ORACLE_ROLE, deployer.address);
  await tx.wait();
  console.log("  ClaimResolver.ORACLE_ROLE → deployer ✓");

  // ── 5. Persist addresses ───────────────────────────────────────────────────
  const network = (await ethers.provider.getNetwork()).name;
  const chainId = (await ethers.provider.getNetwork()).chainId;

  const deployment = {
    network,
    chainId: chainId.toString(),
    deployedAt: new Date().toISOString(),
    deployer: deployer.address,
    settlementToken: SETTLEMENT_TOKEN,
    contracts: {
      StakeRegistry: stakeRegistryAddr,
      AegisPool:     aegisPoolAddr,
      ClaimResolver: claimResolverAddr,
    },
  };

  const outDir  = path.join(__dirname, "../deployments");
  fs.mkdirSync(outDir, { recursive: true });
  const outFile = path.join(outDir, `${chainId}.json`);
  fs.writeFileSync(outFile, JSON.stringify(deployment, null, 2));
  console.log(`\nDeployment saved → ${outFile}`);

  // Also write a root-level addresses file for other packages to import
  const rootOut = path.join(__dirname, "../../addresses.json");
  fs.writeFileSync(rootOut, JSON.stringify(deployment, null, 2));
  console.log(`Root addresses.json updated → ${rootOut}`);

  console.log("\n✅ All contracts deployed and wired.\n");
  console.log("=== Summary ===");
  console.log(`StakeRegistry : ${stakeRegistryAddr}`);
  console.log(`AegisPool     : ${aegisPoolAddr}`);
  console.log(`ClaimResolver : ${claimResolverAddr}`);
  console.log(`Network       : ${network} (chainId ${chainId})`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
