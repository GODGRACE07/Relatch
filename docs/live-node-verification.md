# Live Parano1d node and wallet verification

This procedure is for the final checks that GitHub-hosted mocks cannot prove.

## Before starting

- Use a Windows PC with Node.js 20+ and PowerShell 5.1, or run the Node integration command on another machine that hosts the Parano1d node.
- Install dependencies in the Relatch repository with `npm install`.
- Use Parano1d Core/GUI v2.1.0 or newer.
- The node RPC must stay on loopback: `127.0.0.1:9601`. Do not expose it to the internet or a LAN, and do not add mining/operator credentials to the browser app.

## Start or reuse the local node

**Preferred:** open the official Parano1d GUI on this PC and allow its local node to synchronize. Keep the GUI open while running the test. The bridge accesses the local node's owner-scope RPC on loopback.

**If the official GUI is not installed:** download the official [Parano1d GUI v2.1.0 Windows installer](https://github.com/ignotusnemo/parano1d/releases/download/v2.1.0/parano1d-gui-v2.1.0-windows-x86_64-setup.exe). Its published SHA-256 is `26ab9395ebac58e5754adb67ac5865d46d840890a65178cfe0d25f8bb94e3ab1`. Install it, open the GUI, and let its local node sync. This is the simplest way to test the GUI and local RPC together.

**If no local node is installed and you want Core without the GUI:** from the Relatch repository in Windows PowerShell, run:

```powershell
.\scripts\setup-parano1d-core.ps1
```

The helper downloads the official Parano1d Core v2.1.0 Windows x64 archive, checks the pinned SHA-256 before extraction, checks hardware compatibility, and starts ordinary node mode (not miner mode). RPC listens only on 127.0.0.1. The first synchronization can take time. It does not create a contract transaction or spend NOID. If you used this separate Core helper for the API test, stop that helper before launching a GUI that starts its own node on the same default RPC port.

You can stop only the Core process created by this helper with:

```powershell
.\scripts\stop-parano1d-core.ps1
```

## Run the real-node probe

Wait until your node reports `synced=true`. In PowerShell, from the Relatch repository:

```powershell
npm install
npm run integration:node
```

The script automatically starts a temporary Relatch bridge on 127.0.0.1:8787 for the duration of the test. Stop `npm run start` first if you already have the app/bridge using that port.

The test automatically reads the active public address when possible. If it cannot, it prompts for a public `o1…` address. Do not paste a seed phrase or private key. The probe re-runs the original unfunded timelocked-vault baseline and additionally creates constructor-only fixtures for all six official templates. For each template it compares the generic Relatch bounded search result against the exact opening returned by the official node constructor. It also validates the original opening, queries State, and previews the shared-file JSON. These new constructor checks do not fund, call, close, or broadcast any contract. It then asks whether to add the original test contract to the local node's watch-only list. Type `IMPORT` only if you agree to store those public terms locally.

A successful run creates:

- `artifacts/Relatch-live-node-contract.json`
- `artifacts/Relatch-live-node-report.json`

All generated template fixtures are unfunded. An empty State result for the original vault is expected because the test never funds it. This extended run verifies constructor compatibility and bounded reconstruction, not recovery of a funded contract or a real deposit.

## Verify the official GUI wallet file

This step must be performed in the actual desktop wallet. The source-level JSON schema check and node API test do not replace it.

1. Open the official Parano1d GUI on the same PC. Press **F7** to navigate to **Contracts**.
2. Select the **OPEN FILE** tab.
3. Choose **BROWSE…** and select `artifacts/Relatch-live-node-contract.json`.
4. Choose **OPEN FILE**. Review the displayed contract address and policy rules. For this deliberately unfunded test definition, zero available balance is expected.
5. Choose **ADD TO MY CONTRACTS & OPEN**.
6. Navigate to **MY CONTRACTS** and confirm the named test contract appears and its terms load.

Do not fund or call this test contract. The test is complete once the GUI accepts and lists the shared file.

## What to send back

The report JSON contains no private key or seed phrase. Share the contents of `artifacts/Relatch-live-node-report.json` or upload the file here. Also report whether the GUI showed the contract rules and added it under MY CONTRACTS. The original F7 GUI acceptance was user-confirmed on 2027-01-01. The extended six-template integration run is separate evidence and does not require repeating the GUI import unless the shared-file format changes.

## If it fails

- RPC unavailable: start the Parano1d GUI/node or rerun the Core setup helper.
- Node not synced: leave the node running until it reports `synced=true`, then rerun the probe.
- ABI mismatch: use Parano1d v2.1.0+ and update the local node before testing.
- Port 8787 occupied: stop Relatch's existing `npm run start` process before running the probe.
- Owner address rejected: use a canonical public address displayed by the official wallet. Never use private keys.
