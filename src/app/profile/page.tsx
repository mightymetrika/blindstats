import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { SignOutButton } from "@/components/SignOutButton";
import { CopyProfileLink, ItemForm, ProfileForm, RemoveItem } from "@/components/portfolio/ProfileForms";
import { AttributionForm } from "@/components/portfolio/ProjectForms";
import { ContributionCards } from "@/components/portfolio/ProjectView";
import { previewContributions, type Attribution } from "@/lib/portfolio/projects";
import { ProfileView } from "@/components/portfolio/ProfileView";
import { categories, previewProfile, type PrivateProfile } from "@/lib/portfolio/model";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Your profile | blindstats", robots: { index: false, follow: false } };
const navClass = "rounded-lg border border-black/15 px-4 py-2 text-sm font-medium dark:border-white/20";
export default async function ProfilePage({searchParams}: {searchParams: Promise<{saved?: string}>}) {
  const client = await createClient();
  const {data: claims,error: authError} = await client.auth.getClaims();
  if (authError || !claims?.claims?.sub) redirect("/login");
  const {data,error} = await client.rpc("get_my_research_profile_v1");
  if (error || !data) throw new Error("Unable to load your profile.");
  const profile = data as PrivateProfile;
  const attributionResult=await client.rpc("get_my_research_attributions_v1");
  if(attributionResult.error||!attributionResult.data)throw new Error("Unable to load your Study contributions.");
  const attributions=attributionResult.data as Attribution[];
  const {saved} = await searchParams;
  return <main className="mx-auto min-h-screen w-full max-w-5xl px-6 py-12">
    <header className="flex flex-wrap items-start justify-between gap-4">
      <div><Link href="/studies" className="text-sm font-medium text-black/60 underline underline-offset-4 dark:text-white/60">Back to Studies</Link><h1 className="mt-4 text-3xl font-semibold">Profile</h1><p className="mt-2 text-sm text-black/60 dark:text-white/60">Manage your professional identity and independent work.</p></div>
      <div className="flex flex-wrap items-center gap-2"><Link href="/membership" className={navClass}>Membership</Link><SignOutButton/></div>
    </header>
    {saved === "1" && <p role="status" className="mt-5 text-sm font-medium">Changes saved.</p>}
    <section className="mt-8 rounded-2xl border border-black/10 p-6 dark:border-white/15">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3"><h2 className="text-xl font-semibold">Account and profile</h2><span className="rounded-full border border-black/15 px-3 py-1 text-xs dark:border-white/20">{profile.is_public ? "Public" : "Private"}</span></div>
      {typeof claims.claims.email === "string" && <p className="mb-4 text-sm break-all text-black/60 dark:text-white/60">Account email: {claims.claims.email}</p>}
      <ProfileForm key={JSON.stringify({...profile,items:undefined})} profile={profile}/>
    </section>
    <section className="mt-8 rounded-2xl border border-black/10 p-6 dark:border-white/15">
      <h2 className="text-xl font-semibold">Independent work</h2>
      <p className="mt-2 text-sm text-black/60 dark:text-white/60">Add work you are independently authorized to share. Do not include confidential Study materials or participant information.</p>
      <p className="mt-1 text-xs text-black/60 dark:text-white/60">{profile.items.length} of 50 items. Items are private unless selected for your public profile.</p>
      {profile.items.map(item=><details key={item.id} className="mt-4 rounded-xl border border-black/10 p-4 dark:border-white/15"><summary className="cursor-pointer break-words font-medium">{item.title} <span className="text-xs font-normal text-black/60 dark:text-white/60">· {categories[item.category]} · {item.is_public ? "Selected for sharing" : "Private"}</span></summary><div className="mt-4 space-y-4"><ItemForm key={JSON.stringify(item)} item={item}/><RemoveItem id={item.id}/></div></details>)}
      {profile.items.length < 50 && <details className="mt-5 rounded-xl border border-black/10 p-4 dark:border-white/15"><summary className="cursor-pointer font-medium">Add independent work</summary><div className="mt-4"><ItemForm key={profile.items.length}/></div></details>}
    </section>
    <section className="mt-8 rounded-2xl border border-black/10 p-6 dark:border-white/15">
      <h2 className="text-xl font-semibold">Study contributions</h2>
      <p className="mt-2 text-sm text-black/60 dark:text-white/60">Choose whether to accept project attribution and display the approved publication on your profile. Both require your public profile to be visible.</p>
      {attributions.length===0&&<p className="mt-4 text-sm">No Study-approved contributor tags yet.</p>}
      {attributions.map(a=><details key={a.id} className="mt-4 rounded-xl border border-black/10 p-4 dark:border-white/15"><summary className="cursor-pointer break-words font-medium">{a.title} <span className="text-xs font-normal text-black/60 dark:text-white/60">· {a.status} · v{a.version}</span></summary><div className="mt-4 space-y-3 break-words"><p className="text-sm">{a.project_title} · {a.role}</p>{a.description&&<p className="whitespace-pre-wrap text-sm">{a.description}</p>}<p className="text-sm text-black/60 dark:text-white/60">{a.status!=="approved"?"This version is no longer approved.":!a.project_public?"The project is private.":!a.released?"Publication is scheduled for later.":"Publication is released."}</p>{(a.status==="approved"||a.consent)&&<AttributionForm key={JSON.stringify(a)} item={a}/>}</div></details>)}
    </section>
    <section className="mt-8 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-xl font-semibold">Profile preview</h2><p className="mt-1 text-sm text-black/60 dark:text-white/60">Saved information selected for sharing. {profile.is_public ? "Your profile is public." : "Only you can see this preview; your profile is private."}</p></div>
      {profile.username && profile.is_public && <div className="flex flex-wrap gap-2"><Link href={`/profile/${profile.username}`} prefetch={false} className={navClass}>View public profile</Link><CopyProfileLink username={profile.username}/></div>}</div>
      <ProfileView profile={previewProfile(profile)} preview/><ContributionCards items={previewContributions(attributions)} preview/>
    </section>
  </main>;
}
