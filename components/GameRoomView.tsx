

import React, { useState, useEffect, useRef } from 'react';
import { useAtom, useSetAtom, useAtomValue } from 'jotai';
import { clsx } from 'clsx';
import {
    gamePhaseAtom,
    playersAtom,
    logsAtom,
    exitGameAtom,
    isAutoPlayAtom,
    turnCountAtom,
    isTheaterModeAtom,
    timelineAtom,
    isPortraitModeAtom,
    isDaytimeAtom,
    replayPerspectiveAtom,
    isReplayModeAtom,
    gameWeatherAtom,
    GameWeather
} from '../store';
import { GamePhase, PHASE_LABELS } from '../types';
import { useGameEngine } from '../hooks/useGameEngine';
import { useTheaterEngine } from '../hooks/useTheaterEngine';
import PlayerCard from './PlayerCard';
import { AutoScrollLog } from './GameLogs';
import HumanInputPanel from './HumanInputPanel';
import WeatherBackground from './WeatherBackground';
import { GlassButton, GlassTabs } from '@/components/liquid-glass';

const getWeatherLabel = (weather: GameWeather, isDay: boolean) => {
    switch (weather) {
        case GameWeather.SUNNY:
            return isDay ? { label: '晴空', icon: '☀️' } : { label: '星空', icon: '🌌' };
        case GameWeather.CLOUDY:
            return { label: '多云', icon: '☁️' };
        case GameWeather.RAINY:
            return isDay ? { label: '下雨', icon: '🌧️' } : { label: '夜雨', icon: '🌧️' };
        case GameWeather.THUNDERSTORM:
            return { label: '雷雨', icon: '⛈️' };
        default:
            return { label: '晴空', icon: '☀️' };
    }
};

