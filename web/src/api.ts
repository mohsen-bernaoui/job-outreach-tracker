import { useCallback, useEffect, useState } from "react";

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export async function api<T = void>(method: string, path: string, body?: unknown): Promise<T> {
  const form = body instanceof FormData;
  const response = await fetch(`/api${path}`, {
    method,
    headers: body && !form ? { "content-type": "application/json" } : undefined,
    body: form ? body : body ? JSON.stringify(body) : undefined,
  }).catch(() => {
    throw new ApiError("The server cannot be reached", 0);
  });
  const data = response.headers.get("content-type")?.includes("json") ? await response.json() : undefined;
  if (!response.ok) {
    if (response.status === 401 && !path.startsWith("/auth/")) window.location.assign("/");
    throw new ApiError(data?.message ?? "Something went wrong", response.status);
  }
  return data as T;
}

export function upload(file: File) {
  const form = new FormData();
  form.append("file", file);
  return form;
}

/** Loads a resource; `reload` fetches it again. */
export function useLoad<T>(path: string, everyMs?: number) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState("");
  const reload = useCallback(
    () =>
      api<T>("GET", path)
        .then((value) => {
          setData(value);
          setError("");
        })
        .catch((e: Error) => setError(e.message)),
    [path],
  );
  useEffect(() => {
    void reload();
    if (!everyMs) return;
    const timer = setInterval(reload, everyMs);
    return () => clearInterval(timer);
  }, [reload, everyMs]);
  return { data, error, reload };
}

export type Status = "new" | "queued" | "sent" | "opened" | "replied" | "opted_out";
export type Company = { _id: string; name: string; email: string; city: string; position: string; status: Status };
export type Template = { _id: string; name: string; subject: string; body: string };
export type Campaign = {
  _id: string;
  name: string;
  status: "paused" | "running" | "done";
  total: number;
  sent: number;
  failed: number;
  opened: number;
};
export type Me = { email: string; senderName: string; dailyLimit: number; resume: string | null };
export type Overview = { counts: Record<Status, number>; today: number; dailyLimit: number; running: number };

export const STATUS_LABEL: Record<Status, string> = {
  new: "Not contacted",
  queued: "Queued",
  sent: "Sent",
  opened: "Opened",
  replied: "Replied",
  opted_out: "Do not contact",
};
