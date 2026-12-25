import { ethers } from "ethers";
import artifact from "./SimpleEscrowArtifact.json";

const FORGE_CHAIN_ID = 710823;
const FORGE_CHAIN_HEX = "0xad8a7";
const FORGE_RPC = "https://forge-rpc.pyrax.org";
const STATE_LABELS = ["Locked (0)", "Released (1)", "Refunded (2)"];

// Explicit gas limits work around PYRAX/v0.1.0/rust eth_estimateGas OOG bug
const DEPLOY_GAS_LIMIT = 650000n;
const ACTION_GAS_LIMIT = 200000n;

const readProvider = new ethers.JsonRpcProvider(FORGE_RPC, FORGE_CHAIN_ID, {
  staticNetwork: true,
});

let browserProvider = null;
let signer = null;
let userAddress = null;
let countdownTimer = null;

const $ = (id) => document.getElementById(id);

function log(msg) {
  const ts = new Date().toLocaleTimeString();
  $("logOutput").textContent = `[${ts}] ${msg}\n` + $("logOutput").textContent;
}

function showBanner(msg) {
  $("banner").textContent = msg;
  $("banner").classList.remove("hidden");
}

function hideBanner() {
  $("banner").classList.add("hidden");
}

function shortAddr(addr) {
  return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
}

async function ensureForgeNetwork() {
  const chainIdHex = await window.ethereum.request({ method: "eth_chainId" });
  if (chainIdHex.toLowerCase() === FORGE_CHAIN_HEX) return;

  try {
    await window.ethereum.request({
      method: "wallet_switchEthereumChain",
      params: [{ chainId: FORGE_CHAIN_HEX }],
    });
  } catch (err) {
    if (err.code === 4902) {
      await window.ethereum.request({
        method: "wallet_addEthereumChain",
        params: [
          {
            chainId: FORGE_CHAIN_HEX,
            chainName: "PYRAX Forge",
            nativeCurrency: { name: "PYRX", symbol: "PYRX", decimals: 18 },
            rpcUrls: [FORGE_RPC],
          },
        ],
      });
    } else {
      throw err;
    }
  }
}

async function connectWallet() {
  if (!window.ethereum) {
    showBanner("No EVM browser wallet detected. Install MetaMask or PYRAX Wallet to deploy/sign transactions.");
    return;
  }
  try {
    hideBanner();
    await ensureForgeNetwork();
    browserProvider = new ethers.BrowserProvider(window.ethereum);
    await browserProvider.send("eth_requestAccounts", []);
    signer = await browserProvider.getSigner();
    userAddress = await signer.getAddress();
    const bal = await readProvider.getBalance(userAddress);

    $("connectBtn").textContent = "Connected";
    $("walletAddr").textContent = shortAddr(userAddress);
    $("walletBal").textContent = `${Number(ethers.formatEther(bal)).toFixed(4)} PYRX`;
    $("walletInfo").classList.remove("hidden");
    log(`Connected wallet: ${userAddress} (Balance: ${ethers.formatEther(bal)} PYRX)`);
  } catch (err) {
    log(`Wallet connect error: ${err.shortMessage || err.message}`);
  }
}

