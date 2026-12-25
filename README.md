# PYRAX Simple P2P Escrow (Solidity)

A 1-page Solidity escrow smart contract for trustless P2P trades on **PYRAX Seed** (Chain ID `881109`)—holds and transfers real `PYRX` with **no minting**.

## How It Works

```
  Deploy (Buyer attaches PYRX + sets seller & timeoutSeconds)
       │
       ▼
    [Locked] ──┬── release()       (Buyer confirms)  ──▶ [Released] (PYRX sent to Seller)
               ├── refund()        (Seller refunds)  ──▶ [Refunded] (PYRX sent to Buyer)
               └── claimTimeout()  (Past deadline)   ──▶ [Refunded] (PYRX sent to Buyer)
```

## Files
- `SimpleEscrow.sol` — 64-line Solidity smart contract (paste into the PYRAX app).
- `build/` — Compiled ABI and bytecode from `solc`.

## Local Compile Check
```powershell
npx --yes solc --abi --bin SimpleEscrow.sol -o build
```
