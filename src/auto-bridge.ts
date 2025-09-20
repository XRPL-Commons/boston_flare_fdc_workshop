/**
 * AutoBridge Interaction Script
 *
 * This script demonstrates how to interact with the AutoBridge contract
 * that automatically bridges 10 XRP when a Wise payment is verified
 */

import { ethers } from "ethers";
import {
  prepareAttestationRequestBase,
  submitAttestationRequest,
  retrieveDataAndProofBaseWithRetry,
  toUtf8HexString
} from "./workshop-utils";
import "dotenv/config";

// AutoBridge contract ABI
const AUTO_BRIDGE_ABI = [
    "function verifyAndBridge(tuple(bytes32[] merkleProof, tuple(bytes32 attestationType, bytes32 sourceId, uint64 votingRound, uint64 lowestUsedTimestamp, tuple(string url, string httpMethod, string headers, string queryParams, string body, string postProcessJq, string abiSignature) requestBody, tuple(bytes abiEncodedData) responseBody) data) proof) external returns (bool success, string memory xrpAddress)",
    "function verifyAndBridgeWithExtraValidation(tuple(bytes32[] merkleProof, tuple(bytes32 attestationType, bytes32 sourceId, uint64 votingRound, uint64 lowestUsedTimestamp, tuple(string url, string httpMethod, string headers, string queryParams, string body, string postProcessJq, string abiSignature) requestBody, tuple(bytes abiEncodedData) responseBody) data) proof, address paymentVerifierContract) external returns (bool success, string memory xrpAddress)",
    "function extractXRPAddress(bytes memory paymentReference) public pure returns (string memory xrpAddress)",
    "function getRequiredFXRP() external view returns (uint256)",
    "function getContractFXRPBalance() external view returns (uint256)",
    "function isPaymentProcessed(tuple(bytes32[] merkleProof, tuple(bytes32 attestationType, bytes32 sourceId, uint64 votingRound, uint64 lowestUsedTimestamp, tuple(string url, string httpMethod, string headers, string queryParams, string body, string postProcessJq, string abiSignature) requestBody, tuple(bytes abiEncodedData) responseBody) data) proof) external view returns (bool)",
    "function fundContract(uint256 amount) external",
    "function getSettings() public view returns (uint256 lotSizeAMG, uint256 assetDecimals)",
    "event PaymentVerifiedAndBridged(address indexed submitter, uint256 indexed recipientId, string xrpAddress, uint256 bridgedAmount, bytes32 paymentProofHash, uint256 timestamp)",
    "event AutoBridgeFailed(address indexed submitter, uint256 indexed recipientId, string reason, uint256 timestamp)",
    "event XRPAddressExtracted(address indexed submitter, string xrpAddress, bytes paymentReference)"
];

// ERC20 ABI for FXRP
const ERC20_ABI = [
    "function balanceOf(address owner) view returns (uint256)",
    "function approve(address spender, uint256 amount) returns (bool)",
    "function transfer(address to, uint256 amount) returns (bool)"
];

// Configuration
const RPC_URL = "https://coston2-api.flare.network/ext/C/rpc";
const AUTO_BRIDGE_CONTRACT_ADDRESS = process.env.AUTO_BRIDGE_CONTRACT_ADDRESS || "";
const PRIVATE_KEY = process.env.PRIVATE_KEY || "";

// Environment variables for attestation
const {
  WEB2JSON_VERIFIER_URL_TESTNET,
  VERIFIER_API_KEY_TESTNET,
  COSTON2_DA_LAYER_URL,
  WISE_API_KEY
} = process.env;

// Setup provider and signer
function setupProvider() {
    const provider = new ethers.JsonRpcProvider(RPC_URL);
    const signer = new ethers.Wallet(PRIVATE_KEY, provider);
    return { provider, signer };
}

// Get contract instance
function getAutoBridgeContract(signer: ethers.Wallet) {
    return new ethers.Contract(AUTO_BRIDGE_CONTRACT_ADDRESS, AUTO_BRIDGE_ABI, signer);
}

