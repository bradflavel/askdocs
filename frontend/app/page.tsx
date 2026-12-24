import Link from "next/link";

import { PublicFooter } from "@/components/public-footer";
import { PublicHeader } from "@/components/public-header";
import { SignedInRedirect } from "@/components/signed-in-redirect";
import { buttonClass } from "@/lib/button";

const STEPS = [
  {
    title: "Upload a document",
    body: "Add a PDF or Word file of up to 50MB. AskDocs reads it and gets it ready for questions.",
  },
  {
    title: "Ask a question",
    body: "Type it the way you'd ask a person. If the answer isn't in your document, AskDocs says so.",
  },
  {
    title: "Check the source",
    body: "Click a citation to read the passage behind it. For PDFs, you see the page too.",
  },
];

export default function LandingPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <SignedInRedirect />
      <PublicHeader />

      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-10 sm:py-16">
        <h1 className="text-balance text-3xl font-semibold tracking-tight sm:text-5xl">
          Ask your documents questions, and check the answers
        </h1>
        <p className="mt-4 max-w-xl text-neutral-600 sm:text-lg dark:text-neutral-400">
          Upload a file and ask about it. Answers link to the passages they came
          from, so you don&apos;t have to take them on trust.
        </p>
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <Link href="/register" className={buttonClass()}>
            Create an account
          </Link>
          <Link href="/login" className={buttonClass("secondary")}>
            Sign in
          </Link>
        </div>

        {/* Placeholder: put the image in frontend/public and swap this div for
            an <Image>. The box is 16:9, so a 16:9 image won't shift the page. */}
        <div className="mt-10 flex aspect-video items-center justify-center rounded-lg border border-neutral-200 bg-neutral-100 text-sm text-neutral-500 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-400">
          Screenshot coming soon
        </div>

        <h2 className="mt-12 text-xl font-semibold">How it works</h2>
        <ol className="mt-4 grid gap-6 sm:grid-cols-3">
          {STEPS.map((step, i) => (
            <li key={step.title}>
              <div className="flex items-baseline gap-2 font-medium">
                <span className="text-blue-600 dark:text-blue-400">{i + 1}</span>
                {step.title}
              </div>
              <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
                {step.body}
              </p>
            </li>
          ))}
        </ol>
      </main>

      <footer className="px-4 py-8">
        <PublicFooter />
      </footer>
    </div>
  );
}
