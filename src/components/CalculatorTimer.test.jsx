// @vitest-environment happy-dom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import ScoreCalculator from './ScoreCalculator';
import MatchTimer from './MatchTimer';
import { clearAllSavedMatches, getSavedMatches } from '../utils/storage';

vi.mock('canvas-confetti', () => ({
  default: vi.fn()
}));

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

function findButtonByText(container, text) {
  const buttons = Array.from(container.querySelectorAll('button'));
  return buttons.find((btn) => btn.textContent?.trim().includes(text));
}

function clickElement(el) {
  act(() => {
    el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
}

describe('ScoreCalculator (Quick Levels Only) & SavedScoresDrawer', () => {
  let container;
  let root;

  beforeEach(() => {
    clearAllSavedMatches();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
    clearAllSavedMatches();
  });

  it('renders Quick Levels only with no Detailed Split mode, caps L4 at 6 (96 pts), adds 12 for L3, supports Max (480), over-38 warning, and Reset', () => {
    act(() => {
      root.render(<ScoreCalculator skillsStopTime={0} setSkillsStopTime={vi.fn()} lang="en" />);
    });

    // No Detailed Split mode switcher
    expect(container.textContent).not.toContain('Detailed Split');
    expect(container.textContent).not.toContain('Red Pyramid');

    const getScore = () => container.querySelector('[data-testid="total-score"]').textContent.trim();
    const getCount = (lvl) => container.querySelector(`[data-testid="count-${lvl}"]`).textContent.trim();

    expect(getScore()).toBe('0');

    // Increment L4 8 times — should cap at 6 (96 pts)
    const incL4 = container.querySelector('button[aria-label="Increase L4"]');
    expect(incL4).toBeTruthy();
    for (let i = 0; i < 8; i++) {
      clickElement(incL4);
    }
    expect(getCount('l4')).toBe('6');
    expect(getScore()).toBe('96');
    expect(incL4.disabled).toBe(true);

    // Increment L3 once — adds 12 pts (96 + 12 = 108)
    const incL3 = container.querySelector('button[aria-label="Increase L3"]');
    clickElement(incL3);
    expect(getCount('l3')).toBe('1');
    expect(getScore()).toBe('108');

    // Max (480) preset
    const maxBtn = findButtonByText(container, 'Max (480)');
    expect(maxBtn).toBeTruthy();
    clickElement(maxBtn);
    expect(getScore()).toBe('480');
    expect(getCount('l4')).toBe('6');
    expect(getCount('l3')).toBe('32');
    expect(container.querySelector('[role="alert"]')).toBeNull();

    // Exceed 38 bags -> over-38 warning appears
    const incFloor = container.querySelector('button[aria-label="Increase Floor"]');
    clickElement(incFloor);
    expect(getScore()).toBe('481');
    const alertEl = container.querySelector('[role="alert"]');
    expect(alertEl).toBeTruthy();
    expect(alertEl.textContent).toContain('38');

    // Reset returns to 0 immediately without confirm dialog
    const resetBtn = findButtonByText(container, 'Reset');
    clickElement(resetBtn);
    expect(getScore()).toBe('0');
    expect(getCount('l4')).toBe('0');
    expect(getCount('l3')).toBe('0');
    expect(getCount('floor')).toBe('0');
    expect(container.querySelector('[role="alert"]')).toBeNull();
  });

  it('saves a score to storage, shows it in SavedScoresDrawer, and restores quick levels on Load', () => {
    const setStopTime = vi.fn();
    act(() => {
      root.render(<ScoreCalculator skillsStopTime={14} setSkillsStopTime={setStopTime} lang="en" />);
    });

    const incL4 = container.querySelector('button[aria-label="Increase L4"]');
    const incL2 = container.querySelector('button[aria-label="Increase L2"]');
    clickElement(incL4); // 16
    clickElement(incL4); // 32
    clickElement(incL2); // 38

    expect(container.querySelector('[data-testid="total-score"]').textContent.trim()).toBe('38');

    // Open inline Save bar and submit
    const saveToggleBtn = findButtonByText(container, 'Save');
    clickElement(saveToggleBtn);

    const noteInput = container.querySelector('input[type="text"]');
    expect(noteInput).toBeTruthy();
    act(() => {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(noteInput, 'Practice run A');
      noteInput.dispatchEvent(new Event('input', { bubbles: true }));
    });

    const confirmBtn = findButtonByText(container, 'Confirm Save');
    expect(confirmBtn).toBeTruthy();
    clickElement(confirmBtn);

    const saved = getSavedMatches();
    expect(saved.length).toBe(1);
    expect(saved[0].score).toBe(38);
    expect(saved[0].details.l4).toBe(2);
    expect(saved[0].details.l2).toBe(1);

    // Reset calculator to 0
    clickElement(findButtonByText(container, 'Reset'));
    expect(container.querySelector('[data-testid="total-score"]').textContent.trim()).toBe('0');

    // Open Saved (1) drawer
    const drawerBtn = findButtonByText(container, 'Saved (1)');
    expect(drawerBtn).toBeTruthy();
    clickElement(drawerBtn);

    const dialog = container.querySelector('dialog');
    expect(dialog).toBeTruthy();
    expect(dialog.textContent).toContain('38');
    expect(dialog.textContent).toContain('Practice run A');

    // Click Load inside drawer -> restores 38 pts (L4=2, L2=1)
    const loadBtn = findButtonByText(dialog, 'Load');
    expect(loadBtn).toBeTruthy();
    clickElement(loadBtn);

    expect(container.querySelector('[data-testid="total-score"]').textContent.trim()).toBe('38');
    expect(container.querySelector('[data-testid="count-l4"]').textContent.trim()).toBe('2');
    expect(container.querySelector('[data-testid="count-l2"]').textContent.trim()).toBe('1');
  });
});

describe('MatchTimer', () => {
  let container;
  let root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('renders with 60s remaining and invokes onRecordStopTime(60) when Record Stop Time is clicked', () => {
    const onRecordStopTime = vi.fn();
    act(() => {
      root.render(<MatchTimer onRecordStopTime={onRecordStopTime} lang="en" />);
    });

    const remainingEl = container.querySelector('[data-testid="timer-remaining"]');
    expect(remainingEl).toBeTruthy();
    expect(remainingEl.textContent.trim()).toBe('60s');

    const phaseEl = container.querySelector('[data-testid="timer-phase"]');
    expect(phaseEl.textContent.trim()).toBe('Countdown');

    const recordBtn = findButtonByText(container, 'Record Stop Time');
    expect(recordBtn).toBeTruthy();
    clickElement(recordBtn);

    expect(onRecordStopTime).toHaveBeenCalledTimes(1);
    expect(onRecordStopTime).toHaveBeenCalledWith(60);
  });
});
