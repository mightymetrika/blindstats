import Link from "next/link";
import {notFound} from "next/navigation";
import {createClient} from "@supabase/supabase-js";
import type {Metadata} from "next";
import {getSupabaseConfig} from "@/lib/supabase/config";
import {validProjectSlug,type PublicProject} from "@/lib/portfolio/projects";
import {ProjectView} from "@/components/portfolio/ProjectView";

export const dynamic="force-dynamic";
export const metadata:Metadata={title:"Research project | blindstats",robots:{index:false,follow:false}};
export default async function PublicProjectPage({params}:{params:Promise<{slug:string}>}){
  const slug=(await params).slug.toLowerCase();
  if(!validProjectSlug(slug))notFound();
  const {url,publishableKey}=getSupabaseConfig();
  const client=createClient(url,publishableKey,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:(input,init)=>fetch(input,{...init,cache:"no-store"})}});
  const {data,error}=await client.rpc("get_public_research_project_v1",{p_slug:slug});
  if(error)throw new Error("Unable to load research project.");
  if(!data)notFound();
  return <main className="mx-auto min-h-screen w-full max-w-3xl px-6 py-12"><Link href="/" className="mb-6 inline-block text-sm font-medium text-black/60 dark:text-white/60">blindstats</Link><ProjectView project={data as PublicProject}/></main>;
}
