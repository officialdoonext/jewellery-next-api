import { BadRequestException } from '@nestjs/common';
import Decimal from 'decimal.js';
import { MoneyMath } from '../../common/utils/decimal.util';

export type RoundingRule = 'NONE' | 'NEAREST_UNIT';

export interface BillingLineInput {
  quantity: number;
  pricingMethod: 'WEIGHT_BASED' | 'FIXED_MRP' | 'STONE_PLUS_METAL' | 'RATE_ON_WEIGHT';
  grossWeight: string;
  stoneWeight: string;
  metalRatePerGram: string;
  wastageType: 'PERCENTAGE' | 'FIXED_GRAMS' | 'FIXED_AMOUNT';
  wastageValue: string;
  makingChargeType: 'PER_GRAM' | 'PERCENTAGE' | 'FIXED';
  makingChargeInput: string;
  stoneValue: string;
  fixedUnitPrice?: string;
  discountAmount: string;
  gstRate: string;
}

export interface CalculatedBillingLine {
  quantity: number;
  unitGrossWeight: string;
  unitStoneWeight: string;
  unitNetWeight: string;
  totalGrossWeight: string;
  totalStoneWeight: string;
  totalNetWeight: string;
  appliedGoldRatePerGram: string;
  metalValue: string;
  wastageWeight: string;
  wastageAmount: string;
  makingChargeAmount: string;
  stoneValue: string;
  discountAmount: string;
  taxableAmount: string;
  gstRate: string;
  gstAmount: string;
  lineTotal: string;
}

export interface CalculatedInvoiceTotals {
  lines: CalculatedBillingLine[];
  totalGrossWeight: string;
  totalStoneWeight: string;
  totalNetWeight: string;
  totalMetalValue: string;
  totalMakingCharges: string;
  totalWastageAmount: string;
  totalStoneValue: string;
  discountAmount: string;
  taxableAmount: string;
  taxAmount: string;
  roundOffAmount: string;
  grandTotal: string;
}

