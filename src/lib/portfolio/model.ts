export const categories = {
  publication: "Publication", software: "Software", methodology: "Methodology",
  instrument: "Research instrument", visualization: "Visualization", project: "Project", other: "Other",
} as const;
export type Category = keyof typeof categories;
export type PublicItem = { title: string; category: Category; description: string; external_url: string | null };
export type PrivateItem = PublicItem & { id: string; is_public: boolean };
export type PublicProfile = {
  username: string; public_name: string; headline: string; affiliation: string; biography: string;
  website: string | null; orcid: string | null; github: string | null; items: PublicItem[];
};
export type PrivateProfile = Omit<PublicProfile, "username" | "items"> & {
  username: string | null; display_name: string; is_public: boolean; items: PrivateItem[];
};
const reserved = new Set(["admin", "api", "settings", "login", "logout", "new", "edit", "me", "account", "support", "blindstats"]);
export function validUsername(value: string) {
  return /^[a-z0-9][a-z0-9_-]{1,28}[a-z0-9]$/.test(value) && !reserved.has(value);
}
export function safeLink(value: string | null): string | null {
  if (!value || value.length > 500 || /[\s\\]/u.test(value) || Array.from(value).some(c => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127)) return null;
  if (!/^https:\/\/[a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?(\.[a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?)+([/?#].*)?$/.test(value)) return null;
  try { const url = new URL(value); return url.protocol === "https:" && !url.username && !url.password ? value : null; }
  catch { return null; }
}
function field(form: FormData, key: string, max: number, required = false) {
  const raw = form.get(key);
  if (typeof raw !== "string") throw new Error("Invalid form data.");
  const value = raw.trim();
  if (value.length > max || (required && !value)) throw new Error(`Check ${key.replaceAll("_", " ")} (maximum ${max} characters).`);
  return value;
}
function link(form: FormData, key: string) {
  const value = field(form, key, 500);
  if (value && !safeLink(value)) throw new Error("Use a valid HTTPS link without credentials.");
  return value || null;
}
export function profileInput(form: FormData) {
  const username = field(form, "username", 30).toLowerCase();
  const displayName = field(form,"display_name",100);
  const public_name = form.get("use_display_name")==="on" ? displayName : field(form, "public_name", 100);
  const is_public = form.get("is_public") === "on";
  if (username && !validUsername(username)) throw new Error("Choose a username of 3–30 letters, digits, hyphens or underscores, beginning and ending with a letter or digit.");
  if (is_public && (!username || !public_name)) throw new Error("A username and public name are required to publish your profile.");
  const orcid = link(form, "orcid");
  const github = link(form, "github");
  if (orcid && !/^https:\/\/orcid\.org\/[0-9]{4}-[0-9]{4}-[0-9]{4}-[0-9]{3}[0-9X]$/.test(orcid)) throw new Error("Use your full ORCID profile URL.");
  if (github && !/^https:\/\/github\.com\/[a-zA-Z0-9][a-zA-Z0-9-]{0,38}\/?$/.test(github)) throw new Error("Use your GitHub profile URL.");
  return { p_display_name: displayName, p_username: username || null, p_public_name: public_name,
    p_headline: field(form,"headline",160), p_affiliation: field(form,"affiliation",160), p_biography: field(form,"biography",2000),
    p_website: link(form,"website"), p_orcid: orcid, p_github: github, p_is_public: is_public };
}
export function itemId(value: FormDataEntryValue | null) {
  if (typeof value !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) throw new Error("Invalid portfolio item.");
  return value;
}
export function itemInput(form: FormData) {
  const id = form.get("id");
  const category = field(form,"category",30);
  if (!Object.hasOwn(categories,category)) throw new Error("Choose a portfolio category.");
  return { p_id: id === "" || id === null ? null : itemId(id), p_title: field(form,"title",200,true), p_category: category,
    p_description: field(form,"description",2000), p_external_url: link(form,"external_url"), p_is_public: form.get("is_public") === "on" };
}
// Explicit projection also used for the owner's private preview. Never spread private records.
export function previewProfile(p: PrivateProfile): PublicProfile {
  return { username: p.username || "", public_name: p.public_name, headline: p.headline,
    affiliation: p.affiliation, biography: p.biography, website: p.website, orcid: p.orcid, github: p.github,
    items: p.items.filter(i=>i.is_public).map(i=>({title:i.title,category:i.category,description:i.description,external_url:i.external_url})) };
}
