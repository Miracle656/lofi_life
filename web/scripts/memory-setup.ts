/**
 * Give the game somewhere to keep what its yetis remember: an account on Walrus Memory
 * (MemWal), and a key for the game's own server to write and read through.
 *
 *   pnpm memory-setup
 *
 * Run it once. It makes a new address to own the account, gives that address a little test
 * SUI from the sponsor for the two transactions it has to sign, creates the account on Sui,
 * adds a key for the server (a delegate key: it can write and read memories, but does not
 * own the account and can be taken away again), and saves all of it to .env.local. Then it
 * stores one memory and reads it back, to prove the whole path works.
 *
 * It prints addresses and object IDs only: no key is ever shown. Run again, it checks what
 * is already there and changes nothing.
 */
import { appendFileSync, readFileSync } from "node:fs";
import { MemWal } from "@mysten-incubation/memwal";
import { addDelegateKey, createAccount, generateDelegateKey } from "@mysten-incubation/memwal/account";
import { Ed25519Keypair } from "@mysten/sui/keypairs/ed25519";
import { client } from "../src/chain/client";
import { fetchSuiBalance } from "../src/chain/queries";
import { MIST_PER_SUI, formatSui } from "../src/chain/sui";
import { sendSuiTx } from "../src/chain/tx";
import { NETWORK, objectUrl, txUrl } from "../src/config";
import { MEMORY_RELAYER } from "../server/memory";

if (NETWORK !== "testnet") {
  console.error("This only runs against testnet.");
  process.exit(1);
}

const ENV_FILE = new URL("../.env.local", import.meta.url);
const env: Record<string, string> = {};
for (const line of readFileSync(ENV_FILE, "utf8").split("\n")) {
  const match = /^([A-Z_]+)=(.*)$/.exec(line.trim());
  if (match) env[match[1]] = match[2];
}

/** Store one memory and read it back, which is the only real proof a key and an account are good. */
async function prove(key: string, accountId: string) {
  const memory = MemWal.create({ key, accountId, serverUrl: MEMORY_RELAYER, namespace: "yeti-life-setup" });
  const text = `Setup check at ${new Date().toISOString()}: the game can write to Walrus Memory.`;
  process.stdout.write("storing one memory on Walrus ... ");
  const started = Date.now();
  const stored = await memory.rememberAndWait(text, undefined, { timeoutMs: 120_000 });
  console.log(`done in ${((Date.now() - started) / 1000).toFixed(1)} s (blob ${stored.blob_id})`);
  const found = await memory.recall({ query: "setup check", limit: 3, sort: "recent" });
  const back = found.results.find((result) => result.text === text);
  console.log(back ? "read it back by searching for it" : `searched, and got ${found.results.length} other memories back`);
  memory.destroy();
  return Boolean(back);
}

if (env.MEMWAL_KEY && env.MEMWAL_ACCOUNT_ID) {
  console.log(`already set up: account ${env.MEMWAL_ACCOUNT_ID}`);
  console.log(`                ${objectUrl(env.MEMWAL_ACCOUNT_ID)}`);
  process.exit((await prove(env.MEMWAL_KEY, env.MEMWAL_ACCOUNT_ID)) ? 0 : 1);
}
if (!env.SPONSOR_SECRET_KEY) {
  console.error("SPONSOR_SECRET_KEY is missing from .env.local: there is nobody to pay for the account.");
  process.exit(1);
}

// Where the relayer keeps its accounts: asked of the relayer itself, so the two cannot disagree.
const where = (await (await fetch(`${MEMORY_RELAYER}/config`)).json()) as {
  packageId?: string;
  registryId?: string;
  network?: string;
};
if (!where.packageId || !where.registryId || where.network !== "testnet") {
  console.error(`The relayer at ${MEMORY_RELAYER} did not say where its testnet accounts are kept.`);
  process.exit(1);
}
console.log(`relayer  ${MEMORY_RELAYER}`);
console.log(`package  ${where.packageId}`);

// A new address to own the account, so the sponsor's key stays for paying gas and nothing else.
const owner = new Ed25519Keypair();
const ownerAddress = owner.toSuiAddress();
const sponsor = Ed25519Keypair.fromSecretKey(env.SPONSOR_SECRET_KEY);
console.log(`owner    ${ownerAddress} (new)`);

const fee = MIST_PER_SUI / 20n;
const paid = await client.signAndExecuteTransaction({ transaction: sendSuiTx(ownerAddress, fee), signer: sponsor });
const sent = paid.Transaction ?? paid.FailedTransaction;
if (!sent.status.success) {
  console.error(`Could not give the owner its fee: ${JSON.stringify(sent.status.error)}`);
  process.exit(1);
}
await client.waitForTransaction({ digest: sent.digest });
console.log(`funded   ${formatSui(fee)} SUI from the sponsor  ${txUrl(sent.digest)}`);

// The keys are saved before they are used on chain, so a failure half way leaves nothing lost.
const delegate = await generateDelegateKey();
appendFileSync(
  ENV_FILE,
  [
    "",
    "# Walrus Memory (MemWal): where the yetis' memories are kept. Made by `pnpm memory-setup`.",
    "# The owner key owns the account and is only needed to add or remove server keys.",
    `MEMWAL_OWNER_KEY=${owner.getSecretKey()}`,
    "# The server signs every memory request with this key. It never leaves the server.",
    `MEMWAL_KEY=${delegate.privateKey}`,
    "",
  ].join("\n"),
);

const account = await createAccount({
  packageId: where.packageId,
  registryId: where.registryId,
  suiPrivateKey: owner.getSecretKey(),
  suiClient: client,
  suiNetwork: "testnet",
});
if (!account.accountId) {
  console.error(`The account was created (${txUrl(account.digest)}) but its ID could not be read back.`);
  process.exit(1);
}
appendFileSync(ENV_FILE, `MEMWAL_ACCOUNT_ID=${account.accountId}\n`);
console.log(`account  ${account.accountId}  ${txUrl(account.digest)}`);

const added = await addDelegateKey({
  packageId: where.packageId,
  registryId: where.registryId,
  accountId: account.accountId,
  publicKey: delegate.publicKey,
  label: "Yeti Life server",
  suiPrivateKey: owner.getSecretKey(),
  suiClient: client,
  suiNetwork: "testnet",
});
console.log(`key      added for the server (its address is ${added.suiAddress})  ${txUrl(added.digest)}`);
console.log(`left     ${formatSui(await fetchSuiBalance(ownerAddress))} SUI with the owner`);
console.log("saved    MEMWAL_OWNER_KEY, MEMWAL_KEY and MEMWAL_ACCOUNT_ID in .env.local");

process.exit((await prove(delegate.privateKey, account.accountId)) ? 0 : 1);
