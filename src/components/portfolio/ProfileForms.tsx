"use client";

import { startTransition, useActionState, useRef, useState, type FormEvent, type ReactNode } from "react";
import { categories, type PrivateProfile, type PrivateItem } from "@/lib/portfolio/model";
import { saveProfile, saveItem, deleteItem } from "@/app/profile/actions";

type State = { error: string } | null;
type Action = (previous: State, data: FormData) => Promise<State>;
const inputClass = "mt-1 w-full rounded-lg border border-black/15 bg-transparent px-3 py-2 outline-none focus:border-black/40 dark:border-white/20 dark:focus:border-white/50";
const buttonClass = "rounded-lg bg-foreground px-4 py-2 text-sm font-medium text-background disabled:opacity-60";
export function Form({ action, children, submit, confirm }: { action: Action; children: ReactNode; submit: string; confirm?: string }) {
  const busy = useRef(false);
  const [state, dispatch, pending] = useActionState(async (previous: State,data: FormData)=>{
    try { return await action(previous,data); } finally { busy.current=false; }
  },null);
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current || pending || (confirm && !window.confirm(confirm))) return;
    const data = new FormData(event.currentTarget);
    busy.current=true;
    startTransition(()=>dispatch(data));
  }
  return <form onSubmit={handleSubmit} action={dispatch} className="space-y-4">
    <fieldset disabled={pending} className="space-y-4">{children}<button type="submit" className={buttonClass}>{pending ? "Saving..." : submit}</button></fieldset>
    {state?.error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{state.error}</p>}
  </form>;
}
export function Field({ name, label, value = "", max, type = "text", readOnly = false, required = false, multiline = false }: { name: string; label: string; value?: string; max: number; type?: string; readOnly?: boolean; required?: boolean; multiline?: boolean }) {
  return <label className="block text-sm font-medium">{label}{multiline ? <textarea name={name} defaultValue={value} maxLength={max} className={inputClass+" min-h-24"}/> : <input name={name} type={type} defaultValue={value} maxLength={max} readOnly={readOnly} required={required} className={inputClass}/>}</label>;
}
export function ProfileForm({ profile }: { profile: PrivateProfile }) {
  return <Form action={saveProfile} submit="Save profile">
    <Field name="display_name" label="Account display name (private)" value={profile.display_name} max={100}/>
    <div className="border-t border-black/10 pt-4 dark:border-white/15">
      <h3 className="font-semibold">Public profile information</h3>
      <p className="mt-1 text-sm text-black/60 dark:text-white/60">Only publish information you have permission to share. Public content may be copied by visitors.</p>
    </div>
    <Field name="username" label="Username" value={profile.username || ""} max={30} readOnly={!!profile.username}/>
    <p className="-mt-2 text-xs text-black/60 dark:text-white/60">{profile.username ? "Your profile address is fixed." : "3–30 letters, digits, hyphens or underscores. Your username is permanent once saved."}</p>
    <Field name="public_name" label="Public name" value={profile.public_name} max={100}/>
    <Field name="headline" label="Professional headline" value={profile.headline} max={160}/>
    <Field name="affiliation" label="Affiliation" value={profile.affiliation} max={160}/>
    <Field name="biography" label="Biography" value={profile.biography} max={2000} multiline/>
    <Field name="website" label="Website (HTTPS URL)" value={profile.website || ""} max={500} type="url"/>
    <Field name="orcid" label="ORCID profile URL" value={profile.orcid || ""} max={500} type="url"/>
    <Field name="github" label="GitHub profile URL" value={profile.github || ""} max={500} type="url"/>
    <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="is_public" defaultChecked={profile.is_public} className="mt-1"/><span><strong>Make my profile public</strong><span className="block text-black/60 dark:text-white/60">Anyone with the link can view your public information and selected portfolio items. Uncheck to hide the entire profile.</span></span></label>
  </Form>;
}
export function ItemForm({ item }: { item?: PrivateItem }) {
  return <Form action={saveItem} submit={item ? "Save item" : "Add item"}>
    <input type="hidden" name="id" value={item?.id || ""}/>
    <Field name="title" label="Title" value={item?.title} max={200} required/>
    <label className="block text-sm font-medium">Category<select name="category" defaultValue={item?.category || "other"} className={inputClass}>{Object.entries(categories).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
    <Field name="description" label="Description" value={item?.description} max={2000} multiline/>
    <Field name="external_url" label="External link (optional HTTPS URL)" value={item?.external_url || ""} max={500} type="url"/>
    <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="is_public" className="mt-1" defaultChecked={item?.is_public || false}/><span>Show on my public profile</span></label>
  </Form>;
}
export function RemoveItem({ id }: { id: string }) {
  return <Form action={deleteItem} submit="Remove item" confirm="Remove this portfolio item? This cannot be undone."><input type="hidden" name="id" value={id}/></Form>;
}
export function CopyProfileLink({ username }: { username: string }) {
  const [status,setStatus] = useState("");
  async function copy() {
    try { await navigator.clipboard.writeText(new URL(`/profile/${username}`,window.location.origin).href); setStatus("Link copied."); }
    catch { setStatus("Could not copy. Open the profile and copy its address."); }
  }
  return <div><button type="button" className="rounded-lg border border-black/15 px-4 py-2 text-sm font-medium dark:border-white/20" onClick={copy}>Copy profile link</button><p role="status" className="text-xs text-black/60 dark:text-white/60">{status}</p></div>;
}
