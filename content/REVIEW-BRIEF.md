# Reviewer brief – accuracy verification of one mock exam

You are an independent technical reviewer. Today is 2026-12-07. Your job is to make sure every question in ONE mock exam is
accurate and current, has exactly one defensible answer, and has a correct explanation. You did not write it – be skeptical.

## Files
- Source of truth: `content-src/<cert>/mock-NN/exam.json` (case studies) and `s1.json … sN.json` (sections).
  Some folders also contain generator scripts (`src/` or `_gen/`). The JSON files are canonical from now on: edit the JSON
  directly and then DELETE the generator folder (`src/` or `_gen/`) so nobody regenerates stale content.
- After editing: `node scripts/assemble.js <cert> <NN>` then `node scripts/check-content.js <cert>` (must be 0 errors)
  and `node scripts/test-scoring.js`.
- Format spec: `content/SPEC.md`. Current facts (renames, retirements, outline): `docs/study-guides.md`.
- Keep working files inside that mock folder. Never use a shared scratchpad.

## For every question check
1. **Answer key correct** under current Azure / Power BI behavior (late 2026). Verify against learn.microsoft.com with
   WebFetch/WebSearch whenever you are not certain – especially limits, SKUs/tiers, retirements, preview vs GA, UI names.
2. **Exactly one defensible answer** (or the stated number for multi). If a distractor is arguably also correct, rewrite the
   distractor or tighten the stem with a concrete constraint. For yes/no and goal items, each statement must be unambiguous.
3. **Explanation** says why the right answer is right and each wrong option is wrong, with no factual errors; option notes
   match the options; refs point to relevant learn.microsoft.com pages (fetch to confirm they exist).
4. **Currency**: no retired/renamed product used as a correct answer (Azure AD→Entra ID, MMA→AMA, Basic LB/IP retired,
   App Gateway v1 retired, Datamarts retired, Q&A visual retired, Azure Migrate→Azure Catalyst rename note, Azure Data Studio
   retired, Blueprints retiring, Azure Cache for Redis→Azure Managed Redis, B2C not sold to new customers, etc.).
5. **Exam realism**: style of the real Microsoft exam, no trick wording, no answer given away by the stem.
6. Case-study questions must be answerable from the case text.

## Output
Fix problems directly in the JSON. Then report: the number of questions reviewed, a list of every change (question id –
what was wrong – what you changed, with the source URL), and any item you could not settle.
