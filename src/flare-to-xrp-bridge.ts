/**
 * Flare to XRP Bridge Interaction Script
 *
 * This script provides functions to interact with the FlareToXrpBridge contract
 * Perfect for hackathon participants to integrate bridging functionality
 */

import { ethers } from "ethers";
import "dotenv/config";

// Contract ABI (simplified for interaction)
const FLARE_TO_XRP_BRIDGE_ABI = [
    "function bridgeToXrp(uint256 _lots, string memory _xrpAddress) external returns (uint256 requestId)",
    "function bridgeWithPaymentVerification(uint256 _lots, string memory _xrpAddress, bytes32 _paymentProofHash) external returns (uint256 requestId)",
    "function autoBridge(uint256 _lots, string memory _xrpAddress, uint256 _minBalance) external returns (uint256 requestId)",
    "function getFXRPAddress() public view returns (address)",
    "function getSettings() public view returns (uint256 lotSizeAMG, uint256 assetDecimals)",
    "function calculateRequiredFXRP(uint256 _lots) external view returns (uint256)",
    "function getUserFXRPBalance(address _user) external view returns (uint256)",
    "function getBridgeRequest(uint256 _requestId) external view returns (tuple(address user, uint256 lots, string xrpAddress, uint256 fxrpAmount, uint256 timestamp, bool completed))",
    "function isBridgeCompleted(uint256 _requestId) external view returns (bool)",
    "event BridgeInitiated(address indexed user, uint256 indexed requestId, uint256 lots, string xrpAddress, uint256 fxrpAmount, uint256 timestamp)",
    "event BridgeCompleted(address indexed user, uint256 indexed requestId, uint256 redeemedAmount, uint256 timestamp)",
    "event BridgeFailed(address indexed user, uint256 indexed requestId, string reason, uint256 timestamp)"
];

// ERC20 ABI for FXRP token interactions
const ERC20_ABI = [
    "function balanceOf(address owner) view returns (uint256)",
    "function approve(address spender, uint256 amount) returns (bool)",
    "function allowance(address owner, address spender) view returns (uint256)",
    "function transfer(address to, uint256 amount) returns (bool)"
];

// Configuration
const RPC_URL = "https://coston2-api.flare.network/ext/C/rpc";
const BRIDGE_CONTRACT_ADDRESS = process.env.BRIDGE_CONTRACT_ADDRESS || ""; // Set this after deployment
const PRIVATE_KEY = process.env.PRIVATE_KEY || "";

// Setup provider and signer
function setupProvider() {
    const provider = new ethers.JsonRpcProvider(RPC_URL);
    const signer = new ethers.Wallet(PRIVATE_KEY, provider);
    return { provider, signer };
}

// Get contract instances
function getContracts(signer: ethers.Wallet) {
    const bridgeContract = new ethers.Contract(BRIDGE_CONTRACT_ADDRESS, FLARE_TO_XRP_BRIDGE_ABI, signer);
    return { bridgeContract };
}

/**
 * Get FXRP token contract instance
 */
async function getFXRPContract(bridgeContract: ethers.Contract, signer: ethers.Wallet) {
    const fxrpAddress = await bridgeContract.getFXRPAddress();
    return new ethers.Contract(fxrpAddress, ERC20_ABI, signer);
}

/**
 * Get asset manager settings
 */
async function getSettings(bridgeContract: ethers.Contract) {
    const [lotSizeAMG, assetDecimals] = await bridgeContract.getSettings();
    console.log("Bridge Settings:");
    console.log(`  Lot Size: ${lotSizeAMG.toString()}`);
    console.log(`  Asset Decimals: ${assetDecimals.toString()}`);
    return { lotSizeAMG, assetDecimals };
}

/**
 * Calculate required FXRP amount for given lots
 */
async function calculateRequiredFXRP(bridgeContract: ethers.Contract, lots: number) {
    const required = await bridgeContract.calculateRequiredFXRP(lots);
    console.log(`Required FXRP for ${lots} lot(s): ${ethers.formatEther(required)}`);
    return required;
}

/**
 * Get user's FXRP balance
 */
async function getUserFXRPBalance(bridgeContract: ethers.Contract, userAddress: string) {
    const balance = await bridgeContract.getUserFXRPBalance(userAddress);
    console.log(`FXRP Balance: ${ethers.formatEther(balance)}`);
    return balance;
}

/**
 * Check and approve FXRP tokens for bridging
 */
