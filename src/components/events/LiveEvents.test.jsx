// @vitest-environment happy-dom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const apiMocks = vi.hoisted(() => ({
  DEFAULT_SEASON_ID: 203,
  getEventsByWindow: vi.fn(),
  getEventsBySku: vi.fn(),
  getSeasonEventIndex: vi.fn(),
  getTeam: vi.fn(),
  getTeamEvents: vi.fn(),
  getTeamRankings: vi.fn(),
  getTeamAwards: vi.fn(),
  getTeamMatches: vi.fn(),
  getWorldSkills: vi.fn(),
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
    apiMocks.getTeam.mockResolvedValue({
      id: 101,
      number: '79813J',
      team_name: 'Brave Bot',
      organization: 'Brave Robotics',
      grade: 'Middle School',
      location: { city: 'Austin', region: 'TX', country: 'United States' }
    });
    apiMocks.getTeamEvents.mockResolvedValue({ data: [SAMPLE_EVENT], meta: null });
    apiMocks.getTeamRankings.mockResolvedValue({
      data: [
        {
          id: 1,
          event: { id: 51410, name: 'Level Up Global Qualifier', code: 'RE-VIQRC-26-5141' },
          rank: 1,
          average_points: 185.5,
          high_score: 240,
          total_points: 1113
        }
      ],
      meta: null
    });
    apiMocks.getTeamAwards.mockResolvedValue({
      data: [
        {
          id: 1,
          title: 'Excellence Award',
          event: { id: 51410, name: 'Level Up Global Qualifier', code: 'RE-VIQRC-26-5141' }
        }
      ],
      meta: null
    });
    apiMocks.getTeamMatches.mockResolvedValue({ data: SAMPLE_MATCHES, meta: null });
    apiMocks.getWorldSkills.mockResolvedValue({
      grade: 'ms',
      seasonId: 203,
      updatedAt: new Date().toISOString(),
      data: [
        {
          rank: 1,
          teamId: 101,
          teamNumber: '79813J',
          teamName: 'Brave Bot',
          organization: 'Brave Robotics',
          city: 'Austin',
          region: 'TX',
          country: 'United States',
          gradeLevel: 'Middle School',
          total: 320,
          driver: 170,
          programming: 150
        },
        {
          rank: 2,
          teamId: 102,
          teamNumber: '62626V',
          teamName: 'Volt IQ',
          organization: 'Volt Academy',
          city: 'Osaka',
          region: '',
          country: 'Japan',
          gradeLevel: 'Middle School',
          total: 290,
          driver: 160,
          programming: 130
        }
      ]
    });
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

    // Anti-goals strictly absent (no Vietnam pinning, no fake simulator)
    expect(text).not.toMatch(/vietnam/i);
    expect(text).not.toMatch(/simulator/i);

    // Real World Skills Leaders card populated from live getWorldSkills
    expect(text).toContain('World Skills Leaders');
    expect(text).toContain('79813J');

    // Multi-select CountryPicker lists countries strictly alphabetically (Japan before United States)
    const countryBtn = container.querySelector('button[aria-label="All Countries"]');
    expect(countryBtn).not.toBeNull();
    await act(async () => {
      countryBtn.click();
      await flushPromises();
    });
    const dialog = container.querySelector('[role="dialog"][aria-label="All Countries"]');
    expect(dialog).not.toBeNull();
    const dialogText = dialog.textContent;
    expect(dialogText.indexOf('Japan')).toBeLessThan(dialogText.indexOf('United States'));
  });

  it('EventList hides title-canceled events by default and reveals them when Hide canceled is unchecked', async () => {
    const cancelledEvent = {
      ...SAMPLE_SECOND_EVENT,
      id: 51499,
      sku: 'RE-VIQRC-26-5199',
      name: 'CANCELLED - Spring League'
    };
    apiMocks.getEventsByWindow.mockImplementation(async (windowKey) => {
      if (windowKey === 'live') return { data: [SAMPLE_EVENT, cancelledEvent], meta: null };
      return { data: [], meta: null };
    });

    await act(async () => {
      root.render(<EventList onSelectEvent={vi.fn()} lang="en" />);
      await flushPromises();
    });

    expect(container.textContent).toContain('Level Up Global Qualifier');
    expect(container.textContent).not.toContain('CANCELLED - Spring League');

    const hideCanceledCheckbox = container.querySelector('input[type="checkbox"]');
    expect(hideCanceledCheckbox).not.toBeNull();
    expect(hideCanceledCheckbox.checked).toBe(true);

    await act(async () => {
      hideCanceledCheckbox.click();
      await flushPromises();
    });

    expect(container.textContent).toContain('CANCELLED - Spring League');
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

    // EventHub opens on Overview by default with KPI strip, Score Distribution, Top Rankings & Skills Leaders
    const text = container.textContent;
    expect(text).toContain('Teams');
    expect(text).toContain('130.0');
    expect(text).toContain('143');
    expect(text).toContain('Score Distribution');
    expect(text).not.toContain('200'); // Practice match score must not pollute Avg/High

    // Queue alert banner triggered on live division matches (Quals #2 on field, 79813J in Quals #3 = 1 match away)
    const alertBanner = container.querySelector('[role="status"]');
    expect(alertBanner).not.toBeNull();
    expect(alertBanner.textContent).toContain('79813J');
    expect(alertBanner.textContent).toContain('1 match away');

    // Switch to Matches tab — shows team names alongside team numbers
    const tabs = Array.from(container.querySelectorAll('[role="tab"]'));
    const matchesTab = tabs.find((el) => el.textContent.includes('Matches'));
    await act(async () => {
      matchesTab.click();
      await flushPromises();
    });
    expect(container.textContent).toContain('Brave Bot');
    expect(container.textContent).toContain('Volt IQ');

    // Switch to Rankings tab — shows Finalist Ranking, VIQRC avg/low/skills, no W-L-T 0-0-0 column
    const rankingsTab = tabs.find((el) => el.textContent.includes('Rankings'));
    await act(async () => {
      rankingsTab.click();
      await flushPromises();
    });
    expect(container.textContent).toContain('Finalist Ranking');
    expect(container.textContent).toContain('80.4');
    expect(container.textContent).not.toContain('0-0-0');

    // Clicking + Compare on two teams reveals floating Compare dock
    const compareToggle79813 = container.querySelector('button[aria-label="Compare 79813J"]');
    const compareToggle62626 = container.querySelector('button[aria-label="Compare 62626V"]');
    expect(compareToggle79813).not.toBeNull();
    expect(compareToggle62626).not.toBeNull();
    await act(async () => {
      compareToggle79813.click();
      compareToggle62626.click();
      await flushPromises();
    });
    expect(container.textContent).toContain('Compare (2)');

    // Switch to Skills tab — preserves real team numbers and renders proportional split bar
    const skillsTab = tabs.find((el) => el.textContent.includes('Skills'));
    await act(async () => {
      skillsTab.click();
      await flushPromises();
    });
    expect(container.textContent).toContain('79813J');
    expect(container.textContent).toContain('62626V');
    expect(container.textContent).toContain('160'); // 95 + 65
    expect(container.querySelector('[data-testid="skills-split-bar"]')).not.toBeNull();

    // Switch to Awards tab — renders 3-column responsive card grid with team names
    const awardsTab = tabs.find((el) => el.textContent.includes('Awards'));
    await act(async () => {
      awardsTab.click();
      await flushPromises();
    });
    expect(container.querySelector('.lg\\:grid-cols-3')).not.toBeNull();
    expect(container.textContent).toContain('Excellence Award');
    expect(container.textContent).toContain('Brave Bot');
  });

  it('Overview Top Rankings sorts ascending by rank even when RobotEvents returns rankings in reverse order', async () => {
    apiMocks.getEventRankings.mockResolvedValue({
      data: [
        { rank: 43, team: { id: 103, name: '12345A', code: 'ES' }, average_points: 45.0, high_score: 60, total_points: 90 },
        { rank: 2, team: { id: 102, name: '62626V', code: 'MS' }, average_points: 72.0, high_score: 117, total_points: 360 },
        { rank: 1, team: { id: 101, name: '79813J', code: 'MS' }, average_points: 80.4, high_score: 117, total_points: 402 }
      ],
      meta: null
    });

    await act(async () => {
      root.render(<EventHub eventId="51410" initialEvent={SAMPLE_EVENT} onBack={vi.fn()} lang="en" />);
      await flushPromises();
    });

    const topRankingsHeading = Array.from(container.querySelectorAll('h2')).find(
      (h) => h.textContent === 'Top Rankings'
    );
    expect(topRankingsHeading).toBeTruthy();
    const topRankingsCard = topRankingsHeading.closest('section');
    const cardText = topRankingsCard.textContent;
    expect(cardText.indexOf('79813J')).toBeLessThan(cardText.indexOf('62626V'));
    expect(cardText.indexOf('62626V')).toBeLessThan(cardText.indexOf('12345A'));
  });

  it('EventHub scopes division selector strictly to Matches and Rankings on multi-division events', async () => {
    const multiDivEvent = {
      ...SAMPLE_EVENT,
      divisions: [
        { id: 1, name: 'Division A', order: 1 },
        { id: 2, name: 'Division B', order: 2 }
      ]
    };

    await act(async () => {
      root.render(<EventHub eventId="51410" initialEvent={multiDivEvent} onBack={vi.fn()} lang="en" />);
      await flushPromises();
    });

    // Overview has Divisions quick-jump card, NOT the top division switcher nav
    expect(container.querySelector('nav[aria-label="Divisions"]')).toBeNull();
    expect(container.textContent).toContain('Division A');
    expect(container.textContent).toContain('Division B');

    const tabs = Array.from(container.querySelectorAll('[role="tab"]'));
    await act(async () => {
      tabs.find((el) => el.textContent.includes('Rankings')).click();
      await flushPromises();
    });
    expect(container.querySelector('nav[aria-label="Divisions"]')).not.toBeNull();

    await act(async () => {
      tabs.find((el) => el.textContent.includes('Skills')).click();
      await flushPromises();
    });
    expect(container.querySelector('nav[aria-label="Divisions"]')).toBeNull();
  });

  it('Opens TeamProfileDrawer with real data (no fake world rank) and Score by Match chart, plus TeamCompareModal via dock', async () => {
    await act(async () => {
      root.render(<EventHub eventId="51410" initialEvent={SAMPLE_EVENT} onBack={vi.fn()} lang="en" />);
      await flushPromises();
    });

    // Click team 79813J from Overview Top Rankings
    const teamBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent.includes('79813J')
    );
    expect(teamBtn).toBeTruthy();

    await act(async () => {
      teamBtn.click();
      await flushPromises();
    });

    expect(container.textContent).toContain('Brave Bot');
    expect(container.textContent).toContain('Score by Match');
    expect(container.textContent).not.toMatch(/world skills rank/i);

    // Trigger Compare from TeamProfileDrawer -> opens floating dock -> open Compare modal
    const drawerCompareBtn = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent.trim() === 'Compare'
    );
    expect(drawerCompareBtn).toBeTruthy();
    await act(async () => {
      drawerCompareBtn.click();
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

  it('LiveEvents navigates to World Skills, calculates "Where Would I Place?", and opens Team Profile & Compare views', async () => {
    await act(async () => {
      root.render(<LiveEvents lang="en" />);
      await flushPromises();
    });

    // Click World Skills sub-nav pill
    const wsBtn = Array.from(container.querySelectorAll('nav[aria-label="Live Events sections"] button')).find(
      (b) => b.textContent.includes('World Skills')
    );
    expect(wsBtn).toBeTruthy();
    await act(async () => {
      wsBtn.click();
      await flushPromises();
    });

    expect(window.location.hash).toContain('#events/skills/ms');
    expect(container.textContent).toContain('Where Would I Place?');
    expect(container.textContent).toContain('79813J');
    expect(container.textContent).toContain('320');

    // Click team 79813J -> opens full Team Profile page with radar chart & Season Events
    const teamLink = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent.includes('79813J') && b.textContent.includes('Brave Bot')
    );
    expect(teamLink).toBeTruthy();
    await act(async () => {
      teamLink.click();
      await flushPromises();
    });

    expect(window.location.hash).toBe('#events/team/79813J');
    expect(container.textContent).toContain('Team Profile');
    expect(container.textContent).toContain('Season Events');
    expect(container.textContent).toContain('Excellence Award');

    // Add 79813J to Compare from Team Profile header button (aria-pressed="false")
    const addCompareBtn = Array.from(container.querySelectorAll('header button[aria-pressed]')).find(
      (b) => b.textContent.trim() === 'Compare'
    );
    expect(addCompareBtn).toBeTruthy();
    await act(async () => {
      addCompareBtn.click();
      await flushPromises();
    });

    // Floating Compare dock appears -> click Compare (1) to navigate to CompareView
    const dockCompareBtn = Array.from(
      container.querySelectorAll('[role="region"][aria-label="Compare Teams"] button')
    ).find((b) => b.textContent.includes('Compare (1)'));
    expect(dockCompareBtn).toBeTruthy();
    await act(async () => {
      dockCompareBtn.click();
      await flushPromises();
    });

    expect(window.location.hash).toContain('#events/compare');
    expect(container.textContent).toContain('Compare Teams');
    expect(container.textContent).toContain('79813J');
    expect(container.textContent).toContain('World Skills');
  });
});
