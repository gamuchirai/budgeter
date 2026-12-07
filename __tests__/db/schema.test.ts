/// <reference types="jest" />
import * as schema from '../../src/db/schema';

describe('db schema', () => {
  it('exports all 7 synced domain tables and 2 local sync tables', () => {
    expect(schema.households).toBeDefined();
    expect(schema.members).toBeDefined();
    expect(schema.categories).toBeDefined();
    expect(schema.budgets).toBeDefined();
    expect(schema.loans).toBeDefined();
    expect(schema.transactions).toBeDefined();
    expect(schema.receipts).toBeDefined();
    expect(schema.syncOutbox).toBeDefined();
    expect(schema.syncState).toBeDefined();
    expect(schema.authSessionState).toBeDefined();
    expect(schema.budgetAlertDismissals).toBeDefined();
  });
});
