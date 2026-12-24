import Link from "next/link";

import { Brand } from "@/components/brand";
import { ThemeToggle } from "@/components/theme-toggle";

/** Top bar for the signed-out pages. Signed-in pages use AppHeader. */
export function PublicHeader() {
  return (
    <header className="flex h-14 items-center justify-between border-b border-neutral-200 bg-white px-4 dark:border-neutral-800 dark:bg-neutral-900">
      <Link href="/" className="rounded transition-opacity hover:opacity-80">
        <Brand />
      </Link>
      <ThemeToggle />
    </header>
  );
}
