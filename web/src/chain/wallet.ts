/**
 * The player's wallet and play key.
 *
 * - The wallet is a passkey. It owns the yeti. Using it shows the device's own prompt
 *   (fingerprint, face or PIN), and the private key never leaves the device's secure storage.
 * - The play key is an ordinary key kept in this browser. The wallet approves it on chain to
 *   make game moves for one yeti for a limited time, so playing does not prompt on every move.
 *   It cannot do anything except call the game for that yeti.
 *
 * Browser-only: this module uses `window`, WebAuthn and localStorage.
 */
import type { Signer } from "@mysten/sui/cryptography";
import { Ed25519Keypair } from "@mysten/sui/keypairs/ed25519";
import {
  BrowserPasskeyProvider,
  PasskeyKeypair,
  findCommonPublicKey,
  type BrowserPasswordProviderOptions,
} from "@mysten/sui/keypairs/passkey";
import { fromBase64, toBase64 } from "@mysten/sui/utils";

const WALLET_KEY = "yeti-life:wallet:v2";
const PLAY_KEY = "yeti-life:play-key:v2";

export type Wallet = {
  /** A "dev" wallet is a plain key in this browser, offered only in development builds. */
  kind: "passkey" | "dev";
  address: string;
  signer: Signer;
};

type Stored =
  | { kind: "passkey"; publicKey: string; credentialId?: string }
  | { kind: "dev"; secretKey: string };

/** A reason passkeys cannot be used on this page, or null if they can. */
export function passkeyProblem(): string | null {
  if (typeof window === "undefined" || !window.PublicKeyCredential) {
    return "This browser does not support passkeys.";
  }
  if (/^[0-9.]+$|:/.test(window.location.hostname)) {
    const port = window.location.port ? `:${window.location.port}` : "";
    return `Passkeys are tied to a site name, and this page was opened by number. Open http://localhost${port} instead.`;
  }
  return null;
}

function provider(): BrowserPasskeyProvider {
  return new BrowserPasskeyProvider("Yeti Life", {
    rp: { id: window.location.hostname },
    // Leave the choice of authenticator to the player: this device, a phone or a security key.
    authenticatorSelection: { authenticatorAttachment: undefined },
  } as BrowserPasswordProviderOptions);
}

function save(stored: Stored) {
  localStorage.setItem(WALLET_KEY, JSON.stringify(stored));
}

function fromStored(stored: Stored): Wallet {
  if (stored.kind === "dev") {
    const signer = Ed25519Keypair.fromSecretKey(stored.secretKey);
    return { kind: "dev", address: signer.toSuiAddress(), signer };
  }
  const signer = new PasskeyKeypair(
    fromBase64(stored.publicKey),
    provider(),
    stored.credentialId ? fromBase64(stored.credentialId) : undefined,
  );
  return { kind: "passkey", address: signer.toSuiAddress(), signer };
}

/** The wallet this browser already knows about, if any. Never prompts. */
export function loadWallet(): Wallet | null {
  try {
    const raw = localStorage.getItem(WALLET_KEY);
    return raw ? fromStored(JSON.parse(raw) as Stored) : null;
  } catch {
    return null;
  }
}

/** Create a new passkey and the wallet that goes with it. Shows the device's passkey prompt. */
export async function createPasskeyWallet(): Promise<Wallet> {
  const signer = await PasskeyKeypair.getPasskeyInstance(provider());
  const credentialId = signer.getCredentialId();
  const stored: Stored = {
    kind: "passkey",
    publicKey: toBase64(signer.getPublicKey().toRawBytes()),
    credentialId: credentialId ? toBase64(credentialId) : undefined,
  };
  save(stored);
  return fromStored(stored);
}

/**
 * Find a wallet created earlier, on this device or a synced one. A passkey only reveals its
 * public key when it is created, so the wallet is worked out from two signatures: each one
 * narrows the candidates, and exactly one public key fits both. That is why it prompts twice.
 */
export async function recoverPasskeyWallet(): Promise<Wallet> {
  const passkeys = provider();
  const encode = (text: string) => new TextEncoder().encode(text);
  const first = await PasskeyKeypair.signAndRecover(passkeys, encode("Yeti Life sign-in, step 1 of 2"));
  const second = await PasskeyKeypair.signAndRecover(passkeys, encode("Yeti Life sign-in, step 2 of 2"));
  const publicKey = findCommonPublicKey(first, second);
  const stored: Stored = { kind: "passkey", publicKey: toBase64(publicKey.toRawBytes()) };
  save(stored);
  return fromStored(stored);
}

/** A throwaway wallet for development and automated checks, where no one can answer a passkey prompt. */
export function createDevWallet(): Wallet {
  const stored: Stored = { kind: "dev", secretKey: Ed25519Keypair.generate().getSecretKey() };
  save(stored);
  return fromStored(stored);
}

/** Forget the wallet and play key in this browser. The passkey itself stays on the device. */
export function forgetWallet() {
  localStorage.removeItem(WALLET_KEY);
  localStorage.removeItem(PLAY_KEY);
}

/** This browser's play key, created the first time it is needed. */
export function loadPlayKey(): Ed25519Keypair {
  const saved = localStorage.getItem(PLAY_KEY);
  if (saved) {
    try {
      return Ed25519Keypair.fromSecretKey(saved);
    } catch {
      // Fall through and replace an unreadable key.
    }
  }
  const fresh = Ed25519Keypair.generate();
  localStorage.setItem(PLAY_KEY, fresh.getSecretKey());
  return fresh;
}

/** Passkey prompts fail in a handful of ordinary ways. Say which, in plain words. */
export function describeWalletError(error: unknown): string {
  const name = error instanceof Error ? error.name : "";
  const message = error instanceof Error ? error.message : String(error);
  if (name === "NotAllowedError") return "The passkey prompt was closed before it finished. Try again.";
  if (name === "InvalidStateError") return "This device already has a Yeti Life passkey. Use “I already have one”.";
  if (name === "SecurityError") return passkeyProblem() ?? "This page is not allowed to use passkeys.";
  if (/common public key|no common/i.test(message)) {
    return "Those two sign-ins did not match one wallet. Pick the same passkey both times.";
  }
  return "The passkey could not be used. Try again.";
}
