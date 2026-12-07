# Brief for writing one mock exam

You are writing ONE original mock exam for a Microsoft certification practice site
(project folder `E:\Claude\Projects\exam`). The site imitates the Pearson VUE exam experience and
shows an explanation for every question, so explanations matter as much as questions.

Read first:
1. `content/SPEC.md` – exact JSON format, question types and quality rules. Follow it exactly.
2. `docs/study-guides.md` – the CURRENT official skills outline (verbatim bullets), weights, and the list
   of renames/retirements as of late 2026. Every question must map to a bullet of the outline.
3. `content/<cert>/cert.json` – domain keys you must use in `domain`.

## Hard rules
* **Original content only.** Never reproduce real exam questions, "dump" questions or questions from
  other practice-test vendors. Write new scenario-based items at real exam difficulty (mostly medium,
  some hard, few easy). No trivia that is not in the outline.
* **Accuracy first.** When you are not 100% sure about a product behaviour, a limit, a SKU feature, a
  DAX/M/KQL/CLI/PowerShell syntax or a portal option, check it on learn.microsoft.com (WebSearch /
  WebFetch) before using it. Do not test preview features as GA; use current names (semantic model,
  Microsoft Entra ID, Azure Monitor Agent, Azure Update Manager, Standard Load Balancer, Application
  Gateway v2, etc.). Avoid testing anything retired (Datamarts, Basic LB, MMA, App Gateway v1,
  Q&A visual setup, Blueprints for new designs …). If an item depends on a fact that changes often
  (prices, exact limits), avoid it or state the fact in the stem.
* Exactly one defensible answer (or exactly `select` correct options). If an expert could argue for
  a second option, rewrite the item.
* `explanation` (markdown, 80–250 words): why the correct answer is right AND why each distractor is
  wrong, plus the key concept to remember. For single/multi also fill `optionNotes` for every option.
* `refs`: 1–3 real learn.microsoft.com URLs that support the answer (prefer stable doc pages; check
  that the URL exists if unsure).
* Code in stems uses fenced blocks with a language; dropdown placeholders `[[1]]` may sit inside code.
* Vary which option letter is correct (roughly even spread of A/B/C/D). Do not make the correct option
  systematically the longest.
* Ids: `<cert>-m<NN>-q<NNN>` numbered from 001 in delivery order.

## Structure of the mock
Write the files under `content-src/<cert>/mock-<NN>/`:
* `exam.json` → `{ "title": "Mock Exam <N>", "caseStudies": [ ... ] }`
* `s1.json`, `s2.json`, … → one Section object each (see SPEC), in delivery order.

Write the questions in several Write calls (one section per file; split the big standard section into
`s1.json` only after it is complete – keep each file valid JSON). Then run:

```
node scripts/assemble.js <cert> <NN>
node scripts/check-content.js <cert>
```

Fix every ERROR and every WARN for your file, re-run until clean.

Question-type mix for the standard section (approximate): 45% single, 15% multi (select 2 or 3),
12% yesno (3 statements), 12% dropdown (2–3 blanks, often in code: DAX, M, KQL, Azure CLI,
PowerShell, Bicep/ARM JSON), 8% order (pick 3–5 of 5–7 items), 8% match (3–4 targets).
The domain mix of the whole mock must follow the outline weights.

Case-study sections: a realistic multi-tab scenario (Overview, Existing environment, Requirements –
technical and business requirements, constraints; 500–900 words in total) followed by questions that
can only be answered by combining the requirements with product knowledge. Case-study questions use
the normal types (single, multi, yesno, dropdown, match …).

Series sections: 2 series of 3 `goal` questions. Each series shares one stem (problem + goal) and
offers different solutions; usually only one solution in a series meets the goal, but it may be none
or several – decide by the facts. The explanation of each must say why the solution does / does not
meet the goal.

When done, reply with: file path, question count per domain and per type, the list of facts you
verified on the web, and anything you were unsure about.
