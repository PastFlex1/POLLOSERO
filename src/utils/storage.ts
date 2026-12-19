import { createInitialPosState } from '../data/seedData';
import { PosState } from '../types/pos';
import { normalizeTaxRegime } from './sriConfigLogic';

const STORAGE_KEY = 'brasa_real_pos_state_v3';

export function loadPosState(): PosState {
  if (typeof window === 'undefined') {
    return createInitialPosState();
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return createInitialPosState();
    }
    const parsed = JSON.parse(raw) as Partial<PosState>;
    const defaults = createInitialPosState();
    if (
      parsed &&
      parsed.version === 3 &&
      Array.isArray(parsed.products) &&
      Array.isArray(parsed.orders)
    ) {
      const mergedConfig = parsed.config
        ? {
            ...defaults.config,
            ...parsed.config,
            company: {
              ...defaults.config.company,
              ...parsed.config.company,
              taxRegime: normalizeTaxRegime(parsed.config.company?.taxRegime),
            },
            signature: {
              ...defaults.config.signature,
              ...parsed.config.signature,
            },
            admin: {
              ...defaults.config.admin,
              ...parsed.config.admin,
              smtp: {
                ...defaults.config.admin.smtp!,
                ...parsed.config.admin?.smtp,
              },
            },
          }
        : defaults.config;

      const migratedShift = parsed.currentShift ?? {
        id: 'shift-migrated',
        shiftNumber: `T-${String((parsed.shiftClosures?.length ?? 0) + 1).padStart(3, '0')}`,
        status: parsed.registerOpen === false ? ('closed' as const) : ('open' as const),
        openedAt: parsed.registerOpenedAt || defaults.registerOpenedAt,
        openedBy:
          parsed.config?.users?.[0]?.name ?? defaults.config.users[0].name,
        openingCash:
          typeof parsed.openingFloat === 'number'
            ? parsed.openingFloat
            : defaults.openingFloat,
        movements: Array.isArray(parsed.cashMovements)
          ? parsed.cashMovements
          : defaults.cashMovements,
      };

      return {
        ...defaults,
        ...(parsed as PosState),
        categories: Array.isArray(parsed.categories) ? parsed.categories : defaults.categories,
        creditNotes: Array.isArray(parsed.creditNotes) ? parsed.creditNotes : [],
        heldTickets: Array.isArray(parsed.heldTickets) ? parsed.heldTickets : [],
        customers: Array.isArray(parsed.customers) ? parsed.customers : defaults.customers,
        suppliers: Array.isArray(parsed.suppliers) ? parsed.suppliers : defaults.suppliers,
        purchases: Array.isArray(parsed.purchases) ? parsed.purchases : defaults.purchases,
        promotions: Array.isArray(parsed.promotions) ? parsed.promotions : defaults.promotions,
        kardex: Array.isArray(parsed.kardex) ? parsed.kardex : defaults.kardex,
        cashMovements: Array.isArray(parsed.cashMovements)
          ? parsed.cashMovements
          : defaults.cashMovements,
        currentShift: migratedShift,
        nextShiftSeq:
          typeof parsed.nextShiftSeq === 'number'
            ? parsed.nextShiftSeq
            : (parsed.shiftClosures?.length ?? 0) + 2,
        config: mergedConfig,
      };
    }
    return defaults;
  } catch {
    return createInitialPosState();
  }
}

export function savePosState(state: PosState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota issues in restricted environments
  }
}

export function clearPosState(): PosState {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }
  return createInitialPosState();
}