/**
 * STEP 1: Prepare attestation request for Wise payment
 */
async function prepareWisePaymentAttestation(paymentId: number, xrpAddress: string) {
    console.log("STEP 1: Preparing Wise Payment Attestation");
    console.log("=" .repeat(50));

    // Create payment reference with XRP address
    // HACKERS: Customize this format based on your needs
    const paymentReference = xrpAddress; // Simple format for demo

    // Wise API configuration with XRP address in payment reference
    const apiUrl = `https://wise.com/api/v3/payment/details`;

    const postProcessJq = `{
        paymentStatus: .paymentStatus,
        recipientId: (.recipient.id | tonumber),
        recipientAccount: (.recipient.account | split("(")[1] | split(")")[0] | tonumber),
        paymentReference: "${paymentReference}"
    }`;

    const abiSignature = `{
        "components": [
            {"internalType": "string", "name": "paymentStatus", "type": "string"},
            {"internalType": "uint256", "name": "recipientId", "type": "uint256"},
            {"internalType": "uint256", "name": "recipientAccount", "type": "uint256"},
            {"internalType": "bytes", "name": "paymentReference", "type": "bytes"}
        ],
        "name": "task",
        "type": "tuple"
    }`;

    const requestBody = {
        url: apiUrl,
        httpMethod: "GET",
        headers: `{"Authorization": "Bearer ${WISE_API_KEY}"}`,
        queryParams: `{"paymentId":${paymentId}, "simplifiedResult":0}`,
        body: ``,
        postProcessJq: postProcessJq,
        abiSignature: abiSignature,
    };

    console.log("Payment Configuration:");
    console.log(`  Payment ID: ${paymentId}`);
    console.log(`  XRP Address: ${xrpAddress}`);
    console.log(`  Payment Reference: ${paymentReference}`);
    console.log("");

    const url = `${WEB2JSON_VERIFIER_URL_TESTNET}Web2Json/prepareRequest`;
    const response = await prepareAttestationRequestBase(
        url,
        VERIFIER_API_KEY_TESTNET!,
        "Web2Json",
        "PublicWeb2",
        requestBody
    );

    console.log("Attestation request prepared successfully!");
    console.log("");

    return response;
}

/**
 * STEP 2: Submit attestation and get proof
 */
async function getAttestationProof(abiEncodedRequest: string) {
    console.log("STEP 2: Getting Attestation Proof");
    console.log("=" .repeat(50));

    // Submit to Flare network
    const roundId = await submitAttestationRequest(abiEncodedRequest);

    // Wait for proof
    const url = `${COSTON2_DA_LAYER_URL}api/v1/fdc/proof-by-request-round-raw`;
    const proof = await retrieveDataAndProofBaseWithRetry(url, abiEncodedRequest, roundId);

    console.log("Proof retrieved successfully!");
    console.log("");

    return proof;
}

/**
 * STEP 3: Check if payment already processed
 */
async function checkPaymentStatus(proof: any) {
    console.log("STEP 3: Checking Payment Status");
    console.log("=" .repeat(50));

    const { signer } = setupProvider();
    const autoBridgeContract = getAutoBridgeContract(signer);

    // Convert proof to the format expected by the contract
    const contractProof = formatProofForContract(proof);

    const isProcessed = await autoBridgeContract.isPaymentProcessed(contractProof);
    console.log(`Payment already processed: ${isProcessed}`);

    if (isProcessed) {
        console.log("This payment has already been processed and bridged.");
        return false;
    }

    console.log("Payment is ready for processing.");
    console.log("");
    return true;
}

/**
 * STEP 4: Verify payment and execute bridge
 */
