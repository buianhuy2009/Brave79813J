import React, { useState, useRef, useEffect } from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  Volume2,
  VolumeX,
  Maximize2,
  Minimize2,
  Flag,
  Clock,
  Bell,
  Rewind,
  FastForward,
  Check
} from 'lucide-react';

const MATCH_START_OFFSET = 5.0;
const MATCH_LENGTH = 60.0;
const DEFAULT_DURATION = 75.4;

const COPY = {
  en: {
    title: 'Match Timer',
    timeLeft: 'Remaining',
    start: 'Start',
    pause: 'Pause',
    reset: 'Reset',
    recordStopTime: 'Record Stop Time',
    phaseCountdown: 'Countdown',
    phaseDriver1: 'Driver 1',
    phaseSwitch: 'Driver Switch 35s–25s',
    phaseDriver2: 'Driver 2',
    phaseFinal: 'Final 10s',
    phaseFinished: 'Match Finished',
    switchBanner: 'Switch Drivers (35s–25s)',
    recordedToast: (sec) => `Recorded ${sec}s stop time to Calculator.`,
    shortcuts: 'Space Play/Pause · 0 Reset · ←/→ ±5s · F Fullscreen',
    mute: 'Mute',
    unmute: 'Unmute',
    fullscreen: 'Fullscreen',
    exitFullscreen: 'Exit fullscreen'
  },
  vi: {
    title: 'Đồng hồ trận đấu',
    timeLeft: 'Còn lại',
    start: 'Bắt đầu',
    pause: 'Tạm dừng',
    reset: 'Đặt lại',
    recordStopTime: 'Lưu thời gian dừng',
    phaseCountdown: 'Đếm ngược',
    phaseDriver1: 'Người lái 1',
    phaseSwitch: 'Đổi tay lái 35s–25s',
    phaseDriver2: 'Người lái 2',
    phaseFinal: '10 giây cuối',
    phaseFinished: 'Hết giờ',
    switchBanner: 'Đổi tay điều khiển (35s–25s)',
    recordedToast: (sec) => `Đã chuyển ${sec}s thời gian dừng sang Máy tính điểm.`,
    shortcuts: 'Space Chạy/Dừng · 0 Đặt lại · ←/→ ±5s · F Toàn màn hình',
    mute: 'Tắt tiếng',
    unmute: 'Bật tiếng',
    fullscreen: 'Toàn màn hình',
    exitFullscreen: 'Thoát toàn màn hình'
  }
};

