// SPDX-License-Identifier: MIT
pragma solidity ^0.8.25;

import {ContractRegistry} from "@flare-periphery/src/coston2/ContractRegistry.sol";
import {IWeb2Json} from "@flare-periphery/src/coston2/IWeb2Json.sol";
import {IAssetManager} from "@flare-periphery/src/coston2/IAssetManager.sol";
import {AssetManagerSettings} from "@flare-periphery/src/coston2/data/AssetManagerSettings.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

/**
 * @title AutoBridge
 * @dev Contract that automatically bridges 10 XRP when a Wise payment is verified
 *
 * This contract demonstrates the complete flow:
 * 1. Verify Wise payment proof using Flare attestation
 * 2. Extract XRP address from payment reference
 * 3. Automatically bridge 10 XRP to the extracted address
 * 4. Emit events for tracking
 *
 * Perfect example for hackathon participants showing:
 * - Payment verification integration
 * - Automatic fund release
 * - Cross-chain bridging
 * - Event-driven architecture
 */
contract AutoBridge {

    // Constants
    uint256 constant BRIDGE_AMOUNT_LOTS = 10; // Always bridge 10 lots (10 XRP)

    // Struct to hold decoded payment data from Wise API
    struct PaymentData {
        string paymentStatus;
        uint256 recipientId;
        uint256 recipientAccount;
        bytes paymentReference;
    }

    // Events
    event PaymentVerifiedAndBridged(
        address indexed submitter,
        uint256 indexed recipientId,
        string xrpAddress,
        uint256 bridgedAmount,
        bytes32 paymentProofHash,
        uint256 timestamp
    );

    event AutoBridgeFailed(
        address indexed submitter,
        uint256 indexed recipientId,
        string reason,
        uint256 timestamp
    );

    event XRPAddressExtracted(
        address indexed submitter,
        string xrpAddress,
        bytes paymentReference
    );

    // Track processed payments to prevent replay attacks
    mapping(bytes32 => bool) public processedPayments;

    error InvalidProof();
    error PaymentAlreadyProcessed();
    error PaymentNotCompleted();
    error InvalidXRPAddress();
    error InsufficientFXRPBalance();

    /**
     * @dev Main function: Verify payment and automatically bridge 10 XRP
     * @param proof The Flare attestation proof containing Wise payment data
     * @return success Whether the verification and bridge was successful
     * @return xrpAddress The extracted XRP address
     */
    function verifyAndBridge(IWeb2Json.Proof calldata proof)
        external
        returns (bool success, string memory xrpAddress)
    {
        // Create unique hash for this payment to prevent replays
        bytes32 paymentHash = keccak256(abi.encode(proof));

        if (processedPayments[paymentHash]) {
            emit AutoBridgeFailed(msg.sender, 0, "Payment already processed", block.timestamp);
            revert PaymentAlreadyProcessed();
        }

        try this._verifyAndBridgeInternal(proof) returns (
            PaymentData memory data,
            string memory extractedXrpAddress
        ) {
            // Mark payment as processed
            processedPayments[paymentHash] = true;

            // Emit success event
            emit PaymentVerifiedAndBridged(
                msg.sender,
                data.recipientId,
                extractedXrpAddress,
                BRIDGE_AMOUNT_LOTS,
                paymentHash,
                block.timestamp
            );

            return (true, extractedXrpAddress);

        } catch Error(string memory reason) {
            emit AutoBridgeFailed(msg.sender, 0, reason, block.timestamp);
            return (false, "");
        } catch {
            emit AutoBridgeFailed(msg.sender, 0, "Unknown verification or bridge error", block.timestamp);
            return (false, "");
        }
    }

    /**
     * @dev Internal function to verify proof and execute bridge
     * @param proof The attestation proof
     * @return paymentData Decoded payment information
     * @return xrpAddress Extracted XRP address
     */
    function _verifyAndBridgeInternal(IWeb2Json.Proof calldata proof)
        external
        returns (PaymentData memory paymentData, string memory xrpAddress)
    {
        // Step 1: Verify the proof with Flare's verification contract
        bool isValid = ContractRegistry.getFdcVerification().verifyWeb2Json(proof);
        if (!isValid) revert InvalidProof();

        // Step 2: Decode the payment data from the proof
        bytes memory abiEncodedData = proof.data.responseBody.abiEncodedData;

        (
            string memory paymentStatus,
            uint256 recipientId,
            uint256 recipientAccount,
            bytes memory paymentReference
        ) = abi.decode(abiEncodedData, (string, uint256, uint256, bytes));

        paymentData = PaymentData({
            paymentStatus: paymentStatus,
            recipientId: recipientId,
            recipientAccount: recipientAccount,
            paymentReference: paymentReference
        });

        // Step 3: Validate payment is completed
        if (keccak256(bytes(paymentData.paymentStatus)) != keccak256(bytes("COMPLETED"))) {
            revert PaymentNotCompleted();
        }

        // Step 4: Extract XRP address from payment reference
        xrpAddress = extractXRPAddress(paymentData.paymentReference);
        if (bytes(xrpAddress).length == 0) {
            revert InvalidXRPAddress();
        }

        emit XRPAddressExtracted(msg.sender, xrpAddress, paymentData.paymentReference);

        // Step 5: Execute the bridge to XRP
        executeBridge(xrpAddress);

        return (paymentData, xrpAddress);
    }

    /**
     * @dev Extract XRP address from payment reference
     * @param paymentReference The payment reference bytes
     * @return xrpAddress The extracted XRP address
     */
    function extractXRPAddress(bytes memory paymentReference)
        public
        pure
        returns (string memory xrpAddress)
    {
        // HACKERS: Customize this function based on your payment reference format!
        //
        // This is a simple example that assumes the payment reference contains
        // an XRP address. In a real implementation, you might:
        // - Parse a structured format (JSON, packed bytes, etc.)
        // - Extract from specific byte positions
        // - Decode from hex or base58
        // - Validate the address format

        // For demo: assume payment reference is just the XRP address
        // In practice, you'd parse your specific format
        if (paymentReference.length >= 25 && paymentReference.length <= 34) {
            // Basic XRP address length validation
            xrpAddress = string(paymentReference);
        } else {
            // Fallback: try to extract from a longer reference
            // This is just an example - customize for your format
            if (paymentReference.length > 34) {
                // Take first 34 bytes as potential XRP address
                bytes memory addressBytes = new bytes(34);
                for (uint i = 0; i < 34 && i < paymentReference.length; i++) {
                    addressBytes[i] = paymentReference[i];
                }
                xrpAddress = string(addressBytes);
            }
        }

        return xrpAddress;
    }

    /**
     * @dev Execute the bridge to XRP
     * @param xrpAddress The destination XRP address
     */
    function executeBridge(string memory xrpAddress) internal {
        // Get asset manager
        IAssetManager assetManager = ContractRegistry.getAssetManagerFXRP();
        AssetManagerSettings.Data memory settings = assetManager.getSettings();

        // Calculate amount needed for 10 lots
        uint256 amountToRedeem = settings.lotSizeAMG * BRIDGE_AMOUNT_LOTS;

        // Get FXRP token
        IERC20 fxrpToken = IERC20(getFXRPAddress());

        // Check this contract has enough FXRP
        if (fxrpToken.balanceOf(address(this)) < amountToRedeem) {
            revert InsufficientFXRPBalance();
        }

        // Execute redemption to bridge to XRP
        assetManager.redeem(BRIDGE_AMOUNT_LOTS, xrpAddress, payable(address(0)));
    }

    /**
     * @dev Get FXRP token address
     */
    function getFXRPAddress() public view returns (address) {
        IAssetManager assetManager = ContractRegistry.getAssetManagerFXRP();
        return address(assetManager.fAsset());
    }

    /**
     * @dev Get asset manager settings
     */
    function getSettings() public view returns (uint256 lotSizeAMG, uint256 assetDecimals) {
        IAssetManager assetManager = ContractRegistry.getAssetManagerFXRP();
        AssetManagerSettings.Data memory settings = assetManager.getSettings();
        return (settings.lotSizeAMG, settings.assetDecimals);
    }

    /**
     * @dev Calculate FXRP needed for the fixed bridge amount
     */
    function getRequiredFXRP() external view returns (uint256) {
        IAssetManager assetManager = ContractRegistry.getAssetManagerFXRP();
        AssetManagerSettings.Data memory settings = assetManager.getSettings();
        return settings.lotSizeAMG * BRIDGE_AMOUNT_LOTS;
    }

    /**
     * @dev Check if payment has been processed
     */
    function isPaymentProcessed(IWeb2Json.Proof calldata proof) external view returns (bool) {
        bytes32 paymentHash = keccak256(abi.encode(proof));
        return processedPayments[paymentHash];
    }

    /**
     * @dev Get contract's FXRP balance
     */
    function getContractFXRPBalance() external view returns (uint256) {
        IERC20 fxrpToken = IERC20(getFXRPAddress());
        return fxrpToken.balanceOf(address(this));
    }

    /**
     * @dev Fund the contract with FXRP (for demo purposes)
     * In production, this would be handled differently
     */
    function fundContract(uint256 amount) external {
        IERC20 fxrpToken = IERC20(getFXRPAddress());
        require(
            fxrpToken.transferFrom(msg.sender, address(this), amount),
            "FXRP transfer failed"
        );
    }

    /**
     * @dev Emergency withdraw function (for demo purposes)
     * In production, add proper access control
     */
    function emergencyWithdraw() external {
        IERC20 fxrpToken = IERC20(getFXRPAddress());
        uint256 balance = fxrpToken.balanceOf(address(this));
        if (balance > 0) {
            fxrpToken.transfer(msg.sender, balance);
        }
    }

    /**
     * @dev Example function showing integration with the PaymentVerifier contract
     * HACKERS: This shows how you could combine multiple verification steps
     */
    function verifyAndBridgeWithExtraValidation(
        IWeb2Json.Proof calldata proof,
        address paymentVerifierContract
    ) external returns (bool success, string memory xrpAddress) {
        // HACKERS: Add additional validation logic here!
        // Examples:
        // - Call PaymentVerifier contract for extra checks
        // - Verify payment amount matches expected value
        // - Check payment timestamp is recent
        // - Validate recipient whitelist
        // - Apply rate limiting

        // For now, just call the main function
        return this.verifyAndBridge(proof);
    }
}