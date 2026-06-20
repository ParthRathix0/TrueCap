import { ethers, network } from "hardhat";
import { writeFileSync, mkdirSync } from "fs";
import { join } from "path";

async function main() {
  const [deployer] = await ethers.getSigners();
  const balance = await ethers.provider.getBalance(deployer.address);
  console.log(`Deploying TrueCapAnchor to "${network.name}" as ${deployer.address}`);
  console.log(`Balance: ${ethers.formatEther(balance)} OG`);

  const Factory = await ethers.getContractFactory("TrueCapAnchor");
  const contract = await Factory.deploy();
  await contract.waitForDeployment();
  const address = await contract.getAddress();

  const info = {
    address,
    network: network.name,
    chainId: Number((await ethers.provider.getNetwork()).chainId),
    deployer: deployer.address,
    blockNumber: await ethers.provider.getBlockNumber(),
    deployedAt: new Date().toISOString(),
  };

  const dir = join(__dirname, "../deployments");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `${network.name}.json`), JSON.stringify(info, null, 2) + "\n");

  console.log("✅ TrueCapAnchor deployed:", info);
  console.log(`Wrote contracts/deployments/${network.name}.json`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
