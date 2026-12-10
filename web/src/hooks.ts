import type { Signer } from "@mysten/sui/cryptography";
import type { Transaction } from "@mysten/sui/transactions";
import { useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useState } from "react";
import {
  fetchGifts,
  fetchHomestead,
  fetchJournal,
  fetchQuestLog,
  fetchKit,
  fetchKombat,
  fetchNeighbours,
  fetchRoom,
  fetchYetisById,
  fetchSuiBalance,
  fetchTown,
  fetchWalletGear,
  fetchYeti,
} from "./chain/queries";
import { fetchTokenBalance, type Token } from "./chain/defi";
import { onRemembered, recall, witness } from "./chain/memory";
import { executeAsWallet, executeSponsored, friendlyError, type MoveResult } from "./chain/session";
import { TOWNS } from "./config";
import { toast } from "./ui/kit";

/** The current time, refreshed on an interval, for countdowns and the live chill bar. */
export function useNow(intervalMs = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
}

export function useTown(townId: string) {
  return useQuery({
    queryKey: ["town", townId],
    queryFn: () => fetchTown(townId),
    refetchInterval: 20_000,
  });
}

/** The yeti owned by `owner` in a town. Idle until there is a wallet to look up. */
export function useYeti(townId: string, owner: string | undefined) {
  return useQuery({
    queryKey: ["yeti", townId, owner],
    queryFn: () => fetchYeti(townId, owner!),
    enabled: owner !== undefined,
    refetchInterval: 45_000,
  });
}

/**
 * The wallet's yeti in every town, in the order the towns are listed. A wallet has a
 * separate yeti in each town, so this is how the game knows where a player already lives.
 * It asks the same questions as `useYeti`, so nothing is fetched twice.
 */
export function useYetisInTowns(owner: string | undefined) {
  return useQueries({
    queries: TOWNS.map((town) => ({
      queryKey: ["yeti", town.id, owner],
      queryFn: () => fetchYeti(town.id, owner!),
      enabled: owner !== undefined,
      refetchInterval: 45_000,
    })),
  });
}

export function useNeighbours(townId: string, enabled: boolean) {
  return useQuery({
    queryKey: ["neighbours", townId],
    queryFn: () => fetchNeighbours(townId),
    enabled,
    refetchInterval: 30_000,
  });
}

/** What a yeti has built at home: its furniture and the add-ons outside its den. */
export function useHomestead(yetiId: string) {
  return useQuery({
    queryKey: ["homestead", yetiId],
    queryFn: () => fetchHomestead(yetiId),
    refetchInterval: 60_000,
  });
}

/** What a yeti has been up to: its whereabouts, and its record of visits and races. */
export function useJournal(yetiId: string) {
  return useQuery({
    queryKey: ["journal", yetiId],
    queryFn: () => fetchJournal(yetiId),
    refetchInterval: 60_000,
  });
}

/** A yeti's day streak, and which quests and missions it has been paid for. */
export function useQuestLog(yetiId: string) {
  return useQuery({
    queryKey: ["quests", yetiId],
    queryFn: () => fetchQuestLog(yetiId),
    refetchInterval: 60_000,
  });
}

/**
 * Send a move in the background. It is for the small things a yeti does all the time, such
 * as turning up somewhere or stopping for a chat: they go on chain like every other move,
 * but nothing on screen waits for them, and one that fails is simply dropped.
 */
export function useQuietMoves(playKey: Signer): (tx: Transaction, memorable?: boolean) => void {
  const queryClient = useQueryClient();
  return useCallback(
    (tx, memorable = false) => {
      executeSponsored(tx, playKey).then(
        (result) => {
          // Turning up somewhere is not worth remembering; stopping to greet someone is.
          if (memorable) witness(result.digest);
          void queryClient.invalidateQueries({ queryKey: ["journal"] });
          void queryClient.invalidateQueries({ queryKey: ["quests"] });
        },
        (error) => console.warn("A background move did not go through", error),
      );
    },
    [queryClient, playKey],
  );
}

/**
 * What a yeti remembers: the latest things first, or, asked `about` something, what has most
 * to do with it. Read again whenever something new is written down.
 */
export function useMemories(yetiId: string | undefined, about?: string, enabled = true) {
  const queryClient = useQueryClient();
  useEffect(
    () => onRemembered(() => void queryClient.invalidateQueries({ queryKey: ["memories"] })),
    [queryClient],
  );
  return useQuery({
    queryKey: ["memories", yetiId, about ?? ""],
    queryFn: () => recall(yetiId!, about, about ? 8 : 30),
    enabled: Boolean(yetiId) && enabled,
    // A memory takes a minute or so to reach Walrus, so the list is read again to see it land.
    refetchInterval: about ? false : 30_000,
    staleTime: 10_000,
    retry: false,
  });
}

