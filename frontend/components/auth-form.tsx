"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Brand } from "@/components/brand";
import { PublicFooter } from "@/components/public-footer";
import { PublicHeader } from "@/components/public-header";
import { login, register, setToken } from "@/lib/api";
import { buttonClass } from "@/lib/button";

type Mode = "login" | "register";

/** Shared by /login and /register, which differ only in the starting mode. */
export function AuthForm({ initialMode }: { initialMode: Mode }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mode, setMode] = useState<Mode>(initialMode);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (mode === "register") {
        await register(email, password);
      }
      const res = await login(email, password);
      setToken(res.access_token);
      router.push("/library");
    } catch (err) {
      setError(err instanceof Error ? err.message : "unknown error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col">
      <PublicHeader />

      <main className="flex flex-1 items-center justify-center px-4 py-10">
        <div className="w-full max-w-sm">
          <div className="mb-8 text-center">
            <Brand size="lg" />
            <p className="mt-2 text-sm text-neutral-600 dark:text-neutral-400">
              Ask grounded questions about your documents.
              <br />
              Streamed answers with inline citations.
            </p>
          </div>

          <div className="rounded-lg border border-neutral-200 bg-white p-6 shadow-sm dark:border-neutral-800 dark:bg-neutral-900">
            <h1 className="mb-5 text-lg font-semibold">
              {mode === "login" ? "Sign in" : "Create your account"}
            </h1>
            <form onSubmit={onSubmit} className="space-y-3">
              <input
                type="email"
                required
                placeholder="Email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="h-10 w-full rounded border border-neutral-300 bg-white px-3 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100 dark:placeholder:text-neutral-500"
              />
              <input
                type="password"
                required
                placeholder="Password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="h-10 w-full rounded border border-neutral-300 bg-white px-3 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100 dark:placeholder:text-neutral-500"
              />
              {error && (
                <p className="text-sm text-red-600 dark:text-red-400">
                  {error}
                </p>
              )}
              <button
                type="submit"
                disabled={busy}
                className={`w-full ${buttonClass()}`}
              >
                {busy ? "..." : mode === "login" ? "Sign in" : "Create account"}
              </button>
            </form>
            <div className="mt-4 text-center text-sm text-neutral-600 dark:text-neutral-400">
              {mode === "login" ? "New here? " : "Already have an account? "}
              <button
                type="button"
                onClick={() =>
                  setMode(mode === "login" ? "register" : "login")
                }
                className="font-medium text-neutral-900 underline hover:no-underline dark:text-neutral-100"
              >
                {mode === "login" ? "Create an account" : "Sign in"}
              </button>
            </div>
          </div>

          <div className="mt-6">
            <PublicFooter />
          </div>
        </div>
      </main>
    </div>
  );
}
