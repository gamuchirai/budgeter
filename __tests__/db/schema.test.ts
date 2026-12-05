/// <reference types="jest" />
import * as schema from '../../src/db/schema';

describe('db schema placeholder', () => {
  it('resolves as a valid module ready for Feature 3 table definitions', () => {
    expect(schema).toBeDefined();
    expect(Object.keys(schema)).toEqual([]);
  });
});