/** A race room, read again every second or so while it is of interest. */
export function useRoom(roomId: string | null) {
  return useQuery({
    queryKey: ["room", roomId],
    queryFn: () => fetchRoom(roomId!),
    enabled: roomId !== null,
    refetchInterval: 1500,
  });
}

/** Yetis by ID, for riders that may live in another town. They are read once: looks do not change. */
export function useYetisById(ids: string[]) {
  const key = [...ids].sort().join(",");
  return useQuery({
    queryKey: ["yetis", key],
    queryFn: () => fetchYetisById(ids),
    enabled: ids.length > 0,
    staleTime: 60_000,
  });
}

/** A yeti's fighting record. */
export function useKombat(yetiId: string) {
  return useQuery({ queryKey: ["kombat", yetiId], queryFn: () => fetchKombat(yetiId), refetchInterval: 60_000 });
}

/** What a yeti has with it and has on: its scarves, jackets and boards. */
export function useKit(yetiId: string) {
  return useQuery({ queryKey: ["kit", yetiId], queryFn: () => fetchKit(yetiId), refetchInterval: 60_000 });
}

/** The scarves, jackets and boards lying in a wallet, held by no yeti. */
export function useWalletGear(owner: string) {
  return useQuery({ queryKey: ["kit", "wallet", owner], queryFn: () => fetchWalletGear(owner), refetchInterval: 60_000 });
}

/** Unopened gifts held by a yeti. */
export function useGifts(yetiId: string) {
  return useQuery({
    queryKey: ["gifts", yetiId],
    queryFn: () => fetchGifts(yetiId),
    refetchInterval: 30_000,
  });
}

/** The wallet's real SUI, in MIST. Checked often, so money that arrives shows up by itself. */
export function useSuiBalance(owner: string) {
  return useQuery({
    queryKey: ["sui", owner],
    queryFn: () => fetchSuiBalance(owner),
    refetchInterval: 15_000,
  });
}

/**
 * A wallet's holding of one token, in its smallest units. Filed under the same heading as the
 * SUI balance, so anything that refreshes one refreshes them all.
 */
export function useTokenBalance(owner: string, token: Token) {
  return useQuery({
    queryKey: ["sui", owner, token.type],
    queryFn: () => fetchTokenBalance(owner, token),
    refetchInterval: 20_000,
  });
}

/**
 * Send a transaction. By default it is a game move: signed by the play key, silently, with the
 * game paying the fee. Pass the wallet as `signer` for the few moves only the owner may make,
 * which shows the passkey prompt. Pass "wallet" as `paidBy` for anything that moves the
 * player's own SUI: the wallet then pays its own fee and the game's sponsor is not involved.
 */
export type RunMove = (
  label: string,
  tx: Transaction,
  signer?: Signer,
  paidBy?: "game" | "wallet",
) => Promise<MoveResult | null>;

/**
 * Sends moves one at a time. `busy` holds the label of the move in flight so the matching
 * button can show a spinner while every other action is held back.
 */
export function useMoves(playKey: Signer): { busy: string | null; run: RunMove } {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);

  const run = useCallback<RunMove>(
    async (label, tx, signer, paidBy = "game") => {
      setBusy(label);
      try {
        // Only a signer handed in on purpose, never the play key, may spend the wallet's SUI.
        if (paidBy === "wallet" && !signer) throw new Error("A wallet payment needs the wallet to sign it");
        const result =
          paidBy === "wallet" && signer
            ? await executeAsWallet(tx, signer)
            : await executeSponsored(tx, signer ?? playKey);
        // Every move the game makes is remembered by the yetis it touched (see chain/memory.ts).
        if (paidBy !== "wallet") witness(result.digest);
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ["yeti"] }),
          queryClient.invalidateQueries({ queryKey: ["homestead"] }),
          queryClient.invalidateQueries({ queryKey: ["journal"] }),
          queryClient.invalidateQueries({ queryKey: ["quests"] }),
          queryClient.invalidateQueries({ queryKey: ["kombat"] }),
          queryClient.invalidateQueries({ queryKey: ["kit"] }),
          queryClient.invalidateQueries({ queryKey: ["room"] }),
          queryClient.invalidateQueries({ queryKey: ["offers"] }),
          queryClient.invalidateQueries({ queryKey: ["town"] }),
          queryClient.invalidateQueries({ queryKey: ["gifts"] }),
          queryClient.invalidateQueries({ queryKey: ["neighbours"] }),
          queryClient.invalidateQueries({ queryKey: ["sui"] }),
        ]);
        return result;
      } catch (error) {
        console.error(error);
        toast(friendlyError(error), "bad");
        // A refused move may mean this device's approval ran out; re-read the yeti to find out.
        void queryClient.invalidateQueries({ queryKey: ["yeti"] });
        return null;
      } finally {
        setBusy(null);
      }
    },
    [queryClient, playKey],
  );

  return { busy, run };
}
