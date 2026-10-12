import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { Disclosure } from './Disclosure';
import { focusLandmark } from './sections';
import { StudyContents } from './StudyContents';

afterEach(() => {
  window.history.replaceState(null, '', '/');
});

describe('secondary reading sections', () => {
  it('keeps detail collapsed and supports ordinary reader toggles', () => {
    render(
      <Disclosure id="sources" title="Sources">
        <p>Exact source records</p>
      </Disclosure>,
    );
    const title = screen.getByText('Sources');
    expect(
      screen.getByRole('group', { name: /Sources|Research method and data/ }),
    ).not.toHaveAttribute('open');
    fireEvent.click(title);
    expect(screen.getByRole('group', { name: /Sources|Research method and data/ })).toHaveAttribute(
      'open',
    );
    fireEvent.click(title);
    expect(
      screen.getByRole('group', { name: /Sources|Research method and data/ }),
    ).not.toHaveAttribute('open');
  });

  it('opens a directly linked section and focuses its heading', async () => {
    window.history.replaceState(null, '', '/#method');
    render(
      <Disclosure id="method" title="Research method and data">
        <p>Records</p>
      </Disclosure>,
    );
    const title = screen.getByRole('heading', { name: 'Research method and data' });
    await waitFor(() => {
      expect(title).toHaveFocus();
    });
    expect(screen.getByRole('group', { name: /Sources|Research method and data/ })).toHaveAttribute(
      'open',
    );
  });

  it('opens the target from Contents, closes Contents, and moves focus into the section', async () => {
    render(
      <>
        <StudyContents />
        <Disclosure id="sources" title="Sources">
          <p>Records</p>
        </Disclosure>
      </>,
    );
    const contents = screen.getByText('Contents');
    fireEvent.click(contents);
    const link = screen.getByRole('link', { name: 'Sources' });
    expect(link).toHaveAttribute('href', '#sources');
    fireEvent.click(link);
    expect(screen.getByRole('group', { name: 'Contents' })).not.toHaveAttribute('open');
    const title = screen.getByRole('heading', { name: 'Sources' });
    await waitFor(() => {
      expect(title).toHaveFocus();
    });
    expect(screen.getByRole('group', { name: /Sources|Research method and data/ })).toHaveAttribute(
      'open',
    );
  });

  it('closes Contents with Escape and returns focus to its trigger', () => {
    render(<StudyContents />);
    const contents = screen.getByText('Contents');
    fireEvent.click(contents);
    fireEvent.keyDown(screen.getByRole('link', { name: 'Sources' }), { key: 'Escape' });
    expect(screen.getByRole('group', { name: 'Contents' })).not.toHaveAttribute('open');
    expect(contents).toHaveFocus();
  });

  it('opens every closed ancestor of a nested direct target', async () => {
    render(
      <Disclosure id="method" title="Method">
        <details aria-label="Audit">
          <summary>Audit</summary>
          <section id="audit">
            <h2>Audit records</h2>
          </section>
        </details>
      </Disclosure>,
    );
    await focusLandmark('audit');
    const title = screen.getByRole('heading', { name: 'Audit records' });
    expect(title).toHaveFocus();
    expect(screen.getByRole('group', { name: 'Audit' })).toHaveAttribute('open');
    expect(screen.getByRole('group', { name: 'Method' })).toHaveAttribute('open');
  });
});
