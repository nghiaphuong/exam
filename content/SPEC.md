# Content specification

Every certification is a folder under `content/<certId>/` (lower-case id, e.g. `pl300`).
Adding a folder with a valid `cert.json` adds the module to the site; no code change needed.
Run `npm run check` after every edit: it validates all files against this spec.

```
content/<certId>/cert.json          certification metadata
content/<certId>/exams/*.json       one mock exam per file
content/<certId>/labs/*.json        optional simulated labs (see LABS.md)
```

## cert.json

```json
{
  "id": "pl300",
  "code": "PL-300",
  "name": "Microsoft Power BI Data Analyst",
  "track": "Power BI",                 // grouping on the home page
  "durationMin": 100,                  // default exam time
  "passingScore": 700,                 // scaled 1–1000
  "outlineDate": "2025-04-21",         // date of the skills outline the content follows
  "description": "short text",
  "domains": [ { "key": "prepare", "name": "Prepare the data", "weight": "25–30%" } ],
  "order": 10                          // sort order on the home page
}
```

## Mock exam file (`exams/mock-01.json`)

```json
{
  "id": "pl300-mock-01",               // globally unique, = <certId>-<file name>
  "cert": "pl300",
  "title": "Mock Exam 1",
  "durationMin": 100,                  // optional, defaults to cert.durationMin
  "caseStudies": [ CaseStudy ],        // optional
  "sections": [ Section ]
}
```

### Section

Sections are delivered in order, like the real exam. Once a candidate finishes a
section they cannot return to it.

```json
{ "id": "s1", "kind": "standard", "title": "Section 1", "questions": [ Question ] }
{ "id": "s2", "kind": "series",   "title": "...", "questions": [ goal questions ] }
{ "id": "s3", "kind": "case",     "caseStudy": "cs1", "title": "Case study: Contoso", "questions": [ Question ] }
```

* `standard` – free navigation, mark for review, review screen.
* `series` – "repeated scenario" questions (`type: "goal"`): each question shows the same problem
  with a different proposed solution. Candidate answers Yes/No and **cannot go back** to a previous
  question in the section. 3–4 questions per series, possibly several series in one section
  (questions with the same `series` value form a group).
* `case` – a case study: left pane shows the case study tabs, right pane the question. Free navigation
  inside the section, review screen at the end of the section.

### CaseStudy

```json
{
  "id": "cs1",
  "title": "Litware, Inc.",
  "tabs": [
    { "title": "Overview", "body": "markdown" },
    { "title": "Existing environment", "body": "markdown" },
    { "title": "Requirements", "body": "markdown" }
  ]
}
```

Use realistic fictional company names only (Contoso, Fabrikam, Litware, Adatum, Northwind Traders,
Tailspin Toys, Woodgrove Bank, Wide World Importers, Proseware, Fourth Coffee, Trey Research,
Relecloud, Alpine Ski House, Coho Winery, Lamna Healthcare, …).

### Question – common fields

```json
{
  "id": "pl300-m01-q001",       // unique; prefix <certId>-m<NN>-q<NNN>
  "type": "single",             // see types below
  "domain": "prepare",          // a key from cert.json domains
  "skill": "Clean, transform and load the data",   // sub-skill heading from the outline
  "stem": "markdown",           // the question text, may include exhibits (tables, code)
  "explanation": "markdown",    // full explanation shown by the answer button and answer key
  "refs": [ { "title": "Microsoft Learn page title", "url": "https://learn.microsoft.com/..." } ],
  "difficulty": 2               // 1 easy, 2 medium, 3 hard
}
```

`explanation` must say **why the correct answer is right and why each other option is wrong**.
Use `optionNotes` for per-option reasons when the type has options (single, multi).

### Question types

**single** – one correct option (radio buttons).
```json
"options": [ { "id": "A", "text": "..." }, { "id": "B", "text": "..." } ],
"answer": ["B"],
"optionNotes": { "A": "Wrong because …", "B": "Correct: …" }
```

**multi** – several correct options (checkboxes). `select` = how many to pick; stem must say
"Each correct answer presents …. NOTE: Each correct selection is worth one point." Partial credit.
```json
"select": 2, "options": [...], "answer": ["A", "D"], "optionNotes": {...}
```
A variant where each correct answer is a *complete solution* is fine too ("Each correct answer
presents a complete solution").

**yesno** – hot area with statements, each Yes/No. One point per statement.
```json
"statements": [ { "text": "...", "answer": true }, { "text": "...", "answer": false } ]
```

**dropdown** – hot area with drop-down lists placed in text or code. Stem contains placeholders
`[[1]]`, `[[2]]` … (inside code blocks too). One point per blank.
```json
"stem": "... ```dax\nTotal = [[1]]( Sales[Amount] )\n``` ...",
"blanks": [ { "id": "1", "options": ["SUM", "SUMX", "COUNTROWS"], "answer": "SUM" } ]
```

**order** – drag and drop: build a sequence. Candidate moves `pick` actions from the pool to the
answer area and orders them (distractors allowed when `pick` < items.length). Scored all-or-nothing.
```json
"pick": 3,
"items": [ { "id": "a", "text": "..." }, ... ],
"answer": ["c", "a", "e"]
```

**match** – drag and drop: drag values to targets. A value may be used once, more than once, or
not at all (`reuse`: true/false). One point per target.
```json
"reuse": false,
"choices": [ { "id": "v1", "text": "Import" }, { "id": "v2", "text": "DirectQuery" } ],
"targets": [ { "id": "t1", "text": "Table must show changes within seconds" } ],
"answer": { "t1": "v2" }
```

**goal** – repeated scenario, only inside `series` sections. All questions of one series share the
same `stem` (problem + goal) and differ in `solution`.
```json
"series": "s2-a",
"stem": "Note: This question is part of a series ... (problem and goal)",
"solution": "Solution: You ...",
"answer": false
```

## Markdown supported in stem / explanation / case-study bodies

`**bold**`, `*italic*`, `` `code` ``, fenced code blocks with a language (```dax, ```m, ```kusto,
```json, ```powershell, ```bash, ```bicep), bullet and numbered lists, `> note`, tables
(`| a | b |` with a `|---|---|` header row), and paragraphs separated by blank lines.
Exhibits are written as tables or code blocks. Do not use images.

## Quality rules

1. **Never copy real exam questions or "dump" content.** Write original scenario-based questions
   that test the skills in the official outline, at the real exam's difficulty.
2. Every fact must be correct for the current product as of the outline date (current names:
   Microsoft Entra ID, Azure Monitor Agent, Microsoft Fabric/Power BI service, etc.). If a feature is
   preview, retired or renamed, do not test it as GA.
3. One unambiguous correct answer per item (or exactly `select` correct options). Distractors must be
   plausible but clearly wrong for a stated reason.
4. Explanations cite at least one learn.microsoft.com page in `refs` (real, stable URLs).
5. Domain mix of each mock follows the outline weights.
