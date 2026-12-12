import type { AxeResults } from 'axe-core';

const IMPACT_ORDER = ['critical', 'serious', 'moderate', 'minor'] as const;

function report(results: AxeResults): void {
  if (results.violations.length === 0) {
    console.info('[a11y] axe-core: nenhuma violação encontrada.');
    return;
  }
  console.group(`[a11y] axe-core: ${results.violations.length} violação(ões)`);
  for (const impact of IMPACT_ORDER) {
    const group = results.violations.filter((violation) => (violation.impact ?? 'minor') === impact);
    if (group.length === 0) continue;
    console.groupCollapsed(`${impact} (${group.length})`);
    for (const violation of group) {
      console.warn(`${violation.id} — ${violation.help}`);
      for (const node of violation.nodes) {
        console.log(`  ${node.target.join(' ')}`);
        if (node.failureSummary) console.log(`  ${node.failureSummary}`);
      }
    }
    console.groupEnd();
  }
  console.groupEnd();
}

export function auditAccessibility(): void {
  if (!import.meta.env.DEV) return;
  const schedule = (): void => {
    void import('axe-core')
      .then(({ default: axe }) =>
        axe.run(document, {
          runOnly: {
            type: 'tag',
            values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'],
          },
        }),
      )
      .then(report)
      .catch(() => undefined);
  };
  window.setTimeout(schedule, 1500);
}
