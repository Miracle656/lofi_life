/**
 * Send test SUI from the game's sponsor address to another address.
 *
 *   pnpm fund 0xADDRESS          sends 0.2 SUI
 *   pnpm fund 0xADDRESS 0.05     sends 0.05 SUI
 *
 * For development on testnet: it gives a new wallet something to try real transfers with,
 * without a trip to the faucet. It signs with SPONSOR_SECRET_KEY from .env.local, so it only
 * works for whoever holds that key, and it prints nothing secret.
 */
import { readFileSync } from "node:fs";
import { Ed25519Keypair } from "@mysten/sui/keypairs/ed25519";
import { client } from "../src/chain/client";
import { fetchSuiBalance } from "../src/chain/queries";
import { MIST_PER_SUI, formatSui, parseSui } from "../src/chain/sui";
import { sendSuiTx } from "../src/chain/tx";
import { NETWORK, txUrl } from "../src/config";

const [recipient, amount = "0.2"] = process.argv.slice(2);
if (!recipient || !/^0x[0-9a-fA-F]{64}$/.test(recipient)) {
  console.error("Usage: pnpm fund 0xADDRESS [amount in SUI]");
  process.exit(1);
}
const mist = parseSui(amount);
if (mist === null || mist > 5n * MIST_PER_SUI) {
  console.error("The amount must be a number of SUI above 0 and no more than 5.");
  process.exit(1);
}
if (NETWORK !== "testnet") {
  console.error("This helper only runs against testnet.");
  process.exit(1);
}

const env: Record<string, string> = {};
for (const line of readFileSync(new URL("../.env.local", import.meta.url), "utf8").split("\n")) {
  const match = /^([A-Z_]+)=(.*)$/.exec(line.trim());
  if (match) env[match[1]] = match[2];
}
if (!env.SPONSOR_SECRET_KEY) {
  console.error("SPONSOR_SECRET_KEY is missing from .env.local.");
  process.exit(1);
}

const sponsor = Ed25519Keypair.fromSecretKey(env.SPONSOR_SECRET_KEY);
const from = sponsor.toSuiAddress();
console.log(`from  ${from} (holds ${formatSui(await fetchSuiBalance(from))} SUI)`);
console.log(`to    ${recipient.toLowerCase()}`);

const result = await client.signAndExecuteTransaction({
  transaction: sendSuiTx(recipient.toLowerCase(), mist),
  signer: sponsor,
});
const sent = result.Transaction ?? result.FailedTransaction;
if (!sent.status.success) {
  console.error(`The transfer failed: ${JSON.stringify(sent.status.error)}`);
  process.exit(1);
}
await client.waitForTransaction({ digest: sent.digest });
console.log(`sent  ${formatSui(mist)} SUI  ${txUrl(sent.digest)}`);
console.log(`now   ${formatSui(await fetchSuiBalance(recipient.toLowerCase()))} SUI at the recipient`);
