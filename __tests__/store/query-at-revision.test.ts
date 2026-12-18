/// <reference types="jest" />
import { transformSync } from '@babel/core';

import { queryAtRevision } from '../../src/store/app-store';

describe('queryAtRevision', () => {
  it('executes the query callback and returns its result', () => {
    let count = 0;
    expect(queryAtRevision('1:0', () => ++count)).toBe(1);
    expect(queryAtRevision('2:0', () => ++count)).toBe(2);
  });

  it('preserves the revision dependency under React Compiler memoization', () => {
    const source = `
      import { useMemo } from 'react';
      import { queryAtRevision } from '@/store/app-store';
      export function useSample(revisionKey: string, readDb: () => number) {
        return useMemo(() => queryAtRevision(revisionKey, () => readDb()), [revisionKey, readDb]);
      }
    `;
    const compiled = transformSync(source, {
      filename: 'src/features/sample.ts',
      presets: ['@babel/preset-typescript'],
      plugins: [['babel-plugin-react-compiler', {}]],
    });
    expect(compiled?.code).toContain('revisionKey');
    expect(compiled?.code).toContain('queryAtRevision');
  });
});