async function loadEscrow(addrOverride) {
  const addr = (addrOverride || $("contractInput").value).trim();
  if (!ethers.isAddress(addr)) {
    log("Invalid contract address.");
    return;
  }
  $("contractInput").value = addr;
  log(`Loading SimpleEscrow at ${addr}...`);

  try {
    const contract = new ethers.Contract(addr, artifact.abi, readProvider);
    const [buyer, seller, amount, deadline, state, bal] = await Promise.all([
      contract.buyer(),
      contract.seller(),
      contract.amount(),
      contract.deadline(),
      contract.state(),
      readProvider.getBalance(addr),
    ]);

    const stateNum = Number(state);
    $("dState").textContent = STATE_LABELS[stateNum] || `Unknown (${stateNum})`;
    $("dAmount").textContent = `${ethers.formatEther(amount)} PYRX`;
    $("dBalance").textContent = `${ethers.formatEther(bal)} PYRX`;
    $("dBuyer").textContent = buyer;
    $("dSeller").textContent = seller;
    $("escrowDetails").classList.remove("hidden");

    const deadlineSec = Number(deadline);
    if (countdownTimer) clearInterval(countdownTimer);
    const renderDeadline = () => {
      const now = Math.floor(Date.now() / 1000);
      const diff = deadlineSec - now;
      const dateStr = new Date(deadlineSec * 1000).toLocaleTimeString();
      $("dDeadline").textContent =
        diff > 0 ? `${dateStr} (${diff}s left)` : `${dateStr} (Expired)`;
    };
    renderDeadline();
    countdownTimer = setInterval(renderDeadline, 1000);

    const isLocked = stateNum === 0;
    $("releaseBtn").disabled = !isLocked;
    $("refundBtn").disabled = !isLocked;
    $("timeoutBtn").disabled = !isLocked;

    log(`Loaded ${addr} | State: ${STATE_LABELS[stateNum]} | Amount: ${ethers.formatEther(amount)} PYRX`);
  } catch (err) {
    log(`Load error: ${err.shortMessage || err.message}`);
  }
}

async function deployEscrow() {
  if (!signer) {
    await connectWallet();
    if (!signer) return;
  }
  const seller = $("sellerInput").value.trim();
  const amountStr = $("amountInput").value.trim();
  const timeoutSec = BigInt($("timeoutInput").value.trim() || "120");

  if (!ethers.isAddress(seller)) {
    log("Enter a valid seller 0x address.");
    return;
  }

  try {
    $("deployBtn").disabled = true;
    log(`Deploying SimpleEscrow (seller=${seller}, amount=${amountStr} PYRX, timeout=${timeoutSec}s)...`);
    const factory = new ethers.ContractFactory(artifact.abi, artifact.bytecode, signer);
    const contract = await factory.deploy(seller, timeoutSec, {
      value: ethers.parseEther(amountStr),
      gasLimit: DEPLOY_GAS_LIMIT,
    });
    const tx = contract.deploymentTransaction();
    log(`Deploy tx sent: ${tx.hash} — waiting for confirmation...`);
    const receipt = await tx.wait();
    const deployedAddr = await contract.getAddress();
    log(`DEPLOYED at ${deployedAddr} (block ${receipt.blockNumber}, gasUsed ${receipt.gasUsed})`);
    await loadEscrow(deployedAddr);
  } catch (err) {
    log(`Deploy failed: ${err.reason || err.shortMessage || err.message}`);
  } finally {
    $("deployBtn").disabled = false;
  }
}

async function runAction(methodName) {
  if (!signer) {
    await connectWallet();
    if (!signer) return;
  }
  const addr = $("contractInput").value.trim();
  if (!ethers.isAddress(addr)) return;

  try {
    log(`Sending ${methodName}() to ${addr} (gasLimit=${ACTION_GAS_LIMIT})...`);
    const contract = new ethers.Contract(addr, artifact.abi, signer);
    const tx = await contract[methodName]({ gasLimit: ACTION_GAS_LIMIT });
    log(`${methodName}() tx sent: ${tx.hash} — waiting for confirmation...`);
    const receipt = await tx.wait();
    log(`${methodName}() CONFIRMED in block ${receipt.blockNumber} (status=${receipt.status}, gasUsed=${receipt.gasUsed})`);
    await loadEscrow(addr);
  } catch (err) {
    log(`${methodName}() failed: ${err.reason || err.shortMessage || err.message}`);
  }
}

$("connectBtn").addEventListener("click", connectWallet);
$("deployBtn").addEventListener("click", deployEscrow);
$("loadBtn").addEventListener("click", () => loadEscrow());
$("releaseBtn").addEventListener("click", () => runAction("release"));
$("refundBtn").addEventListener("click", () => runAction("refund"));
$("timeoutBtn").addEventListener("click", () => runAction("claimTimeout"));
$("clearLogBtn").addEventListener("click", () => ($("logOutput").textContent = ""));

// Auto-load the live deployed contract on startup
loadEscrow();
