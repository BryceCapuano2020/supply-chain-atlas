import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { testBikeBundle } from '../test/fixtures/bundle';
import { testKettleBundle } from '../test/fixtures/kettle';
import { makeBundle } from '../test/helpers';

import { eyebrowOf, Masthead } from './Masthead';

import type { Bundle } from '../contract/types';

describe('eyebrowOf', () => {
  it('reads the catalogue number and the category', () => {
    expect(eyebrowOf(testKettleBundle)).toBe('Field note 098 · Electric kettle');
  });

  it('falls back to "Product study" for a 2.0 bundle, which has neither field', () => {
    expect(
      eyebrowOf({
        ...testBikeBundle,
        schema_version: '2.0',
        number: undefined,
        category: undefined,
      }),
    ).toBe('Product study');
  });

  it('keeps the number alone when the category is blank', () => {
    expect(eyebrowOf(makeBundle({ category: '  ' }))).toBe('Field note 099');
  });
});

describe('Masthead', () => {
  it('is the page title with its subtitle, the standfirst, and the four facts in one row', () => {
    render(<Masthead bundle={testKettleBundle} />);
    expect(
      screen.getByRole('heading', { level: 1, name: testKettleBundle.title }),
    ).toBeInTheDocument();
    expect(screen.getByText(testKettleBundle.subtitle)).toBeInTheDocument();
    expect(screen.getByText(testKettleBundle.summary ?? '')).toBeInTheDocument();
    for (const label of ['Parts', 'Sources', 'Statements', 'Open questions']) {
      expect(screen.getByText(label, { selector: 'dt' })).toBeInTheDocument();
    }
  });

  it('shows no standfirst when a 2.0 bundle has no summary', () => {
    const bundle: Bundle = {
      ...testKettleBundle,
      schema_version: '2.0',
      summary: undefined,
      number: undefined,
      category: undefined,
    };
    render(<Masthead bundle={bundle} />);
    expect(screen.getByText('Product study')).toBeInTheDocument();
    expect(screen.queryByText(testKettleBundle.summary ?? 'no summary')).not.toBeInTheDocument();
  });
});
