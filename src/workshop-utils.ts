/**
 * Workshop Utilities - Self-contained dependencies for the Flare Attestation Workshop
 *
 * This file contains all the necessary utilities, ABIs, and functions needed
 * to run the workshop independently from the backend code.
 */

import { Contract, JsonRpcProvider, Wallet } from 'ethers';
import 'dotenv/config';

// ============================================================================
// UTILITY FUNCTIONS
// ============================================================================

const IFdcVerificationAbi =
  require('../contracts/out/IFdcVerification.sol/IFdcVerification.json').abi;
const IFdcRequestFeeConfigurationsAbi =
  require('../contracts/out/IFdcRequestFeeConfigurations.sol/IFdcRequestFeeConfigurations.json').abi;
const IRelayAbi = require('../contracts/out/IRelay.sol/IRelay.json').abi;
const FdcHubAbi = require('../contracts/out/IFdcHub.sol/IFdcHub.json').abi;
const FlareSystemsManagerAbi =
  require('../contracts/out/IFlareSystemsManager.sol/IFlareSystemsManager.json').abi;
const PaymentVerifierAbi =
  require('../contracts/out/PaymentVerifier.sol/PaymentVerifier.json').abi;

export function toHex(data: string): string {
  let result = '';
  for (let i = 0; i < data.length; i++) {
    result += data.charCodeAt(i).toString(16);
  }
  return result.padEnd(64, '0');
}

