import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@supabase/supabase-js";
import type { Metadata } from "next";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { validUsername, type PublicProfile } from "@/lib/portfolio/model";
import { ContributionCards } from "@/components/portfolio/ProjectView";
import type { PublicContribution } from "@/lib/portfolio/projects";
import { ProfileView } from "@/components/portfolio/ProfileView";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {title:"Research profile | blindstats",robots:{index:false,follow:false}};
export default async function PublicProfilePage({params}: {params: Promise<{username:string}>}) {
  const {username} = await params;
  const normalized = username.toLowerCase();
  if (!validUsername(normalized)) notFound();
  const {url,publishableKey} = getSupabaseConfig();
  // Intentionally never use the visitor's session or a service-role credential.
  const client = createClient(url,publishableKey,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:(input,init)=>fetch(input,{...init,cache:"no-store"})}});
  const {data,error} = await client.rpc("get_public_research_profile_v1",{p_username:normalized});
  if (error) throw new Error("Unable to load research profile.");
  if (!data) notFound();
  const contributions=await client.rpc("get_public_research_contributions_v1",{p_username:normalized});
  if(contributions.error||!contributions.data)throw new Error("Unable to load research contributions.");
  return <main className="mx-auto min-h-screen w-full max-w-3xl px-6 py-12">
    <Link href="/" className="mb-6 inline-block text-sm font-medium text-black/60 dark:text-white/60">blindstats</Link>
    <ProfileView profile={data as PublicProfile}/><div className="mt-8"><ContributionCards items={contributions.data as PublicContribution[]}/></div>
  </main>;
}
