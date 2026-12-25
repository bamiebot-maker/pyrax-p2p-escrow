import fs from "node:fs";
import dotenv from "dotenv";
import { ethers } from "ethers";

dotenv.config({ path: ".env.local" });

const CONTRACT_ADDRESS = "0xfCcf3359E3e0983F6F7084D4a782930503aFe8e1";
const rpcUrl = process.env.PYRAX_RPC_URL || "https://forge-rpc.pyrax.org";
const artifact = JSON.parse(fs.readFileSync("build/SimpleEscrow.json", "utf8"));

const provider = new ethers.JsonRpcProvider(rpcUrl);
const buyerWallet = new ethers.Wallet(process.env.PRIVATE_KEY, provider);
const sellerWallet = new ethers.Wallet(process.env.SELLER_PRIVATE_KEY, provider);

const escrowAsBuyer = new ethers.Contract(CONTRACT_ADDRESS, artifact.abi, buyerWallet);
const escrowAsSeller = new ethers.Contract(CONTRACT_ADDRESS, artifact.abi, sellerWallet);

console.log("=== BEFORE RELEASE ===");
const contractBalBefore = await provider.getBalance(CONTRACT_ADDRESS);
const sellerBalBefore = await provider.getBalance(sellerWallet.address);
const stateBefore = await escrowAsBuyer.state();
console.log(`Contract Balance: ${ethers.formatEther(contractBalBefore)} PYRX`);
console.log(`Seller Balance:   ${ethers.formatEther(sellerBalBefore)} PYRX`);
console.log(`State:            ${stateBefore.toString()} (0=Locked)`);

console.log("\n=== CHECK 1: Unauthorized Seller calling release() (staticCall) ===");
try {
  await escrowAsSeller.release.staticCall();
  console.log("UNEXPECTED: Seller release() did NOT revert!");
} catch (err) {
  console.log(`REVERTED AS EXPECTED: ${err.reason || err.shortMessage || err.message}`);
}

console.log("\n=== CHECK 2: Buyer calling release() (LIVE TX) ===");
const tx = await escrowAsBuyer.release();
console.log(`Release Tx Hash:  ${tx.hash}`);
const receipt = await tx.wait();
console.log(`Block Number:     ${receipt.blockNumber}`);
console.log(`Gas Used:         ${receipt.gasUsed.toString()}`);
console.log(`Receipt Status:   ${receipt.status === 1 ? "SUCCESS (1)" : `FAILED (${receipt.status})`}`);

for (const log of receipt.logs) {
  try {
    const parsed = escrowAsBuyer.interface.parseLog(log);
    if (parsed) {
      console.log(`Event Emitted:    ${parsed.name}(seller=${parsed.args[0]}, amount=${ethers.formatEther(parsed.args[1])} PYRX)`);
    }
  } catch {}
}

console.log("\n=== AFTER RELEASE ===");
const contractBalAfter = await provider.getBalance(CONTRACT_ADDRESS);
const sellerBalAfter = await provider.getBalance(sellerWallet.address);
const stateAfter = await escrowAsBuyer.state();
console.log(`Contract Balance: ${ethers.formatEther(contractBalAfter)} PYRX`);
console.log(`Seller Balance:   ${ethers.formatEther(sellerBalAfter)} PYRX (delta: +${ethers.formatEther(sellerBalAfter - sellerBalBefore)} PYRX)`);
console.log(`State:            ${stateAfter.toString()} (1=Released)`);

console.log("\n=== CHECK 3: Repeat release() double-spend guard (staticCall) ===");
try {
  await escrowAsBuyer.release.staticCall();
  console.log("UNEXPECTED: Second release() did NOT revert!");
} catch (err) {
  console.log(`REVERTED AS EXPECTED: ${err.reason || err.shortMessage || err.message}`);
}