async function verifyAndBridge(proof: any) {
    console.log("STEP 4: Verifying Payment and Executing Bridge");
    console.log("=" .repeat(50));

    const { signer } = setupProvider();
    const autoBridgeContract = getAutoBridgeContract(signer);

    // Convert proof to contract format
    const contractProof = formatProofForContract(proof);

    console.log("Executing verifyAndBridge transaction...");

    try {
        const tx = await autoBridgeContract.verifyAndBridge(contractProof);
        const receipt = await tx.wait();

        console.log("Transaction successful!");
        console.log(`Transaction hash: ${receipt.hash}`);

        // Parse events
        const events = parseAutoBridgeEvents(receipt, autoBridgeContract);

        if (events.success) {
            console.log("Payment verified and bridge executed successfully!");
            console.log(`XRP Address: ${events.xrpAddress}`);
            console.log(`Bridged Amount: 10 XRP`);
        }

        return events;

    } catch (error: any) {
        console.error("Transaction failed:", error.message);
        throw error;
    }
}

/**
 * Format proof from attestation service for contract
 */
function formatProofForContract(proof: any) {
    const abiCoder = new ethers.AbiCoder();

    // Decode the response to get the proper structure
    const typeString = "tuple(bytes32 attestationType, bytes32 sourceId, uint64 votingRound, uint64 lowestUsedTimestamp, tuple(string url, string httpMethod, string headers, string queryParams, string body, string postProcessJq, string abiSignature) requestBody, tuple(bytes abiEncodedData) responseBody)";
    const decodedResponse = abiCoder.decode([typeString], proof.response_hex);
    const responseData = decodedResponse.toArray()[0].toArray();

    return {
        merkleProof: proof.proof,
        data: {
            attestationType: proof.attestation_type,
            sourceId: toUtf8HexString("PublicWeb2"),
            votingRound: responseData[2], // votingRound
            lowestUsedTimestamp: responseData[3], // lowestUsedTimestamp
            requestBody: {
                url: responseData[4][0], // requestBody.url
                httpMethod: responseData[4][1], // requestBody.httpMethod
                headers: responseData[4][2], // requestBody.headers
                queryParams: responseData[4][3], // requestBody.queryParams
                body: responseData[4][4], // requestBody.body
                postProcessJq: responseData[4][5], // requestBody.postProcessJq
                abiSignature: responseData[4][6] // requestBody.abiSignature
            },
            responseBody: {
                abiEncodedData: responseData[5][0] // responseBody.abiEncodedData
            }
        }
    };
}

/**
 * Parse events from transaction receipt
 */
function parseAutoBridgeEvents(receipt: any, contract: ethers.Contract) {
    let success = false;
    let xrpAddress = "";
    let errorReason = "";

    for (const log of receipt.logs) {
        try {
            const parsed = contract.interface.parseLog(log);

            if (parsed?.name === "PaymentVerifiedAndBridged") {
                success = true;
                xrpAddress = parsed.args.xrpAddress;
                console.log("PaymentVerifiedAndBridged Event:", {
                    submitter: parsed.args.submitter,
                    recipientId: parsed.args.recipientId.toString(),
                    xrpAddress: parsed.args.xrpAddress,
                    bridgedAmount: parsed.args.bridgedAmount.toString(),
                    timestamp: new Date(Number(parsed.args.timestamp) * 1000).toISOString()
                });
            } else if (parsed?.name === "AutoBridgeFailed") {
                errorReason = parsed.args.reason;
                console.log("AutoBridgeFailed Event:", {
                    submitter: parsed.args.submitter,
                    reason: parsed.args.reason,
                    timestamp: new Date(Number(parsed.args.timestamp) * 1000).toISOString()
                });
            } else if (parsed?.name === "XRPAddressExtracted") {
                console.log("XRPAddressExtracted Event:", {
                    submitter: parsed.args.submitter,
                    xrpAddress: parsed.args.xrpAddress
                });
            }
        } catch {
            // Ignore logs that can't be parsed
        }
    }

    return { success, xrpAddress, errorReason };
}

/**
 * Get contract information
 */
