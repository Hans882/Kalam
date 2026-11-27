// Minimal test runner: each test file exports `tests` = [[name, fn], ...].
import { tests as commandTests } from './commands.test.js';
import { tests as glossaryTests } from './glossary.test.js';

let pass = 0;
let fail = 0;
for (const [name, fn] of [...commandTests, ...glossaryTests]) {
  try {
    fn();
    pass++;
  } catch (e) {
    fail++;
    console.error(`FAIL  ${name}\n      ${e.message}`);
  }
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
