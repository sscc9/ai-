
import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useAtom, useAtomValue } from 'jotai';
import { clsx } from 'clsx';
import { gamePhaseAtom, gameWeatherAtom, GameWeather, isDaytimeAtom, globalApiConfigAtom, appScreenAtom } from '../store';
import { GamePhase } from '../types';

// Ambient audio elements kept outside component to persist across re-renders
let rainAudio: HTMLAudioElement | null = null;
let thunderAudio: HTMLAudioElement | null = null;
let rainFadeInterval: ReturnType<typeof setInterval> | null = null;
let thunderFadeInterval: ReturnType<typeof setInterval> | null = null;

const RAIN_FADE_DURATION = 1500; // 1.5s fade in/out
const THUNDER_FADE_DURATION = 1200; // 1.2s smooth fade out on day transition
const RAIN_FADE_STEP = 30; // ms per step

const stopThunderFade = () => {
    if (thunderFadeInterval) {
        clearInterval(thunderFadeInterval);
        thunderFadeInterval = null;
    }
};

const fadeOutThunder = (durationMs = THUNDER_FADE_DURATION) => {
    stopThunderFade();
    if (!thunderAudio || thunderAudio.paused) return;

    if (durationMs <= 0 || thunderAudio.volume <= 0.001) {
        thunderAudio.volume = 0;
        thunderAudio.pause();
        thunderAudio.currentTime = 0;
        return;
    }

    const steps = Math.max(1, durationMs / RAIN_FADE_STEP);
    const volumeDecrement = thunderAudio.volume / steps;
    thunderFadeInterval = setInterval(() => {
        if (!thunderAudio || thunderAudio.paused) {
            stopThunderFade();
            return;
        }
        const newVol = Math.max(thunderAudio.volume - volumeDecrement, 0);
        thunderAudio.volume = newVol;
        if (newVol <= 0.001) {
            thunderAudio.volume = 0;
            thunderAudio.pause();
            thunderAudio.currentTime = 0;
            stopThunderFade();
        }
    }, RAIN_FADE_STEP);
};

