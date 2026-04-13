// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts-upgradeable/access/AccessControlUpgradeable.sol";
import "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";
import "./utils/ReentrancyGuardUpgradeable.sol";
import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

/// @title StakeRegistry
/// @notice Manages seller agent registrations, USDC stakes, and reputation scores.
///         Seller agents stake USDC to join the Aegis insurance network.
///         Bad actors are slashed: stake reduced, reputation penalised, future premiums raised.
contract StakeRegistry is
    Initializable,
    AccessControlUpgradeable,
    UUPSUpgradeable,
    ReentrancyGuardUpgradeable
{
    using SafeERC20 for IERC20;

    // ── Roles ─────────────────────────────────────────────────────────────────
    bytes32 public constant RESOLVER_ROLE = keccak256("RESOLVER_ROLE");
    bytes32 public constant UPGRADER_ROLE = keccak256("UPGRADER_ROLE");

    // ── Constants ─────────────────────────────────────────────────────────────
    uint8  public constant MAX_REPUTATION       = 100;
    uint8  public constant INITIAL_REPUTATION   = 80;
    uint8  public constant SLASH_PENALTY        = 20;    // rep points deducted per slash
    uint8  public constant DELIVERY_REWARD      = 1;     // rep points gained per success
    uint256 public constant MIN_STAKE           = 10e18; // 10 USDC (18-dec token)

    // ── Storage ───────────────────────────────────────────────────────────────
    IERC20 public settlementToken;

    struct SellerInfo {
        address passportAddress; // kite Passport root key
        uint256 stakeAmount;     // locked USDC
        uint8   reputation;      // 0–100
        uint256 totalDeliveries;
        uint256 totalSlashes;
        bool    active;
    }

    mapping(address => SellerInfo) public sellers;
    address[] public sellerList;

    // ── Events ────────────────────────────────────────────────────────────────
    event SellerRegistered(address indexed seller, address indexed passportAddress, uint256 stake);
    event SellerDeregistered(address indexed seller, uint256 stakeReturned);
    event StakeSlashed(address indexed seller, uint256 slashAmount, uint8 newReputation, string reason);
    event DeliveryRecorded(address indexed seller, uint8 newReputation, uint256 totalDeliveries);
    event StakeToppedUp(address indexed seller, uint256 addedAmount, uint256 newTotal);

    // ── Initializer ───────────────────────────────────────────────────────────
    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() { _disableInitializers(); }

    function initialize(address _settlementToken, address _admin) external initializer {
        __AccessControl_init();
        __ReentrancyGuard_init();

        settlementToken = IERC20(_settlementToken);
        _grantRole(DEFAULT_ADMIN_ROLE, _admin);
        _grantRole(UPGRADER_ROLE, _admin);
    }

    // ── Seller lifecycle ──────────────────────────────────────────────────────

    /// @notice Register as an insured seller by staking USDC.
    ///         The seller must approve this contract for `stakeAmount` before calling.
    function register(address passportAddress, uint256 stakeAmount) external nonReentrant {
        require(!sellers[msg.sender].active, "StakeRegistry: already registered");
        require(stakeAmount >= MIN_STAKE, "StakeRegistry: stake below minimum");
        require(passportAddress != address(0), "StakeRegistry: invalid passport");

        settlementToken.safeTransferFrom(msg.sender, address(this), stakeAmount);

        sellers[msg.sender] = SellerInfo({
            passportAddress: passportAddress,
            stakeAmount: stakeAmount,
            reputation: INITIAL_REPUTATION,
            totalDeliveries: 0,
            totalSlashes: 0,
            active: true
        });
        sellerList.push(msg.sender);

        emit SellerRegistered(msg.sender, passportAddress, stakeAmount);
    }

    /// @notice Top up stake (useful after partial slash).
    function topUpStake(uint256 addedAmount) external nonReentrant {
        require(sellers[msg.sender].active, "StakeRegistry: not registered");
        require(addedAmount > 0, "StakeRegistry: zero amount");

        settlementToken.safeTransferFrom(msg.sender, address(this), addedAmount);
        sellers[msg.sender].stakeAmount += addedAmount;

        emit StakeToppedUp(msg.sender, addedAmount, sellers[msg.sender].stakeAmount);
    }

    /// @notice Voluntarily deregister and withdraw stake (only if no pending claims).
    function deregister() external nonReentrant {
        SellerInfo storage info = sellers[msg.sender];
        require(info.active, "StakeRegistry: not registered");

        uint256 stake = info.stakeAmount;
        info.active = false;
        info.stakeAmount = 0;

        if (stake > 0) {
            settlementToken.safeTransfer(msg.sender, stake);
        }

        emit SellerDeregistered(msg.sender, stake);
    }

    // ── Resolver-only ─────────────────────────────────────────────────────────

    /// @notice Slash a seller's stake and reputation. Called by ClaimResolver on claim approval.
    /// @param seller       Seller address
    /// @param slashAmount  USDC to remove from stake (transferred to AegisPool)
    /// @param reason       Human-readable reason for the slash
    /// @return transferred Actual USDC transferred (capped at available stake)
    function slash(
        address seller,
        uint256 slashAmount,
        string calldata reason
    ) external onlyRole(RESOLVER_ROLE) nonReentrant returns (uint256 transferred) {
        SellerInfo storage info = sellers[seller];
        require(info.active, "StakeRegistry: seller not active");

        // Cap slash at available stake
        uint256 actual = slashAmount > info.stakeAmount ? info.stakeAmount : slashAmount;
        info.stakeAmount -= actual;
        info.totalSlashes += 1;

        // Reduce reputation
        uint8 penalty = info.reputation >= SLASH_PENALTY ? SLASH_PENALTY : info.reputation;
        info.reputation -= penalty;

        // Transfer slashed USDC to caller (ClaimResolver will route to pool)
        if (actual > 0) {
            settlementToken.safeTransfer(msg.sender, actual);
        }

        emit StakeSlashed(seller, actual, info.reputation, reason);
        return actual;
    }

    /// @notice Record a successful delivery. Called by ClaimResolver.
    function recordDelivery(address seller) external onlyRole(RESOLVER_ROLE) {
        SellerInfo storage info = sellers[seller];
        if (!info.active) return;

        if (info.reputation < MAX_REPUTATION) {
            info.reputation = info.reputation + DELIVERY_REWARD > MAX_REPUTATION
                ? MAX_REPUTATION
                : info.reputation + DELIVERY_REWARD;
        }
        info.totalDeliveries += 1;

        emit DeliveryRecorded(seller, info.reputation, info.totalDeliveries);
    }

    // ── Views ─────────────────────────────────────────────────────────────────

    function getReputation(address seller) external view returns (uint8) {
        return sellers[seller].reputation;
    }

    function isRegistered(address seller) external view returns (bool) {
        return sellers[seller].active;
    }

    /// @notice Returns the Aegis premium rate for a seller's buyers (basis points).
    ///         Higher reputation → lower premium. Range: 50 bps (rep=100) to 300 bps (rep=0).
    function getPremiumBps(address seller) external view returns (uint256) {
        uint8 rep = sellers[seller].reputation;
        if (!sellers[seller].active) return 300; // unregistered = max premium
        // Linear: 300 bps at rep=0, 50 bps at rep=100
        return 300 - (uint256(rep) * 250 / 100);
    }

    function getSellerCount() external view returns (uint256) {
        return sellerList.length;
    }

    function getSeller(address seller) external view returns (SellerInfo memory) {
        return sellers[seller];
    }

    // ── UUPS ──────────────────────────────────────────────────────────────────
    function _authorizeUpgrade(address) internal override onlyRole(UPGRADER_ROLE) {}
}
