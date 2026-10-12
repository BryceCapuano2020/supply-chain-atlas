import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { testBikeBundle } from '../../test/fixtures/bundle';

import { RecordView } from './RecordView';

describe('RecordView preview playback', () => {
  it('waits for the reader to press Play instead of starting the timeline automatically', () => {
    window.history.replaceState(null, '', '/items/test-bike/?record=1');
    render(<RecordView bundle={testBikeBundle} svgUrl="/products/test-bike/illustration.svg" />);

    expect(screen.getByRole('button', { name: 'Play recording' })).toHaveTextContent('Play');
    expect(screen.queryByRole('button', { name: 'Pause recording' })).not.toBeInTheDocument();
    expect(screen.getByRole('main')).toHaveAttribute('data-beat', 'title');
  });
});