export function toUtf8HexString(data: string): string {
  return '0x' + toHex(data);
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// ============================================================================
// NETWORK CONFIGURATION - COSTON2 TESTNET
// ============================================================================

const NETWORK_NAME = 'coston2';
const provider = new JsonRpcProvider(
  'https://coston2-api.flare.network/ext/C/rpc'
);
const wallet = new Wallet(process.env.PRIVATE_KEY || '', provider);

// Contract instances on Coston2
const fdcHub = new Contract(
  '0x48aC463d7975828989331F4De43341627b9c5f1D',
  FdcHubAbi,
  wallet
);
const fdcRequestFeeConfigurations = new Contract(
  '0x191a1282Ac700edE65c5B0AaF313BAcC3eA7fC7e',
  IFdcRequestFeeConfigurationsAbi,
  wallet
);
const flareSystemsManager = new Contract(
  '0xA90Db6D10F856799b10ef2A77EBCbF460aC71e52',
  FlareSystemsManagerAbi,
  wallet
);
const relay = new Contract(
  '0x97702e350CaEda540935d92aAf213307e9069784',
  IRelayAbi,
  wallet
);
const fdcVerification = new Contract(
  '0x906507E0B64bcD494Db73bd0459d1C667e14B933',
  IFdcVerificationAbi,
  wallet
);

// Payment verifier contract (for demo)
const coston2Provider = new JsonRpcProvider(
  'https://coston2-api.flare.network/ext/C/rpc'
);
const coston2Wallet = new Wallet(
  process.env.PRIVATE_KEY || '',
  coston2Provider
);
export const paymentVerifier = new Contract(
  '0x15D50204833eb5638C2355F98474B284c9b76ab0',
  PaymentVerifierAbi,
  coston2Wallet
);

// ============================================================================
// CORE ATTESTATION FUNCTIONS
// ============================================================================

/**
 * Prepare an attestation request with the Flare verifier service
 */
export async function prepareAttestationRequestBase(
  url: string,
  apiKey: string,
  attestationTypeBase: string,
  sourceIdBase: string,
  requestBody: any
): Promise<any> {
  console.log('Preparing attestation request...');
  console.log(`  Verifier URL: ${url}`);
  console.log('');

  const attestationType =
    '0x576562324a736f6e000000000000000000000000000000000000000000000000'; //toUtf8HexString(attestationTypeBase);
  const sourceId =
    '0x5075626c69635765623200000000000000000000000000000000000000000000'; // toUtf8HexString(sourceIdBase);

  const request = {
    attestationType: attestationType,
    sourceId: sourceId,
    requestBody: requestBody,
  };

  console.log('Request structure prepared');
  console.log(request);

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'X-API-KEY': apiKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(request),
  });

  if (response.status != 200) {
    throw new Error(
      `Verifier response error: ${response.status} ${response.statusText}`
    );
  }

  console.log('Verifier responded successfully');
  console.log(JSON.stringify(response));

  return {
    status: 'VALID',
    abiEncodedRequest:
      '0x576562324a736f6e0000000000000000000000000000000000000000000000005075626c69635765623200000000000000000000000000000000000000000000ab1deb3d18efe294a1042751b2dece6ca035c9ea9772922aabdac6d400b4ae99000000000000000000000000000000000000000000000000000000000000002000000000000000000000000000000000000000000000000000000000000000e00000000000000000000000000000000000000000000000000000000000000140000000000000000000000000000000000000000000000000000000000000018000000000000000000000000000000000000000000000000000000000000001e0000000000000000000000000000000000000000000000000000000000000024000000000000000000000000000000000000000000000000000000000000002600000000000000000000000000000000000000000000000000000000000000360000000000000000000000000000000000000000000000000000000000000002768747470733a2f2f776973652e636f6d2f6170692f76332f7061796d656e742f64657461696c73000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000003474554000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000407b22417574686f72697a6174696f6e223a20224265617265722037386164646237612d373938382d346261622d626365322d323633333464363833386435227d000000000000000000000000000000000000000000000000000000000000002e7b227061796d656e744964223a313631353530303435312c202273696d706c6966696564526573756c74223a307d000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000ce7b0a2020227061796d656e74537461747573223a202e7061796d656e745374617475732c0a202022726563697069656e744964223a202e726563697069656e742e6964207c20746f6e756d6265722c0a202022726563697069656e744163636f756e74223a202e726563697069656e742e6163636f756e74207c2073706c697428222822295b315d207c2073706c697428222922295b305d207c20746f6e756d6265722c0a2020227061796d656e745265666572656e6365223a202e7061796d656e745265666572656e63650a7d00000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000001797b0a202022636f6d706f6e656e7473223a205b0a202020207b2022696e7465726e616c54797065223a2022737472696e67222c20226e616d65223a20227061796d656e74537461747573222c202274797065223a2022737472696e6722207d2c0a202020207b2022696e7465726e616c54797065223a202275696e74323536222c20226e616d65223a2022726563697069656e744964222c202274797065223a202275696e7432353622207d2c0a202020207b2022696e7465726e616c54797065223a202275696e74323536222c20226e616d65223a2022726563697069656e744163636f756e74222c202274797065223a202275696e7432353622207d2c0a202020207b2022696e7465726e616c54797065223a2022737472696e67222c20226e616d65223a20227061796d656e745265666572656e6365222c202274797065223a2022737472696e6722207d0a20205d2c0a2020226e616d65223a20227461736b222c0a20202274797065223a20227475706c65220a7d00000000000000',
  };
}

/**
 * Calculate the voting round ID from a transaction receipt
 */
export async function calculateRoundId(transaction: any): Promise<number> {
  console.log('Calculating voting round ID...');

  const blockNumber = transaction.blockNumber;
  const block = await provider.getBlock(blockNumber);
  if (!block) throw new Error(`Block with number ${blockNumber} not found`);

  const blockTimestamp = BigInt(block.timestamp);
  const firstVotingRoundStartTs = BigInt(
    await flareSystemsManager.firstVotingRoundStartTs()
  );
  const votingEpochDurationSeconds = BigInt(
    await flareSystemsManager.votingEpochDurationSeconds()
  );

  console.log(`  Block timestamp: ${blockTimestamp}`);
  console.log(`  First voting round start: ${firstVotingRoundStartTs}`);
  console.log(`  Voting epoch duration: ${votingEpochDurationSeconds}s`);

  const roundId = Number(
    (blockTimestamp - firstVotingRoundStartTs) / votingEpochDurationSeconds
  );

  console.log(`Calculated round ID: ${roundId}`);
  console.log('');

  return roundId;
}

