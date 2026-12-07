import { estimateCostUsd } from '../providers/pricing';
import type {
  BudgetCheckResult,
  ExtensionSettings,
  ProviderId,
  TokenUsage,
  UsageLedger,
} from '../types';

export const USAGE_STORAGE_KEY = 'ownread_usage_ledger_v1';
const WARNING_THRESHOLD = 0.8;

export interface KeyValueStore {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown): Promise<void>;
}

const chromeStorageAdapter: KeyValueStore = {
  async get(key: string): Promise<unknown> {
    const res = await chrome.storage.local.get(key);
    return res[key];
  },
  async set(key: string, value: unknown): Promise<void> {
    await chrome.storage.local.set({ [key]: value });
  },
};

/**
 * Computes the billing cycle identifier based on the user's configured reset day (1..28).
 * Example: resetDay = 15. On 2026-12-10 -> "2026-11@15". On 2026-12-15 -> "2026-12@15".
 */
export function computeBillingPeriodKey(date: Date, resetDay: number): string {
  const safeDay = Math.max(1, Math.min(28, Math.floor(resetDay || 1)));
  let year = date.getFullYear();
  let month = date.getMonth() + 1; // 1..12

  if (date.getDate() < safeDay) {
    month -= 1;
    if (month === 0) {
      month = 12;
      year -= 1;
    }
  }

  const mm = String(month).padStart(2, '0');
  return `${year}-${mm}@${safeDay}`;
}

export function createEmptyLedger(periodKey: string): UsageLedger {
  const emptyStats = () => ({
    costUsd: 0,
    inputTokens: 0,
    outputTokens: 0,
    cachedTokens: 0,
    requests: 0,
  });

  return {
    periodKey,
    totalCostUsd: 0,
    totalInputTokens: 0,
    totalOutputTokens: 0,
    totalCachedTokens: 0,
    totalRequests: 0,
    cacheHits: 0,
    estimatedSavedUsd: 0,
    byProvider: {
      gemini: emptyStats(),
      openai: emptyStats(),
      anthropic: emptyStats(),
    },
  };
}

export function evaluateBudget(
  settings: Pick<ExtensionSettings, 'monthlyBudgetUsd' | 'budgetHardStop'>,
  ledger: UsageLedger,
): BudgetCheckResult {
  const limitUsd = Math.max(0, Number(settings.monthlyBudgetUsd) || 0);
  const usedUsd = Math.max(0, ledger.totalCostUsd);

  if (limitUsd <= 0) {
    return {
      allowed: true,
      status: 'unlimited',
      percentUsed: 0,
      usedUsd,
      limitUsd: 0,
      remainingUsd: 0,
    };
  }

  const ratio = usedUsd / limitUsd;
  const percentUsed = Math.min(100, Math.round(ratio * 1000) / 10);
  const remainingUsd = Math.max(0, Number((limitUsd - usedUsd).toFixed(6)));

  if (usedUsd >= limitUsd) {
    return {
      allowed: !settings.budgetHardStop,
      status: 'exceeded',
      percentUsed: 100,
      usedUsd,
      limitUsd,
      remainingUsd: 0,
    };
  }

  if (ratio >= WARNING_THRESHOLD) {
    return {
      allowed: true,
      status: 'warning',
      percentUsed,
      usedUsd,
      limitUsd,
      remainingUsd,
    };
  }

  return {
    allowed: true,
    status: 'ok',
    percentUsed,
    usedUsd,
    limitUsd,
    remainingUsd,
  };
}

export class BudgetGuard {
  private readonly store: KeyValueStore;
  private writeQueue: Promise<unknown> = Promise.resolve();

  constructor(store?: KeyValueStore) {
    this.store = store ?? chromeStorageAdapter;
  }

  private enqueue<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.writeQueue.then(fn, fn);
    this.writeQueue = next.catch(() => undefined);
    return next;
  }

  async getLedger(resetDay: number, now = new Date()): Promise<UsageLedger> {
    const periodKey = computeBillingPeriodKey(now, resetDay);
    const raw = (await this.store.get(USAGE_STORAGE_KEY)) as UsageLedger | undefined;

    if (!raw || raw.periodKey !== periodKey) {
      const fresh = createEmptyLedger(periodKey);
      await this.store.set(USAGE_STORAGE_KEY, fresh);
      return fresh;
    }

    return raw;
  }

  async check(settings: ExtensionSettings, now = new Date()): Promise<BudgetCheckResult> {
    const ledger = await this.getLedger(settings.budgetResetDay, now);
    return evaluateBudget(settings, ledger);
  }

  async recordUsage(params: {
    provider: ProviderId;
    modelId: string;
    usage: TokenUsage;
    settings: ExtensionSettings;
    now?: Date;
  }): Promise<{ ledger: UsageLedger; budget: BudgetCheckResult; deltaCostUsd: number }> {
    return this.enqueue(async () => {
      const now = params.now ?? new Date();
      const ledger = await this.getLedger(params.settings.budgetResetDay, now);

      // For Gemini Free Tier, API calls are $0, though we still track tokens & requests.
      const isFreeTierPlan =
        params.provider === 'gemini' && params.settings.subscriptionPlan === 'gemini-free';
      const deltaCostUsd = isFreeTierPlan
        ? 0
        : estimateCostUsd(params.modelId, params.usage, params.provider);

      const inputTokens = Math.max(0, params.usage.inputTokens);
      const outputTokens = Math.max(0, params.usage.outputTokens);
      const cachedTokens = Math.max(0, params.usage.cachedTokens ?? 0);

      ledger.totalCostUsd = Number((ledger.totalCostUsd + deltaCostUsd).toFixed(7));
      ledger.totalInputTokens += inputTokens;
      ledger.totalOutputTokens += outputTokens;
      ledger.totalCachedTokens += cachedTokens;
      ledger.totalRequests += 1;

      const prov = ledger.byProvider[params.provider];
      prov.costUsd = Number((prov.costUsd + deltaCostUsd).toFixed(7));
      prov.inputTokens += inputTokens;
      prov.outputTokens += outputTokens;
      prov.cachedTokens += cachedTokens;
      prov.requests += 1;

      await this.store.set(USAGE_STORAGE_KEY, ledger);
      return {
        ledger,
        budget: evaluateBudget(params.settings, ledger),
        deltaCostUsd,
      };
    });
  }

  async recordCacheHits(params: {
    hitCount: number;
    estimatedSavedUsd: number;
    settings: ExtensionSettings;
    now?: Date;
  }): Promise<UsageLedger> {
    return this.enqueue(async () => {
      const ledger = await this.getLedger(params.settings.budgetResetDay, params.now ?? new Date());
      ledger.cacheHits += Math.max(0, params.hitCount);
      ledger.estimatedSavedUsd = Number(
        (ledger.estimatedSavedUsd + Math.max(0, params.estimatedSavedUsd)).toFixed(7),
      );
      await this.store.set(USAGE_STORAGE_KEY, ledger);
      return ledger;
    });
  }

  async reset(resetDay: number, now = new Date()): Promise<UsageLedger> {
    return this.enqueue(async () => {
      const fresh = createEmptyLedger(computeBillingPeriodKey(now, resetDay));
      await this.store.set(USAGE_STORAGE_KEY, fresh);
      return fresh;
    });
  }
}
