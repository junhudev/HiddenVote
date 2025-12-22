import { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";
import { expect } from "chai";
import { deployments, ethers, fhevm } from "hardhat";
import { HiddenVote } from "../types";

type Signers = {
  alice: HardhatEthersSigner;
};

describe("HiddenVoteSepolia", function () {
  let signers: Signers;
  let hiddenVote: HiddenVote;

  before(async function () {
    if (fhevm.isMock) {
      console.warn(`This hardhat test suite can only run on Sepolia Testnet`);
      this.skip();
    }

    try {
      const deployment = await deployments.get("HiddenVote");
      hiddenVote = await ethers.getContractAt("HiddenVote", deployment.address);
    } catch (e) {
      (e as Error).message += ". Call 'npx hardhat deploy --network sepolia'";
      throw e;
    }

    const ethSigners: HardhatEthersSigner[] = await ethers.getSigners();
    signers = { alice: ethSigners[0] };
  });

  it("reads poll count", async function () {
    const pollCount = await hiddenVote.pollCount();
    expect(pollCount >= 0n).to.eq(true);

    if (pollCount > 0n) {
      const poll = await hiddenVote.getPoll(0);
      expect(poll.creator).to.not.equal(ethers.ZeroAddress);
    }
  });
});
