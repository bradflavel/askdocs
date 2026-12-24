type Props = {
  size?: "sm" | "md" | "lg";
};

const sizeClass: Record<NonNullable<Props["size"]>, string> = {
  sm: "text-sm",
  md: "text-lg",
  lg: "text-2xl",
};

/**
 * App brand mark used in the header and on the unauthenticated pages.
 * A plain text wordmark in the same blue the app uses for citations.
 */
export function Brand({ size = "md" }: Props) {
  return (
    <span
      className={`font-semibold tracking-tight text-neutral-900 dark:text-neutral-100 ${sizeClass[size]}`}
    >
      Ask<span className="text-blue-600 dark:text-blue-400">Docs</span>
    </span>
  );
}
