/**
 * What a yeti remembers, as the game sees it from the browser.
 *
 * The memories themselves are kept on Walrus, through Walrus Memory. The browser cannot ask
 * that directly, so everything here goes by way of the game's own server (see
 * server/memory.ts), which holds the key and reads the chain for itself.
 */
import type { Signer } from "@mysten/sui/cryptography";

export type Memory = {
  text: string;
  /** When it was written down, in milliseconds. */
  at: number;
  /** The Walrus blob it is stored in, once it is stored. Until then it is on its way. */
  blob: string | null;
};

/** What signing a note means, so that a signature made for anything else is no use here. */
export const noteMessage = (yetiId: string, at: number, text: string) =>
  `Yeti Life: remember this\n${yetiId.toLowerCase()}\n${at}\n${text}`;

/** Where a stored memory can be looked at on Walrus. */
export const blobUrl = (blob: string) => `https://walruscan.com/testnet/blob/${blob}`;

async function ask<T>(body: object): Promise<T> {
  const res = await fetch("/api/memory", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const answer = (await res.json()) as T & { error?: string };
  if (!res.ok) throw new Error(answer.error ?? "Memory is not answering");
  return answer;
}

let ready: Promise<boolean> | undefined;

/** Whether this server has somewhere to keep memories at all. */
export function memoryReady(): Promise<boolean> {
  ready ??= fetch("/api/memory")
    .then(async (res) => res.ok && ((await res.json()) as { ready?: boolean }).ready === true)
    .catch(() => false);
  return ready;
}

/** Moves made but not yet reported, and everyone waiting to hear that they have been. */
const made: string[] = [];
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | undefined;

async function report() {
  timer = undefined;
  const digests = made.splice(0, 12);
  if (digests.length === 0) return;
  try {
    const { remembered } = await ask<{ remembered: number }>({ op: "witness", digests });
    if (remembered > 0) listeners.forEach((listener) => listener());
  } catch (error) {
    // A memory that could not be written is lost; the move itself is on chain regardless.
    console.warn("A move was not written to memory", error);
  }
  if (made.length > 0) timer = setTimeout(report, 1500);
}

/**
 * A move has just been made: have it remembered. Only its transaction is named. The server
 * reads what happened from the chain, and writes it into the memory of every yeti it touched.
 */
export function witness(digest: string) {
  made.push(digest);
  timer ??= setTimeout(report, 1500);
}

/** Be told whenever something new has been written to memory. Returns how to stop being told. */
export function onRemembered(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/**
 * Write down something the chain does not record, in a yeti's own words. It is signed by
 * the play key, which is how the server knows the yeti's own player wrote it.
 */
export async function note(yetiId: string, text: string, signer: Signer): Promise<boolean> {
  try {
    const at = Date.now();
    const { signature } = await signer.signPersonalMessage(new TextEncoder().encode(noteMessage(yetiId, at, text)));
    await ask({ op: "note", yeti: yetiId, text, at, signature });
    listeners.forEach((listener) => listener());
    return true;
  } catch (error) {
    console.warn("A note was not written to memory", error);
    return false;
  }
}

/** What a yeti remembers, and how its newest memories are getting on. */
export type Recalled = {
  memories: Memory[];
  /** How many of its memories are still waiting to be stored on Walrus. */
  waiting: number;
  /** True when Walrus Memory has lately failed to store some of them. They are kept and sent again. */
  busy: boolean;
};

/**
 * What a yeti remembers. With nothing asked `about`, the latest things first; asked about
 * something, the memories that have most to do with it.
 */
export function recall(yetiId: string, about?: string, limit = 20): Promise<Recalled> {
  return ask<Recalled>({ op: "recall", yeti: yetiId, query: about, limit });
}