async function getContractInfo() {
    const { signer } = setupProvider();
    const autoBridgeContract = getAutoBridgeContract(signer);

    console.log("AutoBridge Contract Information:");
    console.log("=" .repeat(40));

    try {
        const requiredFXRP = await autoBridgeContract.getRequiredFXRP();
        const contractBalance = await autoBridgeContract.getContractFXRPBalance();
        const settings = await autoBridgeContract.getSettings();

        console.log(`Contract Address: ${AUTO_BRIDGE_CONTRACT_ADDRESS}`);
        console.log(`Required FXRP for 10 lots: ${ethers.formatEther(requiredFXRP)} FXRP`);
        console.log(`Contract FXRP Balance: ${ethers.formatEther(contractBalance)} FXRP`);
        console.log(`Lot Size: ${settings.lotSizeAMG.toString()}`);
        console.log(`Asset Decimals: ${settings.assetDecimals.toString()}`);

        const hasEnoughBalance = contractBalance >= requiredFXRP;
        console.log(`Contract funded: ${hasEnoughBalance ? "✅ Yes" : "❌ No"}`);

        if (!hasEnoughBalance) {
            console.log(`\n⚠️  Contract needs ${ethers.formatEther(requiredFXRP - contractBalance)} more FXRP`);
            console.log("Use fundContract() function to add FXRP");
        }

        console.log("");
        return { requiredFXRP, contractBalance, hasEnoughBalance };

    } catch (error) {
        console.error("Error getting contract info:", error);
        throw error;
    }
}

/**
 * Main workflow function
 */
async function runAutoBridgeWorkflow(paymentId: number, xrpAddress: string) {
    console.log("AUTOBRIDGE WORKFLOW");
    console.log("From Wise Payment to XRP Bridge");
    console.log("=" .repeat(60));
    console.log("");

    try {
        // Check contract status first
        await getContractInfo();

        // Step 1: Prepare attestation
        const attestationData = await prepareWisePaymentAttestation(paymentId, xrpAddress);

        // Step 2: Get proof
        const proof = await getAttestationProof(attestationData.abiEncodedRequest);

        // Step 3: Check if already processed
        const canProcess = await checkPaymentStatus(proof);
        if (!canProcess) {
            return;
        }

        // Step 4: Verify and bridge
        const result = await verifyAndBridge(proof);

        if (result.success) {
            console.log("🎉 WORKFLOW COMPLETED SUCCESSFULLY!");
            console.log(`✅ Payment verified and 10 XRP bridged to ${result.xrpAddress}`);
        } else {
            console.log("❌ WORKFLOW FAILED:");
            console.log(`Error: ${result.errorReason}`);
        }

    } catch (error) {
        console.error("❌ Workflow failed:", error);
        throw error;
    }
}

/**
 * Example usage
 */
async function example() {
    // Configuration
    const DEMO_PAYMENT_ID = 1615160706;
    const XRP_ADDRESS = "rSHYuiEvsYsKR8uUHhBTuGP5zjRcGt4nm";

    if (!PRIVATE_KEY) {
        console.error("Please set PRIVATE_KEY in your .env file");
        return;
    }

    if (!AUTO_BRIDGE_CONTRACT_ADDRESS) {
        console.error("Please set AUTO_BRIDGE_CONTRACT_ADDRESS in your .env file");
        console.log("Deploy the contract first using: forge create AutoBridge");
        return;
    }

    try {
        // Get contract info first
        await getContractInfo();

        console.log("To run the full workflow, uncomment the line below:");
        console.log(`// await runAutoBridgeWorkflow(${DEMO_PAYMENT_ID}, "${XRP_ADDRESS}");`);

        // Uncomment to run the actual workflow
        // await runAutoBridgeWorkflow(DEMO_PAYMENT_ID, XRP_ADDRESS);

    } catch (error) {
        console.error("Error:", error);
    }
}

// Export functions for use in other scripts
export {
    runAutoBridgeWorkflow,
    prepareWisePaymentAttestation,
    getAttestationProof,
    verifyAndBridge,
    getContractInfo,
    checkPaymentStatus
};

// Run example if script is executed directly
if (require.main === module) {
    example();
}