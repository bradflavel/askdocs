const BASE =
  "inline-flex items-center justify-center rounded font-medium transition-colors disabled:opacity-50";

const OUTLINE =
  "border border-neutral-300 bg-white text-neutral-700 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200";

const VARIANTS = {
  primary:
    "bg-neutral-900 text-white hover:bg-neutral-800 dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-neutral-200",
  secondary: `${OUTLINE} hover:bg-neutral-100 dark:hover:bg-neutral-800`,
  destructive: "bg-red-600 text-white hover:bg-red-700",
  // For delete buttons repeated down a list, where solid red would be too loud.
  destructiveOutline: `${OUTLINE} hover:border-red-600 hover:text-red-600 dark:hover:border-red-400 dark:hover:text-red-400`,
};

const SIZES = {
  sm: "h-8 px-2.5 text-xs",
  md: "h-10 px-4 text-sm",
};

/** Shared button classes, for both <button> and links styled as buttons. */
export function buttonClass(
  variant: keyof typeof VARIANTS = "primary",
  size: keyof typeof SIZES = "md",
): string {
  return `${BASE} ${VARIANTS[variant]} ${SIZES[size]}`;
}
