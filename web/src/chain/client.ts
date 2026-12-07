import { SuiGraphQLClient } from "@mysten/sui/graphql";
import { SuiGrpcClient } from "@mysten/sui/grpc";
import { GRAPHQL_URL, GRPC_URL, NETWORK } from "../config";

/** Reads of current state and all transaction execution go through a full node over gRPC. */
export const client = new SuiGrpcClient({ network: NETWORK, baseUrl: GRPC_URL });

/**
 * History queries go through the GraphQL service. A full node only keeps a recent window of
 * checkpoints, and a filtered event scan that runs past that window fails outright.
 */
export const historyClient = new SuiGraphQLClient({ network: NETWORK, url: GRAPHQL_URL });
