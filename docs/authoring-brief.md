# Authoring brief: new mock exam (for writers)

Repo: E:\Claude\Projects\exam (ExamSim, Microsoft certification practice site, live at exam.phuongcode.com). Today is 2026-12-07.

## Where and what
- Write the mock in `content-src/<cert>/mock-NN/` (create the folder): `exam.json` (title "Mock Exam N" + caseStudies) and section files `s1.json`, `s2.json`, ...
- Use an existing mock of the SAME cert as the exact template for structure, schema, field names, question types, markdown style, explanation depth, per-option notes and Microsoft Learn reference fields. Read at least one existing mock fully before writing (e.g. `content-src/<cert>/mock-01/`). `scripts/check-content.js` documents the validation rules — read it.
- Structure per cert (match exactly):
  - AZ-104: 52 questions — s1 standard (40, mixed types), s2 series (6 `goal` questions, 2 problem scenarios x 3 solutions), s3 case study (6). Domains: identity 12, storage 10, compute 12, network 10, monitor 8 (±1).
  - AZ-305: 50 questions — s1 standard (34), s2 series (6 `goal`), s3 case study A (5), s4 case study B (5). Domains: identity 13, data 11, continuity 9, infra 17 (±1).
  - PL-300: 52 questions — s1 standard (40), s2 series (6 `goal`, or the same series style used in existing PL-300 mocks), s3 case study (6). Domains: prepare 14, model 14, visualize 14, manage 10 (±1).
- Question ids: `<cert>-mNN-qNNN` numbered 001.. in order across sections (e.g. `az104-m04-q001`). Use a realistic mix of question types like the existing mocks (single, multi, dropdown, yesno, match, order, goal), with difficulty 1–3 spread.
- The `skill` field must be a skill name from the official study guide for the cert (as the existing mocks do).

## Quality bar (most important)
- Every question must be ORIGINAL (real exam items are under NDA; never reproduce dumps). Write scenario-based questions in the Pearson VUE/Microsoft style.
- Exactly ONE defensible answer (or the exact keyed set). Distractors must be plausible but clearly wrong for a stated reason.
- Every fact must be correct and current as of today (December 2026). Your training data may be stale: verify against learn.microsoft.com (product docs, the official study guide / skills outline, limits pages, DAX/M reference, CLI reference) with WebSearch/WebFetch whenever a question depends on a specific fact (limits, SKU/tier features, defaults, names, syntax, retirements, licensing). Use current names (Microsoft Entra ID, semantic model, Azure Catalyst for Azure Migrate — convention: stems may say "Azure Migrate", explanation adds a rename note; Resiliency for Business Continuity Center). Do not test retired features as if current.
- Explanations: why the answer is right, why each distractor is wrong, a key concept line, and Microsoft Learn links (real URLs you have confirmed exist).
- For DAX / M / KQL / CLI code, mentally execute it and make sure the keyed answer produces the stated result.
- Avoid repeating scenarios already used in the existing mocks of this cert: skim the stems of all existing mocks for the cert (`content-src/<cert>/mock-*/s*.json`) and pick different scenarios, numbers, and company names. Other writers are creating sibling mocks in parallel; your brief lists a focus area to emphasise so the new mocks differ — still cover the whole skills outline with the domain counts above.

## Build and check
From E:\Claude\Projects\exam run: `node scripts/assemble.js <cert> NN`, `node scripts/check-content.js` (must be 0 errors and ideally 0 warnings for your mock), and `npm test` (the scoring test verifies the key scores 1000). Fix until clean.

## Do not
- Edit anything outside `content-src/<cert>/mock-NN/` and the generated `content/<cert>/exams/mock-NN.json`.
- Run scripts under `_gen/` or `src/` folders in content-src.
- git commit or push.

## Report back (concise)
Question count by domain and type, case study company names, the main topics covered, any facts you were unsure about (and how you resolved them), and the check/test results.