export default function MatchTimer({ onRecordStopTime, lang = 'en' }) {
  const c = COPY[lang] || COPY.en;
  const videoRef = useRef(null);
  const containerRef = useRef(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(DEFAULT_DURATION);
  const [isMuted, setIsMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [recordedToast, setRecordedToast] = useState(null);

  const matchRemaining =
    currentTime < MATCH_START_OFFSET
      ? 60
      : Math.max(0, Math.ceil(MATCH_LENGTH - (currentTime - MATCH_START_OFFSET)));

  const getPhase = () => {
    if (currentTime < MATCH_START_OFFSET) {
      return {
        label: c.phaseCountdown,
        badgeClass: 'bg-warm-subtle text-warm-muted border-warm-border'
      };
    }
    if (matchRemaining > 35) {
      return {
        label: c.phaseDriver1,
        badgeClass: 'bg-status-live/10 text-status-live border-status-live/30'
      };
    }
    if (matchRemaining >= 25) {
      return {
        label: c.phaseSwitch,
        badgeClass: 'bg-status-warn/15 text-status-warn border-status-warn/40 font-semibold'
      };
    }
    if (matchRemaining > 10) {
      return {
        label: c.phaseDriver2,
        badgeClass: 'bg-terra-soft text-terra-text border-terra-border'
      };
    }
    if (matchRemaining > 0) {
      return {
        label: c.phaseFinal,
        badgeClass: 'bg-status-danger/15 text-status-danger border-status-danger/40 font-semibold'
      };
    }
    return {
      label: c.phaseFinished,
      badgeClass: 'bg-warm-subtle text-warm-muted border-warm-border'
    };
  };

  const phase = getPhase();
  const isDriverSwitchWindow =
    currentTime >= MATCH_START_OFFSET && matchRemaining >= 25 && matchRemaining <= 35;

  const togglePlay = () => {
    const video = videoRef.current;
    if (!video) return;
    if (isPlaying) {
      if (typeof video.pause === 'function') video.pause();
      setIsPlaying(false);
    } else if (typeof video.play === 'function') {
      Promise.resolve(video.play())
        .then(() => setIsPlaying(true))
        .catch(() => {});
    }
  };

  const handleReset = () => {
    const video = videoRef.current;
    if (video) {
      if (typeof video.pause === 'function') video.pause();
      video.currentTime = 0;
    }
    setIsPlaying(false);
    setCurrentTime(0);
  };

  const handleSeekDelta = (deltaSeconds) => {
    const video = videoRef.current;
    const baseTime = video ? video.currentTime : currentTime;
    const nextTime = Math.max(0, Math.min(duration || DEFAULT_DURATION, baseTime + deltaSeconds));
    if (video) {
      video.currentTime = nextTime;
    }
    setCurrentTime(nextTime);
  };

  const toggleMute = () => {
    const nextMuted = !isMuted;
    if (videoRef.current) {
      videoRef.current.muted = nextMuted;
    }
    setIsMuted(nextMuted);
  };

  const toggleFullscreen = () => {
    const el = containerRef.current;
    if (!el) return;
    if (!document.fullscreenElement) {
      if (typeof el.requestFullscreen === 'function') {
        el.requestFullscreen()
          .then(() => setIsFullscreen(true))
          .catch(() => {});
      }
    } else if (typeof document.exitFullscreen === 'function') {
      document
        .exitFullscreen()
        .then(() => setIsFullscreen(false))
        .catch(() => {});
    }
  };

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  useEffect(() => {
    const handleKeyDown = (e) => {
      const tag = e.target?.tagName;
      if (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        e.target?.isContentEditable
      ) {
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        togglePlay();
      } else if (e.key === '0') {
        e.preventDefault();
        handleReset();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handleSeekDelta(-5);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleSeekDelta(5);
      } else if (e.key.toLowerCase() === 'f') {
        e.preventDefault();
        toggleFullscreen();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isPlaying, duration, currentTime]);

  const handleCaptureStopTime = () => {
    const video = videoRef.current;
    if (video && typeof video.pause === 'function') {
      video.pause();
    }
    setIsPlaying(false);

    const remaining = matchRemaining;
    setRecordedToast(remaining);
    setTimeout(() => setRecordedToast(null), 3000);

    if (typeof onRecordStopTime === 'function') {
      onRecordStopTime(remaining);
    }
  };

  return (
    <div
      ref={containerRef}
      className={`max-w-3xl mx-auto bg-warm-surface border border-warm-border rounded-2xl overflow-hidden shadow-sm ${
        isFullscreen ? 'fixed inset-0 max-w-none z-50 rounded-none flex flex-col justify-between' : ''
      }`}
    >
      {/* Header */}
      <div className="px-5 py-3.5 border-b border-warm-border flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Clock className="w-4 h-4 text-terra-text" />
          <h2 className="font-serif text-lg font-semibold text-warm-ink">
            {c.title}
          </h2>
        </div>

        <span
          data-testid="timer-phase"
          className={`px-3 py-1 rounded-full text-xs border transition-colors ${phase.badgeClass}`}
        >
          {phase.label}
        </span>
      </div>

      {/* Video & Tabular HUD */}
      <div className="relative aspect-video bg-warm-ink flex items-center justify-center overflow-hidden">
        <video
          ref={videoRef}
          src="/assets/timer.mp4"
          playsInline
          preload="auto"
          onTimeUpdate={() => {
            if (videoRef.current) setCurrentTime(videoRef.current.currentTime);
          }}
          onLoadedMetadata={() => {
            if (videoRef.current?.duration) {
              setDuration(videoRef.current.duration);
            }
          }}
          onEnded={() => setIsPlaying(false)}
          onClick={togglePlay}
          className="w-full h-full object-contain cursor-pointer"
        />

        {/* Top-right Tabular HUD */}
        <div className="absolute top-3.5 right-3.5 pointer-events-none bg-black/75 backdrop-blur-sm border border-white/15 px-3.5 py-2 rounded-xl text-right">
          <span className="block text-[10px] uppercase tracking-wider text-white/70">
            {c.timeLeft}
          </span>
          <span
            data-testid="timer-remaining"
            className="font-mono text-3xl sm:text-4xl font-bold tabular-nums text-white leading-none"
          >
            {matchRemaining}s
          </span>
        </div>

        {/* Driver Switch Alert Banner (35s–25s) */}
        {isDriverSwitchWindow && (
          <div className="absolute inset-x-4 top-4 sm:top-5 flex justify-center pointer-events-none">
            <div className="px-4 py-2 rounded-xl bg-status-warn text-white text-xs sm:text-sm font-semibold shadow-lg inline-flex items-center gap-2">
              <Bell className="w-4 h-4" />
              <span>{c.switchBanner}</span>
            </div>
          </div>
        )}

        {/* Centered Play Overlay When Paused */}
        {!isPlaying && (
          <button
            type="button"
            onClick={togglePlay}
            aria-label={c.start}
            className="absolute inset-0 flex items-center justify-center bg-black/35 hover:bg-black/25 transition-colors group"
          >
            <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-terra group-hover:bg-terra-hover text-white flex items-center justify-center shadow-xl group-hover:scale-105 active:scale-95 transition-all">
              <Play className="w-8 h-8 ml-1 fill-current" />
            </div>
          </button>
        )}
      </div>

      {/* Controls */}
      <div className="p-4 sm:p-5 bg-warm-surface border-t border-warm-border space-y-3.5">
        {/* Scrubber */}
        <input
          type="range"
          min="0"
          max={duration || DEFAULT_DURATION}
          step="0.1"
          value={currentTime}
          aria-label="Timer progress"
          onChange={(e) => {
            const next = parseFloat(e.target.value);
            setCurrentTime(next);
            if (videoRef.current) videoRef.current.currentTime = next;
          }}
          className="w-full h-1.5 bg-warm-subtle rounded-lg appearance-none cursor-pointer accent-terra"
        />

        {/* Single-row Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={togglePlay}
              className={`min-h-[40px] px-4 py-2 rounded-xl text-sm font-semibold inline-flex items-center gap-2 transition-colors ${
                isPlaying
                  ? 'bg-status-warn text-white hover:opacity-90'
                  : 'bg-terra hover:bg-terra-hover text-white'
              }`}
            >
              {isPlaying ? (
                <>
                  <Pause className="w-4 h-4" />
                  <span>{c.pause}</span>
                </>
              ) : (
                <>
                  <Play className="w-4 h-4 fill-current" />
                  <span>{c.start}</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleReset}
              title={`${c.reset} (0)`}
              aria-label={c.reset}
              className="min-h-[40px] min-w-[40px] px-3 py-2 rounded-xl bg-warm-subtle text-warm-ink border border-warm-border hover:border-terra-border transition-colors inline-flex items-center justify-center"
            >
              <RotateCcw className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => handleSeekDelta(-5)}
              title="-5s (←)"
              className="min-h-[40px] px-3 py-2 rounded-xl bg-warm-subtle text-warm-ink border border-warm-border hover:border-terra-border transition-colors inline-flex items-center gap-1 text-xs font-mono font-medium"
            >
              <Rewind className="w-3.5 h-3.5" />
              <span>-5s</span>
            </button>

            <button
              type="button"
              onClick={() => handleSeekDelta(5)}
              title="+5s (→)"
              className="min-h-[40px] px-3 py-2 rounded-xl bg-warm-subtle text-warm-ink border border-warm-border hover:border-terra-border transition-colors inline-flex items-center gap-1 text-xs font-mono font-medium"
            >
              <span>+5s</span>
              <FastForward className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={handleCaptureStopTime}
              className="min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-medium text-terra-text bg-terra-soft border border-terra-border hover:bg-terra hover:text-white transition-colors inline-flex items-center gap-1.5"
            >
              <Flag className="w-3.5 h-3.5" />
              <span>
                {c.recordStopTime} ({matchRemaining}s)
              </span>
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={toggleMute}
              aria-label={isMuted ? c.unmute : c.mute}
              className="min-h-[40px] min-w-[40px] rounded-xl bg-warm-subtle text-warm-ink border border-warm-border hover:border-terra-border transition-colors inline-flex items-center justify-center"
            >
              {isMuted ? (
                <VolumeX className="w-4 h-4 text-status-danger" />
              ) : (
                <Volume2 className="w-4 h-4 text-warm-muted" />
              )}
            </button>

            <button
              type="button"
              onClick={toggleFullscreen}
              aria-label={isFullscreen ? c.exitFullscreen : c.fullscreen}
              title={`${c.fullscreen} (F)`}
              className="min-h-[40px] min-w-[40px] rounded-xl bg-warm-subtle text-warm-ink border border-warm-border hover:border-terra-border transition-colors inline-flex items-center justify-center"
            >
              {isFullscreen ? (
                <Minimize2 className="w-4 h-4" />
              ) : (
                <Maximize2 className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>

        {/* Recorded Toast */}
        {recordedToast !== null && (
          <div className="px-3.5 py-2.5 rounded-xl bg-terra-soft border border-terra-border text-terra-text text-xs font-medium flex items-center gap-2">
            <Check className="w-4 h-4 flex-shrink-0" />
            <span>{c.recordedToast(recordedToast)}</span>
          </div>
        )}

        {/* Quiet Shortcuts Hint */}
        <p className="text-[11px] font-mono text-warm-muted text-center">
          {c.shortcuts}
        </p>
      </div>
    </div>
  );
}
