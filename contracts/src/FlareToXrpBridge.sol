// SPDX-License-Identifier: MIT
pragma solidity ^0.8.25;

import {ContractRegistry} from "@flare-periphery/src/coston2/ContractRegistry.sol";
import {IAssetManager} from "@flare-periphery/src/coston2/IAssetManager.sol";
import {AssetManagerSettings} from "@flare-periphery/src/coston2/data/AssetManagerSettings.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {RedemptionRequestInfo} from "@flare-periphery/src/coston2/data/RedemptionRequestInfo.sol";

/**
 * @title FlareToXrpBridge
 * @dev Contract for bridging FXRP tokens from Flare to XRP on XRPL
 *
 * This contract demonstrates how to:
 * 1. Redeem FAssets (FXRP) on Flare
 * 2. Bridge to the underlying XRP chain
 * 3. Track redemption status
 * 4. Provide foundation for hackathon projects
 *
 * Hackers can extend this contract to add:
 * - Automated bridging based on payment verification
 * - Custom redemption logic
 * - Fee management
 * - Multi-asset support
 * - Integration with payment verification systems
 */
contract FlareToXrpBridge {

    // Events for tracking bridge operations
    event BridgeInitiated(
        address indexed user,
        uint256 indexed requestId,
        uint256 lots,
        string xrpAddress,
        uint256 fxrpAmount,
        uint256 timestamp
    );

    event BridgeCompleted(
        address indexed user,
        uint256 indexed requestId,
        uint256 redeemedAmount,
        uint256 timestamp
    );

    event BridgeFailed(
        address indexed user,
        uint256 indexed requestId,
        string reason,
        uint256 timestamp
    );

    // Track bridge requests
    struct BridgeRequest {
        address user;
        uint256 lots;
        string xrpAddress;
        uint256 fxrpAmount;
        uint256 timestamp;
        bool completed;
    }

    mapping(uint256 => BridgeRequest) public bridgeRequests;

    /**
     * @dev Bridge FXRP tokens to XRP
     * @param _lots Number of lots to redeem
     * @param _xrpAddress XRP address to receive the redeemed XRP
     * @return requestId The redemption request ID
     */
    function bridgeToXrp(
        uint256 _lots,
        string memory _xrpAddress
    ) external returns (uint256 requestId) {
        // Get asset manager and settings
        IAssetManager assetManager = ContractRegistry.getAssetManagerFXRP();
        AssetManagerSettings.Data memory settings = assetManager.getSettings();

        // Calculate amount needed for redemption
        uint256 amountToRedeem = settings.lotSizeAMG * _lots;

        // Get FXRP token
        IERC20 fxrpToken = IERC20(getFXRPAddress());

        // Check user has enough FXRP
        require(
            fxrpToken.balanceOf(msg.sender) >= amountToRedeem,
            "Insufficient FXRP balance"
        );

        // Transfer FXRP from user to this contract
        require(
            fxrpToken.transferFrom(msg.sender, address(this), amountToRedeem),
            "FXRP transfer failed"
        );

        try assetManager.redeem(_lots, _xrpAddress, payable(address(0))) returns (uint256 redeemedAmount) {
            // Get the request ID from redemption (this would typically come from events)
            // For now, we'll use a simple counter - in production, parse the RedemptionRequested event
            requestId = uint256(keccak256(abi.encodePacked(block.timestamp, msg.sender, _lots)));

            // Store bridge request
            bridgeRequests[requestId] = BridgeRequest({
                user: msg.sender,
                lots: _lots,
                xrpAddress: _xrpAddress,
                fxrpAmount: amountToRedeem,
                timestamp: block.timestamp,
                completed: false
            });

            emit BridgeInitiated(
                msg.sender,
                requestId,
                _lots,
                _xrpAddress,
                amountToRedeem,
                block.timestamp
            );

            return requestId;

        } catch Error(string memory reason) {
            // Refund FXRP on failure
            fxrpToken.transfer(msg.sender, amountToRedeem);

            emit BridgeFailed(msg.sender, 0, reason, block.timestamp);
            revert(reason);
        }
    }

    /**
     * @dev Get FXRP token address
     * @return The address of the FXRP token contract
     */
    function getFXRPAddress() public view returns (address) {
        IAssetManager assetManager = ContractRegistry.getAssetManagerFXRP();
        return address(assetManager.fAsset());
    }

    /**
     * @dev Get asset manager settings
     * @return lotSizeAMG The lot size in asset manager units
     * @return assetDecimals The number of decimals for the asset
     */
    function getSettings() public view returns (uint256 lotSizeAMG, uint256 assetDecimals) {
        IAssetManager assetManager = ContractRegistry.getAssetManagerFXRP();
        AssetManagerSettings.Data memory settings = assetManager.getSettings();
        return (settings.lotSizeAMG, settings.assetDecimals);
    }

    /**
     * @dev Get redemption request info
     * @param _redemptionTicketId The redemption ticket ID
     * @return Redemption request information
     */
    function getRedemptionRequestInfo(
        uint256 _redemptionTicketId
    ) public view returns (RedemptionRequestInfo.Data memory) {
        IAssetManager assetManager = ContractRegistry.getAssetManagerFXRP();
        return assetManager.redemptionRequestInfo(_redemptionTicketId);
    }

    /**
     * @dev Calculate required FXRP amount for given lots
     * @param _lots Number of lots to redeem
     * @return Required FXRP amount in wei
     */
    function calculateRequiredFXRP(uint256 _lots) external view returns (uint256) {
        IAssetManager assetManager = ContractRegistry.getAssetManagerFXRP();
        AssetManagerSettings.Data memory settings = assetManager.getSettings();
        return settings.lotSizeAMG * _lots;
    }

    /**
     * @dev Get user's FXRP balance
     * @param _user Address to check balance for
     * @return FXRP balance in wei
     */
    function getUserFXRPBalance(address _user) external view returns (uint256) {
        IERC20 fxrpToken = IERC20(getFXRPAddress());
        return fxrpToken.balanceOf(_user);
    }

    /**
     * @dev Example function for hackers: Bridge with payment verification
     * This shows how to integrate with payment verification systems
     * @param _lots Number of lots to bridge
     * @param _xrpAddress XRP destination address
     * @param _paymentProofHash Hash of payment proof for verification
     * @return requestId The bridge request ID
     */
    function bridgeWithPaymentVerification(
        uint256 _lots,
        string memory _xrpAddress,
        bytes32 _paymentProofHash
    ) external returns (uint256 requestId) {
        // HACKERS: Add your payment verification logic here!
        // Examples:
        // - Verify that a Wise payment was completed
        // - Check that payment amount matches lot value
        // - Validate payment reference contains correct data
        // - Ensure payment hasn't been used before

        // For now, just require a non-zero proof hash
        require(_paymentProofHash != bytes32(0), "Invalid payment proof");

        // Call the standard bridge function
        requestId = this.bridgeToXrp(_lots, _xrpAddress);

        // HACKERS: Add post-bridge logic here!
        // Examples:
        // - Store payment proof hash
        // - Update user balances
        // - Trigger additional operations
        // - Send notifications

        return requestId;
    }

    /**
     * @dev Example function for hackers: Automated bridge based on conditions
     * This shows how to implement conditional bridging logic
     * @param _lots Number of lots to bridge
     * @param _xrpAddress XRP destination address
     * @param _minBalance Minimum FXRP balance required to proceed
     * @return requestId The bridge request ID
     */
    function autoBridge(
        uint256 _lots,
        string memory _xrpAddress,
        uint256 _minBalance
    ) external returns (uint256 requestId) {
        // HACKERS: Add your automated bridging conditions here!
        // Examples:
        // - Check minimum balance requirements
        // - Verify user permissions/whitelist
        // - Check time-based conditions
        // - Implement rate limiting
        // - Add fee calculations

        IERC20 fxrpToken = IERC20(getFXRPAddress());
        uint256 userBalance = fxrpToken.balanceOf(msg.sender);

        require(userBalance >= _minBalance, "Insufficient balance for auto-bridge");

        // Calculate required amount
        uint256 requiredAmount = this.calculateRequiredFXRP(_lots);
        require(userBalance >= requiredAmount, "Insufficient FXRP for redemption");

        // Execute bridge
        requestId = this.bridgeToXrp(_lots, _xrpAddress);

        // HACKERS: Add post-bridge automation here!
        // Examples:
        // - Schedule follow-up actions
        // - Update user rewards/points
        // - Trigger cross-chain operations
        // - Send confirmations

        return requestId;
    }

    /**
     * @dev Get bridge request details
     * @param _requestId The bridge request ID
     * @return Bridge request information
     */
    function getBridgeRequest(uint256 _requestId) external view returns (BridgeRequest memory) {
        return bridgeRequests[_requestId];
    }

    /**
     * @dev Check if bridge request is completed
     * @param _requestId The bridge request ID
     * @return Whether the bridge is completed
     */
    function isBridgeCompleted(uint256 _requestId) external view returns (bool) {
        return bridgeRequests[_requestId].completed;
    }
}