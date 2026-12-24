"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

import { TOKEN_KEY, isSignedIn } from "@/lib/api";

/**
 * Sends signed-in users from the landing page to their library. The token
 * is in localStorage, so the server can't do this. The inline script runs
 * before the page is painted, so a direct visit doesn't flash the landing
 * page; the effect covers in-app navigation, where inline scripts don't run.
 */
export function SignedInRedirect() {
  const router = useRouter();

  useEffect(() => {
    if (isSignedIn()) router.replace("/library");
  }, [router]);

  return (
    <script
      dangerouslySetInnerHTML={{
        __html: `if (localStorage.getItem("${TOKEN_KEY}")) location.replace("/library")`,
      }}
    />
  );
}
