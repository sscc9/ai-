
import { get, set, keys } from 'idb-keyval';
import { TTSPreset } from './types';

export type PrefetchResult = 'CACHED' | 'DOWNLOADED' | 'FAILED';

export class AudioService {
    private static instance: AudioService;
    private currentAudio: HTMLAudioElement | null = null;

    // Web Audio API real-time speech amplitude analyzer (optional, zero-impact fallback)
    private audioCtx: AudioContext | null = null;
    private analyser: AnalyserNode | null = null;
    private sourceNode: MediaElementAudioSourceNode | null = null;
    private timeDomainData: Uint8Array<ArrayBuffer> | null = null;
    private isAudioPlaying = false;

    // Concurrency Control
    private playbackId = 0;
    private currentResolve: (() => void) | null = null;

    private constructor() {
        if (typeof window !== 'undefined') {
            const unlock = () => {
                this.ensureAudioContext(true);
            };
            window.addEventListener('pointerdown', unlock, { passive: true });
            window.addEventListener('keydown', unlock, { passive: true });
        }
    }

    private ensureAudioContext(resumeIfSuspended = false): AudioContext | null {
        if (typeof window === 'undefined') return null;
        try {
            if (!this.audioCtx) {
                const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
                if (!AudioCtx) return null;
                this.audioCtx = new AudioCtx();
                this.analyser = this.audioCtx.createAnalyser();
                this.analyser.fftSize = 256;
                this.analyser.smoothingTimeConstant = 0.72;
                this.analyser.connect(this.audioCtx.destination);
                this.timeDomainData = new Uint8Array(new ArrayBuffer(this.analyser.fftSize));
            }
            if (resumeIfSuspended && this.audioCtx.state === 'suspended') {
                this.audioCtx.resume().catch(() => { });
            }
            return this.audioCtx;
        } catch {
            return null;
        }
    }

    private attachAnalyser(audio: HTMLAudioElement) {
        this.detachAnalyser();
        const ctx = this.ensureAudioContext(true);
        // Only hijack <audio> output when AudioContext is already unlocked/running so playback never silences on iOS Safari
        if (!ctx || !this.analyser || ctx.state !== 'running') return;
        try {
            this.sourceNode = ctx.createMediaElementSource(audio);
            this.sourceNode.connect(this.analyser);
        } catch {
            this.sourceNode = null;
        }
    }

    private detachAnalyser() {
        if (this.sourceNode) {
            try {
                this.sourceNode.disconnect();
            } catch { }
            this.sourceNode = null;
        }
    }

    /**
     * Returns live normalized TTS speech energy (0..1) if TTS audio is currently playing
     * and the Web Audio analyser is attached; returns -1 when no live audio stream is active
     * so callers can seamlessly fall back to a natural synthetic cadence.
     */
    public getLiveSpeechEnergy(): number {
        if (!this.isAudioPlaying || !this.analyser || !this.sourceNode || !this.timeDomainData) {
            return -1;
        }
        this.analyser.getByteTimeDomainData(this.timeDomainData);
        let sumSq = 0;
        const buf = this.timeDomainData;
        for (let i = 0; i < buf.length; i++) {
            const v = (buf[i] - 128) / 128;
            sumSq += v * v;
        }
        const rms = Math.sqrt(sumSq / buf.length);
        // Map typical speech RMS (0.01..0.24) into expressive 0..1 curve
        return Math.min(1, Math.max(0, (rms - 0.008) * 5.2));
    }

    public static getInstance(): AudioService {
        if (!AudioService.instance) {
            AudioService.instance = new AudioService();
        }
        return AudioService.instance;
    }

