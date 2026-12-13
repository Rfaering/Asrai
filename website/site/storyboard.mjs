const handoffs = 'LR\n  issue(Issue) --> review(Review) --> merged(Merged)';
export const staticSource = `flowchart ${handoffs}`;

const twoHandoffs = `animated-flowchart ${handoffs}

animation {
  at 200ms activate issue over 450ms
  move issue -> review from 650ms to 2250ms with handoff
  at 2250ms activate review over 450ms
  at 2400ms complete issue over 420ms
  move review -> merged from 2900ms to 4500ms with handoff
  at 4500ms activate merged over 150ms
  at 4650ms complete review over 420ms
  at 5070ms complete merged over 420ms
}`;

const simpleSteps = `animated-flowchart LR
  issue[Issue] --> review[Review] --> merged[Merged]

animation {
  at 0ms activate issue
  at 1000ms complete issue
  move issue -> review from 500ms to 1500ms
  at 2000ms activate review
  at 3000ms complete review
  at 3000ms complete merged
}`;

export const examples = {
  handoffs: {
    source: twoHandoffs, durationMs: 6200, completeMs: 5490,
    hint: 'Try changing review(Review) to review(Peer review).',
  },
  simple: {
    source: simpleSteps, durationMs: 3000, completeMs: 3000,
    hint: 'Try changing 2000ms to 1800ms to start Review earlier.',
  },
};
