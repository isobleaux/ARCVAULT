"use client";

import { useState } from "react";
import { Headphones, Loader2, Lock } from "lucide-react";

export function UnlockForm({ next }: { next: string }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/unlock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      if (res.ok) {
        window.location.replace(next);
        return;
      }
      const body = await res.json().catch(() => ({}));
      setError(body.error ?? "Couldn't unlock. Try again.");
    } catch {
      setError("Couldn't reach the app. Check your connection.");
    }
    setBusy(false);
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-neutral-950 px-4 pt-[env(safe-area-inset-top)]">
      <form onSubmit={submit} className="w-full max-w-sm rounded-2xl border border-neutral-800 bg-neutral-900/50 p-8">
        <div className="mb-6 flex flex-col items-center text-center">
          <Headphones className="mb-3 h-10 w-10 text-amber-500" />
          <h1 className="text-2xl font-bold text-white">Listen</h1>
          <p className="mt-1 text-sm text-neutral-400">Enter the password to open your library.</p>
        </div>
        <label className="relative block">
          <span className="sr-only">Password</span>
          <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-500" />
          <input
            type="password"
            autoComplete="current-password"
            autoFocus
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Password"
            className="h-12 w-full rounded-lg border border-neutral-700 bg-neutral-950 pl-10 pr-3 text-base text-white placeholder:text-neutral-500 focus:border-amber-500 focus:outline-none"
          />
        </label>
        {error && <p className="mt-3 text-sm text-red-400">{error}</p>}
        <button
          type="submit"
          disabled={busy || !password}
          className="mt-4 flex h-12 w-full items-center justify-center rounded-lg bg-amber-500 font-medium text-black transition-colors hover:bg-amber-400 disabled:opacity-50"
        >
          {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : "Unlock"}
        </button>
      </form>
    </main>
  );
}
