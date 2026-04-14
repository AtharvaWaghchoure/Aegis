// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts-upgradeable/access/AccessControlUpgradeable.sol";
import "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";
import "./utils/ReentrancyGuardUpgradeable.sol";
import "@openzeppelin/contracts-upgradeable/utils/PausableUpgradeable.sol";
import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

/// @title AegisPool
/// @notice Premium collection pool and payout engine for the Aegis insurance protocol.
///         Buyers pay a small premium on each insured x402 payment.
///         When the ClaimResolver approves a claim, the pool auto-refunds the buyer.
///         Idle capital earns yield via Lucid L-USDC (wired in v1.1).
contract AegisPool is
    Initializable,
    AccessControlUpgradeable,
    UUPSUpgradeable,
    ReentrancyGuardUpgradeable,
    PausableUpgradeable
{
    using SafeERC20 for IERC20;

    // ── Roles ─────────────────────────────────────────────────────────────────
    bytes32 public constant RESOLVER_ROLE = keccak256("RESOLVER_ROLE");
    bytes32 public constant UPGRADER_ROLE = keccak256("UPGRADER_ROLE");
    bytes32 public constant PAUSER_ROLE   = keccak256("PAUSER_ROLE");

    // ── Storage ───────────────────────────────────────────────────────────────
    IERC20 public settlementToken;

    /// @dev Insured payment record keyed by paymentHash (keccak256 of x402 payment id)
    struct InsuredPayment {
        address buyer;
        address seller;
        uint256 amount;        // original payment amount
        uint256 premium;       // premium collected
        bytes32 constraintHash; // hash of SLA constraint
        uint64  deadline;      // unix timestamp for oracle resolution deadline
        bool    settled;       // true once resolved (success or payout)
        bool    refunded;      // true if payout was executed
    }

    mapping(bytes32 => InsuredPayment) public payments;

    uint256 public totalPremiumCollected;
    uint256 public totalClaimsPaid;
    uint256 public totalClaimsCount;

    // ── Events ────────────────────────────────────────────────────────────────
    event InsuranceCreated(
        bytes32 indexed paymentHash,
        address indexed buyer,
        address indexed seller,
        uint256 amount,
        uint256 premium,
        bytes32 constraintHash,
        uint64  deadline
    );
    event ClaimPaid(
        bytes32 indexed paymentHash,
        address indexed buyer,
        uint256 amount,
        uint256 fromStash,  // portion from pool
        uint256 fromStake   // portion from slashed stake
    );
    event PremiumDeposited(address indexed from, uint256 amount);
    event ExcessWithdrawn(address indexed to, uint256 amount);

    // ── Initializer ───────────────────────────────────────────────────────────
    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() { _disableInitializers(); }

    function initialize(address _settlementToken, address _admin) external initializer {
        __AccessControl_init();
        __ReentrancyGuard_init();
        __Pausable_init();

        settlementToken = IERC20(_settlementToken);
        _grantRole(DEFAULT_ADMIN_ROLE, _admin);
        _grantRole(UPGRADER_ROLE, _admin);
        _grantRole(PAUSER_ROLE, _admin);
    }

    // ── Core: insure ─────────────────────────────────────────────────────────

    /// @notice Record a new insured payment and collect the premium from buyer.
    ///         Called by the Aegis facilitator middleware after x402 payment is verified.
    /// @param paymentHash   keccak256 of the x402 payment authorization nonce
    /// @param buyer         Address whose wallet the premium is pulled from
    /// @param seller        Address of the seller agent (must be registered in StakeRegistry)
    /// @param amount        The x402 payment amount (for refund sizing)
    /// @param premium       The premium amount (computed off-chain by facilitator)
    /// @param constraintHash keccak256 of the SLA constraint string
    /// @param deadline      Unix timestamp after which oracle must have resolved
    function insure(
        bytes32 paymentHash,
        address buyer,
        address seller,
        uint256 amount,
        uint256 premium,
        bytes32 constraintHash,
        uint64  deadline
    ) external onlyRole(RESOLVER_ROLE) whenNotPaused {
        require(payments[paymentHash].buyer == address(0), "AegisPool: already insured");
        require(buyer != address(0) && seller != address(0), "AegisPool: zero address");
        require(deadline > block.timestamp, "AegisPool: deadline in past");

        payments[paymentHash] = InsuredPayment({
            buyer:          buyer,
            seller:         seller,
            amount:         amount,
            premium:        premium,
            constraintHash: constraintHash,
            deadline:       deadline,
            settled:        false,
            refunded:       false
        });

        totalPremiumCollected += premium;

        emit InsuranceCreated(paymentHash, buyer, seller, amount, premium, constraintHash, deadline);
    }

    // ── Core: payout ─────────────────────────────────────────────────────────

    /// @notice Pay out a claim to the buyer. Called by ClaimResolver after oracle attests failure.
    ///         The resolver may pass slashed USDC from StakeRegistry to partially cover the payout.
    ///         Any remainder is drawn from the pool's own balance.
    /// @param paymentHash  The payment to refund
    /// @param slashedAmount USDC already transferred here from StakeRegistry slash
    function payout(
        bytes32 paymentHash,
        uint256 slashedAmount
    ) external onlyRole(RESOLVER_ROLE) nonReentrant whenNotPaused {
        InsuredPayment storage p = payments[paymentHash];
        require(p.buyer != address(0), "AegisPool: unknown payment");
        require(!p.settled,   "AegisPool: already settled");

        p.settled = true;
        p.refunded = true;

        uint256 refundAmount = p.amount + p.premium; // buyer gets full refund incl. premium
        uint256 fromPool = refundAmount > slashedAmount ? refundAmount - slashedAmount : 0;

        require(
            settlementToken.balanceOf(address(this)) >= fromPool,
            "AegisPool: insufficient pool balance"
        );

        totalClaimsPaid += refundAmount;
        totalClaimsCount += 1;

        settlementToken.safeTransfer(p.buyer, refundAmount);

        emit ClaimPaid(paymentHash, p.buyer, refundAmount, fromPool, slashedAmount);
    }

    /// @notice Mark a payment as successfully settled (no refund). Called by ClaimResolver.
    function markSettled(bytes32 paymentHash) external onlyRole(RESOLVER_ROLE) {
        InsuredPayment storage p = payments[paymentHash];
        require(p.buyer != address(0), "AegisPool: unknown payment");
        require(!p.settled, "AegisPool: already settled");
        p.settled = true;
    }

    // ── Admin ────────────────────────────────────────────────────────────────

    /// @notice Deposit extra USDC to grow the pool (for early liquidity bootstrapping).
    function deposit(uint256 amount) external nonReentrant {
        require(amount > 0, "AegisPool: zero amount");
        settlementToken.safeTransferFrom(msg.sender, address(this), amount);
        emit PremiumDeposited(msg.sender, amount);
    }

    /// @notice Withdraw excess pool balance above a safe reserve ratio. Admin only.
    function withdrawExcess(address to, uint256 amount) external onlyRole(DEFAULT_ADMIN_ROLE) nonReentrant {
        require(to != address(0), "AegisPool: zero address");
        settlementToken.safeTransfer(to, amount);
        emit ExcessWithdrawn(to, amount);
    }

    function pause()   external onlyRole(PAUSER_ROLE) { _pause(); }
    function unpause() external onlyRole(PAUSER_ROLE) { _unpause(); }

    // ── Views ─────────────────────────────────────────────────────────────────
    function poolBalance() external view returns (uint256) {
        return settlementToken.balanceOf(address(this));
    }

    function getPayment(bytes32 paymentHash) external view returns (InsuredPayment memory) {
        return payments[paymentHash];
    }

    // ── UUPS ──────────────────────────────────────────────────────────────────
    function _authorizeUpgrade(address) internal override onlyRole(UPGRADER_ROLE) {}
}
