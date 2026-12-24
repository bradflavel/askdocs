/** Attribution line shown on the signed-out pages. */
export function PublicFooter() {
  return (
    <p className="text-center text-xs text-neutral-500 dark:text-neutral-400">
      A portfolio project by Brad Flavel ·{" "}
      <a
        href="https://github.com/bradflavel/askdocs"
        target="_blank"
        rel="noreferrer"
        className="underline hover:text-neutral-900 dark:hover:text-neutral-100"
      >
        source on GitHub
      </a>
    </p>
  );
}
