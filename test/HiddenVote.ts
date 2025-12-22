import { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";
import { time } from "@nomicfoundation/hardhat-network-helpers";
import { expect } from "chai";
import { FhevmType } from "@fhevm/hardhat-plugin";
import { ethers, fhevm } from "hardhat";
import { HiddenVote, HiddenVote__factory } from "../types";

type Signers = {
  deployer: HardhatEthersSigner;
  alice: HardhatEthersSigner;
  bob: HardhatEthersSigner;
};

async function deployFixture() {
  const factory = (await ethers.getContractFactory("HiddenVote")) as HiddenVote__factory;
  const hiddenVote = (await factory.deploy()) as HiddenVote;
  const hiddenVoteAddress = await hiddenVote.getAddress();

  return { hiddenVote, hiddenVoteAddress };
}

describe("HiddenVote", function () {
  let signers: Signers;
  let hiddenVote: HiddenVote;
  let hiddenVoteAddress: string;

  before(async function () {
    const ethSigners: HardhatEthersSigner[] = await ethers.getSigners();
    signers = { deployer: ethSigners[0], alice: ethSigners[1], bob: ethSigners[2] };
  });

  beforeEach(async function () {
    if (!fhevm.isMock) {
      console.warn(`This hardhat test suite cannot run on Sepolia Testnet`);
      this.skip();
    }

    ({ hiddenVote, hiddenVoteAddress } = await deployFixture());
  });

  it("creates a poll and stores options", async function () {
    const endTime = (await time.latest()) + 3600;
    await hiddenVote.connect(signers.alice).createPoll("Board Election", ["Alice", "Bob"], endTime);

    const poll = await hiddenVote.getPoll(0);
    expect(poll.name).to.eq("Board Election");
    expect(poll.optionCount).to.eq(2);

    const options = await hiddenVote.getPollOptions(0);
    expect(options.length).to.eq(2);
    expect(options[1]).to.eq("Bob");
  });

  it("prevents double voting", async function () {
    const endTime = (await time.latest()) + 3600;
    await hiddenVote.connect(signers.alice).createPoll("City Mayor", ["One", "Two"], endTime);

    const encryptedChoice = await fhevm
      .createEncryptedInput(hiddenVoteAddress, signers.alice.address)
      .add8(0)
      .encrypt();

    await hiddenVote.connect(signers.alice).vote(0, encryptedChoice.handles[0], encryptedChoice.inputProof);

    await expect(
      hiddenVote.connect(signers.alice).vote(0, encryptedChoice.handles[0], encryptedChoice.inputProof),
    ).to.be.revertedWithCustomError(hiddenVote, "AlreadyVoted");
  });

  it("finalizes and decrypts results after the end", async function () {
    const endTime = (await time.latest()) + 3600;
    await hiddenVote.connect(signers.alice).createPoll("Treasury", ["Alpha", "Beta"], endTime);

    const encryptedChoice = await fhevm
      .createEncryptedInput(hiddenVoteAddress, signers.alice.address)
      .add8(1)
      .encrypt();

    await hiddenVote.connect(signers.alice).vote(0, encryptedChoice.handles[0], encryptedChoice.inputProof);

    await time.increaseTo(endTime + 1);
    await hiddenVote.connect(signers.bob).finalizePoll(0);

    const encryptedCounts = await hiddenVote.getEncryptedCounts(0);

    const alphaVotes = await fhevm.userDecryptEuint(
      FhevmType.euint32,
      encryptedCounts[0],
      hiddenVoteAddress,
      signers.bob,
    );
    const betaVotes = await fhevm.userDecryptEuint(
      FhevmType.euint32,
      encryptedCounts[1],
      hiddenVoteAddress,
      signers.bob,
    );

    expect(alphaVotes).to.eq(0);
    expect(betaVotes).to.eq(1);
  });

  it("rejects votes after the poll ends", async function () {
    const endTime = (await time.latest()) + 60;
    await hiddenVote.connect(signers.alice).createPoll("Council", ["Yes", "No"], endTime);

    await time.increaseTo(endTime + 1);

    const encryptedChoice = await fhevm
      .createEncryptedInput(hiddenVoteAddress, signers.alice.address)
      .add8(0)
      .encrypt();

    await expect(
      hiddenVote.connect(signers.alice).vote(0, encryptedChoice.handles[0], encryptedChoice.inputProof),
    ).to.be.revertedWithCustomError(hiddenVote, "PollEnded");
  });
});
