"use client";

import Link from "next/link";
import { startTransition, useActionState, useRef, useState, type FormEvent } from "react";

type CreateStudyFormProps = {
  cancelHref?: string;
  action: (previous: { error: string } | null, formData: FormData) => Promise<{ error: string } | null>;
};

function CreateStudySubmitButton({ pending }: { pending: boolean }) {

  return (
    <button
      className="rounded-lg bg-foreground px-4 py-2 text-sm font-medium text-background disabled:cursor-wait disabled:opacity-60"
      disabled={pending}
      type="submit"
    >
      {pending ? "Creating Study..." : "Create Study"}
    </button>
  );
}

export function CreateStudyForm({ action, cancelHref }: CreateStudyFormProps) {
  const submitted = useRef(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [protection, setProtection] = useState("managed_at_rest_v1");
  const [state, formAction, pending] = useActionState(async (previous: { error: string } | null, data: FormData) => {
    try { return await action(previous, data); }
    finally { submitted.current = false; }
  }, null);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    // React resets a form submitted through its action prop when the action
    // resolves, including when it returns a recoverable validation error.
    // Dispatch explicitly so a rejected creation cannot reset the draft policy.
    event.preventDefault();
    if (submitted.current || pending) return;
    const data = new FormData(event.currentTarget);
    submitted.current = true;
    startTransition(() => formAction(data));
  }

  return (
    <form action={formAction} className="mt-5 space-y-4" onSubmit={handleSubmit}>
      <div>
        <label className="text-sm font-medium" htmlFor="name">
          Study name
        </label>
        <input
          className="mt-1 w-full rounded-lg border border-black/15 bg-transparent px-3 py-2 outline-none focus:border-black/40 dark:border-white/20 dark:focus:border-white/50"
          id="name"
          name="name"
          value={name}
          onChange={event => setName(event.target.value)}
          placeholder="For example: Texas Science ANCOVA"
          type="text"
          maxLength={200}
          required
        />
      </div>
      <div>
        <label className="text-sm font-medium" htmlFor="description">
          Description{" "}
          <span className="font-normal text-black/45 dark:text-white/45">
            (optional)
          </span>
        </label>
        <textarea
          className="mt-1 min-h-20 w-full rounded-lg border border-black/15 bg-transparent px-3 py-2 outline-none focus:border-black/40 dark:border-white/20 dark:focus:border-white/50"
          id="description"
          name="description"
          value={description}
          onChange={event => setDescription(event.target.value)}
          placeholder="Short description of the study."
          maxLength={2000}
        />
      </div>
      <fieldset className="space-y-3 rounded-lg border border-black/15 p-4 dark:border-white/20">
        <legend className="px-1 text-sm font-medium">File protection (fixed at creation)</legend>
        <label className="flex items-start gap-2 text-sm">
          <input className="mt-1" type="radio" name="fileProtection" value="managed_at_rest_v1" checked={protection === "managed_at_rest_v1"} onChange={() => setProtection("managed_at_rest_v1")} />
          <span>Managed secure storage <span className="block text-black/65 dark:text-white/65">Send immediately. Not end-to-end encrypted.</span></span>
        </label>
        <label className="flex items-start gap-2 text-sm">
          <input className="mt-1" type="radio" name="fileProtection" value="recipient_e2ee_v1" checked={protection === "recipient_e2ee_v1"} onChange={() => setProtection("recipient_e2ee_v1")} />
          <span>Require recipient-only encryption <span className="block text-black/65 dark:text-white/65">Each analyst sets up a Study-specific key before files can be sent.</span></span>
        </label>
      </fieldset>
      {state?.error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{state.error}{" "}<Link href="/membership" className="underline">View membership</Link></p>}
      <div className="flex flex-wrap gap-2"><CreateStudySubmitButton pending={pending} />{cancelHref&&<Link href={cancelHref} className="rounded-lg border border-black/15 px-4 py-2 text-sm font-medium dark:border-white/20">Cancel</Link>}</div>
    </form>
  );
}
