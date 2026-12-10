import { BadRequestException } from '@nestjs/common';
import { BillingCalculator } from './billing-calculator.util';

describe('BillingCalculator (Decimal-safe Jewellery Billing)', () => {
  it('computes weight, percentage wastage, per-gram making charges, GST, and NEAREST_UNIT round-off without floating-point drift', () => {
    const result = BillingCalculator.calculateInvoice(
      [
        {
          quantity: 1,
          pricingMethod: 'STONE_PLUS_METAL',
          grossWeight: '12.5000',
          stoneWeight: '2.5000',
          metalRatePerGram: '7450.0000',
          wastageType: 'PERCENTAGE',
          wastageValue: '8.0000',
          makingChargeType: 'PER_GRAM',
          makingChargeInput: '550.0000',
          stoneValue: '4200.0000',
          discountAmount: '0.0000',
          gstRate: '3.0000',
        },
      ],
      '0.0000',
      'NEAREST_UNIT',
    );

    const line = result.lines[0]!;
    // Net weight = 10.0000g -> Metal = 74500.00, Wastage (0.8g) = 5960.00, Making = 5500.00, Stone = 4200.00
    // Taxable = 90160.00, GST (3%) = 2704.80, Raw total = 92864.80 -> Round off = +0.20 -> Grand Total = 92865.00
    expect(line.totalNetWeight).toBe('10.0000');
    expect(line.metalValue).toBe('74500.0000');
    expect(line.wastageWeight).toBe('0.8000');
    expect(line.wastageAmount).toBe('5960.0000');
    expect(line.makingChargeAmount).toBe('5500.0000');
    expect(result.taxableAmount).toBe('90160.0000');
    expect(result.taxAmount).toBe('2704.8000');
    expect(result.roundOffAmount).toBe('0.2000');
    expect(result.grandTotal).toBe('92865.0000');
  });

  it('supports fixed-gram wastage, invoice-level proportional GST discount, and avoids IEEE 754 binary drift (0.1 + 0.2)', () => {
    const result = BillingCalculator.calculateInvoice(
      [
        {
          quantity: 2,
          pricingMethod: 'WEIGHT_BASED',
          grossWeight: '5.1000',
          stoneWeight: '0.0000',
          metalRatePerGram: '100.0000',
          wastageType: 'FIXED_GRAMS',
          wastageValue: '0.2000',
          makingChargeType: 'FIXED',
          makingChargeInput: '50.0000',
          stoneValue: '0.0000',
          discountAmount: '0.0000',
          gstRate: '3.0000',
        },
      ],
      '60.0000',
      'NONE',
    );

    // Total net = 10.2g -> metal = 1020, wastage (0.4g) = 40, making = 100 -> subtotal taxable = 1160
    // Header discount = 60 -> final taxable = 1100.00, GST (3% of 1100) = 33.00, total = 1133.00
    expect(result.totalNetWeight).toBe('10.2000');
    expect(result.taxableAmount).toBe('1100.0000');
    expect(result.taxAmount).toBe('33.0000');
    expect(result.roundOffAmount).toBe('0.0000');
    expect(result.grandTotal).toBe('1133.0000');
  });

  it('rejects stone weight greater than gross weight and discounts exceeding pre-discount totals', () => {
    expect(() =>
      BillingCalculator.calculateLine({
        quantity: 1,
        pricingMethod: 'WEIGHT_BASED',
        grossWeight: '5.0000',
        stoneWeight: '6.0000',
        metalRatePerGram: '7000',
        wastageType: 'PERCENTAGE',
        wastageValue: '5',
        makingChargeType: 'FIXED',
        makingChargeInput: '100',
        stoneValue: '0',
        discountAmount: '0',
        gstRate: '3',
      }),
    ).toThrow(BadRequestException);

    expect(() =>
      BillingCalculator.calculateInvoice(
        [
          {
            quantity: 1,
            pricingMethod: 'FIXED_MRP',
            grossWeight: '2.0',
            stoneWeight: '0',
            metalRatePerGram: '0',
            wastageType: 'PERCENTAGE',
            wastageValue: '0',
            makingChargeType: 'FIXED',
            makingChargeInput: '0',
            stoneValue: '0',
            fixedUnitPrice: '500.00',
            discountAmount: '0',
            gstRate: '3',
          },
        ],
        '600.00',
      ),
    ).toThrow(BadRequestException);
  });
});
