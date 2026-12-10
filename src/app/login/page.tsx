import Link from "next/link";

import { BrandLink } from "@/components/brand/BrandLink";

import { login, signup } from "./actions";

type LoginPageProps = {
  searchParams: Promise<{ reset?: string; mode?: string }>;
};

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const { reset, mode } = await searchParams;
  const creating = mode === "signup";
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md items-center px-6 py-12">
      <section className="w-full rounded-2xl border border-black/10 p-6 shadow-sm dark:border-white/15">
        <BrandLink />
        <h1 className="mt-2 text-2xl font-semibold">{creating ? "Create account" : "Sign in"}</h1>
        <p className="mt-2 text-sm text-black/60 dark:text-white/60">
          {creating ? "Create your BlindStats account." : "Sign in to work with persistent Studies."}
        </p>

        {!creating && reset === "success" ? (
          <p className="mt-5 rounded-lg border border-black/15 p-3 text-sm dark:border-white/20" role="status">
            Your password has been updated. Sign in with your new password.
          </p>
        ) : null}

        <form className="mt-6 space-y-4" action={creating ? signup : login}>
          {creating ? (
            <div>
              <label className="text-sm font-medium" htmlFor="displayName">Display name</label>
              <input className="mt-1 w-full rounded-lg border border-black/15 bg-transparent px-3 py-2 outline-none focus:border-black/40 dark:border-white/20 dark:focus:border-white/50" id="displayName" name="displayName" type="text" autoComplete="name" maxLength={100} />
            </div>
          ) : null}

          <div>
            <label className="text-sm font-medium" htmlFor="email">Email</label>
            <input className="mt-1 w-full rounded-lg border border-black/15 bg-transparent px-3 py-2 outline-none focus:border-black/40 dark:border-white/20 dark:focus:border-white/50" id="email" name="email" type="email" autoComplete="email" required />
          </div>

          <div>
            <label className="text-sm font-medium" htmlFor="password">Password</label>
            <input className="mt-1 w-full rounded-lg border border-black/15 bg-transparent px-3 py-2 outline-none focus:border-black/40 dark:border-white/20 dark:focus:border-white/50" id="password" name="password" type="password" autoComplete={creating ? "new-password" : "current-password"} minLength={6} required />
          </div>

          {!creating ? (
            <div className="text-right">
              <Link className="text-sm font-medium underline underline-offset-4" href="/forgot-password">
                Forgot password?
              </Link>
            </div>
          ) : null}

          <div className="flex flex-wrap gap-3 pt-2">
            <button type="submit" className="flex-1 rounded-lg bg-foreground px-4 py-2 text-sm font-medium text-background">{creating ? "Create account" : "Sign in"}</button>
            <Link className="flex-1 rounded-lg border border-black/15 px-4 py-2 text-center text-sm font-medium dark:border-white/20" href={creating ? "/login" : "/login?mode=signup"}>{creating ? "Sign in" : "Create account"}</Link>
          </div>
        </form>

        <p className="mt-5 text-sm text-black/60 dark:text-white/60">
          <Link className="font-medium underline underline-offset-4" href="/policies">
            About, pricing, terms and privacy policy
          </Link>
        </p>
      </section>
    </main>
  );
}