export const BillingCalculator = {
  calculateLine(input: BillingLineInput): CalculatedBillingLine {
    if (!Number.isInteger(input.quantity) || input.quantity <= 0) {
      throw new BadRequestException('Quantity must be a positive integer');
    }

    const qty = MoneyMath.from(input.quantity);
    const grossUnit = MoneyMath.from(input.grossWeight);
    const stoneUnit = MoneyMath.from(input.stoneWeight);

    if (grossUnit.lt(0) || stoneUnit.lt(0)) {
      throw new BadRequestException('Weights cannot be negative');
    }
    if (stoneUnit.gt(grossUnit)) {
      throw new BadRequestException('Stone weight cannot exceed gross weight');
    }

    const netUnit = MoneyMath.sub(grossUnit, stoneUnit);
    const totalGross = MoneyMath.mul(grossUnit, qty);
    const totalStone = MoneyMath.mul(stoneUnit, qty);
    const totalNet = MoneyMath.mul(netUnit, qty);

    const rate = MoneyMath.from(input.metalRatePerGram);
    const lineDiscount = MoneyMath.from(input.discountAmount);
    const gstRate = MoneyMath.from(input.gstRate);

    if (rate.lt(0) || lineDiscount.lt(0) || gstRate.lt(0)) {
      throw new BadRequestException('Rates, discounts, and GST cannot be negative');
    }

    let metalValue = MoneyMath.from(0);
    let wastageWeight = MoneyMath.from(0);
    let wastageAmount = MoneyMath.from(0);
    let makingChargeAmount = MoneyMath.from(0);
    let totalStoneValue = MoneyMath.from(0);
    let preDiscountValue: Decimal;

    if (input.pricingMethod === 'FIXED_MRP') {
      const unitPrice = MoneyMath.from(input.fixedUnitPrice ?? '0');
      if (unitPrice.lt(0)) {
        throw new BadRequestException('Fixed unit price cannot be negative');
      }
      preDiscountValue = MoneyMath.mul(unitPrice, qty);
    } else {
      metalValue = MoneyMath.mul(totalNet, rate);

      if (input.wastageType === 'PERCENTAGE') {
        wastageWeight = MoneyMath.percentOf(totalNet, input.wastageValue);
        wastageAmount = MoneyMath.mul(wastageWeight, rate);
      } else if (input.wastageType === 'FIXED_GRAMS') {
        wastageWeight = MoneyMath.mul(input.wastageValue, qty);
        wastageAmount = MoneyMath.mul(wastageWeight, rate);
      } else {
        wastageAmount = MoneyMath.mul(input.wastageValue, qty);
      }

      if (input.makingChargeType === 'PER_GRAM') {
        makingChargeAmount = MoneyMath.mul(totalNet, input.makingChargeInput);
      } else if (input.makingChargeType === 'PERCENTAGE') {
        const baseForMaking = MoneyMath.add(metalValue, wastageAmount);
        makingChargeAmount = MoneyMath.percentOf(baseForMaking, input.makingChargeInput);
      } else {
        makingChargeAmount = MoneyMath.mul(input.makingChargeInput, qty);
      }

      totalStoneValue = MoneyMath.mul(input.stoneValue, qty);
      preDiscountValue = MoneyMath.add(
        MoneyMath.add(metalValue, wastageAmount),
        MoneyMath.add(makingChargeAmount, totalStoneValue),
      );
    }

    if (lineDiscount.gt(preDiscountValue)) {
      throw new BadRequestException('Line discount cannot exceed line pre-discount value');
    }

    const taxable = MoneyMath.sub(preDiscountValue, lineDiscount);
    const gstAmount = MoneyMath.percentOf(taxable, gstRate);
    const lineTotal = MoneyMath.add(taxable, gstAmount);

    return {
      quantity: input.quantity,
      unitGrossWeight: MoneyMath.toWeightString(grossUnit, 4),
      unitStoneWeight: MoneyMath.toWeightString(stoneUnit, 4),
      unitNetWeight: MoneyMath.toWeightString(netUnit, 4),
      totalGrossWeight: MoneyMath.toWeightString(totalGross, 4),
      totalStoneWeight: MoneyMath.toWeightString(totalStone, 4),
      totalNetWeight: MoneyMath.toWeightString(totalNet, 4),
      appliedGoldRatePerGram: MoneyMath.toCurrencyString(rate, 4),
      metalValue: MoneyMath.toCurrencyString(metalValue, 4),
      wastageWeight: MoneyMath.toWeightString(wastageWeight, 4),
      wastageAmount: MoneyMath.toCurrencyString(wastageAmount, 4),
      makingChargeAmount: MoneyMath.toCurrencyString(makingChargeAmount, 4),
      stoneValue: MoneyMath.toCurrencyString(totalStoneValue, 4),
      discountAmount: MoneyMath.toCurrencyString(lineDiscount, 4),
      taxableAmount: MoneyMath.toCurrencyString(taxable, 4),
      gstRate: MoneyMath.toWeightString(gstRate, 4),
      gstAmount: MoneyMath.toCurrencyString(gstAmount, 4),
      lineTotal: MoneyMath.toCurrencyString(lineTotal, 4),
    };
  },

  calculateInvoice(
    inputs: BillingLineInput[],
    invoiceDiscountAmount = '0',
    roundingRule: RoundingRule = 'NEAREST_UNIT',
  ): CalculatedInvoiceTotals {
    if (inputs.length === 0) {
      throw new BadRequestException('At least one product line is required');
    }

    const calculatedLines = inputs.map((item) => this.calculateLine(item));

    let totalGrossWeight = MoneyMath.from(0);
    let totalStoneWeight = MoneyMath.from(0);
    let totalNetWeight = MoneyMath.from(0);
    let totalMetalValue = MoneyMath.from(0);
    let totalMakingCharges = MoneyMath.from(0);
    let totalWastageAmount = MoneyMath.from(0);
    let totalStoneValue = MoneyMath.from(0);
    let lineDiscountSum = MoneyMath.from(0);
    let subtotalTaxable = MoneyMath.from(0);
    let subtotalGst = MoneyMath.from(0);

    for (const line of calculatedLines) {
      totalGrossWeight = MoneyMath.add(totalGrossWeight, line.totalGrossWeight);
      totalStoneWeight = MoneyMath.add(totalStoneWeight, line.totalStoneWeight);
      totalNetWeight = MoneyMath.add(totalNetWeight, line.totalNetWeight);
      totalMetalValue = MoneyMath.add(totalMetalValue, line.metalValue);
      totalMakingCharges = MoneyMath.add(totalMakingCharges, line.makingChargeAmount);
      totalWastageAmount = MoneyMath.add(totalWastageAmount, line.wastageAmount);
      totalStoneValue = MoneyMath.add(totalStoneValue, line.stoneValue);
      lineDiscountSum = MoneyMath.add(lineDiscountSum, line.discountAmount);
      subtotalTaxable = MoneyMath.add(subtotalTaxable, line.taxableAmount);
      subtotalGst = MoneyMath.add(subtotalGst, line.gstAmount);
    }

    const headerDiscount = MoneyMath.from(invoiceDiscountAmount);
    if (headerDiscount.lt(0)) {
      throw new BadRequestException('Invoice discount cannot be negative');
    }
    if (headerDiscount.gt(subtotalTaxable)) {
      throw new BadRequestException('Invoice discount cannot exceed taxable subtotal');
    }

    // Proportionally adjust GST if an invoice-level discount is applied
    let finalTaxable = subtotalTaxable;
    let finalGst = subtotalGst;
    if (headerDiscount.gt(0) && subtotalTaxable.gt(0)) {
      finalTaxable = MoneyMath.sub(subtotalTaxable, headerDiscount);
      const ratio = MoneyMath.div(finalTaxable, subtotalTaxable);
      finalGst = MoneyMath.mul(subtotalGst, ratio);
    }

    const totalDiscount = MoneyMath.add(lineDiscountSum, headerDiscount);
    const roundedTaxable = new Decimal(MoneyMath.toCurrencyString(finalTaxable, 2));
    const roundedGst = new Decimal(MoneyMath.toCurrencyString(finalGst, 2));
    const rawGrandTotal = MoneyMath.add(roundedTaxable, roundedGst);

    let grandTotal = rawGrandTotal;
    let roundOff = MoneyMath.from(0);

    if (roundingRule === 'NEAREST_UNIT') {
      grandTotal = rawGrandTotal.toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
      roundOff = MoneyMath.sub(grandTotal, rawGrandTotal);
    }

    return {
      lines: calculatedLines,
      totalGrossWeight: MoneyMath.toWeightString(totalGrossWeight, 4),
      totalStoneWeight: MoneyMath.toWeightString(totalStoneWeight, 4),
      totalNetWeight: MoneyMath.toWeightString(totalNetWeight, 4),
      totalMetalValue: MoneyMath.toCurrencyString(totalMetalValue, 4),
      totalMakingCharges: MoneyMath.toCurrencyString(totalMakingCharges, 4),
      totalWastageAmount: MoneyMath.toCurrencyString(totalWastageAmount, 4),
      totalStoneValue: MoneyMath.toCurrencyString(totalStoneValue, 4),
      discountAmount: MoneyMath.toCurrencyString(totalDiscount, 4),
      taxableAmount: MoneyMath.toCurrencyString(roundedTaxable, 4),
      taxAmount: MoneyMath.toCurrencyString(roundedGst, 4),
      roundOffAmount: MoneyMath.toCurrencyString(roundOff, 4),
      grandTotal: MoneyMath.toCurrencyString(grandTotal, 4),
    };
  },
};
