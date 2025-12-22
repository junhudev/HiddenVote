import { DeployFunction } from "hardhat-deploy/types";
import { HardhatRuntimeEnvironment } from "hardhat/types";

const func: DeployFunction = async function (hre: HardhatRuntimeEnvironment) {
  const { deployer } = await hre.getNamedAccounts();
  const { deploy } = hre.deployments;

  const deployedHiddenVote = await deploy("HiddenVote", {
    from: deployer,
    log: true,
  });

  console.log(`HiddenVote contract: `, deployedHiddenVote.address);
};
export default func;
func.id = "deploy_hiddenVote"; // id required to prevent reexecution
func.tags = ["HiddenVote"];
