import { BadRequestException } from '@nestjs/common';
import { MoneyMath } from '../../common/utils/decimal.util';

export interface JewelleryValuationInput {
  pricingMethod: 'WEIGHT_BASED' | 'FIXED_MRP' | 'STONE_PLUS_METAL' | 'RATE_ON_WEIGHT';
  makingChargeType: 'PER_GRAM' | 'PERCENTAGE' | 'FIXED';
  grossWeight: string;
  stoneWeight: string;
  wastagePercent: string;
  makingCharges: string;
  metalRatePerGram: string;
  stoneValue?: string;
  fixedMrp?: string;
  gstRatePercent: string;
}

export interface JewelleryValuationResult {
  netWeight: string;
  wastageWeight: string;
  metalValue: string;
  makingChargeAmount: string;
  stoneAmount: string;
  taxableValue: string;
  gstAmount: string;
  totalPrice: string;
}

/**
 * Decimal-safe jewellery weight, wastage, making-charge, and GST valuation calculator.
 */
export const JewelleryPricingUtil = {
  computeNetWeight(grossWeight: string, stoneWeight: string): string {
    const gross = MoneyMath.from(grossWeight);
    const stone = MoneyMath.from(stoneWeight);
    if (gross.lt(0) || stone.lt(0)) {
      throw new BadRequestException('Weights cannot be negative');
    }
    if (stone.gt(gross)) {
      throw new BadRequestException('Stone weight cannot exceed gross weight');
    }
    return MoneyMath.toWeightString(MoneyMath.sub(gross, stone), 4);
  },

  calculatePrice(input: JewelleryValuationInput): JewelleryValuationResult {
    const netWeightStr = this.computeNetWeight(input.grossWeight, input.stoneWeight);
    const netWeight = MoneyMath.from(netWeightStr);
    const gstRate = MoneyMath.from(input.gstRatePercent);

    if (input.pricingMethod === 'FIXED_MRP') {
      const mrp = MoneyMath.from(input.fixedMrp ?? '0');
      const gst = MoneyMath.percentOf(mrp, gstRate);
      const total = MoneyMath.add(mrp, gst);
      return {
        netWeight: netWeightStr,
        wastageWeight: '0.0000',
        metalValue: '0.00',
        makingChargeAmount: '0.00',
        stoneAmount: '0.00',
        taxableValue: MoneyMath.toCurrencyString(mrp),
        gstAmount: MoneyMath.toCurrencyString(gst),
        totalPrice: MoneyMath.toCurrencyString(total),
      };
    }

    const rate = MoneyMath.from(input.metalRatePerGram);
    const wastageWeight = MoneyMath.percentOf(netWeight, input.wastagePercent);
    const effectiveWeight = MoneyMath.add(netWeight, wastageWeight);
    const metalValue = MoneyMath.mul(effectiveWeight, rate);

    const makingAmount =
      input.makingChargeType === 'PER_GRAM'
        ? MoneyMath.mul(netWeight, input.makingCharges)
        : input.makingChargeType === 'PERCENTAGE'
          ? MoneyMath.percentOf(metalValue, input.makingCharges)
          : MoneyMath.from(input.makingCharges);

    const stoneAmount =
      input.pricingMethod === 'STONE_PLUS_METAL'
        ? MoneyMath.from(input.stoneValue ?? '0')
        : MoneyMath.from(0);

    const taxable = MoneyMath.add(MoneyMath.add(metalValue, makingAmount), stoneAmount);
    const gstAmount = MoneyMath.percentOf(taxable, gstRate);
    const total = MoneyMath.add(taxable, gstAmount);

    return {
      netWeight: netWeightStr,
      wastageWeight: MoneyMath.toWeightString(wastageWeight, 4),
      metalValue: MoneyMath.toCurrencyString(metalValue),
      makingChargeAmount: MoneyMath.toCurrencyString(makingAmount),
      stoneAmount: MoneyMath.toCurrencyString(stoneAmount),
      taxableValue: MoneyMath.toCurrencyString(taxable),
      gstAmount: MoneyMath.toCurrencyString(gstAmount),
      totalPrice: MoneyMath.toCurrencyString(total),
    };
  },
};
