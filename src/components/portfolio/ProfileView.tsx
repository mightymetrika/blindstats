import { categories, safeLink, type PublicProfile } from "@/lib/portfolio/model";

export function ProfileView({ profile, preview = false }: { profile: PublicProfile; preview?: boolean }) {
  const initials = profile.public_name.trim().split(/\s+/).slice(0,2).map(word=>Array.from(word)[0]?.toUpperCase()).join("") || "?";
  const links = [["Website",profile.website],["ORCID",profile.orcid],["GitHub",profile.github]] as const;
  return <div className="space-y-8 break-words">
    <section className="rounded-2xl border border-black/10 p-6 dark:border-white/15">
      <div className="flex flex-wrap items-start gap-4">
        <div aria-hidden="true" className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-black/5 text-xl font-semibold dark:bg-white/10">{initials}</div>
        <div className="min-w-0 flex-1">
          {preview ? <h3 className="text-3xl font-semibold">{profile.public_name || "Your public name"}</h3> : <h1 className="text-3xl font-semibold">{profile.public_name}</h1>}
          {profile.username && <p className="mt-1 text-sm text-black/60 dark:text-white/60">@{profile.username}</p>}
          {profile.headline && <p className="mt-2 font-medium">{profile.headline}</p>}
          {profile.affiliation && <p className="mt-1 text-sm text-black/60 dark:text-white/60">{profile.affiliation}</p>}
        </div>
      </div>
      {profile.biography && <p className="mt-5 whitespace-pre-wrap text-sm">{profile.biography}</p>}
      <div className="mt-4 flex flex-wrap gap-4 text-sm">{links.map(([label,value])=>{const url=safeLink(value); return url ? <a key={label} href={url} target="_blank" rel="noopener noreferrer nofollow ugc" className="font-medium underline underline-offset-4">{label}</a> : null;})}</div>
    </section>
    <section>
      {preview ? <h3 className="text-xl font-semibold">Independent work</h3> : <h2 className="text-xl font-semibold">Independent work</h2>}
      <p className="mt-1 text-sm text-black/60 dark:text-white/60">Research and professional work shared by the profile owner.</p>
      {profile.items.length === 0 ? <p className="mt-4 text-sm text-black/60 dark:text-white/60">No public portfolio items.</p> : <div className="mt-4 grid gap-3">{profile.items.map((item,index)=>{
        const url = safeLink(item.external_url);
        return <article key={index} className="rounded-2xl border border-black/10 p-5 dark:border-white/15">
          <p className="text-xs font-medium text-black/60 dark:text-white/60">{categories[item.category]}</p>
          <h3 className="mt-1 font-semibold">{item.title}</h3>
          {item.description && <p className="mt-2 whitespace-pre-wrap text-sm">{item.description}</p>}
          {url && <a className="mt-3 inline-block text-sm font-medium underline underline-offset-4" href={url} target="_blank" rel="noopener noreferrer nofollow ugc">View external work</a>}
        </article>;
      })}</div>}
    </section>
  </div>;
}
