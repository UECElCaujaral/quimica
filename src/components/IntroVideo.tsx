import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { Play, Pause, SkipForward, Upload, Sparkles, Loader2 } from 'lucide-react';
import { PERIODIC_ELEMENTS } from '../data/periodicTable';
import { getApiUrl, getStaticAudioUrl, pickBestSpanishVoice } from '../utils/api';
import type { PrologueAct, PrologueChoreography } from '../types/chemistry';

interface IntroVideoProps {
  onComplete: () => void;
}

const FALLBACK_CHOREOGRAPHY: PrologueChoreography = {
  narrationScript:
    'Imagina que todo lo que existe, desde las estrellas más lejanas hasta el aire que respiras, está construido con apenas ciento dieciocho piezas fundamentales. Bienvenido a la tabla periódica: el mapa secreto del universo. Cada casilla ordena un átomo único según los protones de su núcleo y el baile de sus electrones. A la izquierda brillan los metales que ceden energía; a la derecha, los no metales y gases nobles que completan el equilibrio de la materia. Ahora entra al simulador tridimensional para verlo cobrar vida.',
  acts: [
    {
      id: 'act-1',
      tStart: 0,
      tEnd: 0.25,
      subjectType: 'fusion_star',
      skyTop: '#070C26',
      skyBottom: '#15245E',
      accentColor: '#FFB830',
      glowColor: '#FF4E6A',
      cameraPos: [0, 0.2, 10.6],
      highlightedCategory: 'all',
      ringCount: 3,
      cometCount: 4,
      spinSpeed: 0.9,
      particleCount: 34,
    },
    {
      id: 'act-2',
      tStart: 0.25,
      tEnd: 0.52,
      subjectType: 'bohr_atom',
      skyTop: '#06102B',
      skyBottom: '#102B5C',
      accentColor: '#00C8FF',
      glowColor: '#3EF0A8',
      cameraPos: [0.6, 0.4, 9.8],
      highlightedCategory: 'nonmetal',
      ringCount: 4,
      cometCount: 3,
      spinSpeed: 1.2,
      particleCount: 40,
    },
    {
      id: 'act-3',
      tStart: 0.52,
      tEnd: 0.78,
      subjectType: 'periodic_wall',
      skyTop: '#080D2B',
      skyBottom: '#1B1F5C',
      accentColor: '#B77CFF',
      glowColor: '#00C8FF',
      cameraPos: [0, 0.35, 11.8],
      highlightedCategory: 'transition-metal',
      ringCount: 3,
      cometCount: 5,
      spinSpeed: 0.85,
      particleCount: 42,
    },
    {
      id: 'act-4',
      tStart: 0.78,
      tEnd: 1.0,
      subjectType: 'planet_molecules',
      skyTop: '#061429',
      skyBottom: '#0E3156',
      accentColor: '#3EF0A8',
      glowColor: '#00C8FF',
      cameraPos: [-0.4, 0.25, 10.4],
      highlightedCategory: 'all',
      ringCount: 4,
      cometCount: 6,
      spinSpeed: 1.1,
      particleCount: 48,
    },
  ],
};

const KURZ_CATEGORY_HEX: Record<string, string> = {
  'alkali-metal': '#FF4E6A',
  'alkaline-earth': '#FFB830',
  'transition-metal': '#00C8FF',
  'post-transition': '#2CE6C5',
  metalloid: '#3EF0A8',
  nonmetal: '#38BDF8',
  halogen: '#7C8CFF',
  'noble-gas': '#B77CFF',
  lanthanide: '#FF8A4C',
  actinide: '#F472B6',
};

const _dummyPos = new THREE.Vector3();
const _dummyQuat = new THREE.Quaternion();
const _dummyEuler = new THREE.Euler();
const _dummyScale = new THREE.Vector3();
const _dummyMat = new THREE.Matrix4();
const _camTargetPos = new THREE.Vector3();
const _tmpColor = new THREE.Color();

function easeOutBack(x: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  const clamped = Math.max(0, Math.min(1, x));
  return 1 + c3 * Math.pow(clamped - 1, 3) + c1 * Math.pow(clamped - 1, 2);
}

