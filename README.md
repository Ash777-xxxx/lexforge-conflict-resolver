# LexForge Conflict Resolver

Build "LexForge", a multi-agent regulatory conflict resolver (React + TypeScript + Node API).
CORPUS: Include a bundled mock statute corpus (JSON) with ~20 sections across GDPR, HIPAA, CCPA, India DPDP, and a data-localization/audit law. Each section has id, jurisdiction, text.
AGENTS (pipeline, visible in UI):
1. Intake: user enters a product feature; extract data types, regions, flows.
2. Retriever: keyword/embedding search over corpus only.
3. Mapper: map feature to obligations; every claim must quote the retrieved section verbatim with its id.
4. Conflict Detector: find clause pairs that conflict (e.g., localization vs cross-border audit); output a conflict matrix table (Clause A, Clause B, why they conflict, evidence quotes).
5. Architect: propose a technical workaround (e.g., regional shards, audit proxy, pseudonymization) + draft policy spec.
6. Validator: reject any citation not found verbatim in the corpus; fail the run if one is fabricated.
7. Amendment Engine: a "Inject Amendment" button modifies a section mid-run, then auto re-evaluates the existing specs and shows a diff.
HARD RULES: Never weaken or omit mandatory rights (erasure, breach-notification windows) for business convenience; flag such requests as refused. Show a persistent disclaimer: "Compliance-engineering draft, not formal legal counsel."
UI: input panel, agent progress timeline, conflict matrix, spec view, amendment diff, export to Markdown. give me  a website

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/4a1c810e-62e7-435c-a7d2-9840be0aeb04).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
