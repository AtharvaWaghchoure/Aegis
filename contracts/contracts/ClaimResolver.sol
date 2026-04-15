// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts-upgradeable/access/AccessControlUpgradeable.sol";
import "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";
import "./utils/ReentrancyGuardUpgradeable.sol";
import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

import "./AegisPool.sol";
import "./StakeRegistry.sol";

/// @title ClaimResolver
/// @notice Central coordinator of the Aegis protocol.
///         The facilitator records insured payments here.
///         The oracle submits attestations.
///         On failure: slashes the seller via StakeRegistry + triggers payout via AegisPool.
///         On success: releases escrow and records the delivery.
contract ClaimResolver is
    Initializable,
    AccessControlUpgradeable,
    UUPSUpgradeable,
    ReentrancyGuardUpgradeable
{
    using SafeERC20 for IERC20;

    // ── Roles ─────────────────────────────────────────────────────────────────
    bytes32 public constant ORACLE_ROLE    = keccak256("ORACLE_ROLE");
    bytes32 public constant FACILITATOR_ROLE = keccak256("FACILITATOR_ROLE");
    bytes32 public constant UPGRADER_ROLE  = keccak256("UPGRADER_ROLE");

    // ── Constants ─────────────────────────────────────────────────────────────
    /// @dev Slash amount = 20% of the original payment, capped by available stake.
    uint256 public constant SLASH_BPS = 2000; // 20%

    // ── External contracts ────────────────────────────────────────────────────
    AegisPool     public pool;
    StakeRegistry public registry;
    IERC20        public settlementToken;

    // ── Payment state ─────────────────────────────────────────────────────────
    enum PaymentStatus { Unknown, Pending, Resolved, Expired }

    struct PaymentRecord {
        address  seller;
        address  buyer;
        uint256  amount;
        uint256  premium;
        bytes32  constraintHash;
        uint64   deadline;
        PaymentStatus status;
        bool     oracleSuccess; // outcome when resolved
    }

    mapping(bytes32 => PaymentRecord) public records;

    // ── Events ────────────────────────────────────────────────────────────────
    event PaymentRecorded(
        bytes32 indexed paymentHash,
        address indexed seller,
        address indexed buyer,
        uint256 amount,
        uint256 premium,
        bytes32 constraintHash,
        uint64  deadline
    );
    event OracleAttested(
        bytes32 indexed paymentHash,
        bool    success,
        string  evidence
    );
    event ClaimResolved(
        bytes32 indexed paymentHash,
        bool    success,
        uint256 slashAmount,
        uint256 payoutAmount
    );
    event PaymentExpired(bytes32 indexed paymentHash, address indexed buyer);

    // ── Initializer ───────────────────────────────────────────────────────────
    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() { _disableInitializers(); }

    function initialize(
        address _pool,
        address _registry,
        address _settlementToken,
        address _admin
    ) external initializer {
        __AccessControl_init();
        __ReentrancyGuard_init();

        pool            = AegisPool(_pool);
        registry        = StakeRegistry(_registry);
        settlementToken = IERC20(_settlementToken);

        _grantRole(DEFAULT_ADMIN_ROLE, _admin);
        _grantRole(UPGRADER_ROLE, _admin);

        // Grant RESOLVER_ROLE on both sub-contracts
        // (admin must call this after deployment — see deploy script)
    }

    // ── Facilitator: record payment ───────────────────────────────────────────

    /// @notice Record a new insured x402 payment. Called by the off-chain facilitator
    ///         immediately after Pieverse confirms the x402 settlement on-chain.
    function recordPayment(
        bytes32 paymentHash,
        address seller,
        address buyer,
        uint256 amount,
        uint256 premium,
        bytes32 constraintHash,
        uint64  deadline
    ) external onlyRole(FACILITATOR_ROLE) {
        require(records[paymentHash].status == PaymentStatus.Unknown, "ClaimResolver: duplicate");
        require(seller != address(0) && buyer != address(0), "ClaimResolver: zero address");
        require(deadline > block.timestamp, "ClaimResolver: deadline past");

        records[paymentHash] = PaymentRecord({
            seller:         seller,
            buyer:          buyer,
            amount:         amount,
            premium:        premium,
            constraintHash: constraintHash,
            deadline:       deadline,
            status:         PaymentStatus.Pending,
            oracleSuccess:  false
        });

        // Register with AegisPool (premium already collected off-chain by facilitator)
        pool.insure(paymentHash, buyer, seller, amount, premium, constraintHash, deadline);

        emit PaymentRecorded(paymentHash, seller, buyer, amount, premium, constraintHash, deadline);
    }

    // ── Oracle: attest ────────────────────────────────────────────────────────

    /// @notice Oracle submits a verification result for an insured payment.
    ///         On failure → slash seller + payout buyer. On success → mark settled.
    /// @param paymentHash  Identifies the payment
    /// @param success      true = seller delivered, false = seller failed/lied
    /// @param evidence     IPFS CID or JSON summary of verification result
    function attest(
        bytes32 paymentHash,
        bool    success,
        string  calldata evidence
    ) external onlyRole(ORACLE_ROLE) nonReentrant {
        PaymentRecord storage rec = records[paymentHash];
        require(rec.status == PaymentStatus.Pending, "ClaimResolver: not pending");
        require(block.timestamp <= rec.deadline, "ClaimResolver: deadline passed");

        rec.status       = PaymentStatus.Resolved;
        rec.oracleSuccess = success;

        emit OracleAttested(paymentHash, success, evidence);

        if (success) {
            pool.markSettled(paymentHash);
            registry.recordDelivery(rec.seller);
            emit ClaimResolved(paymentHash, true, 0, 0);
        } else {
            _executeSlashAndPayout(paymentHash, rec);
        }
    }

    /// @notice Anyone can expire a payment after the deadline if the oracle never attested.
    ///         Expired payments trigger an automatic refund (benefit of the doubt to buyer).
    function resolveExpired(bytes32 paymentHash) external nonReentrant {
        PaymentRecord storage rec = records[paymentHash];
        require(rec.status == PaymentStatus.Pending, "ClaimResolver: not pending");
        require(block.timestamp > rec.deadline, "ClaimResolver: not yet expired");

        rec.status = PaymentStatus.Expired;

        emit PaymentExpired(paymentHash, rec.buyer);

        // Treat as failure: slash + payout
        _executeSlashAndPayout(paymentHash, rec);
    }

    // ── Internal ──────────────────────────────────────────────────────────────

    function _executeSlashAndPayout(bytes32 paymentHash, PaymentRecord storage rec) internal {
        uint256 slashAmount = (rec.amount * SLASH_BPS) / 10_000;

        // Slash the seller; slashed USDC is transferred to this contract
        uint256 actualSlashed = 0;
        if (registry.isRegistered(rec.seller)) {
            actualSlashed = registry.slash(
                rec.seller,
                slashAmount,
                "Oracle attested delivery failure"
            );
        }

        // Forward slashed funds to the pool (pool.payout will use them + pool balance)
        if (actualSlashed > 0) {
            settlementToken.safeTransfer(address(pool), actualSlashed);
        }

        // Pool pays the buyer (amount + premium refunded in full)
        pool.payout(paymentHash, actualSlashed);

        emit ClaimResolved(paymentHash, false, actualSlashed, rec.amount + rec.premium);
    }

    // ── Admin helpers ─────────────────────────────────────────────────────────

    /// @notice Update the pool reference (e.g. after upgrade).
    function setPool(address _pool) external onlyRole(DEFAULT_ADMIN_ROLE) {
        pool = AegisPool(_pool);
    }

    function setRegistry(address _registry) external onlyRole(DEFAULT_ADMIN_ROLE) {
        registry = StakeRegistry(_registry);
    }

    // ── Views ─────────────────────────────────────────────────────────────────
    function getRecord(bytes32 paymentHash) external view returns (PaymentRecord memory) {
        return records[paymentHash];
    }

    function isPending(bytes32 paymentHash) external view returns (bool) {
        return records[paymentHash].status == PaymentStatus.Pending;
    }

    // ── UUPS ──────────────────────────────────────────────────────────────────
    function _authorizeUpgrade(address) internal override onlyRole(UPGRADER_ROLE) {}
}
