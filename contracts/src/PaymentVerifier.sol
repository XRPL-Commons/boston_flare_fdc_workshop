// SPDX-License-Identifier: MIT
pragma solidity ^0.8.25;

import {ContractRegistry} from "@flare-periphery/src/coston2/ContractRegistry.sol";
import {IWeb2Json} from "@flare-periphery/src/coston2/IWeb2Json.sol";

/**
 * @title PaymentVerifier
 * @dev Simple contract to verify Wise payment proofs and emit events
 *
 * This contract demonstrates how to:
 * 1. Verify Flare attestation proofs
 * 2. Extract payment data
 * 3. Emit events for frontend/backend integration
 * 4. Provide a foundation for custom payment logic
 *
 * Hackers can extend this contract to add:
 * - Fund release mechanisms
 * - Multi-signature requirements
 * - Payment status tracking
 * - Custom business logic
 */
contract PaymentVerifier {
    // Events for tracking verification results
    event PaymentVerified(
        address indexed submitter,
        uint256 indexed recipientId,
        uint256 indexed recipientAccount,
        string paymentStatus,
        bytes paymentReference,
        bool verified,
        uint256 timestamp
    );

    event VerificationFailed(
        address indexed submitter,
        string reason,
        uint256 timestamp
    );

    // Struct to hold payment data
    struct PaymentData {
        string paymentStatus;
        uint256 recipientId;
        uint256 recipientAccount;
        bytes paymentReference;
    }

    // Track verified proofs to prevent replay attacks
    mapping(bytes32 => bool) public verifiedProofs;

    /**
     * @dev Verify a Wise payment proof and emit result
     * @param proof The Flare attestation proof containing payment data
     * @return verified Whether the proof was successfully verified
     * @return paymentData Extracted payment information
     */
    function verifyPayment(
        IWeb2Json.Proof calldata proof
    ) external returns (bool verified, PaymentData memory paymentData) {
        try this._verifyPaymentInternal(proof) returns (
            PaymentData memory data
        ) {
            // Create unique hash for this proof to prevent replays
            bytes32 proofHash = keccak256(abi.encode(proof));

            if (verifiedProofs[proofHash]) {
                emit VerificationFailed(
                    msg.sender,
                    "Proof already used",
                    block.timestamp
                );
                return (false, PaymentData("", 0, 0, ""));
            }

            // Mark proof as used
            verifiedProofs[proofHash] = true;

            // Emit success event
            emit PaymentVerified(
                msg.sender,
                data.recipientId,
                data.recipientAccount,
                data.paymentStatus,
                data.paymentReference,
                true,
                block.timestamp
            );

            //CUSTOM LOGOC
            return (true, data);
        } catch Error(string memory reason) {
            emit VerificationFailed(msg.sender, reason, block.timestamp);
            return (false, PaymentData("", 0, 0, ""));
        } catch {
            emit VerificationFailed(
                msg.sender,
                "Unknown verification error",
                block.timestamp
            );
            return (false, PaymentData("", 0, 0, ""));
        }
    }

    /**
     * @dev Internal function to verify proof and decode payment data
     * @param proof The attestation proof
     * @return paymentData Decoded payment information
     */
    function _verifyPaymentInternal(
        IWeb2Json.Proof calldata proof
    ) external view returns (PaymentData memory paymentData) {
        // Verify the proof with Flare's verification contract using ContractRegistry library
        bool isValid = ContractRegistry.getFdcVerification().verifyWeb2Json(
            proof
        );
        require(isValid, "Invalid Flare attestation proof");

        // Decode the payment data from the proof
        bytes memory abiEncodedData = proof.data.responseBody.abiEncodedData;

        (
            string memory paymentStatus,
            uint256 recipientId,
            uint256 recipientAccount,
            bytes memory paymentReference
        ) = abi.decode(abiEncodedData, (string, uint256, uint256, bytes));

        return
            PaymentData({
                paymentStatus: paymentStatus,
                recipientId: recipientId,
                recipientAccount: recipientAccount,
                paymentReference: paymentReference
            });
    }

    /**
     * @dev Check if a payment meets certain criteria (example for hackers to extend)
     * @param paymentData The payment data to check
     * @return valid Whether the payment meets criteria
     */
    function isValidPayment(
        PaymentData memory paymentData
    ) public pure returns (bool valid) {
        // Example validation logic - hackers can customize this

        // Check if payment status is completed
        if (
            keccak256(bytes(paymentData.paymentStatus)) !=
            keccak256(bytes("COMPLETED"))
        ) {
            return false;
        }

        // Check if recipient ID is valid (non-zero)
        if (paymentData.recipientId == 0) {
            return false;
        }

        // Check if payment reference exists
        if (paymentData.paymentReference.length == 0) {
            return false;
        }

        return true;
    }

    /**
     * @dev Get verification status of a proof hash
     * @param proof The proof to check
     * @return used Whether this proof has been used before
     */
    function isProofUsed(
        IWeb2Json.Proof calldata proof
    ) external view returns (bool used) {
        bytes32 proofHash = keccak256(abi.encode(proof));
        return verifiedProofs[proofHash];
    }

    /**
     * @dev Example function for hackers to implement custom payment processing logic
     * @param proof The Flare attestation proof
     * @return success Whether the custom processing was successful
     */
    function processCustomPaymentLogic(
        IWeb2Json.Proof calldata proof
    ) external returns (bool success) {
        // Verify the payment first
        (bool verified, PaymentData memory data) = this.verifyPayment(proof);

        if (!verified) {
            return false;
        }

        // HACKERS: Add your custom logic here!
        // Examples of what you could implement:
        // - Release escrowed funds to a specific address
        // - Mint tokens based on payment amount
        // - Update user balances in your DeFi protocol
        // - Trigger cross-chain transfers
        // - Execute automated trades
        // - Release NFTs or other digital assets
        // - Update voting power or governance tokens
        // - Process subscription payments

        // For now, just emit an event and return true
        emit PaymentVerified(
            msg.sender,
            data.recipientId,
            data.recipientAccount,
            data.paymentStatus,
            data.paymentReference,
            true,
            block.timestamp
        );

        return true;
    }
}
