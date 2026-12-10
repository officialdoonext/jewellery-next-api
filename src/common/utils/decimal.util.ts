import Decimal from 'decimal.js';

Decimal.set({
  precision: 28,
  rounding: Decimal.ROUND_HALF_UP,
});

export type DecimalInput = Decimal.Value;

/**
 * Decimal-safe arithmetic utilities for financial amounts, metal weights, and purity calculations.
 * JavaScript native floating-point arithmetic must never be used for monetary or metal calculations.
 */
export const MoneyMath = {
  from(value: DecimalInput): Decimal {
    return new Decimal(value);
  },

  add(a: DecimalInput, b: DecimalInput): Decimal {
    return new Decimal(a).plus(b);
  },

  sub(a: DecimalInput, b: DecimalInput): Decimal {
    return new Decimal(a).minus(b);
  },

  mul(a: DecimalInput, b: DecimalInput): Decimal {
    return new Decimal(a).times(b);
  },

  div(a: DecimalInput, b: DecimalInput): Decimal {
    const divisor = new Decimal(b);
    if (divisor.isZero()) {
      throw new Error('Division by zero is not permitted in financial calculations');
    }
    return new Decimal(a).dividedBy(divisor);
  },

  /**
   * Rounds currency values to 2 decimal places using ROUND_HALF_UP and formats as fixed string
   * suitable for PostgreSQL NUMERIC(18, 4) storage.
   */
  toCurrencyString(value: DecimalInput, scale = 2): string {
    return new Decimal(value).toDecimalPlaces(scale, Decimal.ROUND_HALF_UP).toFixed(scale);
  },

  /**
   * Rounds metal weights (grams) to 4 decimal places for NUMERIC(12, 4).
   */
  toWeightString(value: DecimalInput, scale = 4): string {
    return new Decimal(value).toDecimalPlaces(scale, Decimal.ROUND_HALF_UP).toFixed(scale);
  },

  /**
   * Computes percentage (e.g., GST or interest rate): amount * (ratePercent / 100).
   */
  percentOf(amount: DecimalInput, ratePercent: DecimalInput): Decimal {
    return new Decimal(amount).times(ratePercent).dividedBy(100);
  },
};
