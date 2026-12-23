"use client";

import { useCallback } from "react";
import { useRouter } from "next/navigation";
import type { App, Stack, Vendor } from "./types";

export type ApiReply = {
  ok?: boolean;
  error?: string;
  items?: Vendor[];
  stacks?: Stack[];
  applications?: App[];
};

/** fetch-wrapper voor de eigen API-routes: stuurt door naar /login bij een verlopen sessie. */
export function useApi() {
  const router = useRouter();
  return useCallback(
    async (url: string, init?: RequestInit): Promise<ApiReply> => {
      const res = await fetch(url, { ...init, headers: { "content-type": "application/json" } });
      if (res.status === 401) {
        router.replace("/login");
        throw new Error("Sessie verlopen. Log opnieuw in.");
      }
      const data = (await res.json().catch(() => ({}))) as ApiReply;
      if (!res.ok || data.ok !== true) throw new Error(data.error ?? "Er ging iets mis.");
      return data;
    },
    [router],
  );
}
