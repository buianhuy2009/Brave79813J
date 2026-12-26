// @vitest-environment happy-dom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const apiMocks = vi.hoisted(() => ({
  getEventsByWindow: vi.fn(),
  getEventsBySku: vi.fn(),
  getSeasonEventIndex: vi.fn(),
  getTeam: vi.fn(),
  getTeamEvents: vi.fn(),
  resolveEventByIdOrSku: vi.fn(),
  getEventDivisions: vi.fn(),
  getEventMatches: vi.fn(),
  getEventRankings: vi.fn(),
  getEventSkills: vi.fn(),
  getEventAwards: vi.fn(),
  getEventTeams: vi.fn()
}));

vi.mock('../../utils/eventsApi', () => apiMocks);

import EventList from './EventList';
import EventHub from './EventHub';
import LiveEvents from './LiveEvents';
import {
  clearFavorites,
  setQueueAlertConfig,
  resetQueueAlertConfig
} from '../../utils/eventsStorage';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const SAMPLE_EVENT = {
  id: 51410,
  sku: 'RE-VIQRC-26-5141',
  name: 'Level Up Global Qualifier',
  start: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
  end: new Date(Date.now() + 6 * 60 * 60 * 1000).toISOString(),
  ongoing: true,
  location: {
    venue: 'Convention Hall',
    city: 'Dallas',
    region: 'Texas',
    country: 'United States'
  },
  divisions: [{ id: 1, name: 'Default Division', order: 1 }]
};

const SAMPLE_SECOND_EVENT = {
  id: 51420,
  sku: 'RE-VIQRC-26-5142',
  name: 'Osaka Regional Championship',
  start: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString(),
  end: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString(),
  ongoing: false,
  location: {
    venue: 'Osaka Dome',
    city: 'Osaka',
    region: '',
    country: 'Japan'
  },
  divisions: [{ id: 1, name: 'Default Division', order: 1 }]
};

const SAMPLE_TEAMS = [
  {
    id: 101,
    number: '79813J',
    team_name: 'Brave Bot',
    organization: 'Brave Robotics',
    grade: 'Middle School',
    location: { city: 'Austin', region: 'TX', country: 'United States' }
  },
  {
    id: 102,
    number: '62626V',
    team_name: 'Volt IQ',
    organization: 'Volt Academy',
    grade: 'Middle School',
    location: { city: 'Dallas', region: 'TX', country: 'United States' }
  },
  {
    id: 103,
    number: '12345A',
    team_name: 'Apex Kids',
    organization: 'Apex STEM',
    grade: 'Elementary',
    location: { city: 'Plano', region: 'TX', country: 'United States' }
  }
];

// Realistic VIQRC API v2 quirks:
// - Practice round === 1 (excluded from Quals Played, Avg, High, OPR)
// - Quals round === 2 with scored: false and score: 117 (MUST be counted as scored!)
// - Finals round === 15 (MUST be classified as finals and counted as scored!)
// - Upcoming unscored match Q3 for Queue Alert testing
const SAMPLE_MATCHES = [
  {
    id: 1001,
    round: 1,
    matchnum: 1,
    name: 'Practice #1',
    scored: false,
    alliances: [
      { color: 'red', score: 200, teams: [{ team: { id: 101, name: '79813J', code: 'MS' } }] },
      { color: 'blue', score: 200, teams: [{ team: { id: 102, name: '62626V', code: 'MS' } }] }
    ]
  },
  {
    id: 1002,
    round: 2,
    matchnum: 1,
    name: 'Quals #1',
    scored: false, // RobotEvents quirk!
    alliances: [
      { color: 'red', score: 117, teams: [{ team: { id: 101, name: '79813J', code: 'MS' } }] },
      { color: 'blue', score: 117, teams: [{ team: { id: 102, name: '62626V', code: 'MS' } }] }
    ]
  },
  {
    id: 1003,
    round: 2,
    matchnum: 2,
    name: 'Quals #2',
    scored: false,
    started: new Date().toISOString(),
    alliances: [
      { color: 'red', score: 0, teams: [{ team: { id: 102, name: '62626V', code: 'MS' } }] },
      { color: 'blue', score: 0, teams: [{ team: { id: 103, name: '12345A', code: 'ES' } }] }
    ]
  },
  {
    id: 1004,
    round: 2,
    matchnum: 3,
    name: 'Quals #3',
    scored: false,
    alliances: [
      { color: 'red', score: 0, teams: [{ team: { id: 101, name: '79813J', code: 'MS' } }] },
      { color: 'blue', score: 0, teams: [{ team: { id: 103, name: '12345A', code: 'ES' } }] }
    ]
  },
  {
    id: 1005,
    round: 15,
    matchnum: 1,
    name: 'Final #1',
    scored: false,
    alliances: [
      { color: 'red', score: 143, teams: [{ team: { id: 101, name: '79813J', code: 'MS' } }] },
      { color: 'blue', score: 143, teams: [{ team: { id: 102, name: '62626V', code: 'MS' } }] }
    ]
  }
];

