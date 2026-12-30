// Small pure helpers about bikes in the garage: the name from brand, model and version, and the range checks
// for number facts. Adding a bike by name is engine/addbike.ts. No DOM, no repair content.

import type { Value } from '../../../core/conditions.js';

/** A name from brand, model and version, e.g. "Specialized Allez Elite"; empty when none is known. */
export function bikeTitle(facts: Record<string, Value>): string {
  return ['bike.brand', 'bike.model', 'bike.version'].map((k) => facts[k]).filter((v) => v !== undefined && String(v).trim()).join(' ');
}

/** Why a number does not fit the fact's min, max or fixed values; null when it fits. */
export function numberProblem(fact: any, v: number): string | null {
  if (!Number.isFinite(v)) return 'Enter a number.';
  const unit = fact?.unit === 'deg' ? '°' : fact?.unit ? ` ${fact.unit}` : '';
  if (Array.isArray(fact?.values) && fact.type === 'number' && !fact.values.includes(v)) return `Choose one of ${fact.values.join(', ')}.`;
  const { min, max } = fact ?? {};
  if (min !== undefined && max !== undefined && (v < min || v > max)) return `Must be between ${min} and ${max}${unit}.`;
  if (min !== undefined && v < min) return `Must be at least ${min}${unit}.`;
  if (max !== undefined && v > max) return `Must be at most ${max}${unit}.`;
  return null;
}
