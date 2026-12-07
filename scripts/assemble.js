#!/usr/bin/env node
// Merges content-src/<cert>/mock-NN/{exam.json,s1.json,s2.json,...} into content/<cert>/exams/mock-NN.json
// Usage: node scripts/assemble.js pl300 01
const fs = require('fs');
const path = require('path');
const [cert, nn] = process.argv.slice(2);
if (!cert || !nn) { console.error('usage: node scripts/assemble.js <cert> <NN>'); process.exit(1); }
const src = path.join(__dirname, '..', 'content-src', cert, `mock-${nn}`);
const head = JSON.parse(fs.readFileSync(path.join(src, 'exam.json'), 'utf8'));
const files = fs.readdirSync(src).filter(f => /^s\d+\.json$/.test(f)).sort((a, b) => parseInt(a.slice(1)) - parseInt(b.slice(1)));
const sections = files.map(f => { try { return JSON.parse(fs.readFileSync(path.join(src, f), 'utf8')); } catch (e) { console.error(`${f}: ${e.message}`); process.exit(1); } });
const exam = { id: `${cert}-mock-${nn}`, cert, title: head.title || `Mock Exam ${Number(nn)}`, ...(head.durationMin ? { durationMin: head.durationMin } : {}), caseStudies: head.caseStudies || [], sections };
const out = path.join(__dirname, '..', 'content', cert, 'exams', `mock-${nn}.json`);
fs.writeFileSync(out, JSON.stringify(exam, null, 2) + '\n');
console.log(`wrote ${out}: ${sections.length} sections, ${sections.reduce((n, s) => n + s.questions.length, 0)} questions`);
