/**
 * Workshop: Web2 Data On-Chain with Flare Attestations
 *
 * This script demonstrates how to bring Wise payment data on-chain using Flare's
 * attestation system. Perfect for on-ramping use cases where you need verifiable
 * proof of off-chain payments.
 *
 * Flow: Wise Payment -> Flare Attestation -> On-Chain Proof
 */

import { AbiCoder } from 'ethers';
import {
  prepareAttestationRequestBase,
  submitAttestationRequest,
  retrieveDataAndProofBaseWithRetry,
  paymentVerifier,
  toUtf8HexString,
} from './workshop-utils';
import 'dotenv/config';

// Environment variables - make sure these are set in your .env file
const {
  WEB2JSON_VERIFIER_URL_TESTNET,
  VERIFIER_API_KEY_TESTNET,
  COSTON2_DA_LAYER_URL,
  WISE_API_KEY,
} = process.env;

// Sample Wise payment ID for demo
const DEMO_PAYMENT_ID = 1615500451;

// JQ filter to extract only the data we need from Wise API response
const postProcessJq = `{
    paymentStatus: .paymentStatus,
    recipientId: .recipient.id | tonumber,
    recipientAccount:
      .recipient.account | split("(")[1] | split(")")[0] | tonumber,
    paymentReference: .paymentReference,
  }`;

// Define the structure of data we expect
const abiSignature = `{
    components: [
      { internalType: 'string', name: 'paymentStatus', type: 'string' },
      { internalType: 'uint256', name: 'recipientId', type: 'uint256' },
      { internalType: 'uint256', name: 'recipientAccount', type: 'uint256' },
      { internalType: 'string', name: 'paymentReference', type: 'string' },
    ],
    name: 'task',
    type: 'tuple',
  }`;

