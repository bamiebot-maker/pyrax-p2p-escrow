import fs from "node:fs";
import dotenv from "dotenv";
import { ethers } from "ethers";

dotenv.config({ path: ".env.local" });

const rpcUrl = process.env.PYRAX_RPC_URL || "https://forge-rpc.pyrax.org";
const privateKey = process.env.PRIVATE_KEY;
const seller = process.env.SELLER_ADDRESS;
const timeoutSeconds = BigInt(process.env.TIMEOUT_SECONDS || "120");
const escrowAmountPyrx = process.env.ESCROW_AMOUNT_PYRX || "0.01";

if (!privateKey || privateKey.includes("YOUR_")) {
  console.error("ERROR: Set PRIVATE_KEY in .env.local (never commit .env.local).");
  process.exit(1);
}
if (!seller || !ethers.isAddress(seller)) {
  console.error("ERROR: Set a valid SELLER_ADDRESS (0x...) in .env.local.");
  process.exit(1);
}
if (!fs.existsSync("build/SimpleEscrow.json")) {
  console.error("ERROR: Missing build/SimpleEscrow.json. Run `npm run compile` first.");
  process.exit(1);
}

const artifact = JSON.parse(fs.readFileSync("build/SimpleEscrow.json", "utf8"));
const provider = new ethers.JsonRpcProvider(rpcUrl);
const wallet = new ethers.Wallet(privateKey, provider);

const network = await provider.getNetwork();
const blockNumber = await provider.getBlockNumber();
const balance = await provider.getBalance(wallet.address);

console.log(`RPC URL:       ${rpcUrl}`);
console.log(`Chain ID:      ${network.chainId}`);
console.log(`Block Height:  ${blockNumber}`);
console.log(`Deployer:      ${wallet.address}`);
console.log(`Balance:       ${ethers.formatEther(balance)} PYRX`);
console.log(`Seller:        ${seller}`);
console.log(`Timeout:       ${timeoutSeconds}s`);
console.log(`Escrow Value:  ${escrowAmountPyrx} PYRX`);

if (wallet.address.toLowerCase() === seller.toLowerCase()) {
  console.error("ERROR: SELLER_ADDRESS must be different from the deployer (buyer) address.");
  process.exit(1);
}

const value = ethers.parseEther(escrowAmountPyrx);
if (balance < value) {
  console.error(`ERROR: Insufficient balance (${ethers.formatEther(balance)} PYRX) for escrow amount (${escrowAmountPyrx} PYRX).`);
  process.exit(1);
}

console.log("\nDeploying SimpleEscrow...");
const factory = new ethers.ContractFactory(artifact.abi, artifact.bytecode, wallet);
const contract = await factory.deploy(seller, timeoutSeconds, { value });
const deployTx = contract.deploymentTransaction();
console.log(`Deploy Tx Hash: ${deployTx.hash}`);

const receipt = await deployTx.wait();
const address = await contract.getAddress();

console.log(`\nDEPLOYED SUCCESSFULLY`);
console.log(`Contract Addr:  ${address}`);
console.log(`Block Number:   ${receipt.blockNumber}`);
console.log(`Gas Used:       ${receipt.gasUsed.toString()}`);
console.log(`Status:         ${receipt.status === 1 ? "SUCCESS (1)" : `FAILED (${receipt.status})`}`);

// On-chain read-back verification
const [onChainBuyer, onChainSeller, onChainAmount, onChainDeadline, onChainState] =
  await Promise.all([
    contract.buyer(),
    contract.seller(),
    contract.amount(),
    contract.deadline(),
    contract.state(),
  ]);

console.log(`\nOn-Chain Read-Back:`);
console.log(`  buyer():    ${onChainBuyer}`);
console.log(`  seller():   ${onChainSeller}`);
console.log(`  amount():   ${ethers.formatEther(onChainAmount)} PYRX`);
console.log(`  deadline(): ${onChainDeadline.toString()}`);
console.log(`  state():    ${onChainState.toString()} (0=Locked, 1=Released, 2=Refunded)`);