    /**
     * Fetch from Edge TTS (Python Backend)
     */
    private async fetchFromEdge(text: string, voiceId: string, speed: number = 1.0): Promise<Blob | null> {
        try {
            // Convert speed (0.5 to 2.0) to edge-tts rate string (e.g., "+0%", "-50%", "+100%")
            const rateInt = Math.round((speed - 1.0) * 100);
            const rateStr = rateInt >= 0 ? `+${rateInt}%` : `${rateInt}%`;

            const response = await fetch('/api/edge-tts-generate', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    text: text,
                    voice: voiceId || 'zh-CN-XiaoxiaoNeural',
                    rate: rateStr,
                    pitch: '+0Hz'
                })
            });

            if (response.ok) return await response.blob();

            const errText = await response.text();
            console.error(`Edge TTS Backend failed (${response.status}):`, errText);
            return null;
        } catch (e) {
            console.error("Edge TTS Critical Error:", e);
            return null;
        }
    }

    /**
     * Routes the request to appropriate provider
     */
    private async fetchTTS(text: string, voiceId: string, speed: number = 1.0): Promise<Blob | null> {
        return this.fetchFromEdge(text, voiceId, speed);
    }

    /**
     * Checks how many of the provided cache keys exist in IndexedDB.
     */
    public async checkCacheStatus(targetKeys: string[]): Promise<number> {
        if (!targetKeys || targetKeys.length === 0) return 0;
        try {
            const allKeys = await keys();
            const keySet = new Set(allKeys);
            let count = 0;
            for (const k of targetKeys) {
                if (keySet.has(k)) count++;
            }
            return count;
        } catch (e) {
            console.error("Cache check failed", e);
            return 0;
        }
    }

    /**
     * Pre-fetches audio and stores it in IndexedDB without playing.
     */
    public async prefetch(
        text: string,
        voiceId: string,
        cacheKey: string,
        _ttsPreset?: any
    ): Promise<PrefetchResult> {
        if (!text) return 'FAILED';

        try {
            const cached = await get(cacheKey);
            if (cached) return 'CACHED';

            const audioBlob = await this.fetchTTS(text, voiceId);

            if (!audioBlob) return 'FAILED';

            await set(cacheKey, audioBlob);
            return 'DOWNLOADED';
        } catch (e) {
            console.error("Prefetch error", e);
            return 'FAILED';
        }
    }

    /**
     * Fetches TTS audio from API or Cache, and plays it.
     */
    public async playOrGenerate(
        text: string,
        voiceId: string,
        cacheKey: string,
        _unused_preset?: any,
        onPlayStart?: () => void,
        onPlayEnd?: () => void,
        playbackSpeed: number = 1.0
    ): Promise<void> {
        if (!text) return Promise.resolve();

        try {
            this.stop();
            const myId = this.playbackId;

            let audioBlob = await get(cacheKey);

            if (this.playbackId !== myId) return Promise.resolve();

            if (!audioBlob) {
                audioBlob = await this.fetchTTS(text, voiceId, playbackSpeed);

                if (this.playbackId !== myId) return Promise.resolve();

                if (audioBlob) {
                    await set(cacheKey, audioBlob);
                } else {
                    console.warn("TTS API failed to generate audio.");
                    return Promise.resolve();
                }
            }

            if (this.playbackId !== myId) return Promise.resolve();

            return new Promise((resolve) => {
                if (this.playbackId !== myId) {
                    resolve();
                    return;
                }

                const url = URL.createObjectURL(audioBlob);
                const audio = new Audio(url);
                // We handle speed in the backend now for better quality, 
                // but setting playbackRate here as a fallback or for fine-tuning.
                audio.playbackRate = playbackSpeed;
                this.currentAudio = audio;
                this.currentResolve = resolve;
                this.attachAnalyser(audio);

                audio.onplay = () => {
                    this.isAudioPlaying = true;
                    if (onPlayStart) onPlayStart();
                };

                audio.onended = () => {
                    this.isAudioPlaying = false;
                    this.detachAnalyser();
                    URL.revokeObjectURL(url);
                    if (this.currentAudio === audio) {
                        this.currentAudio = null;
                        this.currentResolve = null;
                    }
                    if (onPlayEnd) onPlayEnd();
                    resolve();
                };

                audio.onerror = (e) => {
                    this.isAudioPlaying = false;
                    this.detachAnalyser();
                    console.error("Audio Playback Error", e);
                    URL.revokeObjectURL(url);
                    if (this.currentAudio === audio) {
                        this.currentAudio = null;
                        this.currentResolve = null;
                    }
                    resolve();
                };

                audio.play().catch(e => {
                    this.isAudioPlaying = false;
                    this.detachAnalyser();
                    console.warn("Autoplay blocked or error", e);
                    resolve();
                });
            });

        } catch (e) {
            console.error("TTS Service Fatal Error", e);
            return Promise.resolve();
        }
    }

    public stop() {
        this.playbackId++;
        this.isAudioPlaying = false;
        this.detachAnalyser();

        if (this.currentAudio) {
            this.currentAudio.pause();
            this.currentAudio.currentTime = 0;
            this.currentAudio.removeAttribute('src');
            this.currentAudio = null;
        }

        if (this.currentResolve) {
            this.currentResolve();
            this.currentResolve = null;
        }
    }
}
