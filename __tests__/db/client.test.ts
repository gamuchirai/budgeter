/// <reference types="jest" />
const mockSqliteInstance = { execSync: jest.fn(), closeSync: jest.fn() };
const mockTx = {
  delete: jest.fn(() => ({ run: jest.fn() })),
};
const mockDrizzleInstance = {
  query: jest.fn(),
  transaction: jest.fn((fn: (tx: typeof mockTx) => unknown) => fn(mockTx)),
};
const mockMigrate = jest.fn(async () => undefined);

const mockOpenDatabaseSync = jest.fn(() => mockSqliteInstance);
const mockDrizzle = jest.fn(() => mockDrizzleInstance);

jest.mock('expo-sqlite', () => ({
  openDatabaseSync: mockOpenDatabaseSync,
}));

jest.mock('drizzle-orm/expo-sqlite', () => ({
  drizzle: mockDrizzle,
}));

jest.mock('drizzle-orm/expo-sqlite/migrator', () => ({
  migrate: mockMigrate,
}));

describe('db client', () => {
  beforeEach(() => {
    jest.resetModules();
    mockOpenDatabaseSync.mockReturnValue(mockSqliteInstance);
    mockDrizzle.mockReturnValue(mockDrizzleInstance);
    mockMigrate.mockResolvedValue(undefined);
    mockSqliteInstance.execSync.mockClear();
    mockTx.delete.mockClear();
  });

  it('opens hearth.db with change listener enabled and wraps it with drizzle schema', () => {
    let client!: typeof import('../../src/db/client');
    jest.isolateModules(() => {
      client = require('../../src/db/client');
    });

    expect(mockOpenDatabaseSync).toHaveBeenCalledTimes(1);
    expect(mockOpenDatabaseSync).toHaveBeenCalledWith('hearth.db', {
      enableChangeListener: true,
    });
    expect(mockDrizzle).toHaveBeenCalledTimes(1);
    expect(mockDrizzle).toHaveBeenCalledWith(mockSqliteInstance, {
      schema: expect.objectContaining({
        households: expect.anything(),
        syncOutbox: expect.anything(),
        syncState: expect.anything(),
        authSessionState: expect.anything(),
        budgetAlertDismissals: expect.anything(),
      }),
    });
    expect(client.sqlite).toBe(mockSqliteInstance);
    expect(client.db).toBe(mockDrizzleInstance);
  });

  it('initializes WAL mode, disables SQLite FK checks, and runs migrations', async () => {
    let client!: typeof import('../../src/db/client');
    jest.isolateModules(() => {
      client = require('../../src/db/client');
    });

    const result = await client.initializeDatabase();

    expect(result).toEqual({ ok: true, value: undefined });
    expect(mockSqliteInstance.execSync).toHaveBeenNthCalledWith(1, 'PRAGMA journal_mode = WAL;');
    expect(mockSqliteInstance.execSync).toHaveBeenNthCalledWith(2, 'PRAGMA foreign_keys = OFF;');
    expect(mockMigrate).toHaveBeenCalledTimes(1);
  });

  it('runs the registered wipe fence before truncating all 11 tables', async () => {
    let client!: typeof import('../../src/db/client');
    jest.isolateModules(() => {
      client = require('../../src/db/client');
    });

    const order: string[] = [];
    client.registerWipeFence(async () => {
      order.push('fence');
    });
    mockDrizzleInstance.transaction.mockImplementationOnce((fn) => {
      order.push('truncate');
      return fn(mockTx);
    });

    const result = await client.wipeLocalData();

    expect(result).toEqual({ ok: true, value: undefined });
    expect(order).toEqual(['fence', 'truncate']);
    expect(mockTx.delete).toHaveBeenCalledTimes(11);
  });

  it('propagates errors when opening the SQLite database fails', () => {
    mockOpenDatabaseSync.mockImplementationOnce(() => {
      throw new Error('SQLite unavailable');
    });

    expect(() => {
      jest.isolateModules(() => {
        require('../../src/db/client');
      });
    }).toThrow('SQLite unavailable');
  });
});
