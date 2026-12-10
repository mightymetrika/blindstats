"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { attributionInput } from "@/lib/portfolio/projects";
import { profileInput, itemInput, itemId } from "@/lib/portfolio/model";

type State = { error: string } | null;
async function authenticatedClient() {
  const client = await createClient();
  const {data,error} = await client.auth.getClaims();
  if (error || !data?.claims?.sub) redirect("/login");
  return client;
}
function failure(error: unknown): State {
  return { error: error instanceof Error ? error.message : "Check the supplied information." };
}
function success() {
  revalidatePath("/profile");
  revalidatePath("/profile/[username]", "page");
  revalidatePath("/projects/[slug]", "page");
  redirect("/profile?saved=1");
}
export async function saveProfile(_previous: State, form: FormData): Promise<State> {
  void _previous;
  const client = await authenticatedClient();
  let input: ReturnType<typeof profileInput>;
  try { input = profileInput(form); } catch (e) { return failure(e); }
  const {error} = await client.rpc("save_my_research_profile_v1",input);
  if (error) return {error: error.code === "23505" ? "That username is unavailable." : error.code === "22023" ? "The selected username is permanent. Check your profile details." : "Unable to save profile. Check the details and try again."};
  success();
  return null;
}
export async function saveItem(_previous: State, form: FormData): Promise<State> {
  void _previous;
  const client = await authenticatedClient();
  let input: ReturnType<typeof itemInput>;
  try { input = itemInput(form); } catch (e) { return failure(e); }
  const {error} = await client.rpc("save_my_portfolio_item_v1",input);
  if (error) return {error: error.code === "22023" ? "A portfolio can contain up to 50 items." : "Unable to save this portfolio item."};
  success();
  return null;
}
export async function deleteItem(_previous: State, form: FormData): Promise<State> {
  void _previous;
  const client = await authenticatedClient();
  let id: string;
  try { id = itemId(form.get("id")); } catch (e) { return failure(e); }
  const {error} = await client.rpc("delete_my_portfolio_item_v1",{p_id:id});
  if (error) return {error:"Unable to remove this portfolio item."};
  success();
  return null;
}

export async function saveAttribution(_previous: State, form: FormData): Promise<State> {
  void _previous;
  const client=await authenticatedClient();
  let input:ReturnType<typeof attributionInput>;
  try {input=attributionInput(form);} catch(e) {return failure(e);}
  const {error}=await client.rpc("set_my_publication_attribution_v1",input);
  if(error) return {error:"Unable to save attribution. Check whether the publication is still approved."};
  success();
  return null;
}
