export type Rule = {
  version: number;
  id: string;
  name: string;
  phaseName: string;
  anchor: string;
  days: number;
};
export type Basis = {
  rule: Rule;
  anchorDate: string | null;
  phaseRevision: number | null;
  suggestion: string | null;
  available: boolean;
};
export type Options = {
  rules: Rule[];
  occasions: { id: string; label: string }[];
  instruments: { id: string; title: string; version: number }[];
};
export type Preview = {
  occasion: string;
  instrument: string;
  spec: { version: number };
  rows: {
    unit: string;
    name: string;
    basis: Basis | null;
    date: string | null;
    action: string;
  }[];
};
export type Revision = {
  revision: number;
  due: string | null;
  reason: string | null;
  basis: Basis | null;
  recorded_at: string;
};
export type Task = {
  task: string;
  name: string;
  occasion: string;
  instrument: string;
  version: number;
  revision: number;
  due: string | null;
  original: string | null;
  basis: Basis | null;
  recorded: boolean;
};
export type Report = { today: string; rows: Task[] };
export const applicable = (action: string) =>
  action === "New task" || action === "Use existing task";
export const ruleLabel = (r: Rule) =>
  r.name +
  " · Protocol v" +
  r.version +
  " · " +
  r.phaseName +
  " · " +
  r.anchor +
  (r.days === 0 ? "" : (r.days > 0 ? " +" : " ") + r.days + " d");
export function status(t: Task, today: string) {
  if (t.recorded) return "Recorded";
  if (!t.due) return t.basis ? "Awaiting date" : "No schedule";
  return t.due < today
    ? "Past target"
    : t.due === today
      ? "Due today"
      : "Upcoming";
}
export const differs = (t: Task) =>
  !t.recorded &&
  !!t.basis &&
  (!t.basis.available || t.basis.suggestion !== t.due);
export function progress(report: Report, filter: string, q: string) {
  return report.rows.filter(
    (t) =>
      (filter === "All" ||
        (filter === "Check dates"
          ? differs(t)
          : status(t, report.today) === filter)) &&
      [t.name, t.occasion, t.instrument].some((v) =>
        v.toLowerCase().includes(q.trim().toLowerCase()),
      ),
  );
}
export function extract(report: Report, filter: string, q: string) {
  return {
    asOfUTC: report.today,
    assessments: progress(report, filter, q).map((t) => ({
      researchId: t.name,
      occasion: t.occasion,
      instrument: t.instrument,
      version: t.version,
      originalTarget: t.original,
      target: t.due,
      status: status(t, report.today),
      checkDate: differs(t),
      suggestedTarget: t.basis?.suggestion ?? null,
      revision: t.revision,
    })),
  };
}
