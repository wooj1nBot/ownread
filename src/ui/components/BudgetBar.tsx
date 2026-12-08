import React from 'react';
import type {
  BudgetCheckResult,
  ProviderId,
  SubscriptionPlanId,
  UiLanguage,
  UsageLedger,
} from '@/core/types';
import { formatUsd, t, tf } from '@/ui/i18n/messages';

interface BudgetBarProps {
  budget: BudgetCheckResult;
  ledger: UsageLedger;
  provider: ProviderId | null;
  subscriptionPlan: SubscriptionPlanId | null;
  lang: UiLanguage;
  compact?: boolean;
}

export const BudgetBar: React.FC<BudgetBarProps> = ({
  budget,
  ledger,
  provider,
  subscriptionPlan,
  lang,
  compact = false,
}) => {
  const isFreePlan = provider === 'gemini' && subscriptionPlan === 'gemini-free';

  if (isFreePlan) {
    return (
      <div className="space-y-1">
        <div className="flex items-center justify-between text-[12px]">
          <span className="font-medium text-label-secondary">
            {t(lang, 'Gemini 무료 티어', 'Gemini Free Tier')}
          </span>
          <span className="tabular-nums font-semibold text-sys-green">$0.00</span>
        </div>
        <div className="flex items-center justify-between text-[11px] text-label-tertiary">
          <span>{tf(lang, 'requestsCount', { n: ledger.totalRequests })}</span>
          {ledger.cacheHits > 0 && (
            <span className="tabular-nums">
              {tf(lang, 'cachedCount', { n: ledger.cacheHits })}
            </span>
          )}
        </div>
      </div>
    );
  }

  const barColor =
    budget.status === 'exceeded'
      ? 'bg-sys-red'
      : budget.status === 'warning'
        ? 'bg-sys-amber'
        : 'bg-sys-blue';

  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2 text-[12px]">
        <span className="font-medium text-label-secondary">
          {t(lang, '월간 예산', 'Monthly Budget')}
        </span>
        <span className="tabular-nums font-semibold text-label">
          {formatUsd(budget.usedUsd)}
          {budget.limitUsd > 0 ? (
            <span className="font-normal text-label-tertiary"> / {formatUsd(budget.limitUsd)}</span>
          ) : (
            <span className="font-normal text-label-tertiary"> · {t(lang, '무제한', 'No cap')}</span>
          )}
        </span>
      </div>

      {budget.limitUsd > 0 && (
        <div className="h-[4px] w-full overflow-hidden rounded-full bg-track">
          <div
            className={`h-full rounded-full transition-all duration-300 ${barColor}`}
            style={{ width: `${Math.min(100, budget.percentUsed)}%` }}
          />
        </div>
      )}

      <div className="flex items-center justify-between text-[11px] text-label-tertiary">
        <span className={budget.status === 'exceeded' ? 'font-medium text-sys-red' : ''}>
          {budget.status === 'exceeded'
            ? t(lang, '상한 도달 · 중지됨', 'Cap reached · paused')
            : budget.limitUsd > 0
              ? `${budget.percentUsed}%`
              : tf(lang, 'requestsShort', { n: ledger.totalRequests })}
        </span>
        {ledger.cacheHits > 0 && (
          <span className="tabular-nums text-sys-green">
            {compact
              ? tf(lang, 'savedCompact', { usd: formatUsd(ledger.estimatedSavedUsd) })
              : tf(lang, 'savedDetail', {
                  n: ledger.cacheHits,
                  usd: formatUsd(ledger.estimatedSavedUsd),
                })}
          </span>
        )}
      </div>
    </div>
  );
};
