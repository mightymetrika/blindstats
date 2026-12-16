"use client";

import { useRef, useState } from "react";

type Props = { initialTarget: string; suggestion?: string; sourceLabel?: string };

export function ProtectionTargetField({ initialTarget, suggestion, sourceLabel }: Props) {
  const [value, setValue] = useState(initialTarget);
  const input = useRef<HTMLInputElement>(null);
  // Never replace a saved target or text typed by the researcher.
  const canUse = initialTarget === "" && value === "" && !!suggestion && !!sourceLabel;
  const hasSuggestion = initialTarget === "" && !!suggestion && !!sourceLabel;
  return (
    <div>
      <label className="text-sm font-medium" htmlFor="protectionTarget">Protection target</label>
      <input
        ref={input}
        className="mt-1 w-full rounded-lg border border-black/15 bg-transparent px-3 py-2 outline-none focus:border-black/40 dark:border-white/20 dark:focus:border-white/50"
        value={value}
        onChange={event => setValue(event.target.value)}
        id="protectionTarget"
        maxLength={200}
        name="protectionTarget"
        placeholder={canUse ? suggestion : "Treatment identity"}
        type="text"
        aria-describedby={hasSuggestion ? "protectionTargetHelp protectionTargetDisclosure" : "protectionTargetHelp"}
      />
      <p id="protectionTargetHelp" className="mt-1 text-xs text-black/50 dark:text-white/50">
        What substantive information should the analyst not know?
      </p>
      {canUse ? (
        <div className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-1 text-xs">
          <span className="text-black/60 dark:text-white/60">{sourceLabel}</span>
          <button type="button" className="font-medium underline underline-offset-2" title={suggestion}
            onClick={() => { if (input.current?.value === "" && suggestion) { setValue(suggestion); input.current.focus(); } }}>
            Use Protocol target
          </button>
        </div>
      ) : null}
      {hasSuggestion ? <p id="protectionTargetDisclosure" className="mt-1 text-xs text-black/60 dark:text-white/60">
        Saved plan text is visible to Study members. Do not include concealed values or mappings.
      </p> : null}
    </div>
  );
}
