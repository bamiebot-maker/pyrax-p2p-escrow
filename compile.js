import fs from "node:fs";
import path from "node:path";
import solc from "solc";

const sourcePath = path.resolve("SimpleEscrow.sol");
const source = fs.readFileSync(sourcePath, "utf8");

const input = {
  language: "Solidity",
  sources: {
    "SimpleEscrow.sol": { content: source },
  },
  settings: {
    evmVersion: "paris",
    optimizer: { enabled: true, runs: 200 },
    outputSelection: {
      "*": {
        "*": ["abi", "evm.bytecode.object"],
      },
    },
  },
};

const output = JSON.parse(solc.compile(JSON.stringify(input)));

if (output.errors) {
  let hasError = false;
  for (const err of output.errors) {
    console.error(err.formattedMessage);
    if (err.severity === "error") hasError = true;
  }
  if (hasError) process.exit(1);
}

const contract = output.contracts["SimpleEscrow.sol"]["SimpleEscrow"];
const artifact = {
  contractName: "SimpleEscrow",
  compilerVersion: solc.version(),
  evmVersion: "paris",
  abi: contract.abi,
  bytecode: "0x" + contract.evm.bytecode.object,
};

fs.mkdirSync("build", { recursive: true });
fs.writeFileSync("build/SimpleEscrow.json", JSON.stringify(artifact, null, 2));

console.log(`Compiled SimpleEscrow.sol with solc ${solc.version()} (evmVersion: paris)`);
console.log(`Bytecode size: ${contract.evm.bytecode.object.length / 2} bytes`);
console.log(`Saved artifact: build/SimpleEscrow.json`);
