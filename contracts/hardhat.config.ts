import { HardhatUserConfig } from "hardhat/config";
import "@nomicfoundation/hardhat-toolbox";
import * as dotenv from "dotenv";
import * as path from "path";

// Load the repo-root .env (contracts run with cwd = contracts/).
dotenv.config({ path: path.resolve(__dirname, "../.env") });

const pk = process.env.DEPLOYER_PRIVATE_KEY;
const galileoAccounts =
  pk && pk.startsWith("0x") && !pk.includes("REPLACE") ? [pk] : [];

const config: HardhatUserConfig = {
  solidity: {
    version: "0.8.24",
    settings: { optimizer: { enabled: true, runs: 200 } },
  },
  networks: {
    localhost: { url: process.env.LOCAL_RPC_URL || "http://127.0.0.1:8545" },
    galileo: {
      url: process.env.ZEROG_RPC_URL || "https://evmrpc-testnet.0g.ai",
      chainId: Number(process.env.ZEROG_CHAIN_ID || 16602),
      accounts: galileoAccounts,
    },
  },
};

export default config;
