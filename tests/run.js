// Minimal test runner: each test file exports `tests` = [[name, fn], ...]. A test may be async.
import { readFileSync } from 'node:fs';
import { setAliases } from '../app/js/commands.js';
import { tests as commandTests } from './commands.test.js';
import { tests as glossaryTests } from './glossary.test.js';
import { tests as reportTests } from './report.test.js';
import { tests as dictationTests } from './dictation.test.js';
import { tests as fixesTests } from './fixes.test.js';
import { tests as tamilScriptTests } from './tamil-script.test.js';
import { tests as v7Tests } from './v7.test.js';
import { tests as replaceTests } from './replace.test.js';
import { tests as paperTests } from './paper.test.js';
import { tests as finaleTests } from './finale.test.js';

// The same aliases file the app loads at boot.
setAliases(JSON.parse(readFileSync(new URL('../app/data/aliases.json', import.meta.url), 'utf8')));

let pass = 0;
let fail = 0;
for (const [name, fn] of [...commandTests, ...glossaryTests, ...reportTests, ...dictationTests, ...fixesTests, ...tamilScriptTests, ...v7Tests, ...replaceTests, ...paperTests, ...finaleTests]) {
  try {
    await fn();
    pass++;
  } catch (e) {
    fail++;
    console.error(`FAIL  ${name}\n      ${e.message}`);
  }
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
