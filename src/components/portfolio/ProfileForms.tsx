"use client";

import { startTransition, useActionState, useRef, useState, type FormEvent, type ReactNode } from "react";
import { categories, type PrivateProfile, type PrivateItem } from "@/lib/portfolio/model";
import { saveProfile, saveItem, deleteItem } from "@/app/profile/actions";

type State = { error: string } | null;
type Action = (previous: State, data: FormData) => Promise<State>;
const inputClass = "mt-1 w-full rounded-lg border border-black/15 bg-transparent px-3 py-2 outline-none focus:border-black/40 dark:border-white/20 dark:focus:border-white/50";
const secondaryButtonClass = "rounded-lg border border-black/15 px-4 py-2 text-sm font-medium dark:border-white/20 disabled:opacity-60";
const buttonClass = "rounded-lg bg-foreground px-4 py-2 text-sm font-medium text-background disabled:opacity-60";
export function Form({ action, children, submit, confirm, onSaved, onCancel, variant = "primary" }: { action: Action; children: ReactNode; submit: string; confirm?: string; onSaved?: () => void; onCancel?: () => void; variant?: "primary" | "secondary" }) {
  const busy = useRef(false);
  const [state, dispatch, pending] = useActionState(async (previous: State,data: FormData)=>{
    try { const result = await action(previous,data); if (result && !result.error) onSaved?.(); return result; } finally { busy.current=false; }
  },null);
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current || pending || (confirm && !window.confirm(confirm))) return;
    const data = new FormData(event.currentTarget);
    busy.current=true;
    startTransition(()=>dispatch(data));
  }
  const submitButton = <button type="submit" className={variant === "secondary" ? secondaryButtonClass : buttonClass}>{pending ? "Saving..." : submit}</button>;
  return <form onSubmit={handleSubmit} action={dispatch} className="space-y-4">
    <fieldset disabled={pending} className="space-y-4">{children}{onCancel ? <div className="flex flex-wrap items-center gap-2">{submitButton}<button type="button" className={secondaryButtonClass} onClick={()=>{if(!busy.current&&!pending) onCancel();}}>Cancel</button></div> : submitButton}</fieldset>
    {state && !state.error && <span role="status" className="inline-flex rounded-md bg-green-100 px-2 py-1 text-sm font-medium text-green-900 dark:bg-green-900 dark:text-green-100">✓ Saved</span>}
    {state?.error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{state.error}</p>}
  </form>;
}
export function Field({ name, label, value = "", max, type = "text", readOnly = false, required = false, multiline = false }: { name: string; label: string; value?: string; max: number; type?: string; readOnly?: boolean; required?: boolean; multiline?: boolean }) {
  return <label className="block text-sm font-medium">{label}{multiline ? <textarea name={name} defaultValue={value} maxLength={max} className={inputClass+" min-h-24"}/> : <input name={name} type={type} defaultValue={value} maxLength={max} readOnly={readOnly} required={required} className={readOnly ? inputClass.replace("bg-transparent", "bg-black/5 text-black/70 dark:bg-white/5 dark:text-white/70") : inputClass}/>}</label>;
}
export function ProfileForm({ profile }: { profile: PrivateProfile }) {
  const [editing,setEditing]=useState(!profile.username&&!profile.public_name&&!profile.display_name);
  const [saved,setSaved]=useState(false);
  const [displayName,setDisplayName]=useState(profile.display_name);
  const [useDisplayName,setUseDisplayName]=useState(!profile.public_name||profile.public_name===profile.display_name);
  if(!editing)return <div className="space-y-3"><div><p className="font-medium">{profile.display_name||profile.public_name||"Display name not set"}</p>{profile.username&&<p className="text-sm text-black/60 dark:text-white/60">@{profile.username}</p>}{profile.display_name&&profile.public_name&&profile.public_name!==profile.display_name&&<p className="text-sm">Public name: {profile.public_name}</p>}</div>{saved&&<p role="status" className="text-sm font-medium text-green-700 dark:text-green-300">✓ Saved</p>}<button type="button" className="rounded-lg border border-black/15 px-4 py-2 text-sm font-medium dark:border-white/20" onClick={()=>{setDisplayName(profile.display_name);setUseDisplayName(!profile.public_name||profile.public_name===profile.display_name);setEditing(true);setSaved(false);}}>Edit profile</button></div>;
  return <div className="space-y-3"><Form action={saveProfile} submit="Save profile" onCancel={()=>setEditing(false)} onSaved={()=>{setSaved(true);setEditing(false);}}>
    <label className="block text-sm font-medium">Display name<input name="display_name" value={displayName} onChange={e=>setDisplayName(e.target.value)} maxLength={100} className={inputClass}/><span className="block text-xs font-normal text-black/60 dark:text-white/60">Visible to your Study teams.</span></label>
    <div className="border-t border-black/10 pt-4 dark:border-white/15">
      <h3 className="font-semibold">Public profile information</h3>
      <p className="mt-1 text-sm text-black/60 dark:text-white/60">Public content can be copied by visitors.</p>
    </div>
    <Field name="username" label="Username (profile address)" value={profile.username || ""} max={30} readOnly={!!profile.username}/>
    <p className="-mt-2 text-xs text-black/60 dark:text-white/60">{profile.username ? "Your profile address is fixed." : "3–30 letters, digits, hyphens or underscores. Your username is permanent once saved."}</p>
    <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="use_display_name" checked={useDisplayName} onChange={e=>setUseDisplayName(e.target.checked)}/>Use display name on my public profile</label>
    {useDisplayName?<p className="text-sm">Public name: <strong>{displayName||"Not set"}</strong></p>:<Field name="public_name" label="Public name" value={profile.public_name} max={100}/>}
    <Field name="headline" label="Professional headline" value={profile.headline} max={160}/>
    <Field name="affiliation" label="Affiliation" value={profile.affiliation} max={160}/>
    <Field name="biography" label="Biography" value={profile.biography} max={2000} multiline/>
    <Field name="website" label="Website (HTTPS URL)" value={profile.website || ""} max={500} type="url"/>
    <Field name="orcid" label="ORCID profile URL" value={profile.orcid || ""} max={500} type="url"/>
    <Field name="github" label="GitHub profile URL" value={profile.github || ""} max={500} type="url"/>
    <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="is_public" defaultChecked={profile.is_public} className="mt-1"/><span><strong>Make my profile public</strong><span className="block text-black/60 dark:text-white/60">Anyone with the link can view your public information and selected work.</span></span></label>
  </Form></div>;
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
  return <Form action={deleteItem} variant="secondary" submit="Remove item" confirm="Remove this portfolio item? This cannot be undone."><input type="hidden" name="id" value={id}/></Form>;
}
export function CopyProfileLink({ username }: { username: string }) {
  return <CopyPublicLink path={`/profile/${username}`} label="Copy profile link"/>;
}
export function CopyPublicLink({path,label}:{path:string;label:string}) {
  const [status,setStatus] = useState("");
  async function copy() {
    try { await navigator.clipboard.writeText(new URL(path,window.location.origin).href); setStatus("Link copied."); }
    catch { setStatus("Could not copy. Open the profile and copy its address."); }
  }
  return <div><button type="button" className="rounded-lg border border-black/15 px-4 py-2 text-sm font-medium dark:border-white/20" onClick={copy}>{status==="Link copied."?"✓ Link copied":label}</button><p role="status" className="text-xs text-black/60 dark:text-white/60">{status!=="Link copied."?status:""}</p></div>;
}
