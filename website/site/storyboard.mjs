const flow = 'LR\n  issue[Issue] --> review[Review] --> merged[Merged]';

export const staticSource = `flowchart ${flow}`;
export const storyboard = `animated-flowchart ${flow}

animation {
  at 0ms activate issue
  at 1000ms complete issue
  move issue -> review from 500ms to 1500ms
  at 2000ms activate review
  at 3000ms complete review
  at 3000ms complete merged
}`;

export const durationMs = 3000;