const SAMPLE_RANKINGS = [
  {
    rank: 1,
    team: { id: 101, name: '79813J', code: 'MS' },
    wins: 0,
    losses: 0,
    ties: 0,
    average_points: 80.4,
    high_score: 117,
    total_points: 402
  },
  {
    rank: 2,
    team: { id: 102, name: '62626V', code: 'MS' },
    wins: 0,
    losses: 0,
    ties: 0,
    average_points: 72.0,
    high_score: 117,
    total_points: 360
  }
];

const SAMPLE_SKILLS = [
  {
    id: 1,
    type: 'driver',
    score: 95,
    attempts: 2,
    team: { id: 101, name: '79813J', code: 'MS' }
  },
  {
    id: 2,
    type: 'programming',
    score: 65,
    attempts: 3,
    team: { id: 101, name: '79813J', code: 'MS' }
  },
  {
    id: 3,
    type: 'driver',
    score: 80,
    attempts: 1,
    team: { id: 102, name: '62626V', code: 'MS' }
  },
  {
    id: 4,
    type: 'programming',
    score: 50,
    attempts: 2,
    team: { id: 102, name: '62626V', code: 'MS' }
  }
];

const SAMPLE_AWARDS = [
  {
    id: 1,
    title: 'Excellence Award',
    teamWinners: [{ team: { id: 101, name: '79813J' } }]
  }
];

async function flushPromises() {
  for (let i = 0; i < 6; i++) {
    await Promise.resolve();
  }
}

