import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateQuote } from '../src/pricing.js';
import { interpretBrief } from '../src/assistant.js';

test('calculates subtotal, tax, deposit, and balance server-side', () => {
  const quote = calculateQuote({
    musicianFees: 1000, rehearsalCosts: 150, soundSetup: 250,
    transportation: 100, otherExpenses: 0, taxRate: 15, depositPercent: 40
  });
  assert.equal(quote.subtotal, 1500);
  assert.equal(quote.tax, 225);
  assert.equal(quote.total, 1725);
  assert.equal(quote.deposit, 690);
  assert.equal(quote.balance, 1035);
  assert.equal(quote.currency, 'GHS');
});

test('rejects invalid quote amounts and percentages', () => {
  assert.throws(() => calculateQuote({ musicianFees: -1 }), /non-negative/);
  assert.throws(() => calculateQuote({ taxRate: 101 }), /between 0 and 100/);
  assert.throws(() => calculateQuote({ depositPercent: -1 }), /between 0 and 100/);
});

test('assistant marks its fallback and asks for missing booking details', async () => {
  const result = await interpretBrief('Wedding in Accra for 250 guests');
  assert.equal(result.mode, 'Rules-based fallback');
  assert.equal(result.recommendation, 'Four-piece');
  assert.ok(result.missingDetails.includes('event date'));
  assert.ok(result.missingDetails.includes('budget'));
});

test('assistant extracts the configured band choice and basic event details', async () => {
  const result = await interpretBrief('Wedding in Accra on 2026-12-19 for 250 guests, budget GHS 15,000, 2 hours');
  assert.equal(result.recommendation, 'Four-piece');
  assert.equal(result.extracted.eventDate, '2026-12-19');
  assert.equal(result.extracted.audienceSize, 250);
  assert.equal(result.extracted.budget, 15000);
  assert.equal(result.extracted.performanceDuration, '2 hours');
});
