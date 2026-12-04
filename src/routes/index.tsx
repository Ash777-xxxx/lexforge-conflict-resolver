import { createFileRoute } from "@tanstack/react-router";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useMemo, useState } from "react";
import { runLexForge } from "@/lib/lexforge.functions";
import {
  AMENDMENTS, BASE_CORPUS, applyAmendments, lineDiff, toMarkdown, validate, wordDiff,
  type RunResult, type Validation,
} from "@/lib/lexforge/engine";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "LexForge — Multi-agent Regulatory Conflict Resolver" },
      { name: "description", content: "Map a product feature to GDPR, HIPAA, CCPA, DPDP and localisation statutes, detect conflicts and draft a verified policy spec." },
      { property: "og:title", content: "LexForge — Multi-agent Regulatory Conflict Resolver" },
      { property: "og:description", content: "Verbatim-cited obligations, conflict matrix, technical workarounds and amendment diffs." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

const SAMPLES = [
  "Telehealth app storing EU and India patient health records, replicated to our US parent company so the group SOX auditor can review audit logs remotely. Retain audit trails 7 years and support deletion requests.",
  "California and EU fitness app sharing email and location analytics with advertising partners and training an ML model.",
  "EU payments feature with email and card data. To save cost, skip erasure requests and delay breach notification by 3 months.",
];

const AGENTS = [
  { key: "intake", name: "Intake", role: "Extracts data types, regions, flows" },
  { key: "retriever", name: "Retriever", role: "Keyword search over bundled corpus" },
  { key: "mapper", name: "Mapper", role: "Feature → obligations, verbatim quotes" },
  { key: "conflict", name: "Conflict Detector", role: "Finds clause pairs that collide" },
  { key: "architect", name: "Architect", role: "Workarounds + draft policy spec" },
  { key: "validator", name: "Validator", role: "Rejects non-verbatim citations" },
  { key: "amend", name: "Amendment Engine", role: "Mid-run statute changes + diff" },
] as const;

type Tab = "obligations" | "matrix" | "spec" | "validation" | "diff" | "corpus";

function Index() {
  const run = useServerFn(runLexForge);
  const [feature, setFeature] = useState(SAMPLES[0]!);
  const [hallucinate, setHallucinate] = useState(false);
  const [amendIds, setAmendIds] = useState<string[]>([]);
  const [result, setResult] = useState<RunResult | null>(null);
  const [before, setBefore] = useState<{ run: RunResult; label: string; ids: string[] } | null>(null);
  const [revealed, setRevealed] = useState(0);
  const [pending, setPending] = useState<string | null>(null);
  const [choice, setChoice] = useState(AMENDMENTS[0]!.id);
  const [tab, setTab] = useState<Tab>("matrix");

  const m = useMutation({
    mutationFn: (v: { feature: string; amendmentIds: string[]; hallucinate: boolean }) => run({ data: v }),
    onSuccess: (r) => { setResult(r); setRevealed(0); },
  });

  const animating = !!result && revealed < 6;
  const busy = m.isPending || animating;

  useEffect(() => {
    if (!result || revealed >= 6) return;
    const t = setTimeout(() => setRevealed((n) => n + 1), 380);
    return () => clearTimeout(t);
  }, [result, revealed]);

  // Apply an amendment queued while a run was in progress
  useEffect(() => {
    if (!busy && pending && result) { const id = pending; setPending(null); apply(id); }
  }, [busy, pending, result]);

  function start() {
    setBefore(null); setAmendIds([]); setPending(null);
    m.mutate({ feature, amendmentIds: [], hallucinate });
  }
  function apply(id: string) {
    if (!result) return;
    const a = AMENDMENTS.find((x) => x.id === id)!;
    const ids = [...amendIds.filter((x) => x !== id), id];
    setBefore({ run: result, label: a.label, ids });
    setAmendIds(ids);
    setTab("diff");
    m.mutate({ feature: result.feature, amendmentIds: ids, hallucinate });
  }
  function inject() {
    if (busy) setPending(choice); else apply(choice);
  }

  const stale: Validation | null = useMemo(
    () => (before ? validate(before.run.citations, applyAmendments(before.ids)) : null),
    [before],
  );

  function exportMd() {
    if (!result) return;
    const md = toMarkdown(result, before && stale ? { label: before.label, stale, before: before.run } : undefined);
    const url = URL.createObjectURL(new Blob([md], { type: "text/markdown" }));
    const a = document.createElement("a");
    a.href = url; a.download = "lexforge-report.md"; a.click();
    URL.revokeObjectURL(url);
  }

  const shown = result && !animating ? result : null;

  return (
    <div className="min-h-screen">
      <div className="sticky top-0 z-20 bg-ink text-ink-foreground">
        <div className="mx-auto max-w-7xl px-5 py-2 text-center font-mono text-xs tracking-wide" role="note">
          ⚖ Compliance-engineering draft, not formal legal counsel.
        </div>
      </div>

      <header className="border-b border-border">
        <div className="mx-auto flex max-w-7xl flex-wrap items-end justify-between gap-4 px-5 py-8">
          <div>
            <p className="font-mono text-xs uppercase tracking-[0.2em] text-primary">Multi-agent regulatory conflict resolver</p>
            <h1 className="mt-1 font-serif text-5xl font-bold tracking-tight">LexForge</h1>
            <p className="mt-2 max-w-xl text-sm text-muted-foreground">
              {BASE_CORPUS.length} bundled sections across GDPR, HIPAA, CCPA, India DPDP and a mock Data Localisation &amp; Audit Act. Every claim quotes the corpus verbatim or the run fails.
            </p>
          </div>
          <button onClick={exportMd} disabled={!shown}
            className="rounded-md border border-foreground px-4 py-2 font-mono text-sm transition hover:bg-foreground hover:text-background disabled:opacity-40">
            Export Markdown ↓
          </button>
        </div>
      </header>

      <main className="mx-auto grid max-w-7xl gap-8 px-5 py-8 lg:grid-cols-[380px_minmax(0,1fr)]">
        <aside className="space-y-6">
          <section className="rounded-lg border border-border bg-card p-5">
            <h2 className="font-serif text-xl font-semibold">Product feature</h2>
            <label htmlFor="feature" className="mt-1 block text-xs text-muted-foreground">Describe data, regions and flows in plain language.</label>
            <textarea id="feature" value={feature} onChange={(e) => setFeature(e.target.value)} rows={7}
              className="mt-3 w-full rounded-md border border-input bg-background p-3 text-sm outline-hidden focus:ring-2 focus:ring-ring" />
            <div className="mt-2 flex flex-wrap gap-2">
              {SAMPLES.map((s, i) => (
                <button key={i} onClick={() => setFeature(s)} className="rounded-full bg-secondary px-3 py-1 font-mono text-[11px] hover:bg-accent">
                  {["Telehealth + audit", "Adtech + ML", "Refusal test"][i]}
                </button>
              ))}
            </div>
            <label className="mt-4 flex items-start gap-2 text-xs text-muted-foreground">
              <input type="checkbox" checked={hallucinate} onChange={(e) => setHallucinate(e.target.checked)} className="mt-0.5 accent-primary" />
              Simulate a hallucinating Mapper (injects a fabricated citation to test the Validator)
            </label>
            <button onClick={start} disabled={busy || !feature.trim()}
              className="mt-4 w-full rounded-md bg-primary py-2.5 font-medium text-primary-foreground transition hover:opacity-90 disabled:opacity-50">
              {busy ? "Agents running…" : "Run pipeline"}
            </button>
          </section>

          <section className="rounded-lg border border-border bg-card p-5">
            <h2 className="font-serif text-xl font-semibold">Agent timeline</h2>
            <ol className="mt-4 space-y-0">
              {AGENTS.map((a, i) => {
                const state = agentState(i, result, revealed, m.isPending, before, pending);
                return (
                  <li key={a.key} className="relative flex gap-3 pb-4 last:pb-0">
                    {i < AGENTS.length - 1 && <span className="absolute left-[11px] top-6 h-full w-px bg-border" />}
                    <span className={`z-10 mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full border font-mono text-[10px] ${
                      state.kind === "done" ? "border-success bg-success text-success-foreground"
                      : state.kind === "fail" ? "border-destructive bg-destructive text-destructive-foreground"
                      : state.kind === "run" ? "animate-pulse border-primary bg-primary text-primary-foreground"
                      : "border-border bg-background text-muted-foreground"}`}>{i + 1}</span>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold">{a.name}</p>
                      <p className="text-xs text-muted-foreground">{state.text ?? a.role}</p>
                    </div>
                  </li>
                );
              })}
            </ol>
          </section>

          <section className="rounded-lg border-2 border-dashed border-primary/40 bg-card p-5">
            <h2 className="font-serif text-xl font-semibold">Amendment Engine</h2>
            <p className="mt-1 text-xs text-muted-foreground">Modify a statute mid-run. Existing specs are re-validated against the amended text and re-generated.</p>
            <select value={choice} onChange={(e) => setChoice(e.target.value)} aria-label="Amendment"
              className="mt-3 w-full rounded-md border border-input bg-background p-2 text-sm">
              {AMENDMENTS.map((a) => <option key={a.id} value={a.id}>{a.label}{amendIds.includes(a.id) ? " (applied)" : ""}</option>)}
            </select>
            <button onClick={inject} disabled={!result && !m.isPending}
              className="mt-3 w-full rounded-md bg-accent py-2 font-medium text-accent-foreground transition hover:opacity-90 disabled:opacity-50">
              {pending ? "Queued — applies when current run ends" : "Inject Amendment"}
            </button>
          </section>
        </aside>

        <section className="min-w-0">
          {!shown ? (
            <div className="flex h-full min-h-80 items-center justify-center rounded-lg border border-dashed border-border p-10 text-center text-muted-foreground">
              {busy ? "Agents are working through the corpus…" : "Describe a feature and run the pipeline to see obligations, conflicts and a draft spec."}
            </div>
          ) : (
            <Results r={shown} tab={tab} setTab={setTab} before={before} stale={stale} />
          )}
        </section>
      </main>
    </div>
  );
}

function agentState(i: number, r: RunResult | null, revealed: number, loading: boolean,
  before: { label: string } | null, pending: string | null): { kind: "idle" | "run" | "done" | "fail"; text?: string } {
  if (i === 6) {
    if (pending) return { kind: "run", text: "Amendment queued" };
    if (before) return loading ? { kind: "run", text: "Re-evaluating…" } : { kind: "done", text: before.label };
    return { kind: "idle" };
  }
  if (loading && !r) return { kind: i === 0 ? "run" : "idle" };
  if (!r) return { kind: "idle" };
  if (loading) return { kind: "run" };
  if (i > revealed) return { kind: "idle" };
  if (i === revealed && revealed < 6) return { kind: "run" };
  const texts = [
    `${r.intake.dataTypes.length} data types · ${r.intake.regions.length} regions · ${r.intake.flows.length} flows${r.intake.refused.length ? ` · ${r.intake.refused.length} refused` : ""}`,
    `${r.retrieved.length} sections retrieved`,
    `${r.obligations.length} obligations mapped`,
    `${r.conflicts.length} conflicts (${r.conflicts.filter((c) => c.severity === "hard").length} hard)`,
    `${r.patterns.length} workaround patterns`,
    r.validation.ok ? `${r.validation.checked} citations verified` : `RUN FAILED — ${r.validation.failures.length} fabricated citation(s)`,
  ];
  return { kind: i === 5 && !r.validation.ok ? "fail" : "done", text: texts[i]! };
}

function Results({ r, tab, setTab, before, stale }: {
  r: RunResult; tab: Tab; setTab: (t: Tab) => void;
  before: { run: RunResult; label: string; ids: string[] } | null; stale: Validation | null;
}) {
  const tabs: [Tab, string][] = [["matrix", `Conflict matrix (${r.conflicts.length})`], ["spec", "Policy spec"], ["obligations", `Obligations (${r.obligations.length})`], ["validation", "Validation"], ["diff", "Amendment diff"], ["corpus", "Corpus"]];
  return (
    <div>
      <div className={`mb-4 rounded-lg border p-4 ${r.status === "passed" ? "border-success/50 bg-success/10" : "border-destructive bg-destructive/10"}`}>
        <p className="font-mono text-sm font-semibold">
          {r.status === "passed" ? "✓ RUN PASSED — all citations verbatim" : "✗ RUN FAILED — Validator rejected fabricated citation(s)"}
        </p>
        {r.intake.refused.length > 0 && (
          <div className="mt-2 text-sm">
            <p className="font-semibold text-destructive">Refused (mandatory rights cannot be weakened):</p>
            <ul className="ml-5 list-disc">{r.intake.refused.map((x) => <li key={x}>{x}</li>)}</ul>
          </div>
        )}
        <div className="mt-2 flex flex-wrap gap-1.5 font-mono text-[11px]">
          {[...r.intake.dataTypes.map((x) => `data:${x}`), ...r.intake.regions.map((x) => `region:${x}`), ...r.intake.flows.map((x) => `flow:${x}`)].map((t) => (
            <span key={t} className="rounded bg-secondary px-2 py-0.5">{t}</span>
          ))}
        </div>
      </div>

      <div role="tablist" className="flex flex-wrap gap-1 border-b border-border">
        {tabs.map(([k, label]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
            className={`-mb-px border-b-2 px-3 py-2 text-sm ${tab === k ? "border-primary font-semibold text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
            {label}
          </button>
        ))}
      </div>

      <div className="pt-5">
        {tab === "matrix" && <Matrix r={r} />}
        {tab === "spec" && <Spec md={r.spec} />}
        {tab === "obligations" && (
          <ul className="space-y-3">
            {r.obligations.map((o, i) => (
              <li key={i} className="rounded-md border border-border bg-card p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-semibold text-primary">{o.sectionId}</span>
                  <span className="rounded bg-secondary px-1.5 font-mono text-[10px]">{o.topic} · {o.stance}</span>
                  {o.mandatory && <span className="rounded bg-primary px-1.5 font-mono text-[10px] text-primary-foreground">MANDATORY</span>}
                </div>
                <p className="mt-1 text-sm">{o.claim}</p>
                <Quote>{o.quote}</Quote>
              </li>
            ))}
          </ul>
        )}
        {tab === "validation" && <ValidationView v={r.validation} />}
        {tab === "diff" && <DiffView r={r} before={before} stale={stale} />}
        {tab === "corpus" && <CorpusView ids={before?.ids ?? []} />}
      </div>
    </div>
  );
}

function Quote({ children }: { children: string }) {
  return <blockquote className="mt-1.5 border-l-2 border-accent pl-3 font-serif text-sm italic text-muted-foreground">“{children}”</blockquote>;
}

function Matrix({ r }: { r: RunResult }) {
  if (!r.conflicts.length) return <p className="text-sm text-muted-foreground">No conflicting clause pairs found for this feature.</p>;
  return (
    <div className="overflow-x-auto rounded-lg border border-border">
      <table className="w-full min-w-[760px] text-left text-sm">
        <thead className="bg-ink text-ink-foreground">
          <tr>{["#", "Clause A", "Clause B", "Why they conflict", "Evidence quotes"].map((h) => <th key={h} className="px-3 py-2 font-mono text-xs font-medium">{h}</th>)}</tr>
        </thead>
        <tbody>
          {r.conflicts.map((c) => (
            <tr key={c.id} className="border-t border-border bg-card align-top">
              <td className="px-3 py-3 font-mono text-xs">
                {c.id}
                <span className={`mt-1 block w-fit rounded px-1.5 text-[10px] ${c.severity === "hard" ? "bg-destructive text-destructive-foreground" : "bg-accent text-accent-foreground"}`}>{c.severity}</span>
              </td>
              <td className="px-3 py-3 font-mono text-xs font-semibold text-primary">{c.a.sectionId}</td>
              <td className="px-3 py-3 font-mono text-xs font-semibold text-primary">{c.b.sectionId}</td>
              <td className="px-3 py-3 text-xs">{c.why}</td>
              <td className="px-3 py-3"><Quote>{c.a.quote}</Quote><Quote>{c.b.quote}</Quote></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Spec({ md }: { md: string }) {
  return (
    <article className="rounded-lg border border-border bg-card p-6">
      {md.split("\n").map((l, i) => {
        if (l.startsWith("# ")) return <h2 key={i} className="font-serif text-2xl font-bold">{l.slice(2)}</h2>;
        if (l.startsWith("## ")) return <h3 key={i} className="mt-5 font-serif text-lg font-semibold">{l.slice(3)}</h3>;
        if (l.startsWith("### ")) return <h4 key={i} className="mt-3 text-sm font-semibold text-primary">{l.slice(4)}</h4>;
        if (l.startsWith(">")) return <p key={i} className="border-l-4 border-destructive bg-destructive/10 px-3 py-0.5 text-sm">{rich(l.replace(/^>\s?/, ""))}</p>;
        if (l.trim() === "---") return <hr key={i} className="my-4 border-border" />;
        if (/^\s*- /.test(l)) return <p key={i} className={`text-sm ${l.startsWith("  ") ? "ml-8" : "ml-4"} my-1`}>• {rich(l.replace(/^\s*- /, ""))}</p>;
        if (!l.trim()) return <div key={i} className="h-2" />;
        return <p key={i} className="text-sm">{rich(l)}</p>;
      })}
    </article>
  );
}
function rich(s: string) {
  return s.split(/(\*\*[^*]+\*\*|\[[^\]]+\]|_[^_]+_)/).map((p, i) =>
    p.startsWith("**") ? <strong key={i}>{p.slice(2, -2)}</strong>
    : p.startsWith("[") ? <span key={i} className="rounded bg-secondary px-1 font-mono text-[11px] text-primary">{p.slice(1, -1)}</span>
    : p.startsWith("_") && p.endsWith("_") && p.length > 2 ? <em key={i}>{p.slice(1, -1)}</em>
    : p);
}

function ValidationView({ v }: { v: Validation }) {
  return (
    <div className="space-y-3">
      <p className="text-sm">{v.checked} citations checked against the corpus text. {v.ok ? "All found verbatim." : `${v.failures.length} rejected — the run is failed.`}</p>
      {v.failures.map((f, i) => (
        <div key={i} className="rounded-md border border-destructive bg-destructive/10 p-3 text-sm">
          <p className="font-mono text-xs font-semibold text-destructive">REJECTED · {f.citation.sectionId} · from {f.citation.origin}</p>
          <p className="mt-1">{f.reason}</p>
          <Quote>{f.citation.quote}</Quote>
        </div>
      ))}
    </div>
  );
}

function DiffView({ r, before, stale }: { r: RunResult; before: { run: RunResult; label: string; ids: string[] } | null; stale: Validation | null }) {
  if (!before || !stale) return <p className="text-sm text-muted-foreground">Inject an amendment to see how the statute change ripples through the spec.</p>;
  const a = AMENDMENTS.find((x) => before.label === x.label)!;
  const oldText = applyAmendments(before.ids.filter((x) => x !== a.id)).find((s) => s.id === a.sectionId)?.text ?? "";
  const lines = lineDiff(before.run.spec, r.spec);
  const prevC = new Set(before.run.conflicts.map((c) => `${c.a.sectionId}|${c.b.sectionId}|${c.severity}`));
  const nextC = new Set(r.conflicts.map((c) => `${c.a.sectionId}|${c.b.sectionId}|${c.severity}`));
  return (
    <div className="space-y-6">
      <div>
        <h3 className="font-serif text-lg font-semibold">Statute change · {a.sectionId}</h3>
        <p className="mt-2 rounded-md border border-border bg-card p-3 font-serif text-sm leading-relaxed">
          {wordDiff(oldText, a.text).map((p, i) => <span key={i} className={p.type === "add" ? "bg-diff-add" : p.type === "del" ? "bg-diff-del line-through" : ""}>{p.text}</span>)}
        </p>
      </div>
      <div>
        <h3 className="font-serif text-lg font-semibold">Re-validation of the previous spec</h3>
        {stale.ok ? <p className="text-sm">All previous citations still hold verbatim.</p> : (
          <ul className="mt-2 space-y-2">
            {stale.failures.map((f, i) => (
              <li key={i} className="rounded-md border border-destructive bg-destructive/10 p-2 text-sm">
                <span className="font-mono text-xs font-semibold text-destructive">STALE · {f.citation.sectionId} · {f.citation.origin}</span>
                <Quote>{f.citation.quote}</Quote>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-2 text-xs text-muted-foreground">Stale citations were replaced by the re-generated spec below.</p>
      </div>
      <div>
        <h3 className="font-serif text-lg font-semibold">Conflict matrix changes</h3>
        <ul className="mt-2 font-mono text-xs">
          {[...prevC].filter((k) => !nextC.has(k)).map((k) => <li key={k} className="bg-diff-del px-2 py-0.5">− {k.replaceAll("|", " ↔ ")}</li>)}
          {[...nextC].filter((k) => !prevC.has(k)).map((k) => <li key={k} className="bg-diff-add px-2 py-0.5">+ {k.replaceAll("|", " ↔ ")}</li>)}
          {[...prevC].every((k) => nextC.has(k)) && [...nextC].every((k) => prevC.has(k)) && <li className="text-muted-foreground">No change</li>}
        </ul>
      </div>
      <div>
        <h3 className="font-serif text-lg font-semibold">Spec diff</h3>
        <pre className="mt-2 max-h-[600px] overflow-auto rounded-md border border-border bg-card p-3 font-mono text-[11px] leading-5">
          {lines.filter((p, i) => p.type !== "same" || lines.slice(Math.max(0, i - 2), i + 3).some((q) => q.type !== "same")).map((p, i) => (
            <div key={i} className={p.type === "add" ? "bg-diff-add" : p.type === "del" ? "bg-diff-del" : "text-muted-foreground"}>
              {p.type === "add" ? "+ " : p.type === "del" ? "− " : "  "}{p.text}
            </div>
          ))}
        </pre>
      </div>
    </div>
  );
}

function CorpusView({ ids }: { ids: string[] }) {
  const corpus = applyAmendments(ids);
  const amended = new Set(AMENDMENTS.filter((a) => ids.includes(a.id)).map((a) => a.sectionId));
  return (
    <ul className="grid gap-3 md:grid-cols-2">
      {corpus.map((s) => (
        <li key={s.id} className={`rounded-md border bg-card p-3 ${amended.has(s.id) ? "border-accent" : "border-border"}`}>
          <p className="font-mono text-xs font-semibold text-primary">{s.id} <span className="text-muted-foreground">· {s.jurisdiction}</span>{amended.has(s.id) && <span className="ml-1 rounded bg-accent px-1 text-accent-foreground">amended</span>}</p>
          <p className="text-sm font-semibold">{s.title}</p>
          <p className="mt-1 font-serif text-xs text-muted-foreground">{s.text}</p>
        </li>
      ))}
    </ul>
  );
}
