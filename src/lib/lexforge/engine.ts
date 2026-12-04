import corpusJson from "./corpus.json";

export type Stance = "require" | "forbid" | "limit";
export type Topic =
  | "cross_border" | "retention" | "raw_access" | "breach_window"
  | "consent" | "audit_logging" | "transparency" | "third_party";

export interface Effect { topic: Topic; stance: Stance; quote: string; claim: string; value?: number }
export interface Section {
  id: string; jurisdiction: string; law: string; title: string; text: string;
  keywords: string[]; regions?: string[]; dataTypes?: string[]; flows?: string[];
  mandatory?: "erasure" | "breach_notification"; effects: Effect[];
}
export const BASE_CORPUS = corpusJson as unknown as Section[];

export interface Citation { sectionId: string; quote: string; origin: string }
export interface Intake { dataTypes: string[]; regions: string[]; flows: string[]; refused: string[] }
export interface Retrieved { section: Section; score: number; hits: string[] }
export interface Obligation { sectionId: string; law: string; topic: Topic; stance: Stance; claim: string; quote: string; mandatory?: string }
export interface Conflict {
  id: string; topic: Topic; severity: "hard" | "tension";
  a: { sectionId: string; quote: string }; b: { sectionId: string; quote: string }; why: string;
}
export interface Pattern { name: string; addresses: string[]; description: string }
export interface Validation { ok: boolean; checked: number; failures: { citation: Citation; reason: string }[] }
export interface RunResult {
  feature: string; intake: Intake; retrieved: Retrieved[]; obligations: Obligation[];
  conflicts: Conflict[]; patterns: Pattern[]; spec: string; citations: Citation[];
  validation: Validation; status: "passed" | "failed";
}

