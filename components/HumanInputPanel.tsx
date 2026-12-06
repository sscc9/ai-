import React, { useState, useEffect, useRef } from 'react';
import { useAtom, useAtomValue, useSetAtom } from 'jotai';
import { clsx } from 'clsx';
import {
    playersAtom,
    currentSpeakerIdAtom,
    gamePhaseAtom,
    godStateAtom,
    speakingQueueAtom,
    userInputAtom,
    isPortraitModeAtom,
    isReplayModeAtom,
    isTheaterModeAtom,
    isDaytimeAtom,
    selectedTargetIdAtom
} from '../store';
import { PlayerStatus, Role, GamePhase } from '../types';
import { GlassButton } from '@/components/liquid-glass';

interface HumanInputPanelProps {
    className?: string;
}

const HumanInputPanel: React.FC<HumanInputPanelProps> = ({ className }) => {
    const players = useAtomValue(playersAtom);
    const currentSpeakerId = useAtomValue(currentSpeakerIdAtom);
    const phase = useAtomValue(gamePhaseAtom);
    const godState = useAtomValue(godStateAtom);
    const speakingQueue = useAtomValue(speakingQueueAtom);
    const setUserInput = useSetAtom(userInputAtom);
    const isPortrait = useAtomValue(isPortraitModeAtom);
    const isReplayMode = useAtomValue(isReplayModeAtom);
    const isTheaterMode = useAtomValue(isTheaterModeAtom);
    const isDay = useAtomValue(isDaytimeAtom);

    const humanPlayer = players.find(p => p.isHuman);
    const isMyTurn = humanPlayer && currentSpeakerId === humanPlayer.id;
    const isMobile = typeof window !== 'undefined' ? /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent) : false;

    const [text, setText] = useState('');
    const [targetId, setTargetId] = useAtom(selectedTargetIdAtom);
    const [isListening, setIsListening] = useState(false);
    const [isCollapsed, setIsCollapsed] = useState(false);
    const textareaRef = useRef<HTMLTextAreaElement>(null);
    const recognitionRef = useRef<any>(null);

    // Auto-resize speech textarea based on content (with bounds 60px to 200px)
    useEffect(() => {
        const textarea = textareaRef.current;
        if (textarea && !isCollapsed) {
            textarea.style.height = 'auto';
            const scrollHeight = textarea.scrollHeight;
            if (scrollHeight > 200) {
                textarea.style.overflowY = 'auto';
            } else {
                textarea.style.overflowY = 'hidden';
            }
            textarea.style.height = `${Math.min(Math.max(scrollHeight, 60), 200)}px`;
        }
    }, [text, isCollapsed]);

    // Reset when turn changes
    useEffect(() => {
        if (isMyTurn) {
            setText('');
            setTargetId(null);
            setIsCollapsed(false); // Auto-expand when turn starts
        } else {
            if (recognitionRef.current) {
                recognitionRef.current.stop();
            }
        }
    }, [isMyTurn, phase]); // Also reset on phase change

    // Cleanup speech recognition on unmount
    useEffect(() => {
        return () => {
            if (recognitionRef.current) {
                recognitionRef.current.stop();
            }
        };
    }, []);

    if (!isMyTurn || !humanPlayer || isReplayMode || isTheaterMode) return null;


    const aliveEveryone = players.filter(p => p.status === PlayerStatus.ALIVE);
    const isVoting = phase === GamePhase.VOTING || phase === GamePhase.SHERIFF_VOTE;
    
    // For voting, you can vote for anyone alive. For actions (kill/check), you target others.
    let targetCandidates = isVoting ? aliveEveryone : aliveEveryone.filter(p => p.id !== humanPlayer.id);
    if (phase === GamePhase.GUARD_ACTION) {
        // Guard can protect themselves, but not the same player consecutively
        targetCandidates = aliveEveryone.filter(p => p.id !== godState.lastGuardProtect);
    } else if (phase === GamePhase.SHERIFF_VOTE) {
        // Only candidates who did not quit can be voted for
        const candidates = godState.sheriffCandidates?.filter(c => !godState.sheriffQuitters?.includes(c)) || [];
        targetCandidates = aliveEveryone.filter(p => candidates.includes(p.id));
    } else if (phase === GamePhase.SHERIFF_TRANS) {
        // Badge can be passed to any alive player except yourself
        targetCandidates = aliveEveryone.filter(p => p.id !== humanPlayer.id);
    }

    // Determine special choice modes
    const isChoosingCampaign = phase === GamePhase.SHERIFF_ELECT && !(godState.sheriffCandidates?.includes(humanPlayer.id) || godState.sheriffQuitters?.includes(humanPlayer.id)) && !godState.sheriffCandidates;
    const isChoosingDirection = phase === GamePhase.DAY_DISCUSSION && godState.sheriffId === humanPlayer.id && speakingQueue.length === 0;
    const isCandidateSpeaking = phase === GamePhase.SHERIFF_ELECT && godState.sheriffCandidates?.includes(humanPlayer.id);

    let instruction = "";
    if (phase === GamePhase.WITCH_ACTION) {
        const dyingId = godState.wolfTarget;
        instruction = dyingId ? `昨晚 ${dyingId} 号玩家被刀。` : "昨晚无人被杀。";
    } else if (phase === GamePhase.SEER_ACTION) {
        instruction = "请选择查验一名玩家。";
    } else if (phase === GamePhase.GUARD_ACTION) {
        instruction = godState.lastGuardProtect 
            ? `请选择守护一名玩家（不能选择 ${godState.lastGuardProtect} 号）。` 
            : "请选择守护一名玩家。";
    } else if (phase === GamePhase.WEREWOLF_ACTION) {
        instruction = "与队友沟通并决定目标。";
    } else if (phase === GamePhase.VOTING) {
        instruction = "请投出你的一票。";
    } else if (phase === GamePhase.HUNTER_ACTION) {
        instruction = "请开枪带走一名玩家。";
    } else if (phase === GamePhase.SHERIFF_ELECT) {
        instruction = isCandidateSpeaking ? "竞选发言中（可选择退水）" : "选择是否竞选警长。";
    } else if (phase === GamePhase.SHERIFF_VOTE) {
        instruction = "请投出你的警长票。";
    } else if (phase === GamePhase.SHERIFF_TRANS) {
        instruction = "请交割警徽或选择撕毁。";
    }

    const handleSubmit = () => {
        if (isVoting && targetId === null) {
            if (!confirm("确定弃票吗？")) return;
        }

        if (!text.trim() && phase !== GamePhase.WITCH_ACTION && !isVoting && phase !== GamePhase.WEREWOLF_ACTION && phase !== GamePhase.SHERIFF_TRANS) {
            alert("请先输入发言或理由。");
            return;
        }

        setUserInput({
            speak: text || (isVoting ? "投票" : ""),
            actionTarget: targetId,
            useCure: phase === GamePhase.WITCH_ACTION && targetId === 0,
            poisonTarget: phase === GamePhase.WITCH_ACTION && targetId !== 0 && targetId !== null ? targetId : null
        });
    };

    const handleChooseCampaign = (run: boolean) => {
        setUserInput({
            runForSheriff: run,
            speak: run ? "我要上警竞选警长。" : "我留在警下。"
        });
    };

    const handleChooseDirection = (dir: "LEFT" | "RIGHT") => {
        setUserInput({
            direction: dir,
            speak: dir === "LEFT" ? "警长决定顺时针（左手边）发言。" : "警长决定逆时针（右手边）发言。"
        });
    };

    const handleQuitCampaign = () => {
        setUserInput({
            quitCampaign: true,
            speak: "我选择退水，退出警长竞选。"
        });
    };

    const toggleListening = () => {
        if (isListening) {
            if (recognitionRef.current) {
                try {
                    recognitionRef.current.stop();
                } catch (e) {
                    console.warn("Failed to stop recognition:", e);
                }
            }
        } else {
            const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
            if (!SpeechRecognition) {
                alert("抱歉，您的浏览器不支持语音识别。");
                return;
            }

            try {
                const recognition = new SpeechRecognition();
                recognition.lang = 'zh-CN';
                recognition.continuous = true;
                recognition.interimResults = false;

                recognition.onstart = () => {
                    setIsListening(true);
                };
                recognition.onend = () => {
                    setIsListening(false);
                    recognitionRef.current = null;
                };
                recognition.onerror = (event: any) => {
                    console.error("Speech recognition error", event.error);
                    setIsListening(false);
                    recognitionRef.current = null;
                    if (event.error === 'not-allowed') {
                        alert("麦克风权限被拒绝，请在浏览器或手机系统设置中允许访问麦克风。");
                    } else if (event.error === 'network') {
                        alert("网络连接错误，语音识别服务暂时不可用。");
                    } else if (event.error === 'service-not-allowed') {
                        alert("语音服务未被允许（部分浏览器在非 HTTPS 安全环境下会禁止使用语音识别）。");
                    } else {
                        alert(`语音识别出错: ${event.error}`);
                    }
                };
                recognition.onresult = (event: any) => {
                    const latestResult = event.results[event.results.length - 1];
                    if (latestResult.isFinal) {
                        const phrase = latestResult[0].transcript;
                        setText(prev => prev + phrase);
                    }
                };

                recognitionRef.current = recognition;
                recognition.start();
            } catch (err: any) {
                console.error("Failed to initialize speech recognition", err);
                setIsListening(false);
                recognitionRef.current = null;
                alert(`无法启动语音识别: ${err.message || err}`);
            }
        }
    };

    const needsTarget = [
        GamePhase.VOTING,
        GamePhase.WEREWOLF_ACTION,
        GamePhase.SEER_ACTION,
        GamePhase.WITCH_ACTION,
        GamePhase.HUNTER_ACTION,
        GamePhase.GUARD_ACTION,
        GamePhase.SHERIFF_VOTE,
        GamePhase.SHERIFF_TRANS
    ].includes(phase);

    return (
        <>
            {/* Collapsed Pill */}
            <div className={clsx(
                "fixed z-[100] transition-all duration-300 transform origin-bottom backdrop-blur-2xl border",
                isCollapsed
                    ? "opacity-100 translate-y-0 scale-100 pointer-events-auto"
                    : "opacity-0 translate-y-4 scale-95 pointer-events-none",
                "bottom-4 left-1/2 -translate-x-1/2 w-[90%] sm:w-auto sm:min-w-[320px] p-2.5 rounded-full",
                isDay
                    ? "bg-white/95 border-slate-200 text-slate-800 shadow-[0_8px_30px_rgba(0,0,0,0.08)]"
                    : "bg-[#0b0f19]/95 border-slate-800 text-slate-100 shadow-[0_8px_30px_rgba(0,0,0,0.3)]"
            )}>
                <div className="w-full flex items-center justify-between py-1 px-3">
                    <div className="flex items-center gap-2 min-w-0">
                        <span className="relative flex h-2 w-2 shrink-0">
                            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-indigo-400 opacity-75"></span>
                            <span className="relative inline-flex rounded-full h-2 w-2 bg-indigo-500"></span>
                        </span>
                        <span className={clsx("font-bold text-sm shrink-0", isDay ? "text-indigo-600" : "text-indigo-400")}>
                            你的回合 ({humanPlayer.role})
                        </span>
                        {instruction && (
                            <span className={clsx(
                                "text-xs font-medium border-l pl-2 ml-1 hidden sm:inline max-w-[200px] truncate",
                                isDay ? "text-slate-500 border-slate-200" : "text-slate-400 border-slate-800"
                            )}>
                                {instruction}
                            </span>
                        )}
                    </div>
                    <GlassButton
                        size="sm"
                        material="tinted"
                        onClick={() => setIsCollapsed(false)}
                        className="bg-indigo-600 text-white shrink-0"
                        iconPosition="end"
                        icon={
                            <svg fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 15l7-7 7 7" />
                            </svg>
                        }
                    >
                        展开面板行动
                    </GlassButton>
                </div>
            </div>

            {/* Expanded Card */}
            <div className={clsx(
                "fixed z-[100] transition-all duration-300 transform origin-bottom backdrop-blur-2xl border",
                isCollapsed
                    ? "opacity-0 translate-y-8 scale-95 pointer-events-none"
                    : "opacity-100 translate-y-0 scale-100 pointer-events-auto",
                "bottom-4 left-4 right-4 sm:bottom-6 sm:left-1/2 sm:-translate-x-1/2 sm:w-full sm:max-w-4xl p-4 sm:p-5 rounded-2xl sm:rounded-3xl",
                isDay
                    ? "bg-white/95 border-slate-200/80 shadow-[0_20px_50px_rgba(0,0,0,0.15)] text-slate-800"
                    : "bg-[#0b0f19]/95 border-slate-800/80 shadow-[0_30px_60px_rgba(0,0,0,0.5)] text-slate-100"
            )}>
                <div className="w-full flex flex-col gap-2.5">
                    {/* Header Row: Title, Role, Instruction, Voice, Collapse */}
                    <div className="flex items-center justify-between pb-1.5 border-b border-slate-100/50 dark:border-slate-800/50">
                        <div className="flex items-center gap-2 min-w-0">
                            <span className={clsx("font-bold text-sm shrink-0", isDay ? "text-indigo-600" : "text-indigo-400")}>你的回合</span>
                            <span className={clsx(
                                "px-2 py-0.5 text-[10px] font-bold rounded-full uppercase tracking-wider shrink-0",
                                isDay ? "bg-indigo-100 text-indigo-700" : "bg-indigo-950/80 text-indigo-300 border border-indigo-900/30"
                            )}>
                                {humanPlayer.role}
                            </span>
                            {instruction && (
                                <span className={clsx(
                                    "text-xs font-medium border-l pl-2 ml-1 truncate",
                                    isDay ? "text-slate-500 border-slate-200" : "text-slate-400 border-slate-800"
                                )}>
                                    {instruction}
                                </span>
                            )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                            {!isVoting && !isChoosingCampaign && !isChoosingDirection && !isMobile && (
                                <GlassButton
                                    size="sm"
                                    material={isListening ? "tinted" : "clear"}
                                    tint={isDay ? 0.42 : 0.30}
                                    style={!isListening ? ({ '--glass-tint': isDay ? '#ffffff' : '#475569' } as React.CSSProperties) : undefined}
                                    onClick={toggleListening}
                                    className={isListening ? "bg-red-500 text-white" : ""}
                                >
                                    {isListening ? "正在聆听..." : "🎤 语音转文字"}
                                </GlassButton>
                            )}
                            <GlassButton
                                size="sm"
                                material="clear"
                                tint={isDay ? 0.42 : 0.30}
                                style={{ '--glass-tint': isDay ? '#ffffff' : '#475569' } as React.CSSProperties}
                                onClick={() => setIsCollapsed(true)}
                                title="收起发言面板"
                            >
                                收起 ▽
                            </GlassButton>
                        </div>
                    </div>

                    {/* Content Area */}
                    {isChoosingCampaign ? (
                        <div className="flex gap-3 justify-end py-1">
                            <GlassButton
                                size="md"
                                material="clear"
                                tint={isDay ? 0.42 : 0.30}
                                style={{ '--glass-tint': isDay ? '#ffffff' : '#475569' } as React.CSSProperties}
                                onClick={() => handleChooseCampaign(false)}
                            >
                                留在警下
                            </GlassButton>
                            <GlassButton
                                size="md"
                                material="tinted"
                                onClick={() => handleChooseCampaign(true)}
                                className="bg-amber-500 text-white"
                            >
                                上警竞选警长
                            </GlassButton>
                        </div>
                    ) : isChoosingDirection ? (
                        <div className="flex gap-3 justify-end py-1">
                            <GlassButton
                                size="md"
                                material="tinted"
                                onClick={() => handleChooseDirection("LEFT")}
                                className="bg-indigo-600 text-white"
                            >
                                从左边开始 (顺时针)
                            </GlassButton>
                            <GlassButton
                                size="md"
                                material="tinted"
                                onClick={() => handleChooseDirection("RIGHT")}
                                className="bg-indigo-600 text-white"
                            >
                                从右边开始 (逆时针)
                            </GlassButton>
                        </div>
                    ) : (
                        <div className="flex flex-col gap-2">
                            {/* Input Row: Speech Input and Actions */}
                            <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center w-full">
                                {/* Speech text input (if not voting) */}
                                {!isVoting && (
                                    <div className="flex-grow w-full sm:self-center">
                                        <textarea
                                            ref={textareaRef}
                                            value={text}
                                            onChange={(e) => setText(e.target.value)}
                                            placeholder="输入你的发言或选择目标的理由..."
                                            style={{ minHeight: '60px' }}
                                            className={clsx(
                                                "w-full p-3 text-sm rounded-xl focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none transition-all resize-none shadow-sm font-medium",
                                                isDay
                                                    ? "bg-white border border-slate-200 text-slate-800 placeholder:text-slate-400"
                                                    : "bg-slate-800/40 border border-slate-750 text-slate-100 placeholder:text-slate-500"
                                            )}
                                        />
                                    </div>
                                )}

                                {/* Target input and Submit controls */}
                                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0 justify-between w-full">
                                    {needsTarget && (
                                        <div className="flex flex-wrap items-center gap-1.5 py-1">
                                            <span className={clsx("text-xs font-bold shrink-0 mr-1", isDay ? "text-slate-600" : "text-slate-400")}>
                                                {isVoting ? "选择投票目标:" : "选择行动目标:"}
                                            </span>
                                            {targetCandidates.map(p => (
                                                <button
                                                    key={p.id}
                                                    type="button"
                                                    onClick={() => setTargetId(targetId === p.id ? null : p.id)}
                                                    className={clsx(
                                                        "px-3 py-1.5 rounded-xl text-xs font-bold transition-all border shadow-sm active:scale-95 flex items-center gap-1 cursor-pointer",
                                                        targetId === p.id
                                                            ? "bg-indigo-600 text-white border-indigo-600 ring-2 ring-indigo-400/50 shadow-indigo-300"
                                                            : isDay
                                                                ? "bg-white text-slate-700 border-slate-200 hover:bg-slate-100 hover:border-indigo-200"
                                                                : "bg-slate-800 text-slate-200 border-slate-700 hover:bg-slate-750 hover:border-indigo-400"
                                                    )}
                                                >
                                                    <span>{p.id}号</span>
                                                    {targetId === p.id && <span className="text-emerald-300 font-black">✓</span>}
                                                </button>
                                            ))}
                                            {phase === GamePhase.WITCH_ACTION && (
                                                <button
                                                    type="button"
                                                    onClick={() => setTargetId(targetId === 0 ? null : 0)}
                                                    className={clsx(
                                                        "px-3 py-1.5 rounded-xl text-xs font-bold border transition-all active:scale-95 cursor-pointer",
                                                        targetId === 0
                                                            ? "bg-emerald-600 text-white border-emerald-600 ring-2 ring-emerald-400/50"
                                                            : isDay ? "bg-white text-emerald-700 border-emerald-200 hover:bg-emerald-50" : "bg-slate-800 text-emerald-400 border-emerald-900/50 hover:bg-slate-750"
                                                    )}
                                                >
                                                    🧪 救人 {targetId === 0 && '✓'}
                                                </button>
                                            )}
                                            {phase === GamePhase.SHERIFF_TRANS && (
                                                <button
                                                    type="button"
                                                    onClick={() => setTargetId(null)}
                                                    className={clsx(
                                                        "px-3 py-1.5 rounded-xl text-xs font-bold border transition-all active:scale-95 cursor-pointer",
                                                        targetId === null
                                                            ? "bg-red-600 text-white border-red-600 ring-2 ring-red-400/50"
                                                            : isDay ? "bg-white text-red-600 border-red-200 hover:bg-red-50" : "bg-slate-800 text-red-400 border-red-900/50 hover:bg-slate-750"
                                                    )}
                                                >
                                                    撕警徽 {targetId === null && '✓'}
                                                </button>
                                            )}
                                            {phase !== GamePhase.SHERIFF_TRANS && (
                                                <button
                                                    type="button"
                                                    onClick={() => setTargetId(null)}
                                                    className={clsx(
                                                        "px-3 py-1.5 rounded-xl text-xs font-bold border transition-all active:scale-95 cursor-pointer",
                                                        targetId === null
                                                            ? "bg-amber-600 text-white border-amber-600 ring-2 ring-amber-400/50"
                                                            : isDay ? "bg-white text-slate-500 border-slate-200 hover:bg-slate-100" : "bg-slate-800 text-slate-400 border-slate-700 hover:bg-slate-750"
                                                    )}
                                                >
                                                    {isVoting ? "弃票" : "不操作"} {targetId === null && '✓'}
                                                </button>
                                            )}
                                        </div>
                                    )}

                                    <div className="flex gap-2 items-center shrink-0 ml-auto justify-end">
                                        {needsTarget && (
                                            <div className={clsx(
                                                "px-3 py-1.5 rounded-xl text-xs font-bold border flex items-center gap-1 shrink-0",
                                                targetId !== null
                                                    ? "bg-indigo-50 border-indigo-200 text-indigo-700 dark:bg-indigo-950/40 dark:border-indigo-800 dark:text-indigo-300"
                                                    : "bg-slate-100 border-slate-200 text-slate-600 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-300"
                                            )}>
                                                <span className="opacity-70">已选:</span>
                                                <span className="font-extrabold text-indigo-600 dark:text-indigo-400">
                                                    {targetId === 0 ? "救人" : (targetId === null ? (isVoting ? "弃票" : "不操作") : `${targetId}号`)}
                                                </span>
                                            </div>
                                        )}
                                        {isCandidateSpeaking && (
                                            <GlassButton
                                                size="md"
                                                material="tinted"
                                                onClick={handleQuitCampaign}
                                                className="bg-red-500 text-white"
                                            >
                                                退水
                                            </GlassButton>
                                        )}
                                        <GlassButton
                                            size="md"
                                            material="tinted"
                                            onClick={handleSubmit}
                                            disabled={needsTarget && targetId !== null && !targetCandidates.some(p => p.id === targetId) && !(phase === GamePhase.WITCH_ACTION && targetId === 0)}
                                            className="bg-indigo-600 text-white"
                                        >
                                            确认行动
                                        </GlassButton>
                                    </div>
                                </div>
                            </div>

                            {/* Error display if user inputs an invalid target id */}
                            {needsTarget && targetId !== null && !targetCandidates.some(p => p.id === targetId) && !(phase === GamePhase.WITCH_ACTION && targetId === 0) && (
                                <div className="text-[10px] text-red-500 font-bold ml-1 flex items-center gap-1">
                                    <span>⚠️</span>
                                    <span>可选目标号码: [{targetCandidates.map(p => p.id).join(', ')}] 号</span>
                                </div>
                            )}
                        </div>
                    )}
                </div>
            </div>
        </>
    );
};

export default HumanInputPanel;
