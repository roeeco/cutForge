// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ActionTile, ChoiceCard, Disclosure, Section } from '../src/ui/Section';
import { useStore } from '../src/store/store';

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  Element.prototype.scrollIntoView = vi.fn();
  useStore.setState({
    selection: null,
    revealSection: null,
    viewPrefs: { ...useStore.getState().viewPrefs, sections: {} },
  });
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe('Section & Disclosure primitives', () => {
  it('renders warning even while closed, exposes aria-controls, and returns focus on close', () => {
    act(() => {
      root.render(
        React.createElement(
          Disclosure,
          {
            title: 'Support',
            icon: 'connect',
            summary: 'None',
            count: 2,
            warning: React.createElement('p', { 'data-testid': 'warn-msg' }, 'Overlap detected'),
            testId: 'disc',
            headTestId: 'disc-head',
          },
          React.createElement('button', { 'data-testid': 'inner-btn' }, 'Edit'),
        ),
      );
    });

    const head = host.querySelector('[data-testid="disc-head"]') as HTMLButtonElement;
    expect(head.getAttribute('aria-expanded')).toBe('false');
    expect(head.getAttribute('aria-controls')).toBeTruthy();
    expect(host.querySelector('[data-testid="warn-msg"]')?.textContent).toBe('Overlap detected');
    expect(host.querySelector('[data-testid="inner-btn"]')).toBeNull();

    act(() => head.click());
    expect(head.getAttribute('aria-expanded')).toBe('true');
    const inner = host.querySelector('[data-testid="inner-btn"]') as HTMLButtonElement;
    expect(inner).not.toBeNull();
    expect(document.getElementById(head.getAttribute('aria-controls')!)).not.toBeNull();

    act(() => inner.focus());
    expect(document.activeElement).toBe(inner);

    act(() => head.click());
    expect(head.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(head);
  });

  it('reveals Section transiently via revealKey without mutating saved viewPrefs.sections', async () => {
    act(() => {
      root.render(
        React.createElement(
          Section,
          { id: 'workshop.base.lid', revealKey: 'lid', title: 'Lid', testId: 'lid-sec', headTestId: 'lid-head' },
          React.createElement('button', { 'data-testid': 'lid-action' }, 'Choose lid'),
        ),
      );
    });

    expect(host.querySelector('[data-testid="lid-sec"]')?.getAttribute('data-open')).toBe('false');

    await act(async () => {
      useStore.getState().requestRevealSection('lid');
      await new Promise((r) => setTimeout(r, 30));
    });

    expect(host.querySelector('[data-testid="lid-sec"]')?.getAttribute('data-open')).toBe('true');
    expect(host.querySelector('[data-testid="lid-action"]')).not.toBeNull();
    expect(useStore.getState().viewPrefs.sections?.['workshop.base.lid']).toBeUndefined();
  });

  it('renders ActionTile and ChoiceCard with accessible state', () => {
    const onTile = vi.fn();
    const onChoice = vi.fn();
    act(() => {
      root.render(
        React.createElement(
          React.Fragment,
          null,
          React.createElement(ActionTile, { icon: 'move', label: 'Pick a face', pressed: true, onClick: onTile, testId: 'tile-1' }),
          React.createElement(ChoiceCard, {
            title: 'Fold it',
            caption: '1 piece · Card',
            badge: 'Recommended',
            active: true,
            onClick: onChoice,
            testId: 'choice-1',
          }),
        ),
      );
    });

    const tile = host.querySelector('[data-testid="tile-1"]') as HTMLButtonElement;
    const choice = host.querySelector('[data-testid="choice-1"]') as HTMLButtonElement;
    expect(tile.getAttribute('aria-pressed')).toBe('true');
    expect(choice.getAttribute('aria-pressed')).toBe('true');
    act(() => {
      tile.click();
      choice.click();
    });
    expect(onTile).toHaveBeenCalledTimes(1);
    expect(onChoice).toHaveBeenCalledTimes(1);
  });
});