const WeatherBackground: React.FC = () => {
    const phase = useAtomValue(gamePhaseAtom);
    const screen = useAtomValue(appScreenAtom);
    const isDay = useAtomValue(isDaytimeAtom);
    const globalConfig = useAtomValue(globalApiConfigAtom);
    const [weather, setWeather] = useAtom(gameWeatherAtom);

    const [isLightningFlashing, setIsLightningFlashing] = useState(false);
    const lastPhaseRef = useRef<GamePhase | null>(null);
    const bgmEnabled = globalConfig.bgmEnabled !== false;
    const bgmVolume = globalConfig.bgmVolume ?? 0.2;
    const bgmVolumeRef = useRef(bgmVolume);
    bgmVolumeRef.current = bgmVolume;


    // Roll for new weather only on day/night transitions
    useEffect(() => {
        if (phase === lastPhaseRef.current) return;

        // Reset weather to SUNNY if game setup or over
        if (phase === GamePhase.SETUP) {
            setWeather(GameWeather.SUNNY);
        } else if (phase === GamePhase.NIGHT_START) {
            // Only roll weather at night — daytime background is too bright for visual effects
            const roll = Math.random();
            let newWeather = GameWeather.SUNNY;
            if (roll < 0.50) newWeather = GameWeather.SUNNY;         // 50% clear starry sky
            else if (roll < 0.75) newWeather = GameWeather.CLOUDY;   // 25% cloudy
            else if (roll < 0.90) newWeather = GameWeather.RAINY;    // 15% rainy night
            else newWeather = GameWeather.THUNDERSTORM;              // 10% thunderstorm
            setWeather(newWeather);
        } else if (isDay) {
            // Daytime: always sunny (effects invisible against bright background)
            setWeather(GameWeather.SUNNY);
        }

        lastPhaseRef.current = phase;
    }, [phase, isDay, setWeather]);

    // Handle Rain audio loop with fade in/out
    useEffect(() => {
        const isGameScreen = screen === 'GAME';
        const shouldPlayRain = isGameScreen && bgmEnabled && !isDay && (weather === GameWeather.RAINY || weather === GameWeather.THUNDERSTORM);
        const targetVolume = bgmVolume * 0.45;

        // Clear any ongoing fade
        if (rainFadeInterval) {
            clearInterval(rainFadeInterval);
            rainFadeInterval = null;
        }

        if (shouldPlayRain) {
            if (!rainAudio) {
                rainAudio = new Audio('/bgm/rain.mp3');
                rainAudio.loop = true;
            }
            if (rainAudio.paused) {
                // Start from silence and fade in
                rainAudio.volume = 0;
                rainAudio.play().catch(e => console.warn("Rain audio autoplay blocked:", e));
            }
            // Fade in to target volume
            const steps = RAIN_FADE_DURATION / RAIN_FADE_STEP;
            const volumeIncrement = (targetVolume - rainAudio.volume) / steps;
            if (volumeIncrement > 0.0001) {
                rainFadeInterval = setInterval(() => {
                    if (!rainAudio) { clearInterval(rainFadeInterval!); rainFadeInterval = null; return; }
                    const newVol = Math.min(rainAudio.volume + volumeIncrement, targetVolume);
                    rainAudio.volume = newVol;
                    if (newVol >= targetVolume - 0.001) {
                        rainAudio.volume = targetVolume;
                        clearInterval(rainFadeInterval!);
                        rainFadeInterval = null;
                    }
                }, RAIN_FADE_STEP);
            } else {
                // Already near target, just set it
                rainAudio.volume = targetVolume;
            }
        } else {
            // Fade out then pause
            if (rainAudio && !rainAudio.paused) {
                const steps = RAIN_FADE_DURATION / RAIN_FADE_STEP;
                const volumeDecrement = rainAudio.volume / steps;
                rainFadeInterval = setInterval(() => {
                    if (!rainAudio) { clearInterval(rainFadeInterval!); rainFadeInterval = null; return; }
                    const newVol = Math.max(rainAudio.volume - volumeDecrement, 0);
                    rainAudio.volume = newVol;
                    if (newVol <= 0.001) {
                        rainAudio.volume = 0;
                        rainAudio.pause();
                        clearInterval(rainFadeInterval!);
                        rainFadeInterval = null;
                    }
                }, RAIN_FADE_STEP);
            }
        }

        return () => {
            if (rainFadeInterval) {
                clearInterval(rainFadeInterval);
                rainFadeInterval = null;
            }
        };
    }, [weather, screen, bgmEnabled, bgmVolume, isDay]);

    // Handle Thunderstorm loop (Lightning flashes & Thunder claps)
    useEffect(() => {
        const isGameScreen = screen === 'GAME';
        if (weather !== GameWeather.THUNDERSTORM || !isGameScreen || isDay) {
            setIsLightningFlashing(false);
            fadeOutThunder(isDay ? THUNDER_FADE_DURATION : 300);
            return;
        }

        if (!bgmEnabled) {
            fadeOutThunder(300);
        }

        let lightningTimeout: NodeJS.Timeout;
        let flashEndTimeout1: NodeJS.Timeout;
        let flashStartTimeout2: NodeJS.Timeout;
        let flashEndTimeout2: NodeJS.Timeout;
        let thunderPlayTimeout: NodeJS.Timeout;

        const triggerStrike = () => {
            // 1. Lightning Double Flash (Subtle opacity changes to avoid blinding eyes)
            // Initial flash
            setIsLightningFlashing(true);
            
            flashEndTimeout1 = setTimeout(() => {
                setIsLightningFlashing(false);
            }, 60);

            // Second strike of double flash
            flashStartTimeout2 = setTimeout(() => {
                setIsLightningFlashing(true);
            }, 120);

            flashEndTimeout2 = setTimeout(() => {
                setIsLightningFlashing(false);
            }, 260);

            // 2. Synchronized Thunder Sound with realistic delay (speed of sound simulation)
            if (bgmEnabled) {
                const distanceDelay = 600 + Math.random() * 1200; // 0.6s to 1.8s delay
                thunderPlayTimeout = setTimeout(() => {
                    stopThunderFade();
                    if (!thunderAudio) {
                        thunderAudio = new Audio('/bgm/thunder.mp3');
                    }
                    // Random volume representing proximity of thunder strike
                    thunderAudio.volume = (0.4 + Math.random() * 0.5) * bgmVolumeRef.current;
                    thunderAudio.currentTime = 0;
                    thunderAudio.play().catch(e => console.warn("Thunder play blocked:", e));
                }, distanceDelay);
            }

            // Schedule next strike in 10 to 25 seconds
            const nextStrikeDelay = 10000 + Math.random() * 15000;
            lightningTimeout = setTimeout(triggerStrike, nextStrikeDelay);
        };

        // First strike after 5 seconds
        lightningTimeout = setTimeout(triggerStrike, 5000 + Math.random() * 5000);

        return () => {
            clearTimeout(lightningTimeout);
            clearTimeout(flashEndTimeout1);
            clearTimeout(flashStartTimeout2);
            clearTimeout(flashEndTimeout2);
            clearTimeout(thunderPlayTimeout);
            setIsLightningFlashing(false);
        };
    }, [weather, screen, bgmEnabled, isDay]);

    // Clean up audios on unmount
    useEffect(() => {
        return () => {
            if (rainFadeInterval) {
                clearInterval(rainFadeInterval);
                rainFadeInterval = null;
            }
            stopThunderFade();
            if (rainAudio) {
                rainAudio.pause();
                rainAudio = null;
            }
            if (thunderAudio) {
                thunderAudio.pause();
                thunderAudio = null;
            }
        };
    }, []);

    const [isMobile, setIsMobile] = useState(false);

    useEffect(() => {
        const checkMobile = () => {
            setIsMobile(window.innerWidth < 768 || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent));
        };
        checkMobile();
        window.addEventListener('resize', checkMobile);
        return () => window.removeEventListener('resize', checkMobile);
    }, []);

    // Memoize Rain Drops positioning to prevent jumping on state change
    const rainDrops = useMemo(() => {
        if (isDay || (weather !== GameWeather.RAINY && weather !== GameWeather.THUNDERSTORM)) return [];
        const baseCount = weather === GameWeather.THUNDERSTORM ? 50 : 30;
        const count = isMobile ? Math.min(20, baseCount) : baseCount;
        return Array.from({ length: count }).map((_, i) => ({
            left: `${Math.random() * 100}%`,
            top: `${-20 - Math.random() * 20}%`,
            delay: `${Math.random() * 1.5}s`,
            duration: `${0.6 + Math.random() * 0.4}s`,
            opacity: 0.15 + Math.random() * 0.2
        }));
    }, [weather, isDay, isMobile]);

    // Memoize Stars positioning (Desktop: 45 stars preserved, Mobile: 18 stars)
    const stars = useMemo(() => {
        if (isDay) return [];
        const count = isMobile ? 18 : 45;
        return Array.from({ length: count }).map((_, i) => ({
            left: `${Math.random() * 100}%`,
            top: `${Math.random() * 45}%`, // upper half
            size: `${1.2 + Math.random() * 1.6}px`,
            delay: `${Math.random() * 4}s`,
            duration: `${2.5 + Math.random() * 3.5}s`,
            opacity: 0.3 + Math.random() * 0.6
        }));
    }, [isDay, isMobile]);

    // Cloud objects (night only)
    const clouds = useMemo(() => {
        if (isDay) return [];
        const baseCount = weather === GameWeather.CLOUDY ? 4 : (weather === GameWeather.SUNNY ? 1 : 2);
        const count = isMobile ? Math.min(2, baseCount) : baseCount;
        return Array.from({ length: count }).map((_, i) => {
            const size = 150 + Math.random() * 180;
            return {
                top: `${5 + Math.random() * 35}%`,
                duration: `${90 + Math.random() * 80}s`,
                delay: `${-Math.random() * 100}s`, // start offset
                opacity: weather === GameWeather.CLOUDY ? 0.25 : 0.12,
                size
            };
        });
    }, [weather, isDay, isMobile]);

    const isRaining = weather === GameWeather.RAINY || weather === GameWeather.THUNDERSTORM;

    return (
        <div className="absolute inset-0 z-0 pointer-events-none overflow-hidden select-none [transform:translateZ(0)]">
            {/* Custom CSS animations optimized for GPU rendering */}
            <style dangerouslySetInnerHTML={{ __html: `
                @keyframes weather-rain {
                    0% { transform: translateY(0) rotate(12deg); }
                    100% { transform: translateY(120vh) rotate(12deg); }
                }
                @keyframes weather-twinkle {
                    0%, 100% { opacity: 0.2; }
                    50% { opacity: 1; }
                }
                @keyframes weather-cloud-drift {
                    0% { transform: translateX(-150%); }
                    100% { transform: translateX(110vw); }
                }
                .weather-drop {
                    position: absolute;
                    width: 1px;
                    height: 45px;
                    background: linear-gradient(transparent, rgba(255, 255, 255, 0.4));
                    animation: weather-rain linear infinite;
                    will-change: transform;
                    contain: layout paint;
                }
                .weather-star {
                    position: absolute;
                    background: radial-gradient(circle, #ffffff 65%, rgba(255, 255, 255, 0.4) 100%);
                    border-radius: 50%;
                    animation: weather-twinkle ease-in-out infinite;
                    will-change: opacity;
                    contain: layout paint;
                }
                .weather-cloud {
                    position: absolute;
                    background: radial-gradient(circle, rgba(255, 255, 255, 0.12) 0%, rgba(255, 255, 255, 0.04) 45%, transparent 70%);
                    border-radius: 50%;
                    animation: weather-cloud-drift linear infinite;
                    will-change: transform;
                    contain: layout paint;
                }
                .weather-cloud-dark {
                    background: radial-gradient(circle, rgba(15, 23, 42, 0.4) 0%, rgba(15, 23, 42, 0.15) 50%, transparent 70%);
                }
            `}} />

            {/* --- Stars for night (Clear BGM Night) --- */}
            {stars.map((s, idx) => (
                <div
                    key={`star-${idx}`}
                    className="weather-star"
                    style={{
                        left: s.left,
                        top: s.top,
                        width: s.size,
                        height: s.size,
                        animationDelay: s.delay,
                        animationDuration: s.duration,
                        opacity: s.opacity
                    }}
                />
            ))}

            {/* --- Clouds (slow drift) --- */}
            {clouds.map((c, idx) => (
                <div
                    key={`cloud-${idx}`}
                    className={clsx("weather-cloud", !isDay && "weather-cloud-dark")}
                    style={{
                        top: c.top,
                        width: `${c.size}px`,
                        height: `${c.size * 0.6}px`,
                        animationDuration: c.duration,
                        animationDelay: c.delay,
                        opacity: c.opacity
                    }}
                />
            ))}

            {/* --- Rain effect --- */}
            {isRaining && rainDrops.map((d, idx) => (
                <div
                    key={`rain-${idx}`}
                    className="weather-drop"
                    style={{
                        left: d.left,
                        top: d.top,
                        animationDelay: d.delay,
                        animationDuration: d.duration,
                        opacity: d.opacity
                    }}
                />
            ))}

            {/* --- Subtle Lightning glow overlay (Behind central panel, above stars/clouds) --- */}
            {/* Flashes dark blue/indigo in top corners rather than blinding white fullscreen */}
            <div
                className={clsx(
                    "absolute inset-0 bg-[#312e81]/15 transition-opacity duration-75 mix-blend-color-dodge",
                    isLightningFlashing ? "opacity-100" : "opacity-0"
                )}
            >
                {/* Visual flash focal points at the top */}
                <div className="absolute top-[-10%] left-[15%] w-[45vw] h-[45vw] bg-indigo-200/25 rounded-full blur-[90px]" />
                <div className="absolute top-[-15%] right-[25%] w-[55vw] h-[55vw] bg-blue-200/35 rounded-full blur-[100px]" />
            </div>
        </div>
    );
};

export default WeatherBackground;