function createToonGradientTexture(): THREE.DataTexture {
  const colors = new Uint8Array([
    95, 95, 95, 255,
    185, 185, 185, 255,
    255, 255, 255, 255,
  ]);
  const tex = new THREE.DataTexture(colors, 3, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

export const IntroVideo: React.FC<IntroVideoProps> = ({ onComplete }) => {
  const webglMountRef = useRef<HTMLDivElement | null>(null);
  const canvas2dRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);

  const [choreography, setChoreography] = useState<PrologueChoreography>(FALLBACK_CHOREOGRAPHY);
  const choreographyRef = useRef<PrologueChoreography>(FALLBACK_CHOREOGRAPHY);

  const [status, setStatus] = useState<'preparing' | 'ready-to-play' | 'playing' | 'paused'>('preparing');
  const [customVideoUrl, setCustomVideoUrl] = useState<string | null>(null);
  const [fadeOut, setFadeOut] = useState(false);

  // Strict audio-locked playback state
  const isAudioActuallyPlayingRef = useRef(false);
  const usingSpeechFallbackRef = useRef(false);
  const speechElapsedMsRef = useRef(0);
  const speechEstDurationMsRef = useRef(26000);
  const visualTimeSecRef = useRef(0);
  const timelineNormRef = useRef(0);
  const completedRef = useRef(false);

  useEffect(() => {
    choreographyRef.current = choreography;
  }, [choreography]);

  const stopAudio = useCallback(() => {
    isAudioActuallyPlayingRef.current = false;
    if (audioRef.current) {
      audioRef.current.onplay = null;
      audioRef.current.onpause = null;
      audioRef.current.onended = null;
      audioRef.current.onerror = null;
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current = null;
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    usingSpeechFallbackRef.current = false;
    speechElapsedMsRef.current = 0;
    timelineNormRef.current = 0;
  }, []);

  const triggerComplete = useCallback(() => {
    if (completedRef.current) return;
    completedRef.current = true;
    stopAudio();
    setFadeOut(true);
    window.setTimeout(() => {
      onComplete();
    }, 300);
  }, [onComplete, stopAudio]);

  const loadAiPrologueAndAudio = useCallback(async (autoAttemptPlay: boolean) => {
    stopAudio();
    setStatus('preparing');

    // 1. Ask AI to create the Kurzgesagt 2D+3D animation choreography + Spanish narration
    let nextChoreography = FALLBACK_CHOREOGRAPHY;
    let usedFallbackChoreography = true;
    try {
      const choreoRes = await fetch(getApiUrl('/api/prologue-animation'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      if (choreoRes.ok && (choreoRes.headers.get('content-type') || '').includes('application/json')) {
        const payload = (await choreoRes.json()) as { choreography?: PrologueChoreography };
        if (payload.choreography && Array.isArray(payload.choreography.acts) && payload.choreography.acts.length > 0) {
          nextChoreography = payload.choreography;
          usedFallbackChoreography = false;
        }
      }
    } catch {
      nextChoreography = FALLBACK_CHOREOGRAPHY;
      usedFallbackChoreography = true;
    }

    if (completedRef.current) return;
    setChoreography(nextChoreography);
    choreographyRef.current = nextChoreography;

    const attachAudioUrlAndPlay = async (url: string, revokeOnCleanup: boolean): Promise<boolean> => {
      if (completedRef.current) return false;
      audioUrlRef.current = revokeOnCleanup ? url : null;
      const audio = new Audio(url);
      audio.preload = 'auto';
      audioRef.current = audio;

      audio.onplay = () => {
        isAudioActuallyPlayingRef.current = true;
        setStatus('playing');
      };
      audio.onpause = () => {
        isAudioActuallyPlayingRef.current = false;
        if (!completedRef.current && !audio.ended) {
          setStatus('paused');
        }
      };
      audio.onended = () => {
        isAudioActuallyPlayingRef.current = false;
        timelineNormRef.current = 1;
        triggerComplete();
      };
      audio.onerror = () => {
        isAudioActuallyPlayingRef.current = false;
        setStatus('ready-to-play');
      };

      if (autoAttemptPlay) {
        try {
          await audio.play();
          return true;
        } catch {
          isAudioActuallyPlayingRef.current = false;
          setStatus('ready-to-play');
          return true;
        }
      }
      setStatus('ready-to-play');
      return true;
    };

    // 2. Fetch live ElevenLabs Kurzgesagt-style Spanish voice audio matching the AI script
    try {
      const ttsRes = await fetch(getApiUrl('/api/tts'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: nextChoreography.narrationScript }),
      });

      if (ttsRes.ok && (ttsRes.headers.get('content-type') || '').includes('audio')) {
        const blob = await ttsRes.blob();
        if (completedRef.current) return;
        const url = URL.createObjectURL(blob);
        await attachAudioUrlAndPlay(url, true);
        return;
      }
    } catch {
      // Fall through to pre-rendered ElevenLabs MP3 or speech fallback
    }

    // 3. Static GitHub Pages fallback: play pre-rendered ElevenLabs Kurzgesagt-style MP3
    if (usedFallbackChoreography) {
      try {
        const staticAudioUrl = getStaticAudioUrl('prologue.mp3');
        const staticRes = await fetch(staticAudioUrl, { method: 'HEAD' });
        if (staticRes.ok) {
          await attachAudioUrlAndPlay(staticAudioUrl, false);
          return;
        }
      } catch {
        // Fall through to browser speech synthesis if static asset unavailable
      }
    }

    // 4. Last-resort browser SpeechSynthesis fallback
    usingSpeechFallbackRef.current = true;
    const words = nextChoreography.narrationScript.trim().split(/\s+/).length;
    speechEstDurationMsRef.current = Math.max(14000, (words / 2.3) * 1000);
    setStatus('ready-to-play');
  }, [stopAudio, triggerComplete]);

  useEffect(() => {
    void loadAiPrologueAndAudio(true);
    return () => {
      stopAudio();
      if (customVideoUrl) {
        URL.revokeObjectURL(customVideoUrl);
      }
    };
  }, []);

  const handlePlayOrPause = async () => {
    if (customVideoUrl && videoRef.current) {
      if (videoRef.current.paused) {
        try {
          await videoRef.current.play();
          isAudioActuallyPlayingRef.current = true;
          setStatus('playing');
        } catch {
          setStatus('ready-to-play');
        }
      } else {
        videoRef.current.pause();
        isAudioActuallyPlayingRef.current = false;
        setStatus('paused');
      }
      return;
    }

    // ElevenLabs AudioElement path
    if (audioRef.current) {
      if (audioRef.current.paused) {
        try {
          await audioRef.current.play();
        } catch {
          setStatus('ready-to-play');
        }
      } else {
        audioRef.current.pause();
      }
      return;
    }

    // Browser speechSynthesis fallback path (only when ElevenLabs isn't available)
    if (usingSpeechFallbackRef.current && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      if (window.speechSynthesis.speaking && !window.speechSynthesis.paused) {
        window.speechSynthesis.pause();
        isAudioActuallyPlayingRef.current = false;
        setStatus('paused');
      } else if (window.speechSynthesis.paused) {
        window.speechSynthesis.resume();
        isAudioActuallyPlayingRef.current = true;
        setStatus('playing');
      } else {
        window.speechSynthesis.cancel();
        speechElapsedMsRef.current = 0;
        const utter = new SpeechSynthesisUtterance(choreographyRef.current.narrationScript);
        utter.lang = 'es-ES';
        utter.rate = 0.92;
        utter.pitch = 0.88;
        const esVoice = pickBestSpanishVoice(window.speechSynthesis.getVoices());
        if (esVoice) utter.voice = esVoice;

        utter.onstart = () => {
          isAudioActuallyPlayingRef.current = true;
          setStatus('playing');
        };
        utter.onend = () => {
          isAudioActuallyPlayingRef.current = false;
          timelineNormRef.current = 1;
          triggerComplete();
        };
        utter.onerror = () => {
          isAudioActuallyPlayingRef.current = false;
          setStatus('ready-to-play');
        };
        window.speechSynthesis.speak(utter);
      }
    }
  };

  // Hybrid 2D Vector + 3D Cel-Shaded Kurzgesagt Animation Engine
  useEffect(() => {
    if (customVideoUrl) return;
    const mount = webglMountRef.current;
    const canvas2d = canvas2dRef.current;
    if (!mount || !canvas2d) return;
    const ctx2d = canvas2d.getContext('2d');
    if (!ctx2d) return;

    // Legacy GPUs can lack WebGL2 entirely. Keep the cinematic prologue alive
    // with its native Canvas2D layer instead of letting Three.js crash the app.
    const capabilityCanvas = document.createElement('canvas');
    const capabilityContext = capabilityCanvas.getContext('webgl2');
    const hasWebGL2 = Boolean(capabilityContext);
    capabilityContext?.getExtension('WEBGL_lose_context')?.loseContext();
    if (!hasWebGL2) {
      const resizeFallback = () => {
        const dpr = Math.min(window.devicePixelRatio || 1, 1.25);
        canvas2d.width = Math.floor(window.innerWidth * dpr);
        canvas2d.height = Math.floor(window.innerHeight * dpr);
        ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
      };
      resizeFallback();
      window.addEventListener('resize', resizeFallback);
      let fallbackFrame = 0;
      let fallbackDisposed = false;
      const fallbackTick = (now: number) => {
        if (fallbackDisposed) return;
        const w = window.innerWidth;
        const h = window.innerHeight;
        const t = now / 1000;
        const acts = choreographyRef.current.acts;
        const progress = timelineNormRef.current;
        const act = acts.find((item) => progress >= item.tStart && progress <= item.tEnd) ?? acts[acts.length - 1];
        const span = Math.max(0.01, act.tEnd - act.tStart);
        const local = Math.max(0, Math.min(1, (progress - act.tStart) / span));
        const cx = w / 2;
        const cy = h * 0.48;
        ctx2d.clearRect(0, 0, w, h);
        const sky = ctx2d.createLinearGradient(0, 0, 0, h);
        sky.addColorStop(0, act.skyTop);
        sky.addColorStop(1, act.skyBottom);
        ctx2d.fillStyle = sky;
        ctx2d.fillRect(0, 0, w, h);
        for (let i = 0; i < 38; i++) {
          const x = (i * 173 + 29) % Math.max(1, w);
          const y = (i * 97 + 41) % Math.max(1, h);
          ctx2d.globalAlpha = 0.35 + 0.35 * Math.sin(t * 1.7 + i);
          ctx2d.fillStyle = i % 2 ? act.accentColor : '#ffffff';
          ctx2d.beginPath();
          ctx2d.arc(x, y, 1 + (i % 3), 0, Math.PI * 2);
          ctx2d.fill();
        }
        ctx2d.globalAlpha = 1;
        // Nebula clouds, moving comets and layered orbital infographic rings.
        const radius = Math.min(w, h) * (0.13 + local * 0.025);
        ctx2d.save();
        const nebula = ctx2d.createRadialGradient(w * 0.78, h * 0.22, 2, w * 0.78, h * 0.22, Math.max(w, h) * 0.42);
        nebula.addColorStop(0, act.glowColor + '55');
        nebula.addColorStop(1, 'rgba(0,0,0,0)');
        ctx2d.fillStyle = nebula; ctx2d.fillRect(0, 0, w, h);
        for (let i = 0; i < Math.max(2, act.cometCount); i++) {
          const travel = (t * (0.12 + i * 0.025) + i * 0.21) % 1;
          const sx = w * (0.92 + i * 0.08) - travel * w * 1.35;
          const sy = h * (0.08 + i * 0.13) + travel * h * 0.62;
          const tail = ctx2d.createLinearGradient(sx, sy, sx + 90, sy - 38);
          tail.addColorStop(0, act.accentColor); tail.addColorStop(1, 'rgba(0,0,0,0)');
          ctx2d.strokeStyle = tail; ctx2d.lineWidth = 3 + (i % 3); ctx2d.lineCap = 'round';
          ctx2d.beginPath(); ctx2d.moveTo(sx, sy); ctx2d.lineTo(sx + 90, sy - 38); ctx2d.stroke();
        }
        ctx2d.translate(cx, cy);
        ctx2d.rotate(t * 0.12);
        for (let ring = 0; ring < Math.max(3, act.ringCount); ring++) {
          const pulse = 1 + Math.sin(t * 1.5 + ring) * 0.025;
          ctx2d.beginPath();
          ctx2d.ellipse(0, 0, radius * (1 + ring * 0.29) * pulse, radius * (0.42 + ring * 0.11), ring * 0.48, 0, Math.PI * 2);
          ctx2d.strokeStyle = ring % 2 ? act.glowColor : act.accentColor;
          ctx2d.globalAlpha = 0.52 - ring * 0.055; ctx2d.lineWidth = ring === 0 ? 2.5 : 1.4;
          ctx2d.setLineDash(ring % 2 ? [5, 11] : []);
          ctx2d.stroke();
        }
        ctx2d.setLineDash([]); ctx2d.globalAlpha = 1;

        const subject = act.subjectType;
        if (subject === 'bohr_atom') {
          // Visible proton/neutron nucleus beneath the electron-shell choreography.
          const nucleusR = Math.max(13, radius * .22);
          for (let n=0;n<13;n++){const a=n*2.399,rr=nucleusR*Math.sqrt(n/13);ctx2d.fillStyle=n%2?'#fb7185':'#e2e8f0';ctx2d.shadowColor=ctx2d.fillStyle;ctx2d.shadowBlur=10;ctx2d.beginPath();ctx2d.arc(Math.cos(a)*rr,Math.sin(a)*rr,nucleusR*.24,0,Math.PI*2);ctx2d.fill();}
          ctx2d.shadowBlur=0;
          for (let shell = 0; shell < 4; shell++) {
            ctx2d.save(); ctx2d.rotate(shell * 0.58 + t * (shell % 2 ? -0.16 : 0.12));
            ctx2d.beginPath(); ctx2d.ellipse(0, 0, radius * (0.7 + shell * 0.32), radius * (0.42 + shell * 0.2), 0, 0, Math.PI * 2);
            ctx2d.strokeStyle = shell % 2 ? act.glowColor : act.accentColor; ctx2d.lineWidth = 2; ctx2d.globalAlpha = 0.75; ctx2d.stroke();
            const electrons = shell + 2;
            for (let e = 0; e < electrons; e++) {
              const a = t * (1.1 + shell * 0.18) + e * Math.PI * 2 / electrons;
              const ex = Math.cos(a) * radius * (0.7 + shell * 0.32);
              const ey = Math.sin(a) * radius * (0.42 + shell * 0.2);
              ctx2d.fillStyle = '#dffaff'; ctx2d.shadowColor = act.accentColor; ctx2d.shadowBlur = 12;
              ctx2d.beginPath(); ctx2d.arc(ex, ey, 5, 0, Math.PI * 2); ctx2d.fill();
            }
            ctx2d.restore();
          }
        } else if (subject === 'periodic_wall') {
          const tile = Math.min(34, w / 24); const startX = -9.5 * tile; const startY = -3.5 * tile;
          PERIODIC_ELEMENTS.forEach((el) => {
            const x = startX + (el.gridCol - 1) * tile; const y = startY + (el.gridRow - 1) * tile;
            const highlight = act.highlightedCategory === 'all' || el.category === act.highlightedCategory;
            ctx2d.globalAlpha = highlight ? 0.95 : 0.2;
            ctx2d.fillStyle = highlight ? act.accentColor + '33' : '#64748b22';
            ctx2d.strokeStyle = highlight ? act.accentColor : '#94a3b8';
            ctx2d.lineWidth = highlight ? 1.4 : 0.6;
            ctx2d.fillRect(x, y, tile - 3, tile - 3); ctx2d.strokeRect(x, y, tile - 3, tile - 3);
            if (tile > 20) { ctx2d.fillStyle = '#fff'; ctx2d.font = `bold ${Math.max(7, tile * 0.31)}px sans-serif`; ctx2d.textAlign = 'center'; ctx2d.fillText(el.symbol, x + tile / 2 - 1, y + tile * 0.64); }
          });
          ctx2d.globalAlpha = 1;
        } else if (subject === 'planet_molecules') {
          const planet = ctx2d.createRadialGradient(-radius * 0.25, -radius * 0.3, 2, 0, 0, radius * 0.82);
          planet.addColorStop(0, '#d9f99d'); planet.addColorStop(0.42, act.accentColor); planet.addColorStop(1, '#142c62');
          ctx2d.fillStyle = planet; ctx2d.shadowColor = act.glowColor; ctx2d.shadowBlur = 36;
          ctx2d.beginPath(); ctx2d.arc(0, 0, radius * 0.72, 0, Math.PI * 2); ctx2d.fill(); ctx2d.shadowBlur = 0;
          ctx2d.strokeStyle = act.glowColor; ctx2d.globalAlpha = 0.8; ctx2d.lineWidth = 5;
          ctx2d.beginPath(); ctx2d.ellipse(0, 0, radius * 1.3, radius * 0.38, -0.28, 0, Math.PI * 2); ctx2d.stroke();
          for (let m = 0; m < 5; m++) {
            const a = t * 0.5 + m * Math.PI * 2 / 5;
            const mx = Math.cos(a) * radius * 1.55; const my = Math.sin(a) * radius * 0.72;
            ctx2d.fillStyle = m % 2 ? act.accentColor : '#f8fafc';
            ctx2d.beginPath(); ctx2d.arc(mx, my, 7 + (m % 2) * 3, 0, Math.PI * 2); ctx2d.fill();
            ctx2d.strokeStyle = '#dbeafe'; ctx2d.lineWidth = 2; ctx2d.beginPath(); ctx2d.moveTo(mx, my); ctx2d.lineTo(mx + 18, my - 12); ctx2d.stroke();
          }
        } else if (subject === 'reaction_burst') {
          for (let p = 0; p < Math.min(70, act.particleCount); p++) {
            const a = p * 2.399 + t * 0.35; const travel = ((t * (0.18 + (p % 7) * 0.018) + p / 70) % 1);
            const r = radius * (0.18 + travel * 1.75);
            ctx2d.fillStyle = p % 2 ? act.accentColor : act.glowColor; ctx2d.globalAlpha = 1 - travel;
            ctx2d.beginPath(); ctx2d.arc(Math.cos(a) * r, Math.sin(a) * r, 2 + (p % 4), 0, Math.PI * 2); ctx2d.fill();
          }
          ctx2d.globalAlpha = 1;
        } else {
          // Detailed fusion-star corona and magnetic plasma arcs.
          for(let ray=0;ray<42;ray++){const a=ray*Math.PI*2/42+t*.08,inner=radius*(.72+.05*Math.sin(t*2+ray)),outer=radius*(1.08+.16*Math.sin(t*1.7+ray*1.9));ctx2d.strokeStyle=ray%3?act.accentColor:act.glowColor;ctx2d.globalAlpha=.2+.22*(ray%4)/4;ctx2d.lineWidth=ray%5===0?4:1.5;ctx2d.beginPath();ctx2d.moveTo(Math.cos(a)*inner,Math.sin(a)*inner);ctx2d.quadraticCurveTo(Math.cos(a+.12)*outer*1.1,Math.sin(a+.12)*outer*1.1,Math.cos(a)*outer,Math.sin(a)*outer);ctx2d.stroke();}
          ctx2d.globalAlpha=1;
          for(let loop=0;loop<4;loop++){ctx2d.strokeStyle=loop%2?act.glowColor:act.accentColor;ctx2d.globalAlpha=.45;ctx2d.lineWidth=2;ctx2d.beginPath();ctx2d.ellipse(0,0,radius*(1.05+loop*.12),radius*(.3+loop*.04),loop*.55+t*.08,Math.PI,Math.PI*2);ctx2d.stroke();}
          ctx2d.globalAlpha=1;
          const core = ctx2d.createRadialGradient(-radius * 0.2, -radius * 0.25, 4, 0, 0, radius * 0.78);
          core.addColorStop(0, '#ffffff'); core.addColorStop(0.3, act.accentColor); core.addColorStop(1, act.glowColor);
          ctx2d.fillStyle = core; ctx2d.shadowColor = act.glowColor; ctx2d.shadowBlur = 38;
          ctx2d.beginPath(); ctx2d.arc(0, 0, radius * 0.58, 0, Math.PI * 2); ctx2d.fill(); ctx2d.shadowBlur = 0;
          for (let ray = 0; ray < 12; ray++) {
            const a = ray * Math.PI / 6 + t * 0.25;
            ctx2d.strokeStyle = act.accentColor; ctx2d.globalAlpha = 0.65;
            ctx2d.lineWidth = ray % 3 === 0 ? 3 : 1.4;
            ctx2d.beginPath(); ctx2d.moveTo(Math.cos(a) * radius * 0.68, Math.sin(a) * radius * 0.68);
            ctx2d.lineTo(Math.cos(a) * radius * (1.1 + (ray % 3) * 0.12), Math.sin(a) * radius * (1.1 + (ray % 3) * 0.12)); ctx2d.stroke();
          }
        }
        ctx2d.globalAlpha = 1;
        ctx2d.restore();
        fallbackFrame = window.requestAnimationFrame(fallbackTick);
      };
      fallbackFrame = window.requestAnimationFrame(fallbackTick);
      return () => {
        fallbackDisposed = true;
        cancelAnimationFrame(fallbackFrame);
        window.removeEventListener('resize', resizeFallback);
      };
    }

    const isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas');
        const gl = probe.getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return false;
      }
    })();

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      alpha: true,
      powerPreference: isSoftwareGl ? 'low-power' : 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(window.innerWidth, window.innerHeight);

    mount.innerHTML = '';
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(44, window.innerWidth / window.innerHeight, 0.1, 80);
    camera.position.set(0, 0.2, 10.6);

    const toonGradient = createToonGradientTexture();

    const hemi = new THREE.HemisphereLight(0xdbeafe, 0x1e1b4b, 0.95);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.5);
    keyLight.position.set(6, 8, 9);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x00d2ff, 0.85);
    rimLight.position.set(-7, -3, 5);
    scene.add(rimLight);

    const seg = isSoftwareGl ? 16 : 24;

    // 1. Subject: Fusion Star Core (Kurzgesagt blazing cel-shaded star)
    const starGroup = new THREE.Group();
    scene.add(starGroup);

    const starSphere = new THREE.Mesh(
      new THREE.SphereGeometry(1.35, seg, seg),
      new THREE.MeshToonMaterial({ color: 0xffb830, gradientMap: toonGradient }),
    );
    starGroup.add(starSphere);

    const starCorona = new THREE.Mesh(
      new THREE.SphereGeometry(1.62, seg, seg),
      new THREE.MeshBasicMaterial({
        color: 0xff4e6a,
        transparent: true,
        opacity: 0.25,
        side: THREE.BackSide,
      }),
    );
    starGroup.add(starCorona);

    const starFlareGroup = new THREE.Group();
    const flareMat = new THREE.MeshToonMaterial({ color: 0xff6b4a, gradientMap: toonGradient });
    const flareGeo = new THREE.SphereGeometry(0.26, 12, 12);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const orb = new THREE.Mesh(flareGeo, flareMat);
      orb.position.set(Math.cos(a) * 2.15, Math.sin(a * 2) * 0.45, Math.sin(a) * 2.15);
      starFlareGroup.add(orb);
    }
    starGroup.add(starFlareGroup);

    // 2. Subject: Bohr Atom (Cel-shaded Nucleus + Multi-Orbit Electron Rings)
    const atomGroup = new THREE.Group();
    scene.add(atomGroup);

    const nucGeo = new THREE.SphereGeometry(0.32, seg, seg);
    const coralToon = new THREE.MeshToonMaterial({ color: 0xff4e6a, gradientMap: toonGradient });
    const amberToon = new THREE.MeshToonMaterial({ color: 0xffb830, gradientMap: toonGradient });
    const nucOffsets: Array<[number, number, number]> = [
      [0, 0, 0],
      [0.36, 0.22, 0.16],
      [-0.36, -0.2, 0.2],
      [0.2, -0.34, -0.22],
      [-0.24, 0.34, -0.18],
      [0.05, 0.1, 0.38],
    ];
    nucOffsets.forEach((off, idx) => {
      const m = new THREE.Mesh(nucGeo, idx % 2 === 0 ? coralToon : amberToon);
      m.position.set(off[0], off[1], off[2]);
      atomGroup.add(m);
    });

    const orbitRingMatA = new THREE.MeshBasicMaterial({ color: 0x00d2ff, transparent: true, opacity: 0.85 });
    const orbitRingMatB = new THREE.MeshBasicMaterial({ color: 0x3ef0a8, transparent: true, opacity: 0.85 });
    const elecGeo = new THREE.SphereGeometry(0.18, 12, 12);
    const elecMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

    const orbitGroups: THREE.Group[] = [];
    [1.75, 2.5, 3.25].forEach((r, idx) => {
      const og = new THREE.Group();
      og.rotation.x = 0.52 + idx * 0.48;
      og.rotation.y = idx * 0.82;
      const torus = new THREE.Mesh(
        new THREE.TorusGeometry(r, 0.036, 8, isSoftwareGl ? 32 : 56),
        idx % 2 === 0 ? orbitRingMatA : orbitRingMatB,
      );
      og.add(torus);
      const count = idx + 2;
      for (let e = 0; e < count; e++) {
        const ang = (e / count) * Math.PI * 2;
        const em = new THREE.Mesh(elecGeo, elecMat);
        em.position.set(Math.cos(ang) * r, Math.sin(ang) * r, 0);
        og.add(em);
      }
      atomGroup.add(og);
      orbitGroups.push(og);
    });

    // 3. Subject: 3D Cosmic Periodic Table Wall (118 Cel-Shaded Blocks)
    const tileGeo = new THREE.BoxGeometry(0.42, 0.42, 0.18);
    const tileMat = new THREE.MeshToonMaterial({ gradientMap: toonGradient });
    const tableInstanced = new THREE.InstancedMesh(tileGeo, tileMat, PERIODIC_ELEMENTS.length);
    tableInstanced.frustumCulled = false;
    PERIODIC_ELEMENTS.forEach((el, idx) => {
      _tmpColor.set(KURZ_CATEGORY_HEX[el.category] ?? '#00C8FF');
      tableInstanced.setColorAt(idx, _tmpColor);
    });
    if (tableInstanced.instanceColor) tableInstanced.instanceColor.needsUpdate = true;
    scene.add(tableInstanced);

    // 4. Subject: Kurzgesagt Planetoid + Cloud Ring + Orbiting 3D Molecules
    const worldGroup = new THREE.Group();
    scene.add(worldGroup);

    const planetSphere = new THREE.Mesh(
      new THREE.SphereGeometry(1.45, seg, seg),
      new THREE.MeshToonMaterial({ color: 0x0ea5e9, gradientMap: toonGradient }),
    );
    worldGroup.add(planetSphere);

    const planetAtmo = new THREE.Mesh(
      new THREE.SphereGeometry(1.66, seg, seg),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.22,
        side: THREE.BackSide,
      }),
    );
    worldGroup.add(planetAtmo);

    const continentMat = new THREE.MeshToonMaterial({ color: 0x3ef0a8, gradientMap: toonGradient });
    const cloudMat = new THREE.MeshToonMaterial({ color: 0xf8fafc, gradientMap: toonGradient });

    [
      { pos: [0.9, 0.45, 0.85], scale: [0.55, 0.4, 0.35] },
      { pos: [-0.85, -0.35, 0.9], scale: [0.65, 0.38, 0.32] },
      { pos: [0.15, 1.05, 0.72], scale: [0.5, 0.32, 0.35] },
      { pos: [-0.2, -0.95, -0.82], scale: [0.6, 0.35, 0.35] },
    ].forEach((c) => {
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.8, 12, 12), continentMat);
      cap.position.set(c.pos[0], c.pos[1], c.pos[2]);
      cap.scale.set(c.scale[0], c.scale[1], c.scale[2]);
      planetSphere.add(cap);
    });

    // Stylized floating flat-vector cloud capsules
    const cloudRing = new THREE.Group();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const cl = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 10), cloudMat);
      cl.scale.set(1.8, 0.65, 0.7);
      cl.position.set(Math.cos(a) * 1.75, Math.sin(a * 2) * 0.55, Math.sin(a) * 1.75);
      cloudRing.add(cl);
    }
    worldGroup.add(cloudRing);

    const molAtomGeo = new THREE.SphereGeometry(1, seg, seg);
    const bondGeo = new THREE.CylinderGeometry(0.085, 0.085, 1, 10);
    const bondMat = new THREE.MeshToonMaterial({ color: 0xf8fafc, gradientMap: toonGradient });

    const createToonMolecule = (
      atoms: Array<{ pos: [number, number, number]; r: number; col: number }>,
      bonds: Array<[number, number]>,
    ) => {
      const g = new THREE.Group();
      atoms.forEach((a) => {
        const m = new THREE.Mesh(
          molAtomGeo,
          new THREE.MeshToonMaterial({ color: a.col, gradientMap: toonGradient }),
        );
        m.scale.setScalar(a.r);
        m.position.set(a.pos[0], a.pos[1], a.pos[2]);
        g.add(m);
      });
      bonds.forEach(([i, j]) => {
        const p1 = new THREE.Vector3(...atoms[i].pos);
        const p2 = new THREE.Vector3(...atoms[j].pos);
        const dir = p2.clone().sub(p1);
        const len = dir.length();
        const mid = p1.clone().add(p2).multiplyScalar(0.5);
        const cyl = new THREE.Mesh(bondGeo, bondMat);
        cyl.position.copy(mid);
        cyl.scale.set(1, len, 1);
        cyl.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
        g.add(cyl);
      });
      return g;
    };

    const waterMol = createToonMolecule(
      [
        { pos: [0, 0.14, 0], r: 0.42, col: 0xff4e6a },
        { pos: [-0.65, -0.34, 0], r: 0.25, col: 0xf8fafc },
        { pos: [0.65, -0.34, 0], r: 0.25, col: 0xf8fafc },
      ],
      [
        [0, 1],
        [0, 2],
      ],
    );
    waterMol.position.set(-2.95, 0.75, 0.65);
    worldGroup.add(waterMol);

    const methaneMol = createToonMolecule(
      [
        { pos: [0, 0, 0], r: 0.44, col: 0xffb830 },
        { pos: [0.58, 0.58, 0.58], r: 0.24, col: 0xf8fafc },
        { pos: [-0.58, -0.58, 0.58], r: 0.24, col: 0xf8fafc },
        { pos: [-0.58, 0.58, -0.58], r: 0.24, col: 0xf8fafc },
        { pos: [0.58, -0.58, -0.58], r: 0.24, col: 0xf8fafc },
      ],
      [
        [0, 1],
        [0, 2],
        [0, 3],
        [0, 4],
      ],
    );
    methaneMol.position.set(2.95, -0.35, 0.55);
    worldGroup.add(methaneMol);

    // 5. Reaction Burst Particle Cloud (InstancedMesh)
    const burstCount = 55;
    const burstMesh = new THREE.InstancedMesh(
      new THREE.DodecahedronGeometry(0.16, 0),
      new THREE.MeshToonMaterial({ gradientMap: toonGradient }),
      burstCount,
    );
    burstMesh.frustumCulled = false;
    const burstPalette = [0xff4e6a, 0xffb830, 0x00c8ff, 0x3ef0a8, 0xb77cff];
    for (let i = 0; i < burstCount; i++) {
      _tmpColor.setHex(burstPalette[i % burstPalette.length]);
      burstMesh.setColorAt(i, _tmpColor);
    }
    if (burstMesh.instanceColor) burstMesh.instanceColor.needsUpdate = true;
    const burstSeeds = Array.from({ length: burstCount }, (_, i) => {
      const phi = Math.acos(1 - (2 * (i + 0.5)) / burstCount);
      const theta = Math.PI * (1 + Math.sqrt(5)) * i;
      return {
        dx: Math.sin(phi) * Math.cos(theta),
        dy: Math.sin(phi) * Math.sin(theta),
        dz: Math.cos(phi),
        radius: 2.2 + (i % 5) * 0.9,
        speed: 0.4 + (i % 4) * 0.2,
      };
    });
    scene.add(burstMesh);

    const resize = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      const dpr = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.5);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      canvas2d.width = Math.floor(w * dpr);
      canvas2d.height = Math.floor(h * dpr);
      ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    let frameId = 0;
    let disposed = false;
    let lastTime = performance.now();

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    const drawDiamondStar = (x: number, y: number, r: number, color: string, alpha: number) => {
      ctx2d.save();
      ctx2d.translate(x, y);
      ctx2d.fillStyle = color;
      ctx2d.globalAlpha = alpha;
      ctx2d.beginPath();
      ctx2d.moveTo(0, -r);
      ctx2d.quadraticCurveTo(0, 0, r, 0);
      ctx2d.quadraticCurveTo(0, 0, 0, r);
      ctx2d.quadraticCurveTo(0, 0, -r, 0);
      ctx2d.quadraticCurveTo(0, 0, 0, -r);
      ctx2d.fill();
      ctx2d.restore();
    };

    const draw2DKurzgesagtLayer = (sec: number, act: PrologueAct) => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      const cx = w / 2;
      const cy = h * 0.48;

      ctx2d.clearRect(0, 0, w, h);

      // Background cosmic sky gradient controlled by the AI act palette
      const skyGrad = ctx2d.createLinearGradient(0, 0, 0, h);
      skyGrad.addColorStop(0, act.skyTop);
      skyGrad.addColorStop(1, act.skyBottom);
      ctx2d.fillStyle = skyGrad;
      ctx2d.fillRect(0, 0, w, h);

      // Layered flat-vector Kurzgesagt planetary nebula clouds
      ctx2d.save();
      ctx2d.globalAlpha = 0.36;
      ctx2d.fillStyle = act.skyBottom;
      ctx2d.beginPath();
      ctx2d.arc(w * 0.14, h * 0.86, Math.max(w, h) * 0.27, 0, Math.PI * 2);
      ctx2d.arc(w * 0.34, h * 0.94, Math.max(w, h) * 0.2, 0, Math.PI * 2);
      ctx2d.fill();

      ctx2d.globalAlpha = 0.24;
      ctx2d.fillStyle = act.glowColor;
      ctx2d.beginPath();
      ctx2d.arc(w * 0.86, h * 0.15, Math.max(w, h) * 0.22, 0, Math.PI * 2);
      ctx2d.arc(w * 0.7, h * 0.08, Math.max(w, h) * 0.14, 0, Math.PI * 2);
      ctx2d.fill();
      ctx2d.restore();

      // Signature Kurzgesagt concentric flat glowing halo rings
      const baseR = Math.min(w, h) * 0.23;
      const rings = Math.max(2, act.ringCount);
      for (let i = 0; i < rings; i++) {
        const pulse = 1 + Math.sin(sec * 1.6 + i * 0.9) * 0.035;
        const radius = baseR * (1 + i * 0.24) * pulse;
        ctx2d.beginPath();
        ctx2d.arc(cx, cy, radius, 0, Math.PI * 2);
        ctx2d.fillStyle = i % 2 === 0 ? act.accentColor : act.glowColor;
        ctx2d.globalAlpha = Math.max(0.03, 0.11 - i * 0.02);
        ctx2d.fill();
      }
      ctx2d.globalAlpha = 1;

      // Rotating dashed infographic orbital rings
      ctx2d.save();
      ctx2d.translate(cx, cy);
      ctx2d.rotate(sec * 0.14 * act.spinSpeed);
      ctx2d.setLineDash([14, 18]);
      ctx2d.strokeStyle = act.accentColor;
      ctx2d.globalAlpha = 0.34;
      ctx2d.lineWidth = 2.2;
      ctx2d.beginPath();
      ctx2d.arc(0, 0, baseR * 1.42, 0, Math.PI * 2);
      ctx2d.stroke();

      ctx2d.rotate(-sec * 0.28 * act.spinSpeed);
      ctx2d.setLineDash([5, 16]);
      ctx2d.strokeStyle = act.glowColor;
      ctx2d.globalAlpha = 0.36;
      ctx2d.beginPath();
      ctx2d.arc(0, 0, baseR * 1.62, 0, Math.PI * 2);
      ctx2d.stroke();
      ctx2d.restore();

      // Diagonal tapered Kurzgesagt comet / energy streaks
      ctx2d.save();
      const comets = Math.max(2, act.cometCount);
      for (let c = 0; c < comets; c++) {
        const loop = (sec * (0.17 + c * 0.035) + c * 0.23) % 1;
        const startX = w * (0.88 + c * 0.09) - loop * (w * 1.32);
        const startY = h * (0.1 + c * 0.16) + loop * (h * 0.56);
        const len = 72 + c * 18;

        const grad = ctx2d.createLinearGradient(startX, startY, startX + len, startY - len * 0.42);
        grad.addColorStop(0, c % 2 === 0 ? act.accentColor : act.glowColor);
        grad.addColorStop(1, 'rgba(0, 0, 0, 0)');

        ctx2d.strokeStyle = grad;
        ctx2d.lineCap = 'round';
        ctx2d.lineWidth = 4.5;
        ctx2d.beginPath();
        ctx2d.moveTo(startX, startY);
        ctx2d.lineTo(startX + len, startY - len * 0.42);
        ctx2d.stroke();

        ctx2d.fillStyle = '#FFFFFF';
        ctx2d.beginPath();
        ctx2d.arc(startX, startY, 3.2, 0, Math.PI * 2);
        ctx2d.fill();
      }
      ctx2d.restore();

      // Twinkling 4-point diamond stars
      for (let s = 0; s < 16; s++) {
        const sx = (s * 211 + 64) % w;
        const sy = (s * 149 + 52) % h;
        const twinkle = 0.45 + 0.55 * Math.sin(sec * 2.4 + s * 1.7);
        const starR = 4.5 + (s % 4) * 2.4;
        const col = s % 3 === 0 ? act.accentColor : s % 3 === 1 ? act.glowColor : '#FFFFFF';
        drawDiamondStar(sx, sy, starR, col, twinkle * 0.78);
      }
    };

    const tick = (now: number) => {
      if (disposed) return;
      const dt = Math.min(now - lastTime, 64);
      lastTime = now;

      // STRICT AUDIO LOCK: only advance timeline & animation when audio is genuinely playing!
      const audio = audioRef.current;
      let tNorm = timelineNormRef.current;

      if (audio && !audio.paused && !audio.ended && audio.duration > 0 && Number.isFinite(audio.duration)) {
        tNorm = Math.min(1, audio.currentTime / audio.duration);
        timelineNormRef.current = tNorm;
        visualTimeSecRef.current += dt / 1000;
      } else if (usingSpeechFallbackRef.current && isAudioActuallyPlayingRef.current) {
        speechElapsedMsRef.current += dt;
        tNorm = Math.min(1, speechElapsedMsRef.current / speechEstDurationMsRef.current);
        timelineNormRef.current = tNorm;
        visualTimeSecRef.current += dt / 1000;
      }

      const sec = visualTimeSecRef.current;
      const acts = choreographyRef.current.acts;
      const activeAct =
        acts.find((a) => tNorm >= a.tStart && tNorm <= a.tEnd) ?? acts[acts.length - 1];
      const actSpan = Math.max(0.05, activeAct.tEnd - activeAct.tStart);
      const actLocalT = Math.max(0, Math.min(1, (tNorm - activeAct.tStart) / actSpan));

      // Smooth camera choreography glide toward AI act's target cameraPos
      const damp = isAudioActuallyPlayingRef.current ? 1 - Math.exp(-3.2 * (dt / 1000)) : 1;
      _camTargetPos.set(
        activeAct.cameraPos[0] + Math.sin(sec * 0.35) * 0.4,
        activeAct.cameraPos[1] + Math.cos(sec * 0.28) * 0.2,
        activeAct.cameraPos[2],
      );
      camera.position.lerp(_camTargetPos, damp);
      camera.lookAt(0, 0, 0);

      const subject = activeAct.subjectType;
      const popIn = easeOutBack(Math.min(1, actLocalT * 3.2));
      const popOut = actLocalT > 0.85 ? Math.max(0.001, 1 - (actLocalT - 0.85) / 0.15) : 1;
      const subjectScale = Math.max(0.001, popIn * popOut);

      // Subject 1: Fusion Star
      starGroup.visible = subject === 'fusion_star' && subjectScale > 0.01;
      if (starGroup.visible) {
        starGroup.scale.setScalar(subjectScale);
        starSphere.scale.setScalar(1 + Math.sin(sec * 3.5) * 0.05);
        starCorona.scale.setScalar(1 + Math.cos(sec * 2.8) * 0.08);
        starFlareGroup.rotation.y = sec * 0.9 * activeAct.spinSpeed;
        starFlareGroup.rotation.z = sec * 0.45;
      }

      // Subject 2: Bohr Atom
      atomGroup.visible = subject === 'bohr_atom' && subjectScale > 0.01;
      if (atomGroup.visible) {
        atomGroup.scale.setScalar(subjectScale);
        atomGroup.rotation.y = sec * 0.55 * activeAct.spinSpeed;
        orbitGroups.forEach((og, idx) => {
          og.rotation.z = sec * (1.2 - idx * 0.18) * activeAct.spinSpeed;
        });
      }

      // Subject 3: 3D Cosmic Periodic Table Wall
      tableInstanced.visible = subject === 'periodic_wall' && subjectScale > 0.01;
      if (tableInstanced.visible) {
        for (let i = 0; i < PERIODIC_ELEMENTS.length; i++) {
          const el = PERIODIC_ELEMENTS[i];
          const colNorm = (el.gridCol - 9.5) / 9;
          const isHighlightedCat =
            activeAct.highlightedCategory === 'all' || el.category === activeAct.highlightedCategory;
          const zLift = isHighlightedCat ? 0.35 : -0.15;

          const tx = (el.gridCol - 9.5) * 0.52;
          const ty = (5.4 - el.gridRow) * 0.52;
          const tz =
            colNorm * colNorm * 1.15 +
            zLift +
            Math.sin(sec * 2.2 + el.gridCol * 0.35 + el.gridRow * 0.4) * 0.3;

          _dummyPos.set(tx, ty, tz);
          _dummyEuler.set(
            Math.sin(sec + el.gridRow) * 0.06,
            -colNorm * 0.32 + Math.cos(sec * 0.8 + el.gridCol * 0.2) * 0.1,
            0,
          );
          _dummyQuat.setFromEuler(_dummyEuler);
          _dummyScale.setScalar(subjectScale * (isHighlightedCat ? 1.06 : 0.82));
          _dummyMat.compose(_dummyPos, _dummyQuat, _dummyScale);
          tableInstanced.setMatrixAt(i, _dummyMat);
        }
        tableInstanced.instanceMatrix.needsUpdate = true;
      }

      // Subject 4: Kurzgesagt Planetoid & Molecules
      worldGroup.visible = subject === 'planet_molecules' && subjectScale > 0.01;
      if (worldGroup.visible) {
        worldGroup.scale.setScalar(subjectScale);
        planetSphere.rotation.y = sec * 0.35 * activeAct.spinSpeed;
        cloudRing.rotation.y = -sec * 0.45 * activeAct.spinSpeed;
        waterMol.rotation.y = sec * 0.85;
        waterMol.position.y = 0.75 + Math.sin(sec * 1.6) * 0.18;
        methaneMol.rotation.y = -sec * 0.75;
        methaneMol.position.y = -0.35 + Math.cos(sec * 1.4) * 0.18;
      }

      // Ambient / Reaction Burst 3D Dodecahedra
      const activeBursts = Math.min(burstCount, activeAct.particleCount);
      const isBurstAct = subject === 'reaction_burst';
      for (let i = 0; i < burstCount; i++) {
        if (i >= activeBursts) {
          _dummyScale.setScalar(0.0001);
          _dummyMat.compose(_dummyPos, _dummyQuat, _dummyScale);
          burstMesh.setMatrixAt(i, _dummyMat);
          continue;
        }
        const s = burstSeeds[i];
        const r = isBurstAct ? s.radius * (0.45 + actLocalT * 1.35) : s.radius * 1.55;
        _dummyPos.set(
          s.dx * r,
          s.dy * r + Math.sin(sec * s.speed + i) * 0.25,
          s.dz * r - (isBurstAct ? 0.5 : 3.2),
        );
        _dummyEuler.set(sec * 0.6 + i, sec * 0.4, 0);
        _dummyQuat.setFromEuler(_dummyEuler);
        _dummyScale.setScalar(isBurstAct ? subjectScale * 1.1 : 0.65 + Math.sin(sec * 2 + i) * 0.2);
        _dummyMat.compose(_dummyPos, _dummyQuat, _dummyScale);
        burstMesh.setMatrixAt(i, _dummyMat);
      }
      burstMesh.instanceMatrix.needsUpdate = true;

      // Render 2D Sky/Vectors behind & 3D WebGL scene cleanly on top
      draw2DKurzgesagtLayer(sec, activeAct);
      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(() => {
          frameId = requestAnimationFrame(tick);
        });
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    frameId = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', resize);
      toonGradient.dispose();
      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.InstancedMesh) {
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
          else obj.material.dispose();
        }
      });
      renderer.dispose();
    };
  }, [customVideoUrl]);

  const handleUploadVideo = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    stopAudio();
    if (customVideoUrl) URL.revokeObjectURL(customVideoUrl);
    const url = URL.createObjectURL(file);
    setCustomVideoUrl(url);
    setStatus('playing');
  };

  return (
    <div
      className={`fixed inset-0 z-50 bg-[#070C26] flex flex-col justify-between transition-opacity duration-300 ${
        fadeOut ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      {customVideoUrl ? (
        <video
          ref={videoRef}
          src={customVideoUrl}
          autoPlay
          playsInline
          onPlay={() => {
            isAudioActuallyPlayingRef.current = true;
            setStatus('playing');
          }}
          onPause={() => {
            isAudioActuallyPlayingRef.current = false;
            setStatus('paused');
          }}
          onEnded={triggerComplete}
          className="absolute inset-0 w-full h-full object-contain bg-black"
        />
      ) : (
        <>
          <canvas
            ref={canvas2dRef}
            className="absolute inset-0 w-full h-full pointer-events-none"
          />
          <div ref={webglMountRef} className="absolute inset-0 w-full h-full" />
        </>
      )}

      {/* Minimal Top Bar */}
      <div className="relative z-10 flex items-center justify-between gap-4 px-6 py-5">
        <div className="text-base font-display font-semibold tracking-tight text-white whitespace-nowrap">
          Química 3D Lab
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <input
            ref={fileInputRef}
            type="file"
            accept="video/mp4,video/webm,video/ogg"
            onChange={handleUploadVideo}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-200 bg-[#0E1633]/90 border border-slate-700/75 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Cargar video propio</span>
          </button>

          <button
            type="button"
            onClick={triggerComplete}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-950 bg-sky-400 rounded-lg hover:bg-sky-300 transition-colors whitespace-nowrap shrink-0"
          >
            <span>Saltar prólogo</span>
            <SkipForward className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Centered Start Gate only when waiting for user gesture so audio & animation NEVER run desynced */}
      {!customVideoUrl && status !== 'playing' && (
        <div className="relative z-10 flex items-center justify-center px-6">
          <button
            type="button"
            disabled={status === 'preparing'}
            onClick={() => void handlePlayOrPause()}
            className="inline-flex items-center gap-3 px-6 py-3.5 text-sm font-semibold text-slate-950 bg-amber-300 hover:bg-amber-200 disabled:opacity-70 rounded-xl shadow-2xl transition-transform active:scale-95"
          >
            {status === 'preparing' ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Generando animación con IA y voz...</span>
              </>
            ) : (
              <>
                <Play className="w-4 h-4 fill-current" />
                <span>{status === 'paused' ? 'Reanudar prólogo' : 'Iniciar prólogo'}</span>
              </>
            )}
          </button>
        </div>
      )}

      {/* Clean Bottom Action Strip */}
      <div className="relative z-10 px-6 pb-6 pt-4 flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          disabled={status === 'preparing'}
          onClick={() => void handlePlayOrPause()}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg bg-[#0E1633]/90 border border-slate-700/80 text-slate-100 hover:bg-slate-800 disabled:opacity-50 transition-colors"
        >
          {status === 'playing' ? (
            <>
              <Pause className="w-3.5 h-3.5" />
              <span>Pausar</span>
            </>
          ) : (
            <>
              <Play className="w-3.5 h-3.5" />
              <span>Reproducir</span>
            </>
          )}
        </button>

        {!customVideoUrl && (
          <button
            type="button"
            disabled={status === 'preparing'}
            onClick={() => void loadAiPrologueAndAudio(true)}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg bg-[#0E1633]/90 border border-slate-700/80 text-amber-200 hover:bg-slate-800 disabled:opacity-50 transition-colors"
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-300" />
            <span>Nueva animación IA</span>
          </button>
        )}

        <button
          type="button"
          onClick={triggerComplete}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-sky-400 text-slate-950 hover:bg-sky-300 transition-colors"
        >
          <span>Saltar prólogo</span>
          <SkipForward className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
