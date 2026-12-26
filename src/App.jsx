import React, { useState, useEffect } from 'react';
import {
  Calculator,
  Clock,
  Compass,
  Radio,
  Sun,
  Moon,
  BookOpen,
  ExternalLink
} from 'lucide-react';
import ScoreCalculator from './components/ScoreCalculator';
import MatchTimer from './components/MatchTimer';
import StrategyBoard from './components/StrategyBoard';
import LiveEvents from './components/events/LiveEvents';
import RulesModal from './components/RulesModal';
import { translations } from './constants/translations';

function getInitialTab() {
  if (typeof window === 'undefined') return 'calculator';
  const hash = window.location.hash || '';
  if (hash.startsWith('#events') || hash.startsWith('#live-events')) {
    return 'live-events';
  }
  if (hash === '#timer') return 'timer';
  if (hash === '#strategy') return 'strategy';
  return 'calculator';
}

export default function App() {
  const [activeTab, setActiveTab] = useState(getInitialTab);
  const [skillsStopTime, setSkillsStopTime] = useState(0);
  const [isRulesOpen, setIsRulesOpen] = useState(false);

  const [theme, setTheme] = useState(() => {
    try {
      return localStorage.getItem('vexiq_theme') === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });

  const [lang, setLang] = useState(() => {
    try {
      return localStorage.getItem('vexiq_lang') === 'vi' ? 'vi' : 'en';
    } catch {
      return 'en';
    }
  });

  const t = translations[lang] || translations.en;

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem('vexiq_theme', theme);
    } catch {}
  }, [theme]);

  useEffect(() => {
    try {
      localStorage.setItem('vexiq_lang', lang);
    } catch {}
  }, [lang]);

  useEffect(() => {
    const onHashChange = () => {
      const hash = window.location.hash || '';
      if (hash.startsWith('#events') || hash.startsWith('#live-events')) {
        setActiveTab('live-events');
      } else if (hash === '#timer') {
        setActiveTab('timer');
      } else if (hash === '#strategy') {
        setActiveTab('strategy');
      } else if (hash === '#calculator') {
        setActiveTab('calculator');
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const handleTabSelect = (tabId) => {
    setActiveTab(tabId);
    if (typeof window !== 'undefined') {
      if (tabId === 'live-events') {
        if (!window.location.hash.startsWith('#events')) {
          window.history.replaceState(null, '', '#events');
        }
      } else if (window.location.hash) {
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
      }
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  };

  const navItems = [
    { id: 'calculator', label: t.calculator, icon: Calculator },
    { id: 'timer', label: t.timer, icon: Clock },
    { id: 'strategy', label: t.strategy, icon: Compass },
    { id: 'live-events', label: t.liveEvents, icon: Radio }
  ];

  const isStrategy = activeTab === 'strategy';

  return (
    <div className="min-h-screen bg-warm-bg text-warm-ink flex flex-col font-sans">
      {/* Top Header */}
      <header className="sticky top-0 z-40 h-14 sm:h-16 bg-warm-bg/92 backdrop-blur-md border-b border-warm-border">
        <div className="max-w-6xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-3">
          {/* Minimal Editorial Brand */}
          <button
            type="button"
            onClick={() => handleTabSelect('calculator')}
            className="flex items-center gap-2.5 text-left rounded-lg focus-visible:outline-none group"
          >
            <span
              className="w-7 h-7 rounded-lg bg-terra text-white flex items-center justify-center font-serif font-bold text-sm shadow-xs group-hover:bg-terra-hover transition-colors"
              aria-hidden="true"
            >
              L
            </span>
            <span className="flex items-baseline gap-2">
              <span className="font-serif font-semibold text-lg tracking-tight text-warm-ink">
                {t.appTitle}
              </span>
              <span className="hidden md:inline text-[11px] font-mono font-medium text-warm-muted">
                2026–27
              </span>
            </span>
          </button>

          {/* Desktop 4-Tab Primary Navigation */}
          <nav
            aria-label="Primary navigation"
            className="hidden sm:flex items-center gap-1 bg-warm-subtle p-1 rounded-xl border border-warm-border"
          >
            {navItems.map(({ id, label, icon: Icon }) => {
              const isActive = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => handleTabSelect(id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`relative flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-warm-surface text-warm-ink border border-warm-border shadow-xs'
                      : 'text-warm-muted hover:text-warm-ink border border-transparent'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 ${isActive ? 'text-terra-text' : 'text-warm-muted'}`}
                    aria-hidden="true"
                  />
                  <span>{label}</span>
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-3 -bottom-px h-0.5 rounded-full bg-terra"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Right Utility Controls */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setIsRulesOpen(true)}
              className="sm:hidden w-9 h-9 rounded-lg bg-warm-surface hover:bg-warm-subtle text-warm-muted hover:text-warm-ink border border-warm-border flex items-center justify-center transition-colors"
              title={t.rulesAndManual}
              aria-label={t.rulesAndManual}
            >
              <BookOpen className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setLang(prev => (prev === 'vi' ? 'en' : 'vi'))}
              className="h-9 px-2.5 rounded-lg bg-warm-surface hover:bg-warm-subtle text-warm-muted hover:text-warm-ink border border-warm-border text-xs font-mono font-semibold transition-colors"
              title="Toggle language (EN / VI)"
              aria-label={`Language: ${lang.toUpperCase()}`}
            >
              {lang.toUpperCase()}
            </button>

            <button
              type="button"
              onClick={() => setTheme(prev => (prev === 'dark' ? 'light' : 'dark'))}
              className="w-9 h-9 rounded-lg bg-warm-surface hover:bg-warm-subtle text-warm-muted hover:text-warm-ink border border-warm-border flex items-center justify-center transition-colors"
              title={theme === 'dark' ? t.lightMode : t.darkMode}
              aria-label={theme === 'dark' ? t.lightMode : t.darkMode}
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4 text-status-warn" />
              ) : (
                <Moon className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Workspace */}
      <main
        className={
          isStrategy
            ? 'flex-1 w-full max-w-[1680px] mx-auto px-2 sm:px-4 py-2 pb-18 sm:pb-2 flex flex-col min-h-0'
            : activeTab === 'live-events'
            ? 'flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8 pb-24 sm:pb-12'
            : 'flex-1 w-full max-w-4xl mx-auto px-4 sm:px-6 py-6 sm:py-10 pb-24 sm:pb-12'
        }
      >
        {activeTab === 'calculator' && (
          <ScoreCalculator
            skillsStopTime={skillsStopTime}
            setSkillsStopTime={setSkillsStopTime}
            lang={lang}
          />
        )}

        {activeTab === 'timer' && (
          <MatchTimer
            onRecordStopTime={(sec) => setSkillsStopTime(sec)}
            lang={lang}
          />
        )}

        {activeTab === 'strategy' && <StrategyBoard lang={lang} />}

        {activeTab === 'live-events' && <LiveEvents lang={lang} />}
      </main>

      {/* Quiet Single-Line Footer (hidden on Strategy to maximize canvas viewport) */}
      {!isStrategy && (
        <footer className="hidden sm:block border-t border-warm-border py-5 text-xs text-warm-muted">
          <div className="max-w-6xl mx-auto px-6 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <span>VEX IQ Level Up · 2026–2027</span>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => setIsRulesOpen(true)}
                className="inline-flex items-center gap-1.5 text-warm-muted hover:text-terra-text transition-colors font-medium"
              >
                <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t.rulesAndManual}</span>
              </button>
            </div>
            <a
              href="https://github.com/buianhuy2009/Brave79813J"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-warm-muted hover:text-terra-text transition-colors"
            >
              <span>GitHub</span>
              <ExternalLink className="w-3 h-3" aria-hidden="true" />
            </a>
          </div>
        </footer>
      )}

      {/* Mobile Bottom 4-Tab Bar */}
      <nav
        aria-label="Mobile navigation"
        className="sm:hidden fixed bottom-0 inset-x-0 z-40 bg-warm-surface/95 backdrop-blur-md border-t border-warm-border px-2 py-1.5"
      >
        <div className="grid grid-cols-4 gap-1">
          {navItems.map(({ id, label, icon: Icon }) => {
            const isActive = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => handleTabSelect(id)}
                aria-current={isActive ? 'page' : undefined}
                className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[44px] rounded-xl text-[11px] font-medium transition-colors ${
                  isActive
                    ? 'bg-terra-soft text-terra-text border border-terra-border'
                    : 'text-warm-muted'
                }`}
              >
                <Icon className="w-4 h-4" aria-hidden="true" />
                <span className="truncate max-w-full px-1">{label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <RulesModal isOpen={isRulesOpen} onClose={() => setIsRulesOpen(false)} lang={lang} />
    </div>
  );
}
