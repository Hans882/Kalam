// help.js — layered help. "Kalam, help" speaks at most four commands, with a short pause between them, then says how to
// hear more. Saying help again moves to the next group. Any speech from the student cancels it (cancel()).
import { P, HELP_TOPICS, HELP_GAP_MS, HELP_GROUP_COUNT } from './prompts.js';

const sleepMs = (ms) => new Promise((r) => setTimeout(r, ms));

/** deps: say(prompt) -> Promise<{cancelled}>, sleep(ms) (replaceable in tests). */
export function createHelp({ say, sleep = sleepMs, gapMs = HELP_GAP_MS }) {
  let next = 0; // group spoken by the next plain "help"
  let run = 0; // id of the help that is currently speaking; changing it cancels it

  /** Speak one help layer. topic: 'basic' | 'edit' | 'nav' | 'spell' (or nothing for the next layer). Resolves true if it finished. */
  async function speak(topic) {
    const me = ++run;
    const group = topic in HELP_TOPICS ? HELP_TOPICS[topic] : next;
    next = (group + 1) % HELP_GROUP_COUNT;
    for (const item of P.helpGroup(group)) {
      const r = await say(item);
      if ((r && r.cancelled) || me !== run) return false;
      await sleep(gapMs);
      if (me !== run) return false;
    }
    const r = await say(P.helpMore());
    return !(r && r.cancelled) && me === run;
  }

  return {
    speak,
    cancel() { run++; },
    reset() { run++; next = 0; },
    get nextGroup() { return next; },
  };
}
