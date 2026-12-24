type Props = {
  title: string;
  children: React.ReactNode;
};

/** Card shown in place of a list that has nothing in it yet. */
export function EmptyState({ title, children }: Props) {
  return (
    <div className="rounded-lg border border-neutral-200 bg-white px-6 py-10 text-center dark:border-neutral-800 dark:bg-neutral-900">
      <p className="font-medium text-neutral-800 dark:text-neutral-100">
        {title}
      </p>
      <div className="mx-auto mt-2 max-w-md text-sm text-neutral-600 dark:text-neutral-400">
        {children}
      </div>
    </div>
  );
}
