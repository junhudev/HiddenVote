# HiddenVote

HiddenVote is a confidential voting system built on Zama FHEVM. Voters submit encrypted choices on-chain, totals remain
private while the poll is active, and anyone can finalize, publicly decrypt, and publish verified results after the
deadline.

## Overview

HiddenVote provides end-to-end encrypted voting with transparent, verifiable outcomes. It pairs an FHE-enabled smart
contract with a React-based interface that lets anyone create a poll, vote privately, and publish results with proof
verification once the poll ends.

## Problems Solved

- Prevents early-result influence by keeping vote totals encrypted until the poll ends.
- Eliminates the need to trust a centralized counter while preserving voter privacy.
- Provides a public, verifiable trail for how results were decrypted and published.
- Enables permissionless participation: anyone can vote, finalize, and publish results after the deadline.

## Advantages

- Privacy preserved during voting through fully homomorphic encryption.
- Fairness by blocking premature disclosure of results.
- Verifiable outcomes using proof-checked public decryption.
- Simple, self-serve polling with 2-8 options per poll.
- Transparent on-chain auditability for poll creation and published totals.

## How It Works

1. **Create poll**: A creator sets a name, 2-8 options, and an end timestamp.
2. **Vote privately**: Each voter encrypts a choice and submits it; only encrypted counts are stored.
3. **Finalize**: After the deadline, anyone can mark the poll as finalized, making counts publicly decryptable.
4. **Decrypt**: Anyone can request public decryption from the relayer and receive cleartexts plus proof.
5. **Publish**: The cleartexts and proof are submitted on-chain and verified before totals are stored as public results.

## Smart Contract Design

The contract is in `contracts/HiddenVote.sol` and includes:

- `createPoll(name, options, endTime)` to create a poll (2-8 non-empty options, future end time).
- `vote(pollId, encryptedChoice, inputProof)` to submit an encrypted choice and update encrypted counts.
- `finalizePoll(pollId)` to allow public decryption after the poll ends.
- `publishResults(pollId, cleartexts, decryptionProof)` to verify the proof and store public totals.
- Read helpers: `getPoll`, `getPollOptions`, `getEncryptedCounts`, `getPublishedResults`, `hasVoted`, `isPollEnded`.

Key on-chain guarantees:

- One vote per address per poll.
- Encrypted counts are stored as `euint32` and never decrypted on-chain until finalized.
- Public results are only accepted when `FHE.checkSignatures` validates the decryption proof.

## Frontend Design

The UI lives in `ui/` and focuses on a complete, real-data workflow:

- Create polls with a name, candidate list, and end time.
- Display live polls and poll metadata.
- Encrypt and submit votes with the relayer SDK.
- Finalize polls after the deadline.
- Request public decryption and publish results on-chain.

Reads are done through `wagmi` (viem-based) hooks, while writes use `ethers` with wallet signers.

## Tech Stack

Smart contracts and tooling:
- Solidity 0.8.x with Zama FHEVM (`@fhevm/solidity`)
- Hardhat, hardhat-deploy, hardhat-verify, TypeChain
- Mocha/Chai tests

Frontend:
- React 19 + Vite + TypeScript
- RainbowKit + wagmi + viem
- ethers v6 for contract writes
- Zama relayer SDK for encryption and decryption workflows

## Repository Structure

```
contracts/        FHE-enabled voting contract
deploy/           Hardhat deploy script
tasks/            Hardhat tasks for interacting with the contract
test/             Contract tests (local and Sepolia)
ui/               React frontend
docs/             Zama reference docs
```

## Requirements

- Node.js 20+
- npm 7+
- A wallet private key for deployment (no mnemonic support)
- Infura API key for Sepolia
- WalletConnect project ID for the frontend

## Installation

Install root dependencies:

```bash
npm install
```

Install frontend dependencies:

```bash
cd ui
npm install
```

## Environment Configuration (Contracts)

Create `.env` in the repo root with:

```
PRIVATE_KEY=your_private_key_without_0x
INFURA_API_KEY=your_infura_api_key
ETHERSCAN_API_KEY=your_etherscan_api_key
```

## Compile and Test

```bash
npm run compile
npm run test
```

Optional Sepolia test run:

```bash
npm run test:sepolia
```

## Local Development (Contracts Only)

Start a local FHEVM node:

```bash
npm run chain
```

Deploy locally:

```bash
npm run deploy:localhost
```

## Deploy to Sepolia

```bash
npm run deploy:sepolia
```

Verify the deployment:

```bash
npx hardhat verify --network sepolia <CONTRACT_ADDRESS>
```

## Frontend Configuration

The frontend does not use environment variables. Update the config files directly:

1. `ui/src/config/wagmi.ts`  
   - Set your WalletConnect `projectId`.
2. `ui/src/config/contracts.ts`  
   - Set the `CONTRACT_ADDRESS`.
   - Copy the ABI from `deployments/sepolia/HiddenVote.json` into `CONTRACT_ABI`.

Run the UI:

```bash
cd ui
npm run dev
```

## Hardhat Tasks

These tasks help you script interactions from the CLI:

```bash
# Show deployed address
npx hardhat --network sepolia task:address

# Create a poll
npx hardhat --network sepolia task:create-poll --name "Board Vote" --options "Alice,Bob" --duration 3600

# Vote (option index is 0-based)
npx hardhat --network sepolia task:vote --poll 0 --choice 1

# Finalize after end time
npx hardhat --network sepolia task:finalize --poll 0

# Read poll data
npx hardhat --network sepolia task:poll --poll 0
```

## Security and Privacy Model

- Vote choices are encrypted client-side before submission.
- Encrypted counts remain private until `finalizePoll` makes them publicly decryptable.
- Published results are only accepted after proof verification on-chain.
- Poll metadata (name, options, creator, end time) remains public by design.

## Limitations

- One vote per address; there is no whitelist or eligibility module.
- No vote updates or revotes.
- Polls are immutable once created (options and end time cannot be edited).
- No native indexing; UI uses chain reads and wallet-connected queries.

## Roadmap

- Eligibility modules (allowlists or token-based gating).
- Snapshot-based historical participation checks.
- Improved indexing with optional off-chain indexer support.
- UI enhancements for analytics and deeper poll insights.
- Security review and gas optimization pass.
- Multi-chain deployments beyond Sepolia.

## License

BSD-3-Clause-Clear. See `LICENSE`.