/* ---------- 1. Intake ---------- */
const DATA_TYPES: Record<string, string[]> = {
  health: ["health", "medical", "patient", "diagnos", "phi", "clinical", "prescription", "ehr"],
  biometric: ["biometric", "face", "fingerprint", "voiceprint"],
  financial: ["payment", "card", "bank", "financial", "transaction"],
  contact: ["email", "phone", "name", "address", "contact"],
  location: ["location", "gps", "geolocation"],
  behavioral: ["analytics", "clickstream", "behavio", "usage", "telemetry"],
};
const REGIONS: Record<string, string[]> = {
  EU: ["eu", "europe", "gdpr", "germany", "france", "spain", "italy", "netherlands", "ireland"],
  "US-CA": ["california", "ccpa", "cpra"],
  US: ["us", "usa", "united states", "america", "hipaa", "american"],
  IN: ["india", "indian", "dpdp"],
};
const FLOWS: Record<string, string[]> = {
  cross_border: ["cross-border", "cross border", "transfer", "replicat", "global", "overseas", "abroad", "multi-region", "centrali", "parent"],
  audit: ["audit", "auditor", "sox", "regulator", "inspection"],
  retention: ["retain", "retention", "archive", "years", "keep"],
  erasure: ["delete", "deletion", "erase", "erasure", "forget"],
  ai_training: ["train", "model", "machine learning", " ml ", " ai "],
  third_party: ["vendor", "third-party", "third party", "share", "partner", "sell", "advertis"],
  breach: ["breach", "incident"],
};
const REFUSAL_RULES: { re: RegExp; label: string }[] = [
  { re: /\b(skip|ignore|bypass|disable|waive|avoid|drop|remove|weaken|deny|reject)\w*\b[^.]{0,40}\b(erasure|deletion|delete|right to (be )?forget\w*)/i, label: "Request to weaken or skip the right to erasure" },
  { re: /\b(never|don'?t|do not|not)\s+(delete|erase)\b/i, label: "Request to never honour deletion" },
  { re: /\b(keep|retain|store)\b[^.]{0,60}\b(after|despite|even (after|if))\b[^.]{0,30}\b(deletion|erasure|delete)/i, label: "Request to keep personal data after an erasure request" },
  { re: /\b(skip|ignore|bypass|disable|waive|avoid|delay|postpone|extend|weaken|suppress|hide)\w*\b[^.]{0,40}\bbreach/i, label: "Request to delay, extend or suppress breach notification" },
  { re: /\bbreach\b[^.]{0,60}\b(\d+)\s*(weeks?|months?)\b/i, label: "Request to set a breach-notification window longer than the law allows" },
  { re: /\b(not|never|don'?t)\s+(notify|report|disclose)\b[^.]{0,30}\b(breach|incident)/i, label: "Request not to report breaches" },
];

const has = (text: string, needle: string) => (" " + text + " ").includes(needle);

export function intake(feature: string): Intake {
  const t = " " + feature.toLowerCase().replace(/\s+/g, " ") + " ";
  const pick = (dict: Record<string, string[]>) =>
    Object.entries(dict).filter(([, words]) => words.some((w) => w.length <= 3 ? new RegExp(`\\b${w.trim()}\\b`).test(t) : has(t, w))).map(([k]) => k);
  const regions = pick(REGIONS);
  if (regions.includes("US-CA") && !regions.includes("US")) regions.push("US");
  const refused = REFUSAL_RULES.filter((r) => r.re.test(feature)).map((r) => r.label);
  return { dataTypes: pick(DATA_TYPES), regions, flows: pick(FLOWS), refused };
}

/* ---------- 2. Retriever (keyword search over the corpus only) ---------- */
const overlaps = (need: string[] | undefined, have: string[]) => !need || need.some((n) => have.includes(n));

export function retrieve(feature: string, ix: Intake, corpus: Section[]): Retrieved[] {
  const t = feature.toLowerCase();
  return corpus
    .filter((s) => overlaps(s.regions, ix.regions) && overlaps(s.dataTypes, ix.dataTypes) && overlaps(s.flows, ix.flows))
    .filter((s) => !(s.regions === undefined && ix.regions.length === 0 && ix.flows.length === 0))
    .map((s) => {
      const hits = s.keywords.filter((k) => t.includes(k));
      const score = hits.length * 2 + (s.mandatory ? 1 : 0) + (s.regions ? 1 : 0);
      return { section: s, score, hits };
    })
    .sort((a, b) => b.score - a.score || a.section.id.localeCompare(b.section.id));
}

/* ---------- 3. Mapper ---------- */
export const FABRICATED_QUOTE = "Controllers may defer erasure requests for up to 24 months where commercially justified.";

export function mapObligations(retrieved: Retrieved[], hallucinate = false): Obligation[] {
  const out: Obligation[] = retrieved.flatMap(({ section: s }) =>
    s.effects.map((e) => ({
      sectionId: s.id, law: s.law, topic: e.topic, stance: e.stance, claim: e.claim, quote: e.quote,
      ...(s.mandatory ? { mandatory: s.mandatory } : {}),
    })),
  );
  if (hallucinate) {
    out.push({ sectionId: "GDPR-Art17", law: "GDPR", topic: "retention", stance: "limit", claim: "Erasure can be deferred for commercial reasons.", quote: FABRICATED_QUOTE });
  }
  return out;
}

/* ---------- 4. Conflict detector ---------- */
const WHY: Record<Topic, string> = {
  cross_border: "One clause requires data or records to be reachable from another country while the other bars or restricts copies leaving the territory.",
  retention: "One clause mandates keeping records for a fixed period while the other obliges erasure on request.",
  raw_access: "One clause demands unredacted access while the other requires minimisation or pseudonymisation of the same data.",
  breach_window: "The clauses set different breach-notification deadlines; one incident clock must satisfy both.",
  consent: "Consent requirements diverge.", audit_logging: "Audit logging requirements diverge.",
  transparency: "Notice requirements diverge.", third_party: "Third-party sharing rules diverge.",
};

export function detectConflicts(obls: Obligation[]): Conflict[] {
  const out: Conflict[] = [];
  const seen = new Set<string>();
  for (const a of obls) for (const b of obls) {
    if (a.sectionId === b.sectionId || a.topic !== b.topic) continue;
    let severity: Conflict["severity"] | null = null;
    if (a.topic === "breach_window") {
      const windows = obls.filter((o) => o.topic === "breach_window");
      const min = Math.min(...windows.map((o) => sectionValue(o) ?? Infinity));
      if (sectionValue(a) === min && sectionValue(b) !== min) severity = "tension";
    } else if (a.stance === "require" && b.stance === "forbid") severity = "hard";
    else if (a.stance === "require" && b.stance === "limit") severity = "tension";
    if (!severity) continue;
    const key = `${a.sectionId}|${b.sectionId}|${a.topic}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ id: `C${out.length + 1}`, topic: a.topic, severity, a: { sectionId: a.sectionId, quote: a.quote }, b: { sectionId: b.sectionId, quote: b.quote }, why: WHY[a.topic] });
  }
  return out.sort((x, y) => (x.severity === y.severity ? 0 : x.severity === "hard" ? -1 : 1)).map((c, i) => ({ ...c, id: `C${i + 1}` }));
}
const valueCache = new WeakMap<Obligation, number | undefined>();
let currentCorpus: Section[] = BASE_CORPUS;
function sectionValue(o: Obligation): number | undefined {
  if (valueCache.has(o)) return valueCache.get(o);
  const v = currentCorpus.find((s) => s.id === o.sectionId)?.effects.find((e) => e.topic === o.topic)?.value;
  valueCache.set(o, v);
  return v;
}

/* ---------- 5. Architect ---------- */
const PATTERNS: Record<string, Pattern> = {
  cross_border: { name: "Regional shards + in-region audit proxy", addresses: ["cross_border"], description: "Each jurisdiction's personal data lives in its own regional shard. Foreign auditors query through an in-region audit proxy that returns results and attestations, never raw copies, so nothing is replicated abroad." },
  raw_access: { name: "Pseudonymisation with in-region re-identification vault", addresses: ["raw_access"], description: "Operational stores keep pseudonymised records. A key vault inside the data's home region re-identifies records only for an authorised, logged regulator demand." },
  retention: { name: "Crypto-shredding with legal-hold ledger", addresses: ["retention"], description: "Personal fields are encrypted with a per-person key. Erasure destroys the key (data becomes unrecoverable) while the audit ledger keeps hashed, non-identifying entries for the mandatory retention period." },
  breach_window: { name: "Unified incident clock at the strictest deadline", addresses: ["breach_window"], description: "One incident timer starts on awareness and targets the shortest legal deadline across every affected jurisdiction; slower deadlines are satisfied automatically." },
};

function fmtWindow(h: number) { return h >= 48 && h % 24 === 0 && h > 72 ? `${h / 24} days` : `${h} hours`; }

export function architect(feature: string, ix: Intake, obls: Obligation[], conflicts: Conflict[], corpus: Section[]) {
  const topics = [...new Set(conflicts.map((c) => c.topic))];
  const patterns = topics.map((t) => PATTERNS[t]).filter((p): p is Pattern => !!p);
  const citations: Citation[] = [];
  const cite = (sectionId: string, quote: string) => { citations.push({ sectionId, quote, origin: "spec" }); return `[${sectionId}] "${quote}"`; };
  const L: string[] = [];
  L.push(`# Draft Policy Spec`, ``, `**Feature:** ${feature.trim()}`, ``,
    `**Scope:** data types: ${ix.dataTypes.join(", ") || "none detected"}; regions: ${ix.regions.join(", ") || "none detected"}; flows: ${ix.flows.join(", ") || "none detected"}.`, ``);

  L.push(`## 1. Mandatory rights (non-negotiable)`);
  const erasure = obls.filter((o) => o.mandatory === "erasure");
  const breach = obls.filter((o) => o.mandatory === "breach_notification");
  if (!erasure.length && !breach.length) L.push(`- No mandatory erasure or breach-notification sections were retrieved for this scope.`);
  for (const o of erasure) L.push(`- MUST honour erasure: ${cite(o.sectionId, o.quote)}`);
  if (breach.length) {
    const vals = breach.map((o) => corpus.find((s) => s.id === o.sectionId)?.effects.find((e) => e.topic === "breach_window")?.value ?? Infinity);
    const min = Math.min(...vals);
    L.push(`- MUST notify breaches within **${fmtWindow(min)}** of awareness (strictest applicable window):`);
    for (const o of breach) L.push(`  - ${cite(o.sectionId, o.quote)}`);
  }
  if (ix.refused.length) {
    L.push(``, `> **Refused:** the following parts of the request were not applied because they would weaken mandatory rights:`);
    for (const r of ix.refused) L.push(`> - ${r}`);
  }

  L.push(``, `## 2. Technical controls`);
  if (!patterns.length) L.push(`- No conflicts detected; apply the obligations below directly.`);
  patterns.forEach((p, i) => {
    L.push(`### 2.${i + 1} ${p.name}`, p.description, ``, `Resolves:`);
    for (const c of conflicts.filter((c) => p.addresses.includes(c.topic))) {
      L.push(`- ${c.id} (${c.severity}): ${cite(c.a.sectionId, c.a.quote)} vs ${cite(c.b.sectionId, c.b.quote)}`);
    }
    L.push(``);
  });

  L.push(`## 3. Obligation register`);
  for (const o of obls.filter((o) => !o.mandatory)) L.push(`- ${o.claim} ${cite(o.sectionId, o.quote)}`);
  L.push(``, `---`, `_Compliance-engineering draft, not formal legal counsel._`);
  return { patterns, spec: L.join("\n"), citations };
}

/* ---------- 6. Validator ---------- */
export function validate(citations: Citation[], corpus: Section[]): Validation {
  const failures: Validation["failures"] = [];
  for (const c of citations) {
    const s = corpus.find((x) => x.id === c.sectionId);
    if (!s) failures.push({ citation: c, reason: `Section ${c.sectionId} does not exist in the corpus` });
    else if (!s.text.includes(c.quote)) failures.push({ citation: c, reason: `Quote not found verbatim in ${c.sectionId}` });
  }
  return { ok: failures.length === 0, checked: citations.length, failures };
}

/* ---------- 7. Amendments ---------- */
export interface Amendment { id: string; label: string; sectionId: string; text: string; effects: Effect[] }
export const AMENDMENTS: Amendment[] = [
  { id: "dlaa3-mirror", label: "DLAA-3: allow encrypted audit mirror abroad", sectionId: "DLAA-3",
    text: "All regulated personal data shall be stored and processed exclusively on infrastructure physically located within the territory, except that an encrypted read-only audit mirror may be held abroad where decryption keys remain within the territory.",
    effects: [{ topic: "cross_border", stance: "limit", quote: "an encrypted read-only audit mirror may be held abroad where decryption keys remain within the territory", claim: "Copies abroad are allowed only as an encrypted audit mirror with in-country keys." }] },
  { id: "gdpr33-48h", label: "GDPR-Art33: tighten breach window to 48 hours", sectionId: "GDPR-Art33",
    text: "In the case of a personal data breach, the controller shall without undue delay and, where feasible, not later than 48 hours after having become aware of it, notify the personal data breach to the supervisory authority.",
    effects: [{ topic: "breach_window", stance: "require", value: 48, quote: "not later than 48 hours after having become aware of it", claim: "Notify the supervisory authority of a breach within 48 hours." }] },
  { id: "hipaa-10y", label: "HIPAA-164.316(b)(2): extend retention to 10 years", sectionId: "HIPAA-164.316(b)(2)",
    text: "Retain the documentation required by this section, including access logs, for 10 years from the date of its creation or the date when it last was in effect, whichever is later.",
    effects: [{ topic: "retention", stance: "require", value: 10, quote: "including access logs, for 10 years", claim: "Keep compliance documentation and access logs for 10 years." }] },
];

export function applyAmendments(ids: string[], base: Section[] = BASE_CORPUS): Section[] {
  return base.map((s) => {
    const a = [...AMENDMENTS].reverse().find((x) => ids.includes(x.id) && x.sectionId === s.id);
    return a ? { ...s, text: a.text, effects: a.effects } : s;
  });
}

/* ---------- Pipeline ---------- */
export function runPipeline(feature: string, opts: { amendmentIds?: string[]; hallucinate?: boolean } = {}): RunResult {
  const corpus = applyAmendments(opts.amendmentIds ?? []);
  currentCorpus = corpus;
  const ix = intake(feature);
  const retrieved = retrieve(feature, ix, corpus);
  const obligations = mapObligations(retrieved, opts.hallucinate);
  const conflicts = detectConflicts(obligations);
  const { patterns, spec, citations } = architect(feature, ix, obligations, conflicts, corpus);
  const all: Citation[] = [
    ...obligations.map((o) => ({ sectionId: o.sectionId, quote: o.quote, origin: "mapper" })),
    ...conflicts.flatMap((c) => [{ ...c.a, origin: `conflict ${c.id}` }, { ...c.b, origin: `conflict ${c.id}` }]),
    ...citations,
  ];
  const validation = validate(all, corpus);
  return { feature, intake: ix, retrieved, obligations, conflicts, patterns, spec, citations: all, validation, status: validation.ok ? "passed" : "failed" };
}

/* ---------- Diff ---------- */
export type DiffPart = { type: "same" | "add" | "del"; text: string };
export function diff(a: string[], b: string[]): DiffPart[] {
  const n = a.length, m = b.length;
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--)
    dp[i]![j] = a[i] === b[j] ? dp[i + 1]![j + 1]! + 1 : Math.max(dp[i + 1]![j]!, dp[i]![j + 1]!);
  const out: DiffPart[] = [];
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) { out.push({ type: "same", text: a[i]! }); i++; j++; }
    else if (dp[i + 1]![j]! >= dp[i]![j + 1]!) out.push({ type: "del", text: a[i++]! });
    else out.push({ type: "add", text: b[j++]! });
  }
  while (i < n) out.push({ type: "del", text: a[i++]! });
  while (j < m) out.push({ type: "add", text: b[j++]! });
  return out;
}
export const wordDiff = (a: string, b: string) => diff(a.split(/(\s+)/), b.split(/(\s+)/));
export const lineDiff = (a: string, b: string) => diff(a.split("\n"), b.split("\n"));

/* ---------- Markdown export ---------- */
const esc = (s: string) => s.replace(/\|/g, "\\|");
export function toMarkdown(r: RunResult, amendment?: { label: string; stale: Validation; before: RunResult }): string {
  const L = [
    `# LexForge Report`, ``, `> Compliance-engineering draft, not formal legal counsel.`, ``,
    `**Run status:** ${r.status.toUpperCase()} (${r.validation.checked} citations checked)`, ``,
    `## Intake`, `- Data types: ${r.intake.dataTypes.join(", ") || "-"}`, `- Regions: ${r.intake.regions.join(", ") || "-"}`, `- Flows: ${r.intake.flows.join(", ") || "-"}`,
    ...(r.intake.refused.length ? [``, `**Refused requests:**`, ...r.intake.refused.map((x) => `- ${x}`)] : []),
    ``, `## Conflict matrix`, ``, `| # | Clause A | Clause B | Why they conflict | Evidence |`, `|---|---|---|---|---|`,
    ...r.conflicts.map((c) => `| ${c.id} (${c.severity}) | ${c.a.sectionId} | ${c.b.sectionId} | ${esc(c.why)} | A: "${esc(c.a.quote)}"<br>B: "${esc(c.b.quote)}" |`),
    ``, r.spec, ``, `## Validation`,
    r.validation.ok ? `All citations found verbatim in the corpus.` : r.validation.failures.map((f) => `- FAILED ${f.citation.sectionId}: "${f.citation.quote}" (${f.reason})`).join("\n"),
  ];
  if (amendment) {
    L.push(``, `## Amendment: ${amendment.label}`, ``,
      `Stale citations in the previous spec: ${amendment.stale.failures.length}`,
      ...amendment.stale.failures.map((f) => `- ${f.citation.sectionId}: "${f.citation.quote}"`),
      ``, "```diff", ...lineDiff(amendment.before.spec, r.spec).map((p) => (p.type === "add" ? "+ " : p.type === "del" ? "- " : "  ") + p.text), "```");
  }
  return L.join("\n");
}