const GameRoomView = () => {
    const players = useAtomValue(playersAtom);
    const logs = useAtomValue(logsAtom);
    const phase = useAtomValue(gamePhaseAtom);
    const [isAuto, setIsAuto] = useAtom(isAutoPlayAtom);
    const exitGame = useSetAtom(exitGameAtom);
    const turnCount = useAtomValue(turnCountAtom);
    const [isTheater, setIsTheater] = useAtom(isTheaterModeAtom);
    const timeline = useAtomValue(timelineAtom);
    const isDay = useAtomValue(isDaytimeAtom);
    const [perspective, setPerspective] = useAtom(replayPerspectiveAtom);
    const isReplayMode = useAtomValue(isReplayModeAtom);
    const isPortrait = useAtomValue(isPortraitModeAtom);
    const weather = useAtomValue(gameWeatherAtom);

    useGameEngine();
    useTheaterEngine();

    const rootRef = useRef<HTMLDivElement>(null);

    // Fullscreen Logic
    const [isFullscreen, setIsFullscreen] = useState(false);

    useEffect(() => {
        const handleFsChange = () => setIsFullscreen(!!document.fullscreenElement);
        document.addEventListener('fullscreenchange', handleFsChange);

        // Force scroll to top on mount to prevent layout offsets
        window.scrollTo(0, 0);
        if (rootRef.current) {
            rootRef.current.scrollTop = 0;
        }

        return () => document.removeEventListener('fullscreenchange', handleFsChange);
    }, []);

    const toggleFullscreen = () => {
        if (!document.fullscreenElement) {
            document.documentElement.requestFullscreen().catch(e => console.error(e));
        } else {
            document.exitFullscreen().catch(e => console.error(e));
        }
    };

    const topRowCount = Math.ceil(players.length / 2);
    const topRowSeats = players.slice(0, topRowCount).map(p => p.seatNumber);
    const bottomRowSeats = players.slice(topRowCount, players.length).map(p => p.seatNumber);

    return (
        <div
            ref={rootRef}
            className="absolute inset-0 w-full bg-slate-950 flex flex-col overflow-hidden select-none text-slate-800 font-sans overscroll-none"
        >
            {/* --- Background Layers --- */}
            <div className="absolute inset-0 z-0 pointer-events-none">
                {/* Day Mode Background: iOS 26 Liquid Glass sunlit morning wallpaper */}
                <div className={clsx(
                    "absolute inset-0 bg-gradient-to-br from-sky-100 via-white to-amber-50 transition-opacity duration-1000 ease-in-out",
                    isDay ? "opacity-100" : "opacity-0"
                )}>
                    <img
                        src="/bg/day-bg.jpg"
                        alt=""
                        aria-hidden="true"
                        className="w-full h-full object-cover object-center select-none"
                    />
                    <div
                        className="absolute inset-0"
                        style={{
                            background:
                                'radial-gradient(ellipse at 50% 50%, rgba(255, 255, 255, 0.22), transparent 72%)',
                        }}
                    />
                </div>

                {/* Night Mode Background: Dark, Mystical, Starry Night (Deep Indigo/Dark Purple) */}
                <div className={clsx(
                    "absolute inset-0 bg-gradient-to-br from-[#090d16] via-[#0f172a] to-[#181530] transition-opacity duration-1000 ease-in-out",
                    !isDay ? "opacity-100" : "opacity-0"
                )}>
                    <div className="absolute top-[10%] left-[20%] w-[50vw] h-[50vw] bg-indigo-500/10 rounded-full blur-[100px]" />
                    <div className="absolute bottom-[10%] right-[10%] w-[60vw] h-[60vw] bg-purple-500/10 rounded-full blur-[100px]" />
                    {/* Moon glow hint */}
                    <div className="absolute top-10 right-20 w-32 h-32 bg-indigo-400/20 blur-[60px] rounded-full" />
                </div>
                {/* Weather effects (stars, drifting clouds, rain particles, lightning glow) */}
                <WeatherBackground />
            </div>

            {/* --- Controls Overlay --- */}
            <div className={clsx("absolute top-4 z-50", isPortrait ? "left-8" : "left-4")}>
                <GlassButton
                    onClick={exitGame}
                    size="md"
                    tint={isDay ? 0.28 : 0.28}
                    style={{ '--glass-tint': isDay ? '#ffffff' : '#475569' } as React.CSSProperties}
                    className="w-10 !px-0"
                    aria-label="退出游戏"
                    title="退出游戏"
                    icon={
                        <svg fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M6 18L18 6M6 6l12 12" />
                        </svg>
                    }
                />
            </div>

            <div className={clsx("absolute top-4 z-50 flex items-center gap-2", isPortrait ? "right-8" : "right-4")}>
                {/* --- Replay Perspective Switcher (Visible in Replay Mode) --- */}
                {isReplayMode && (
                    <GlassTabs
                        aria-label="复盘视角"
                        size="sm"
                        value={perspective}
                        onValueChange={(next) => setPerspective(next)}
                        highlightClassName={isDay ? "bg-white" : "bg-slate-200"}
                        className={clsx(
                            "mr-2 transition-colors duration-1000",
                            isDay ? "bg-white/40" : "bg-slate-800/60"
                        )}
                        options={[
                            { value: 'GOOD', label: '好人' },
                            { value: 'WOLF', label: '狼人' },
                            { value: 'GOD', label: '上帝' },
                        ]}
                    />
                )}
            </div>

            {/* --- Top Player Row --- */}
            {/* Using flex, we need to ensure it stacks properly. pt-20 accounts for top controls */}
            <div className={clsx(
                "z-20 w-full flex justify-center items-end pointer-events-none",
                isPortrait
                    ? (players.length > 10 ? "pt-24 pb-1 px-2" : "pt-24 pb-1 px-4")
                    : (players.length > 10 ? "pt-20 pb-2 px-1.5 sm:px-4" : "pt-20 pb-2 px-4")
            )}>
                <div className={clsx(
                    "pointer-events-auto flex flex-nowrap justify-center max-w-7xl",
                    isPortrait
                        ? (players.length > 10 ? "gap-1" : "gap-1.5")
                        : (players.length > 10 ? "gap-1 sm:gap-2 md:gap-3" : "gap-1 md:gap-3")
                )}>
                    {topRowSeats.map(i => <PlayerCard key={i} seat={i} isTop={true} />)}
                </div>
            </div>

            {/* --- Main Stage (Glassmorphism) --- */}
            {/* Changed h-full to flex-1 to work with flex-col parent correctly */}
            <div className={clsx(
                "relative z-10 w-full flex-1 overflow-hidden flex flex-col justify-center items-center min-h-0",
                isPortrait ? "px-8" : "px-4"
            )}>
                <div className={clsx(
                    "w-full h-full max-h-full transition-all duration-1000 relative flex flex-col",
                    isPortrait ? "py-3 rounded-xl max-w-full" : "py-6 rounded-3xl max-w-6xl", // Tighter padding & radius for portrait
                    isDay
                        ? "bg-white/74 backdrop-blur-xl border border-white/80 ring-1 ring-white/70 text-slate-800 shadow-[0_12px_40px_0_rgba(31,38,135,0.10)]"
                        : "bg-slate-900/85 border border-slate-800/80 ring-1 ring-slate-800/40 text-slate-100 shadow-[0_8px_32px_rgba(0,0,0,0.5)]"
                )}>
                    <div className={clsx(
                        "flex-none flex justify-between items-center border-b",
                        isDay ? "border-slate-900/5" : "border-slate-100/10",
                        isPortrait ? "mb-2 pb-1 px-3" : "mb-4 pb-2 px-6"
                    )}>
                        <div className="flex items-center gap-1.5 sm:gap-3 min-w-0">
                            <span className="text-xs font-bold opacity-50 tracking-widest whitespace-nowrap shrink-0">DAY {turnCount}</span>
                            <span className={clsx(
                                "text-xs font-bold px-2.5 sm:px-3 py-1 rounded-full transition-colors shadow-sm whitespace-nowrap shrink-0",
                                isDay 
                                    ? "bg-orange-100 text-orange-700" 
                                    : "bg-indigo-950/80 text-indigo-300 border border-indigo-900/30"
                            )}>
                                {perspective === 'GOD' ? PHASE_LABELS[phase] : (isDay ? "白天" : "夜晚")}
                            </span>
                            <span className={clsx(
                                "text-[10px] sm:text-xs font-bold px-2 sm:px-2.5 py-1 rounded-full transition-all duration-1000 shadow-sm flex items-center gap-1 whitespace-nowrap shrink-0",
                                isDay 
                                    ? "bg-slate-100 text-slate-700 border border-slate-200/50" 
                                    : "bg-slate-800/80 text-slate-300 border border-slate-700/25"
                            )}>
                                <span>{getWeatherLabel(weather, isDay).icon}</span>
                                <span>{getWeatherLabel(weather, isDay).label}</span>
                            </span>
                        </div>
                        <div className="flex items-center gap-2">
                            {!isTheater && !isReplayMode && phase !== GamePhase.GAME_REVIEW && (
                                <GlassButton
                                    size="sm"
                                    material={isAuto ? "tinted" : "clear"}
                                    tint={isDay ? 0.42 : 0.30}
                                    style={!isAuto ? ({ '--glass-tint': isDay ? '#ffffff' : '#475569' } as React.CSSProperties) : undefined}
                                    onClick={() => setIsAuto(!isAuto)}
                                    className={isAuto ? "bg-emerald-500 text-white" : ""}
                                    iconPosition="start"
                                    icon={
                                        isAuto ? (
                                            <svg fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 9v6m4-6v6m7-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                                            </svg>
                                        ) : (
                                            <svg fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z" />
                                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                                            </svg>
                                        )
                                    }
                                >
                                    {isAuto ? "暂停" : "自动推进"}
                                </GlassButton>
                            )}
                        </div>
                    </div>
                    <AutoScrollLog logs={logs} className={clsx("flex-1 min-h-0", isPortrait ? "px-3" : "px-6")} />
                </div>
            </div>

            {/* --- Bottom Player Row --- */}
            <div className={clsx(
                "z-20 w-full flex justify-center items-start pointer-events-none",
                isPortrait
                    ? (players.length > 10 ? "pt-1 px-2" : "pt-1 px-4")
                    : (players.length > 10 ? "pt-2 px-1.5 sm:px-4" : "pt-2 px-4")
            )}
                style={{
                    paddingBottom: isPortrait
                        ? 'calc(2.5rem + var(--safe-area-inset-bottom))'
                        : 'calc(1.5rem + var(--safe-area-inset-bottom))'
                }}
            >
                <div className={clsx(
                    "pointer-events-auto flex flex-nowrap justify-center max-w-7xl",
                    isPortrait
                        ? (players.length > 10 ? "gap-1" : "gap-1.5")
                        : (players.length > 10 ? "gap-1 sm:gap-2 md:gap-3" : "gap-1 md:gap-3")
                )}>
                    {bottomRowSeats.map(i => <PlayerCard key={i} seat={i} isTop={false} />)}
                </div>
            </div>

            <HumanInputPanel />
        </div>
    );
}

export default GameRoomView;