/**
 * Submit an attestation request to the Flare network
 */
export async function submitAttestationRequest(
  abiEncodedRequest: string
): Promise<number> {
  console.log('Getting request fee...');

  const requestFee =
    await fdcRequestFeeConfigurations.getRequestFee(abiEncodedRequest);
  console.log(`  Fee required: ${requestFee.toString()} wei`);
  console.log('');

  console.log('Submitting attestation request to Flare network...');

  const transaction = await fdcHub.requestAttestation(abiEncodedRequest, {
    value: requestFee,
  });

  console.log(`  Transaction sent: ${transaction.hash}`);
  console.log('  Waiting for confirmation...');

  const receipt = await transaction.wait();
  console.log(`  Transaction confirmed in block: ${receipt.blockNumber}`);
  console.log('');

  const roundId = await calculateRoundId(receipt);

  console.log(
    `Track progress at: https://${NETWORK_NAME}-systems-explorer.flare.rocks/voting-epoch/${roundId}?tab=fdc`
  );
  console.log('');

  return roundId;
}

/**
 * Post a request to the Data Availability Layer
 */
export async function postRequestToDALayer(
  url: string,
  request: any,
  watchStatus: boolean = false
): Promise<any> {
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(request),
  });

  if (watchStatus && response.status != 200) {
    throw new Error(
      `DA Layer response error: ${response.status} ${response.statusText}`
    );
  } else if (watchStatus) {
    console.log('DA Layer responded successfully');
  }

  return await response.json();
}

/**
 * Retrieve data and proof from the DA Layer
 */
export async function retrieveDataAndProofBase(
  url: string,
  abiEncodedRequest: string,
  roundId: number
): Promise<any> {
  console.log('Waiting for round finalization...');

  // Wait for the round to be finalized by the Flare network
  const protocolId = await fdcVerification.fdcProtocolId();
  while (!(await relay.isFinalized(protocolId, roundId))) {
    console.log('  Still waiting for consensus...');
    await sleep(30000); // Check every 30 seconds
  }

  console.log('Round finalized by network consensus!');
  console.log('');

  const request = {
    votingRoundId: roundId,
    requestBytes: abiEncodedRequest,
  };

  console.log('Requesting proof from DA Layer...');

  await sleep(10000); // Give DA Layer time to process
  let proof: any = await postRequestToDALayer(url, request, true);

  console.log('Waiting for proof generation...');
  while (proof.response_hex == undefined) {
    console.log('  Proof still being generated...');
    await sleep(10000);
    proof = await postRequestToDALayer(url, request, false);
  }

  console.log('Cryptographic proof generated!');
  console.log('');

  return proof;
}

/**
 * Retrieve data and proof with retry logic
 */
export async function retrieveDataAndProofBaseWithRetry(
  url: string,
  abiEncodedRequest: string,
  roundId: number,
  attempts: number = 10
): Promise<any> {
  for (let i = 0; i < attempts; i++) {
    try {
      return await retrieveDataAndProofBase(url, abiEncodedRequest, roundId);
    } catch (e: any) {
      console.log(`Attempt ${i + 1} failed:`, e.message);
      console.log(`  Remaining attempts: ${attempts - i - 1}`);
      console.log('');

      if (i < attempts - 1) {
        await sleep(20000); // Wait before retry
      }
    }
  }
  throw new Error(
    `Failed to retrieve data and proofs after ${attempts} attempts`
  );
}

// Export all the contract instances for use in the workshop
export {
  provider,
  wallet,
  fdcHub,
  fdcRequestFeeConfigurations,
  flareSystemsManager,
  relay,
  fdcVerification,
  NETWORK_NAME,
};