describe('Live Events (EventList, EventHub, LiveEvents)', () => {
  let container;
  let root;

  beforeEach(() => {
    vi.clearAllMocks();
    clearFavorites();
    resetQueueAlertConfig();
    window.localStorage.clear();
    window.history.replaceState(null, '', '#events');

    apiMocks.getEventsByWindow.mockImplementation(async (windowKey) => {
      if (windowKey === 'live') return { data: [SAMPLE_EVENT], meta: null };
      if (windowKey === 'this_week') return { data: [SAMPLE_SECOND_EVENT], meta: null };
      return { data: [SAMPLE_SECOND_EVENT], meta: null };
    });
    apiMocks.getEventsBySku.mockResolvedValue({ data: [SAMPLE_EVENT], meta: null });
    apiMocks.getSeasonEventIndex.mockResolvedValue({ data: [SAMPLE_EVENT, SAMPLE_SECOND_EVENT], meta: null });
    apiMocks.getTeam.mockResolvedValue({ id: 101, number: '79813J', team_name: 'Brave Bot' });
    apiMocks.getTeamEvents.mockResolvedValue({ data: [SAMPLE_EVENT], meta: null });
    apiMocks.resolveEventByIdOrSku.mockResolvedValue(SAMPLE_EVENT);
    apiMocks.getEventDivisions.mockResolvedValue(SAMPLE_EVENT.divisions);
    apiMocks.getEventMatches.mockResolvedValue({ data: SAMPLE_MATCHES, meta: null });
    apiMocks.getEventRankings.mockResolvedValue({ data: SAMPLE_RANKINGS, meta: null });
    apiMocks.getEventSkills.mockResolvedValue({ data: SAMPLE_SKILLS, meta: null });
    apiMocks.getEventAwards.mockResolvedValue({ data: SAMPLE_AWARDS, meta: null });
    apiMocks.getEventTeams.mockResolvedValue({ data: SAMPLE_TEAMS, meta: null });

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

  it('EventList has zero Vietnam priority or spoofed leaderboards and falls back from empty Live Now', async () => {
    apiMocks.getEventsByWindow.mockImplementation(async (windowKey) => {
      if (windowKey === 'live') return { data: [], meta: null };
      if (windowKey === 'this_week') return { data: [SAMPLE_SECOND_EVENT, SAMPLE_EVENT], meta: null };
      return { data: [], meta: null };
    });

    await act(async () => {
      root.render(<EventList onSelectEvent={vi.fn()} lang="en" />);
      await flushPromises();
    });

    const text = container.textContent;
    expect(text).toContain('No live events right now');
    expect(text).toContain('Osaka Regional Championship');
    expect(text).toContain('Level Up Global Qualifier');

    // Anti-goals strictly absent
    expect(text).not.toMatch(/vietnam/i);
    expect(text).not.toMatch(/world skills leader/i);
    expect(text).not.toMatch(/simulator/i);

    // Countries dropdown is strictly alphabetical (Japan before United States)
    const select = container.querySelector('select');
    const optionLabels = Array.from(select.querySelectorAll('option')).map((o) => o.textContent);
    expect(optionLabels).toEqual(['All Countries', 'Japan', 'United States']);
  });

  it('EventList falls back to Upcoming when both Live Now and This Week are empty', async () => {
    apiMocks.getEventsByWindow.mockImplementation(async (windowKey) => {
      if (windowKey === 'live') return { data: [], meta: null };
      if (windowKey === 'this_week') return { data: [], meta: null };
      if (windowKey === 'upcoming') return { data: [SAMPLE_SECOND_EVENT], meta: null };
      return { data: [], meta: null };
    });

    await act(async () => {
      root.render(<EventList onSelectEvent={vi.fn()} lang="en" />);
      await flushPromises();
    });

    expect(container.textContent).toContain('showing upcoming tournaments');
    expect(container.textContent).toContain('Osaka Regional Championship');
  });

  it('EventHub counts scored VIQRC matches with scored: false, excludes practice, triggers Queue Alert, and renders Rankings/Skills accurately', async () => {
    setQueueAlertConfig({ teamNumber: '79813J', matchesAhead: 2, enabled: true });

    await act(async () => {
      root.render(<EventHub eventId="51410" initialEvent={SAMPLE_EVENT} onBack={vi.fn()} lang="en" />);
      await flushPromises();
    });

    // KPI verification:
    // Scored non-practice matches: Quals #1 (117) + Final #1 (143) = 2 (Practice #1 score 200 excluded!)
    // Avg Alliance Score: (117 + 143) / 2 = 130.0
    // High Score: 143
    const text = container.textContent;
    expect(text).toContain('Registered Teams');
    expect(text).toContain('130.0');
    expect(text).toContain('143');
    expect(text).not.toContain('200'); // Practice match score must not pollute Avg/High

    // Queue alert banner triggered on live division matches (Quals #2 on field, 79813J in Quals #3 = 1 match away)
    const alertBanner = container.querySelector('[role="status"]');
    expect(alertBanner).not.toBeNull();
    expect(alertBanner.textContent).toContain('79813J');
    expect(alertBanner.textContent).toContain('1 match away');

    // Switch to Rankings tab — no W-L-T 0-0-0 column, shows VIQRC avg/total
    const tabs = Array.from(container.querySelectorAll('[role="tab"]'));
    const rankingsTab = tabs.find((el) => el.textContent.includes('Rankings'));
    await act(async () => {
      rankingsTab.click();
      await flushPromises();
    });
    expect(container.textContent).toContain('80.4');
    expect(container.textContent).toContain('402');
    expect(container.textContent).not.toContain('0-0-0');

    // Switch to Skills tab — preserves real team numbers instead of collapsing "MS"
    const skillsTab = tabs.find((el) => el.textContent.includes('Skills'));
    await act(async () => {
      skillsTab.click();
      await flushPromises();
    });
    expect(container.textContent).toContain('79813J');
    expect(container.textContent).toContain('62626V');
    expect(container.textContent).toContain('160'); // 95 + 65
  });

  it('Opens TeamProfileDrawer with real data (no fake world rank) and TeamCompareModal side-by-side', async () => {
    await act(async () => {
      root.render(<EventHub eventId="51410" initialEvent={SAMPLE_EVENT} onBack={vi.fn()} lang="en" />);
      await flushPromises();
    });

    // Click team 79813J inside Matches tab
    const teamBtn = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent.trim() === '79813J'
    );
    expect(teamBtn).toBeTruthy();

    await act(async () => {
      teamBtn.click();
      await flushPromises();
    });

    expect(container.textContent).toContain('Brave Bot');
    expect(container.textContent).not.toMatch(/world skills rank/i);

    // Open Compare modal from header button
    const compareBtn = container.querySelector('button[aria-label="Compare Teams"]');
    expect(compareBtn).toBeTruthy();
    await act(async () => {
      compareBtn.click();
      await flushPromises();
    });

    expect(container.textContent).toMatch(/compare/i);
  });

  it('LiveEvents routes from EventList into EventHub and updates URL hash to #events/<id>', async () => {
    await act(async () => {
      root.render(<LiveEvents lang="en" />);
      await flushPromises();
    });

    const card = Array.from(container.querySelectorAll('[role="button"]')).find((el) =>
      el.textContent.includes('Level Up Global Qualifier')
    );
    expect(card).toBeTruthy();

    await act(async () => {
      card.click();
      await flushPromises();
    });

    expect(window.location.hash).toBe('#events/51410');
    expect(container.textContent).toContain('All Events');
  });
});