async function approveFXRP(bridgeContract: ethers.Contract, signer: ethers.Wallet, amount: bigint) {
    const fxrpContract = await getFXRPContract(bridgeContract, signer);

    console.log(`Approving ${ethers.formatEther(amount)} FXRP for bridge contract...`);

    const currentAllowance = await fxrpContract.allowance(
        await signer.getAddress(),
        BRIDGE_CONTRACT_ADDRESS
    );

    if (currentAllowance < amount) {
        const tx = await fxrpContract.approve(BRIDGE_CONTRACT_ADDRESS, amount);
        await tx.wait();
        console.log("FXRP approval completed");
    } else {
        console.log("Sufficient FXRP allowance already exists");
    }
}

/**
 * Bridge FXRP to XRP (basic bridging)
 */
async function bridgeToXrp(lots: number, xrpAddress: string) {
    console.log(`\nInitiating bridge: ${lots} lots to ${xrpAddress}`);

    const { signer } = setupProvider();
    const { bridgeContract } = getContracts(signer);

    // Calculate required FXRP
    const requiredFXRP = await calculateRequiredFXRP(bridgeContract, lots);

    // Check balance
    const userAddress = await signer.getAddress();
    const balance = await getUserFXRPBalance(bridgeContract, userAddress);

    if (balance < requiredFXRP) {
        throw new Error(`Insufficient FXRP balance. Need: ${ethers.formatEther(requiredFXRP)}, Have: ${ethers.formatEther(balance)}`);
    }

    // Approve FXRP
    await approveFXRP(bridgeContract, signer, requiredFXRP);

    // Execute bridge
    console.log("Executing bridge transaction...");
    const tx = await bridgeContract.bridgeToXrp(lots, xrpAddress);
    const receipt = await tx.wait();

    console.log(`Bridge initiated successfully!`);
    console.log(`Transaction hash: ${receipt.hash}`);

    return { txHash: receipt.hash, receipt };
}

/**
 * Bridge with payment verification (for integrated payment systems)
 */
async function bridgeWithPaymentVerification(lots: number, xrpAddress: string, paymentProofHash: string) {
    console.log(`\nInitiating verified bridge: ${lots} lots to ${xrpAddress}`);
    console.log(`Payment proof hash: ${paymentProofHash}`);

    const { signer } = setupProvider();
    const { bridgeContract } = getContracts(signer);

    const requiredFXRP = await calculateRequiredFXRP(bridgeContract, lots);
    await approveFXRP(bridgeContract, signer, requiredFXRP);

    console.log("Executing verified bridge transaction...");
    const tx = await bridgeContract.bridgeWithPaymentVerification(lots, xrpAddress, paymentProofHash);
    const receipt = await tx.wait();

    console.log(`Verified bridge initiated successfully!`);
    console.log(`Transaction hash: ${receipt.hash}`);

    return { txHash: receipt.hash, receipt };
}

/**
 * Auto bridge with conditions (for automated systems)
 */
async function autoBridge(lots: number, xrpAddress: string, minBalance: bigint) {
    console.log(`\nInitiating auto bridge: ${lots} lots to ${xrpAddress}`);
    console.log(`Minimum balance requirement: ${ethers.formatEther(minBalance)}`);

    const { signer } = setupProvider();
    const { bridgeContract } = getContracts(signer);

    const requiredFXRP = await calculateRequiredFXRP(bridgeContract, lots);
    await approveFXRP(bridgeContract, signer, requiredFXRP);

    console.log("Executing auto bridge transaction...");
    const tx = await bridgeContract.autoBridge(lots, xrpAddress, minBalance);
    const receipt = await tx.wait();

    console.log(`Auto bridge initiated successfully!`);
    console.log(`Transaction hash: ${receipt.hash}`);

    return { txHash: receipt.hash, receipt };
}

/**
 * Get bridge request details
 */
async function getBridgeRequest(requestId: bigint) {
    const { signer } = setupProvider();
    const { bridgeContract } = getContracts(signer);

    const request = await bridgeContract.getBridgeRequest(requestId);

    console.log("Bridge Request Details:");
    console.log(`  User: ${request.user}`);
    console.log(`  Lots: ${request.lots.toString()}`);
    console.log(`  XRP Address: ${request.xrpAddress}`);
    console.log(`  FXRP Amount: ${ethers.formatEther(request.fxrpAmount)}`);
    console.log(`  Timestamp: ${new Date(Number(request.timestamp) * 1000).toISOString()}`);
    console.log(`  Completed: ${request.completed}`);

    return request;
}

