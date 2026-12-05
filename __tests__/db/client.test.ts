/// <reference types="jest" />
const mockSqliteInstance = { execSync: jest.fn(), closeSync: jest.fn() };
const mockDrizzleInstance = { query: jest.fn() };

const mockOpenDatabaseSync = jest.fn(() => mockSqliteInstance);
const mockDrizzle = jest.fn(() => mockDrizzleInstance);

jest.mock('expo-sqlite', () => ({
  openDatabaseSync: mockOpenDatabaseSync,
}));

jest.mock('drizzle-orm/expo-sqlite', () => ({
  drizzle: mockDrizzle,
}));

describe('db client', () => {
  beforeEach(() => {
    jest.resetModules();
    mockOpenDatabaseSync.mockReturnValue(mockSqliteInstance);
    mockDrizzle.mockReturnValue(mockDrizzleInstance);
  });

  // covers: REQ-2
  it('opens hearth.db with change listener enabled and wraps it with drizzle', () => {
    let client!: typeof import('../../src/db/client');
    jest.isolateModules(() => {
      client = require('../../src/db/client');
    });

    expect(mockOpenDatabaseSync).toHaveBeenCalledTimes(1);
    expect(mockOpenDatabaseSync).toHaveBeenCalledWith('hearth.db', {
      enableChangeListener: true,
    });
    expect(mockDrizzle).toHaveBeenCalledTimes(1);
    expect(mockDrizzle).toHaveBeenCalledWith(mockSqliteInstance);
    expect(client.sqlite).toBe(mockSqliteInstance);
    expect(client.db).toBe(mockDrizzleInstance);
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
