import { MoneyMath } from './decimal.util';

describe('MoneyMath', () => {
  it('avoids IEEE-754 floating-point drift on decimal addition', () => {
    const sum = MoneyMath.add('0.1', '0.2');
    expect(MoneyMath.toCurrencyString(sum)).toBe('0.30');
  });

  it('calculates jewellery GST and making charges with ROUND_HALF_UP precision', () => {
    const metalValue = MoneyMath.mul('12.3450', '7450.25');
    const makingCharge = MoneyMath.percentOf(metalValue, '12');
    const subtotal = MoneyMath.add(metalValue, makingCharge);
    const gst = MoneyMath.percentOf(subtotal, '3');
    const total = MoneyMath.add(subtotal, gst);

    expect(MoneyMath.toWeightString('12.345')).toBe('12.3450');
    expect(MoneyMath.toCurrencyString(metalValue)).toBe('91973.34');
    expect(MoneyMath.toCurrencyString(total)).toBe('106100.44');
  });

  it('throws on division by zero', () => {
    expect(() => MoneyMath.div('100.00', '0')).toThrow(/Division by zero/);
  });
});
