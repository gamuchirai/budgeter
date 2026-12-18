import { useMemo } from 'react';
import { queryAtRevision, useAppStore } from '@/store/app-store';
import { resolveActiveHouseholdContext } from '../../transactions/context';
import { SalarySplitSheet } from './SalarySplitSheet';

/**
 * Global sequential SalarySplitSheet mounted in `(tabs)/_layout.tsx` so
 * logging an `income` transaction in Quick Add immediately offers to split it.
 */
export function GlobalSalarySplitSheet() {
  const prompt = useAppStore((s) => s.salarySplitPrompt);
  const closeSalarySplit = useAppStore((s) => s.closeSalarySplit);
  const dataRevision = useAppStore((s) => s.dataRevision);

  const context = useMemo(() => {
    if (!prompt) {
      return null;
    }
    const res = queryAtRevision(dataRevision, () => resolveActiveHouseholdContext());
    return res.ok ? res.value : null;
  }, [prompt, dataRevision]);

  if (!prompt || !context || !context.household || !context.actorMember) {
    return null;
  }

  return (
    <SalarySplitSheet
      visible={Boolean(prompt)}
      householdId={context.household.id}
      actorMemberId={context.actorMember.id}
      currencyCode={context.household.baseCurrency}
      baseCents={prompt.amountCents}
      occurredAtMs={prompt.occurredAtMs}
      sourceTitle={prompt.sourceTitle}
      onClose={closeSalarySplit}
    />
  );
}