/**
 * Check if bridge is completed
 */
async function isBridgeCompleted(requestId: bigint) {
    const { signer } = setupProvider();
    const { bridgeContract } = getContracts(signer);

    const completed = await bridgeContract.isBridgeCompleted(requestId);
    console.log(`Bridge ${requestId} completed: ${completed}`);
    return completed;
}

/**
 * Listen for bridge events
 */
function setupEventListeners() {
    const { signer } = setupProvider();
    const { bridgeContract } = getContracts(signer);

    console.log("Setting up event listeners...");

    bridgeContract.on("BridgeInitiated", (user, requestId, lots, xrpAddress, fxrpAmount, timestamp) => {
        console.log("Bridge Initiated Event:", {
            user,
            requestId: requestId.toString(),
            lots: lots.toString(),
            xrpAddress,
            fxrpAmount: ethers.formatEther(fxrpAmount),
            timestamp: new Date(Number(timestamp) * 1000).toISOString()
        });
    });

    bridgeContract.on("BridgeCompleted", (user, requestId, redeemedAmount, timestamp) => {
        console.log("Bridge Completed Event:", {
            user,
            requestId: requestId.toString(),
            redeemedAmount: redeemedAmount.toString(),
            timestamp: new Date(Number(timestamp) * 1000).toISOString()
        });
    });

    bridgeContract.on("BridgeFailed", (user, requestId, reason, timestamp) => {
        console.log("Bridge Failed Event:", {
            user,
            requestId: requestId.toString(),
            reason,
            timestamp: new Date(Number(timestamp) * 1000).toISOString()
        });
    });
}

/**
 * Get account info (balance, address, etc.)
 */
async function getAccountInfo() {
    const { provider, signer } = setupProvider();
    const { bridgeContract } = getContracts(signer);

    const address = await signer.getAddress();
    const flrBalance = await provider.getBalance(address);
    const fxrpBalance = await getUserFXRPBalance(bridgeContract, address);

    console.log("Account Information:");
    console.log(`  Address: ${address}`);
    console.log(`  FLR Balance: ${ethers.formatEther(flrBalance)}`);
    console.log(`  FXRP Balance: ${ethers.formatEther(fxrpBalance)}`);

    return {
        address,
        flrBalance: ethers.formatEther(flrBalance),
        fxrpBalance: ethers.formatEther(fxrpBalance)
    };
}

/**
 * Example usage function
 */
async function example() {
    console.log("Flare to XRP Bridge Example");
    console.log("===========================");

    // Configuration
    const XRP_ADDRESS = "rSHYuiEvsYsKR8uUHhBTuGP5zjRcGt4nm"; // Example XRP address
    const LOTS = 1;

    if (!PRIVATE_KEY) {
        console.error("Please set PRIVATE_KEY in your .env file");
        return;
    }

    if (!BRIDGE_CONTRACT_ADDRESS) {
        console.error("Please set BRIDGE_CONTRACT_ADDRESS in your .env file");
        console.log("Deploy the contract first using: forge create FlareToXrpBridge");
        return;
    }

    try {
        const { signer } = setupProvider();
        const { bridgeContract } = getContracts(signer);

        // Setup event listeners
        setupEventListeners();

        // Get account info
        await getAccountInfo();

        // Get bridge settings
        await getSettings(bridgeContract);

        // Calculate required FXRP
        await calculateRequiredFXRP(bridgeContract, LOTS);

        // Uncomment to execute bridge
        // console.log("\nExecuting bridge...");
        // const result = await bridgeToXrp(LOTS, XRP_ADDRESS);
        // console.log("Bridge Result:", result);

        // Example: Bridge with payment verification
        // const paymentProofHash = ethers.keccak256(ethers.toUtf8Bytes("payment_proof_data"));
        // const verifiedResult = await bridgeWithPaymentVerification(LOTS, XRP_ADDRESS, paymentProofHash);
        // console.log("Verified Bridge Result:", verifiedResult);

        console.log("\nTo execute a bridge, uncomment the bridge function calls above");

    } catch (error) {
        console.error("Error:", error);
    }
}

// Export functions for use in other scripts
export {
    bridgeToXrp,
    bridgeWithPaymentVerification,
    autoBridge,
    getBridgeRequest,
    isBridgeCompleted,
    getAccountInfo,
    getSettings,
    calculateRequiredFXRP,
    getUserFXRPBalance,
    setupEventListeners
};

// Run example if script is executed directly
if (require.main === module) {
    example();
}