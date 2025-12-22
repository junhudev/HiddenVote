import { task } from "hardhat/config";
import type { TaskArguments } from "hardhat/types";

/**
 * Example:
 *   - npx hardhat --network localhost task:address
 *   - npx hardhat --network sepolia task:address
 */
task("task:address", "Prints the HiddenVote address").setAction(async function (_taskArguments: TaskArguments, hre) {
  const { deployments } = hre;
  const deployment = await deployments.get("HiddenVote");
  console.log("HiddenVote address is " + deployment.address);
});

/**
 * Example:
 *   - npx hardhat --network localhost task:create-poll --name "Board Vote" --options "Alice,Bob" --duration 3600
 */
task("task:create-poll", "Creates a new poll")
  .addParam("name", "Poll name")
  .addParam("options", "Comma-separated option names (2-8)")
  .addOptionalParam("duration", "Seconds from now", "3600")
  .addOptionalParam("end", "Unix timestamp to end the poll")
  .addOptionalParam("address", "Optionally specify the HiddenVote contract address")
  .setAction(async function (taskArguments: TaskArguments, hre) {
    const { ethers, deployments } = hre;

    const options = (taskArguments.options as string)
      .split(",")
      .map((value) => value.trim())
      .filter((value) => value.length > 0);

    if (options.length < 2 || options.length > 8) {
      throw new Error("Options must contain between 2 and 8 entries.");
    }

    const endTime = taskArguments.end
      ? parseInt(taskArguments.end, 10)
      : Math.floor(Date.now() / 1000) + parseInt(taskArguments.duration, 10);

    const deployment = taskArguments.address ? { address: taskArguments.address } : await deployments.get("HiddenVote");
    const [signer] = await ethers.getSigners();
    const hiddenVote = await ethers.getContractAt("HiddenVote", deployment.address);

    const tx = await hiddenVote.connect(signer).createPoll(taskArguments.name, options, endTime);
    console.log(`Wait for tx:${tx.hash}...`);
    await tx.wait();
    console.log("Poll created.");
  });

/**
 * Example:
 *   - npx hardhat --network localhost task:vote --poll 0 --choice 1
 */
task("task:vote", "Votes in a poll with encrypted choice")
  .addParam("poll", "Poll id")
  .addParam("choice", "Option index (0-based)")
  .addOptionalParam("address", "Optionally specify the HiddenVote contract address")
  .setAction(async function (taskArguments: TaskArguments, hre) {
    const { ethers, deployments, fhevm } = hre;

    const pollId = parseInt(taskArguments.poll, 10);
    const choice = parseInt(taskArguments.choice, 10);
    if (!Number.isInteger(pollId) || pollId < 0) {
      throw new Error("Invalid poll id.");
    }
    if (!Number.isInteger(choice) || choice < 0) {
      throw new Error("Invalid option index.");
    }

    await fhevm.initializeCLIApi();

    const deployment = taskArguments.address ? { address: taskArguments.address } : await deployments.get("HiddenVote");
    const [signer] = await ethers.getSigners();
    const hiddenVote = await ethers.getContractAt("HiddenVote", deployment.address);

    const encryptedChoice = await fhevm
      .createEncryptedInput(deployment.address, signer.address)
      .add8(choice)
      .encrypt();

    const tx = await hiddenVote
      .connect(signer)
      .vote(pollId, encryptedChoice.handles[0], encryptedChoice.inputProof);
    console.log(`Wait for tx:${tx.hash}...`);
    await tx.wait();
    console.log("Vote submitted.");
  });

/**
 * Example:
 *   - npx hardhat --network localhost task:finalize --poll 0
 */
task("task:finalize", "Finalizes a poll for public decryption")
  .addParam("poll", "Poll id")
  .addOptionalParam("address", "Optionally specify the HiddenVote contract address")
  .setAction(async function (taskArguments: TaskArguments, hre) {
    const { ethers, deployments } = hre;

    const pollId = parseInt(taskArguments.poll, 10);
    if (!Number.isInteger(pollId) || pollId < 0) {
      throw new Error("Invalid poll id.");
    }

    const deployment = taskArguments.address ? { address: taskArguments.address } : await deployments.get("HiddenVote");
    const [signer] = await ethers.getSigners();
    const hiddenVote = await ethers.getContractAt("HiddenVote", deployment.address);

    const tx = await hiddenVote.connect(signer).finalizePoll(pollId);
    console.log(`Wait for tx:${tx.hash}...`);
    await tx.wait();
    console.log("Poll finalized.");
  });

/**
 * Example:
 *   - npx hardhat --network localhost task:poll --poll 0
 */
task("task:poll", "Reads poll metadata and options")
  .addParam("poll", "Poll id")
  .addOptionalParam("address", "Optionally specify the HiddenVote contract address")
  .setAction(async function (taskArguments: TaskArguments, hre) {
    const { ethers, deployments } = hre;

    const pollId = parseInt(taskArguments.poll, 10);
    if (!Number.isInteger(pollId) || pollId < 0) {
      throw new Error("Invalid poll id.");
    }

    const deployment = taskArguments.address ? { address: taskArguments.address } : await deployments.get("HiddenVote");
    const hiddenVote = await ethers.getContractAt("HiddenVote", deployment.address);

    const poll = await hiddenVote.getPoll(pollId);
    const options = await hiddenVote.getPollOptions(pollId);

    console.log(`Poll #${pollId}`);
    console.log(`Name: ${poll.name}`);
    console.log(`End time: ${poll.endTime}`);
    console.log(`Creator: ${poll.creator}`);
    console.log(`Finalized: ${poll.finalized}`);
    console.log(`Results published: ${poll.resultsPublished}`);
    console.log(`Options: ${options.join(", ")}`);
  });
