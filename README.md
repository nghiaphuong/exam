# exam.phuongcode.com

Practice exams in the style of Microsoft certifications (PL-300, AZ-104, AZ-305), built from the official "Skills measured" outlines. All questions are original; none come from real exams.

- Pearson VUE-style exam runner: single/multi choice, yes/no, drop-down, ordering, matching, goal series and case studies, with a timer and review screen
- Practice mode with a "Show answer" button and full explanations; answer-key page for every mock
- Simulated Azure portal plus Cloud Shell labs, graded automatically (AZ-104, AZ-305)
- Users, attempt history, dashboards, and an admin area (stats, item analysis, reports, content toggles, audit log)

Certifications are modules under `content/<cert>/` (`cert.json`, `exams/`, `labs/`). To add a certification, add a folder; to remove one, delete the folder or disable it in Admin → Content.

```
npm install
npm start          # http://localhost:3077 (uses SQLite locally, MySQL when DB_HOST is set)
npm test
```
