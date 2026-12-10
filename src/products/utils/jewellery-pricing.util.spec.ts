import { BadRequestException } from '@nestjs/common';
import { JewelleryPricingUtil } from './jewellery-pricing.util';

describe('JewelleryPricingUtil', () => {
  it('computes netWeight accurately using decimal arithmetic and rejects stoneWeight > grossWeight', () => {
    expect(JewelleryPricingUtil.computeNetWeight('15.5000', '1.2550')).toBe('14.2450');
    expect(() => JewelleryPricingUtil.computeNetWeight('5.0000', '5.5000')).toThrow(
      BadRequestException,
    );
  });

  it('calculates WEIGHT_BASED valuation with wastage, percentage making charges, and 3% GST', () => {
    const res = JewelleryPricingUtil.calculatePrice({
      pricingMethod: 'WEIGHT_BASED',
      makingChargeType: 'PERCENTAGE',
      grossWeight: '10.5000',
      stoneWeight: '0.5000',
      wastagePercent: '2.0000',
      makingCharges: '10.0000',
      metalRatePerGram: '7000.0000',
      gstRatePercent: '3.0000',
    });

    // net = 10g, wastage = 0.2g => effective = 10.2g * 7000 = 71,400
    // making = 10% of 71,400 = 7,140 => taxable = 78,540 => gst 3% = 2,356.20 => total = 80,896.20
    expect(res.netWeight).toBe('10.0000');
    expect(res.wastageWeight).toBe('0.2000');
    expect(res.metalValue).toBe('71400.00');
    expect(res.makingChargeAmount).toBe('7140.00');
    expect(res.taxableValue).toBe('78540.00');
    expect(res.gstAmount).toBe('2356.20');
    expect(res.totalPrice).toBe('80896.20');
  });

  it('supports STONE_PLUS_METAL and FIXED_MRP pricing methods', () => {
    const stoneRes = JewelleryPricingUtil.calculatePrice({
      pricingMethod: 'STONE_PLUS_METAL',
      makingChargeType: 'PER_GRAM',
      grossWeight: '6.0000',
      stoneWeight: '1.0000',
      wastagePercent: '0',
      makingCharges: '600.0000',
      metalRatePerGram: '6000.0000',
      stoneValue: '25000.00',
      gstRatePercent: '3.0000',
    });

    // metal = 5 * 6000 = 30,000; making = 5 * 600 = 3,000; stone = 25,000 => taxable = 58,000; gst = 1,740; total = 59,740
    expect(stoneRes.totalPrice).toBe('59740.00');

    const mrpRes = JewelleryPricingUtil.calculatePrice({
      pricingMethod: 'FIXED_MRP',
      makingChargeType: 'FIXED',
      grossWeight: '4.0000',
      stoneWeight: '0.0000',
      wastagePercent: '0',
      makingCharges: '0',
      metalRatePerGram: '0',
      fixedMrp: '15000.00',
      gstRatePercent: '3.0000',
    });

    expect(mrpRes.taxableValue).toBe('15000.00');
    expect(mrpRes.totalPrice).toBe('15450.00');
  });
});
