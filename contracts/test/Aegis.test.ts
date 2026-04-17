import { expect } from "chai";
import { ethers, upgrades } from "hardhat";
import { SignerWithAddress } from "@nomicfoundation/hardhat-ethers/signers";
import { AegisPool, StakeRegistry, ClaimResolver } from "../typechain-types";

// Minimal ERC20 mock for testing
const ERC20_ABI = [
  "function balanceOf(address) view returns (uint256)",
  "function transfer(address, uint256) returns (bool)",
  "function approve(address, uint256) returns (bool)",
  "function transferFrom(address, address, uint256) returns (bool)",
  "function mint(address, uint256)",
];

describe("Aegis Protocol", function () {
  let admin:     SignerWithAddress;
  let oracle:    SignerWithAddress;
  let facilitator: SignerWithAddress;
  let buyer:     SignerWithAddress;
  let seller:    SignerWithAddress;
  let other:     SignerWithAddress;

  let token:         any; // MockERC20
  let stakeRegistry: StakeRegistry;
  let aegisPool:     AegisPool;
  let claimResolver: ClaimResolver;

  const SELLER_STAKE   = ethers.parseUnits("50",  18);
  const PAYMENT_AMOUNT = ethers.parseUnits("1",   18);
  const PREMIUM        = ethers.parseUnits("0.02", 18); // 2%
  const RESOLVER_ROLE    = ethers.keccak256(ethers.toUtf8Bytes("RESOLVER_ROLE"));
  const FACILITATOR_ROLE = ethers.keccak256(ethers.toUtf8Bytes("FACILITATOR_ROLE"));
  const ORACLE_ROLE      = ethers.keccak256(ethers.toUtf8Bytes("ORACLE_ROLE"));

  beforeEach(async () => {
    [admin, oracle, facilitator, buyer, seller, other] = await ethers.getSigners();

    // Deploy mock ERC20
    const MockToken = await ethers.getContractFactory("MockERC20");
    token = await MockToken.deploy("Mock USDC", "USDC", 18);

    // Mint tokens
    await token.mint(buyer.address,     ethers.parseUnits("1000", 18));
    await token.mint(seller.address,    ethers.parseUnits("1000", 18));
    await token.mint(facilitator.address, ethers.parseUnits("1000", 18));
    await token.mint(admin.address,     ethers.parseUnits("100000", 18));

    const tokenAddr = await token.getAddress();

    // Deploy proxies
    const StakeRegistry = await ethers.getContractFactory("StakeRegistry");
    stakeRegistry = (await upgrades.deployProxy(
      StakeRegistry, [tokenAddr, admin.address], { kind: "uups" }
    )) as unknown as StakeRegistry;

    const AegisPool = await ethers.getContractFactory("AegisPool");
    aegisPool = (await upgrades.deployProxy(
      AegisPool, [tokenAddr, admin.address], { kind: "uups" }
    )) as unknown as AegisPool;

    const ClaimResolver = await ethers.getContractFactory("ClaimResolver");
    claimResolver = (await upgrades.deployProxy(
      ClaimResolver,
      [await aegisPool.getAddress(), await stakeRegistry.getAddress(), tokenAddr, admin.address],
      { kind: "uups" }
    )) as unknown as ClaimResolver;

    // Wire roles
    const poolAddr     = await aegisPool.getAddress();
    const regAddr      = await stakeRegistry.getAddress();
    const resolverAddr = await claimResolver.getAddress();

    await aegisPool.connect(admin).grantRole(RESOLVER_ROLE, resolverAddr);
    await stakeRegistry.connect(admin).grantRole(RESOLVER_ROLE, resolverAddr);
    await claimResolver.connect(admin).grantRole(FACILITATOR_ROLE, facilitator.address);
    await claimResolver.connect(admin).grantRole(ORACLE_ROLE, oracle.address);

    // Seed pool with 100 USDC
    await token.connect(admin).approve(poolAddr, ethers.parseUnits("100", 18));
    await aegisPool.connect(admin).deposit(ethers.parseUnits("100", 18));

    // Seller registers with stake
    await token.connect(seller).approve(regAddr, SELLER_STAKE);
    await stakeRegistry.connect(seller).register(seller.address, SELLER_STAKE);
  });

  // ── Helpers ────────────────────────────────────────────────────────────────

  function makePaymentHash(nonce: number): string {
    return ethers.keccak256(ethers.toUtf8Bytes(`payment-nonce-${nonce}`));
  }

  async function recordPayment(paymentHash: string, deadlineOffset = 300) {
    const constraintHash = ethers.keccak256(ethers.toUtf8Bytes("500-words-95pct-accuracy"));
    const latestBlock = await ethers.provider.getBlock("latest");
    const deadline = latestBlock!.timestamp + deadlineOffset;

    // Transfer premium to pool first (facilitator does this off-chain)
    await token.connect(facilitator).approve(await aegisPool.getAddress(), PREMIUM);
    // In prod, the premium is embedded in the x402 payment; here we simulate
    await token.connect(facilitator).transfer(await aegisPool.getAddress(), PREMIUM);

    return claimResolver.connect(facilitator).recordPayment(
      paymentHash,
      seller.address,
      buyer.address,
      PAYMENT_AMOUNT,
      PREMIUM,
      constraintHash,
      deadline
    );
  }

  // ── Tests: StakeRegistry ──────────────────────────────────────────────────

  describe("StakeRegistry", () => {
    it("registers a seller with correct initial state", async () => {
      const info = await stakeRegistry.getSeller(seller.address);
      expect(info.active).to.be.true;
      expect(info.stakeAmount).to.equal(SELLER_STAKE);
      expect(info.reputation).to.equal(80);
    });

    it("rejects duplicate registration", async () => {
      await expect(
        stakeRegistry.connect(seller).register(seller.address, SELLER_STAKE)
      ).to.be.revertedWith("StakeRegistry: already registered");
    });

    it("rejects stake below minimum", async () => {
      await expect(
        stakeRegistry.connect(other).register(other.address, ethers.parseUnits("1", 18))
      ).to.be.revertedWith("StakeRegistry: stake below minimum");
    });

    it("returns correct premium bps by reputation", async () => {
      const bps = await stakeRegistry.getPremiumBps(seller.address);
      // rep=80 → 300 - (80 * 250 / 100) = 300 - 200 = 100 bps
      expect(bps).to.equal(100n);
    });
  });

  // ── Tests: AegisPool ──────────────────────────────────────────────────────

  describe("AegisPool", () => {
    it("records insured payment", async () => {
      const hash = makePaymentHash(1);
      await recordPayment(hash);
      const p = await aegisPool.getPayment(hash);
      expect(p.buyer).to.equal(buyer.address);
      expect(p.settled).to.be.false;
    });

    it("rejects duplicate insure", async () => {
      const hash = makePaymentHash(2);
      await recordPayment(hash);
      await expect(recordPayment(hash)).to.be.revertedWith("ClaimResolver: duplicate");
    });
  });

  // ── Tests: happy path ─────────────────────────────────────────────────────

  describe("Happy path (oracle success)", () => {
    it("marks settled and rewards seller on success", async () => {
      const hash = makePaymentHash(3);
      await recordPayment(hash);

      const repBefore = await stakeRegistry.getReputation(seller.address);
      await claimResolver.connect(oracle).attest(hash, true, "verified-ok");

      const p = await aegisPool.getPayment(hash);
      expect(p.settled).to.be.true;
      expect(p.refunded).to.be.false;

      const repAfter = await stakeRegistry.getReputation(seller.address);
      expect(repAfter).to.be.gt(repBefore);
    });
  });

  // ── Tests: slashing path ──────────────────────────────────────────────────

  describe("Slashing path (oracle failure)", () => {
    it("slashes seller stake and refunds buyer", async () => {
      const hash = makePaymentHash(4);
      await recordPayment(hash);

      const sellerStakeBefore = (await stakeRegistry.getSeller(seller.address)).stakeAmount;
      const buyerBalBefore    = await token.balanceOf(buyer.address);

      await expect(
        claimResolver.connect(oracle).attest(hash, false, "hallucinated-weather-data")
      )
        .to.emit(claimResolver, "ClaimResolved")
        .withArgs(hash, false, (v: bigint) => v > 0n, (v: bigint) => v > 0n);

      const sellerStakeAfter = (await stakeRegistry.getSeller(seller.address)).stakeAmount;
      const buyerBalAfter    = await token.balanceOf(buyer.address);

      expect(sellerStakeAfter).to.be.lt(sellerStakeBefore);
      expect(buyerBalAfter).to.be.gt(buyerBalBefore);
    });

    it("drops seller reputation on slash", async () => {
      const hash = makePaymentHash(5);
      await recordPayment(hash);
      const repBefore = await stakeRegistry.getReputation(seller.address);
      await claimResolver.connect(oracle).attest(hash, false, "bad-delivery");
      const repAfter = await stakeRegistry.getReputation(seller.address);
      expect(repAfter).to.be.lt(repBefore);
    });

    it("blocks double attestation", async () => {
      const hash = makePaymentHash(6);
      await recordPayment(hash);
      await claimResolver.connect(oracle).attest(hash, false, "evidence");
      await expect(
        claimResolver.connect(oracle).attest(hash, true, "tamper-attempt")
      ).to.be.revertedWith("ClaimResolver: not pending");
    });
  });

  // ── Tests: expired path ───────────────────────────────────────────────────

  describe("Expiry path", () => {
    it("allows resolveExpired after deadline and refunds buyer", async () => {
      const hash = makePaymentHash(7);
      // Record with very short deadline (1 second ago via negative offset)
      const constraintHash = ethers.keccak256(ethers.toUtf8Bytes("constraint"));
      const latestBlock = await ethers.provider.getBlock("latest");
      const now = latestBlock!.timestamp;
      const deadline = now + 120; // 2 minutes from current EVM time
      await token.connect(facilitator).transfer(await aegisPool.getAddress(), PREMIUM);
      await claimResolver.connect(facilitator).recordPayment(
        hash, seller.address, buyer.address, PAYMENT_AMOUNT, PREMIUM, constraintHash, deadline
      );

      // Fast-forward past the deadline
      await ethers.provider.send("evm_increaseTime", [200]);
      await ethers.provider.send("evm_mine", []);

      const buyerBalBefore = await token.balanceOf(buyer.address);
      await claimResolver.connect(other).resolveExpired(hash);
      const buyerBalAfter = await token.balanceOf(buyer.address);

      expect(buyerBalAfter).to.be.gt(buyerBalBefore);
    });
  });
});
