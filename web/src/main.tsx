import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React, { Suspense, lazy } from "react";
import ReactDOM from "react-dom/client";
import App from "./App.tsx";
import "./index.css";

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, staleTime: 5_000 } },
});

// Development only: /?studio shows the yeti model on its own, without loading the game.
const Studio =
  import.meta.env.DEV && new URLSearchParams(window.location.search).has("studio")
    ? lazy(() => import("./dev/Studio"))
    : null;
// Development only: /?streets shows a town and its yetis without a wallet, reading the chain only.
const Streets =
  import.meta.env.DEV && new URLSearchParams(window.location.search).has("streets")
    ? lazy(() => import("./dev/Streets"))
    : null;

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    {Studio ? (
      <Suspense fallback={null}>
        <Studio />
      </Suspense>
    ) : Streets ? (
      <Suspense fallback={null}>
        <Streets />
      </Suspense>
    ) : (
      <QueryClientProvider client={queryClient}>
        <App />
      </QueryClientProvider>
    )}
  </React.StrictMode>,
);
