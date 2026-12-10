import Link from "next/link";
import { redirect } from "next/navigation";
import { BrandLink } from "@/components/brand/BrandLink";
import { createClient } from "@/lib/supabase/server";

const features = [
  { name: "Blinding & analysis locking", path: "M3 3l18 18 M10.6 10.6a2 2 0 002.8 2.8 M6.7 6.7C4.1 8.3 2 12 2 12s3.6 7 10 7c1.7 0 3.2-.5 4.5-1.3 M10 5.2c.6-.1 1.3-.2 2-.2 6.4 0 10 7 10 7s-1 2-2.7 3.8" },
  { name: "Random assignment", path: "M3 6h3c4 0 5 12 9 12h6 M17 14l4 4-4 4 M3 18h3c1.6 0 2.7-2 3.7-4.1 M13 8c.7-1.2 1.3-2 3-2h5 M17 2l4 4-4 4" },
  { name: "Secure file sharing", path: "M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11z M8.5 12l2.3 2.3 4.7-4.7" },
  { name: "Data collection", path: "M9 4H6a2 2 0 00-2 2v14a2 2 0 002 2h12a2 2 0 002-2V6a2 2 0 00-2-2h-3 M9 2h6v5H9z M8 11h8 M8 15h8 M8 19h5" },
  { name: "Researcher profiles", path: "M16 21v-2a4 4 0 00-4-4H6a4 4 0 00-4 4v2 M9 3a4 4 0 100 8 4 4 0 000-8 M22 21v-2a4 4 0 00-3-3.9 M17 3.2a4 4 0 010 7.6" },
  { name: "Public research projects", path: "M12 2a10 10 0 100 20 10 10 0 000-20z M2 12h20 M12 2c-6 6-6 14 0 20 M12 2c6 6 6 14 0 20" },
];

export default async function Home() {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  if (!error && data?.claims?.sub) redirect("/studies");

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-5xl flex-col px-6 py-8 sm:px-10">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-black/10 pb-5 dark:border-white/15">
        <BrandLink />
        <Link href="/login" className="rounded-lg border border-black/15 px-4 py-2 text-sm font-medium dark:border-white/20">Sign in</Link>
      </header>
      <section aria-labelledby="hero-heading" className="mx-auto max-w-3xl py-16 text-center sm:py-24">
        <h1 id="hero-heading" className="text-4xl font-semibold tracking-tight sm:text-5xl">Your research management system.</h1>
        <p className="mx-auto mt-5 max-w-2xl text-lg leading-relaxed text-black/65 dark:text-white/65">Design, conduct and share rigorous research with transparent project history, auditable workflows and controlled disclosure.</p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Link href="/login?mode=signup" className="rounded-lg bg-foreground px-6 py-3 text-sm font-medium text-background">Get started</Link>
          <Link href="/login" className="rounded-lg border border-black/15 px-6 py-3 text-sm font-medium dark:border-white/20">Sign in</Link>
        </div>
        <p className="mt-4 text-sm text-black/60 dark:text-white/60">Free to get started.</p>
        <Link href="/policies" className="mt-2 inline-block text-xs text-black/60 underline underline-offset-4 dark:text-white/60">Hosted research preview · Synthetic data only</Link>
      </section>
      <section aria-label="Research workflows" className="grid grid-cols-1 gap-px overflow-hidden rounded-2xl border border-black/10 bg-black/10 sm:grid-cols-2 dark:border-white/15 dark:bg-white/15">
        {features.map(({ name, path }) => (
          <div key={name} className="flex items-center gap-3 bg-background p-5 sm:p-6">
            <svg aria-hidden="true" viewBox="0 0 24 24" className="h-6 w-6 shrink-0" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round"><path d={path} /></svg>
            <h2 className="text-base font-medium">{name}</h2>
          </div>
        ))}
      </section>
      <footer className="mt-auto flex flex-wrap justify-center gap-x-6 gap-y-2 pt-10 pb-3 text-sm text-black/60 dark:text-white/60">
        <Link href="/policies" className="hover:underline">About</Link>
        <Link href="/policies#membership" className="hover:underline">Pricing</Link>
        <Link href="/policies#terms" className="hover:underline">Terms</Link>
        <Link href="/policies#privacy" className="hover:underline">Privacy</Link>
      </footer>
    </main>
  );
}