async function step_0_get_data() {
  const url = `https://wise.com/api/v3/payment/details?paymentId=${DEMO_PAYMENT_ID}&simplifiedResult=0`;

  const response = await fetch(url, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${WISE_API_KEY}`,
    },
  });

  if (!response.ok) {
    throw new Error(
      `Wise API error: ${response.status} ${response.statusText}`
    );
  }

  const data = await response.json();
  console.log(data);
}

/**
 * STEP 1: Prepare Attestation Request
 *
 * This step configures how we want to fetch and process the Wise payment data.
 * We specify the API endpoint, authentication, and how to extract relevant data.
 */
async function step1_PrepareAttestationRequest(
  paymentId: number = DEMO_PAYMENT_ID
) {
  console.log('STEP 1: Preparing Attestation Request');
  console.log('='.repeat(50));

  // Wise API configuration
  const apiUrl = `https://wise.com/api/v3/payment/details`;

  const requestBody = {
    url: apiUrl,
    httpMethod: 'GET',
    headers: `{"Authorization": "Bearer ${WISE_API_KEY}"}`,
    queryParams: `{"paymentId":${paymentId}, "simplifiedResult":0}`,
    body: ``,
    postProcessJq: postProcessJq.toString(),
    abiSignature: abiSignature.toString(),
  };

  console.log('Request Configuration:');
  console.log(`  Payment ID: ${paymentId}`);
  console.log(`  API URL: ${apiUrl}`);
  console.log(
    `  Data Filter: Extract payment status, recipient info, and reference`
  );
  console.log('');

  // Send request to Flare's verifier service
  const url = `${WEB2JSON_VERIFIER_URL_TESTNET}/Web2Json/prepareRequest`;

  const response = await prepareAttestationRequestBase(
    url,
    VERIFIER_API_KEY_TESTNET!,
    'Web2Json',
    'PublicWeb2',
    requestBody
  );

  console.log('Attestation request prepared successfully!');
  console.log(
    `  Encoded request length: ${response.abiEncodedRequest.length} characters`
  );
  console.log('');

  return response;
}

/**
 * STEP 2: Submit to Flare Network
 *
 * Submit the attestation request to Flare's decentralized oracle network.
 * This triggers the verification process across multiple nodes.
 */
async function step2_SubmitToFlareNetwork(abiEncodedRequest: string) {
  console.log('STEP 2: Submitting to Flare Network');
  console.log('='.repeat(50));

  console.log("Submitting attestation request to Flare's oracle network...");
  console.log('  Network: Coston2 (Flare testnet)');
  console.log('  Process: Decentralized verification by multiple nodes');
  console.log('');

  const roundId = await submitAttestationRequest(abiEncodedRequest);

  console.log('Request submitted successfully!');
  console.log(`  Voting Round ID: ${roundId}`);
  console.log(
    `  Track progress: https://coston2-systems-explorer.flare.rocks/voting-epoch/${roundId}?tab=fdc`
  );
  console.log('');

  return roundId;
}

/**
 * STEP 3: Wait for Consensus and Retrieve Proof
 *
 * Wait for the Flare network to reach consensus on the attestation.
 * Once finalized, retrieve the cryptographic proof.
 */
async function step3_RetrieveProof(abiEncodedRequest: string, roundId: number) {
  console.log('STEP 3: Retrieving Attestation Proof');
  console.log('='.repeat(50));

  console.log('Waiting for network consensus...');
  console.log('  Process: Flare nodes verify the Wise payment data');
  console.log('  Consensus: 2/3+ nodes must agree on the result');
  console.log('  Timeline: ~3-5 minutes for finalization');
  console.log('');

  const url = `${COSTON2_DA_LAYER_URL}api/v1/fdc/proof-by-request-round-raw`;

  const proof = await retrieveDataAndProofBaseWithRetry(
    url,
    abiEncodedRequest,
    roundId
  );

  console.log('Proof retrieved successfully!');
  console.log('  Merkle proof generated');
  console.log('  Payment data verified by decentralized network');
  console.log('');

  return proof;
}

/**
 * STEP 4: Broadcast Proof On-Chain
 *
 * Submit the verified proof to a smart contract on-chain.
 * This makes the Wise payment data available for other smart contracts to use.
 */
async function step4_BroadcastOnChain(proof: any, roundId: number) {
  console.log('STEP 4: Broadcasting Proof On-Chain');
  console.log('='.repeat(50));

  console.log('Preparing on-chain transaction...');

  const abiCoder = new AbiCoder();

  // Decode the attestation response
  const typeString =
    'tuple(bytes32 attestationType, bytes32 sourceId, uint64 votingRound, uint64 lowestUsedTimestamp, tuple(string url, string httpMethod, string headers, string queryParams, string body, string postProcessJq, string abiSignature) requestBody, tuple(bytes abiEncodedData) responseBody)';
  const decodedResponse = abiCoder.decode([typeString], proof.response_hex);

  console.log('Decoded Payment Data:');
  const rep = decodedResponse.toArray()[0].toArray();
  const paymentData = abiCoder.decode(
    ['(string,uint256,uint256,bytes)'],
    rep[5].toArray()[0]
  );
  const [paymentStatus, recipientId, recipientAccount, paymentReference] =
    paymentData.flatMap((item: string | bigint) => item);

  console.log(`  Payment Status: ${paymentStatus}`);
  console.log(`  Recipient ID: ${recipientId}`);
  console.log(`  Recipient Account: ${recipientAccount}`);
  console.log(`  Payment Reference: ${paymentReference}`);
  console.log('');

  // Prepare the proof for on-chain submission
  const evmProof = {
    merkleProof: proof.proof,
    data: {
      attestationType: proof.attestation_type,
      sourceId: toUtf8HexString('PublicWeb2'),
      votingRound: roundId,
      lowestUsedTimestamp: rep[3],
      requestBody: {
        url: 'https://wise.com/api/v3/payment/details',
        httpMethod: 'GET',
        headers: `{"Authorization": "Bearer ${process.env.WISE_API_KEY}"}`,
        queryParams: `{"paymentId":${DEMO_PAYMENT_ID}, "simplifiedResult":0}`,
        body: ``,
        postProcessJq,
        abiSignature,
      },
      responseBody: {
        abiEncodedData: abiCoder.encode(
          ['(string,uint256,uint256,bytes)'],
          [paymentData.flatMap((item: string | bigint) => item)]
        ),
      },
    },
  };

  console.log('Submitting to smart contract...');
  const tx = await paymentVerifier.verifyPayment(evmProof);
  const result = await tx.wait();

  console.log('Proof successfully broadcast on-chain!');
  console.log(`  Transaction Hash: ${result.hash}`);
  console.log(`  Block Number: ${result.blockNumber}`);
  console.log(`  Gas Used: ${result.gasUsed.toString()}`);
  console.log('');

  console.log('WORKSHOP COMPLETE!');
  console.log(
    'Your Wise payment is now verifiably on-chain and can be used by other smart contracts!'
  );

  return result;
}

/**
 * Run the complete workshop demo
 */
async function runWorkshop() {
  console.log('FLARE ATTESTATION WORKSHOP');
  console.log('From Wise Payment to On-Chain Proof');
  console.log('='.repeat(60));
  console.log('');

  try {
    //step 0 get the data from the server to see how to work with it
    /*await step_0_get_data();
    // Step 1: Prepare the attestation request
    const attestationData = await step1_PrepareAttestationRequest();

    // Step 2: Submit to Flare network
    const roundId = await step2_SubmitToFlareNetwork(
      attestationData.abiEncodedRequest
    );

    // Step 3: Retrieve the proof
    const proof = await step3_RetrieveProof(
      attestationData.abiEncodedRequest,
      roundId
    );*/
    const proof = {
      response_hex:
        '0x0000000000000000000000000000000000000000000000000000000000000020576562324a736f6e0000000000000000000000000000000000000000000000005075626c69635765623200000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000010f280000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000c000000000000000000000000000000000000000000000000000000000000005c000000000000000000000000000000000000000000000000000000000000000e00000000000000000000000000000000000000000000000000000000000000140000000000000000000000000000000000000000000000000000000000000018000000000000000000000000000000000000000000000000000000000000001e0000000000000000000000000000000000000000000000000000000000000024000000000000000000000000000000000000000000000000000000000000002600000000000000000000000000000000000000000000000000000000000000360000000000000000000000000000000000000000000000000000000000000002768747470733a2f2f776973652e636f6d2f6170692f76332f7061796d656e742f64657461696c73000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000003474554000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000407b22417574686f72697a6174696f6e223a20224265617265722037386164646237612d373938382d346261622d626365322d323633333464363833386435227d000000000000000000000000000000000000000000000000000000000000002e7b227061796d656e744964223a313631353530303435312c202273696d706c6966696564526573756c74223a307d000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000ce7b0a2020227061796d656e74537461747573223a202e7061796d656e745374617475732c0a202022726563697069656e744964223a202e726563697069656e742e6964207c20746f6e756d6265722c0a202022726563697069656e744163636f756e74223a202e726563697069656e742e6163636f756e74207c2073706c697428222822295b315d207c2073706c697428222922295b305d207c20746f6e756d6265722c0a2020227061796d656e745265666572656e6365223a202e7061796d656e745265666572656e63650a7d00000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000001797b0a202022636f6d706f6e656e7473223a205b0a202020207b2022696e7465726e616c54797065223a2022737472696e67222c20226e616d65223a20227061796d656e74537461747573222c202274797065223a2022737472696e6722207d2c0a202020207b2022696e7465726e616c54797065223a202275696e74323536222c20226e616d65223a2022726563697069656e744964222c202274797065223a202275696e7432353622207d2c0a202020207b2022696e7465726e616c54797065223a202275696e74323536222c20226e616d65223a2022726563697069656e744163636f756e74222c202274797065223a202275696e7432353622207d2c0a202020207b2022696e7465726e616c54797065223a2022737472696e67222c20226e616d65223a20227061796d656e745265666572656e6365222c202274797065223a2022737472696e6722207d0a20205d2c0a2020226e616d65223a20227461736b222c0a20202274797065223a20227475706c65220a7d000000000000000000000000000000000000000000000000000000000000000000000000000020000000000000000000000000000000000000000000000000000000000000016000000000000000000000000000000000000000000000000000000000000000200000000000000000000000000000000000000000000000000000000000000080000000000000000000000000000000000000000000000000000000003fcc77ed000000000000000000000000000000000000000000000000000000000451f3fe00000000000000000000000000000000000000000000000000000000000000c0000000000000000000000000000000000000000000000000000000000000000b7472616e73666572726564000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000005c636265326464663866626264316332333565396262303566333766366235303463346331333038643030303037363537353535333434353433303030303030303030303030303030303030303030303030303030303030303030363400000000',
      attestation_type:
        '0x576562324a736f6e000000000000000000000000000000000000000000000000',
      proof: [
        '0x507a56723b734c11a2ed1f479aaa2b997736281dce534a77b9e7fd8444571f8b',
        '0x2c88398193bee6ec3d5d62a7b621153d1ea140e37c3b60b35d92ee535f67a6d7',
        '0xa29ff63986225ed98fd4f6ce65abb5a1a42963c3a665133a149b1281d9a41279',
        '0xc074f518bb78690837e237a74cf5c6b1be9ed34ed0545e795cf0f73292db5300',
      ],
    };
    const roundId = 1110656;

    // Step 4: Broadcast on-chain
    await step4_BroadcastOnChain(proof, roundId);
  } catch (error) {
    console.error('Workshop failed:', error);
    throw error;
  }
}

// Run the workshop if this file is executed directly
if (require.main === module) {
  runWorkshop()
    .then(() => {
      console.log('Workshop completed successfully!');
      process.exit(0);
    })
    .catch((error) => {
      console.error('Workshop failed:', error);
      process.exit(1);
    });
}

// Export individual functions for modular use
export {
  step_0_get_data,
  step1_PrepareAttestationRequest,
  step2_SubmitToFlareNetwork,
  step3_RetrieveProof,
  step4_BroadcastOnChain,
  runWorkshop,
};
