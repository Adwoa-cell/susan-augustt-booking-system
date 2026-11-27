const roundMoney = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;

export function calculateQuote(input) {
  const fields = ['musicianFees', 'rehearsalCosts', 'soundSetup', 'transportation', 'otherExpenses'];
  const items = fields.map((field) => {
    const amount = Number(input[field] ?? 0);
    if (!Number.isFinite(amount) || amount < 0) throw new Error(`${field} must be a non-negative number.`);
    return { description: field.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase()), amount: roundMoney(amount) };
  });
  const subtotal = roundMoney(items.reduce((sum, item) => sum + item.amount, 0));
  const taxRate = Number(input.taxRate ?? 0);
  const depositPercent = Number(input.depositPercent ?? 50);
  if (!Number.isFinite(taxRate) || taxRate < 0 || taxRate > 100) throw new Error('Tax rate must be between 0 and 100.');
  if (!Number.isFinite(depositPercent) || depositPercent < 0 || depositPercent > 100) throw new Error('Deposit percentage must be between 0 and 100.');
  const tax = roundMoney(subtotal * taxRate / 100);
  const total = roundMoney(subtotal + tax);
  const deposit = roundMoney(total * depositPercent / 100);
  return { items, subtotal, taxRate, tax, total, depositPercent, deposit, balance: roundMoney(total - deposit), currency: input.currency || 'GHS' };
}
