/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Film } from 'lucide-react';
import { IntroVideo } from './components/IntroVideo';
import { PeriodicTableStrip } from './components/PeriodicTableStrip';
import { ChemistryViewport3D } from './components/ChemistryViewport3D';
import { ScenarioDock } from './components/ScenarioDock';
import { PRESET_SCENARIOS } from './data/presetScenarios';
import { getApiUrl, getStaticAudioUrl, pickBestSpanishVoice } from './utils/api';
import { buildLocalChemistryScenario } from './utils/localChemistryFallback';
import type {
  ChemistryScenario,
  PerformanceMode,
  PeriodicElement,
} from './types/chemistry';

export default function App() {
  const [showIntro, setShowIntro] = useState(true);
  const [scenario, setScenario] = useState<ChemistryScenario>(PRESET_SCENARIOS[0]);
  const [selectedElement, setSelectedElement] = useState<PeriodicElement | null>(null);
  const [inspectedElement, setInspectedElement] = useState<PeriodicElement | null>(null);

  const [promptValue, setPromptValue] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const [progress, setProgress] = useState(0);
  const [isPlaying, setIsPlaying] = useState(true);
  const [performanceMode, setPerformanceMode] = useState<PerformanceMode>('balanced');

  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isLoadingAudio, setIsLoadingAudio] = useState(false);
  const [voiceSourceLabel, setVoiceSourceLabel] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);

  // Stop any playing narration cleanly
  const stopNarration = useCallback(() => {
    if (audioRef.current) {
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
    setIsSpeaking(false);
    setIsLoadingAudio(false);
  }, []);

  useEffect(() => {
    return () => {
      stopNarration();
    };
  }, [stopNarration]);

  // Advance reaction timeline smoothly while playing
  useEffect(() => {
    if (showIntro || !isPlaying || inspectedElement) return;
    let rafId = 0;
    let last = performance.now();

    const step = (now: number) => {
      const dt = Math.min(now - last, 80);
      last = now;
      setProgress((prev) => {
        const next = prev + dt / 11000; // 11s full reaction cycle
        return next >= 1 ? 0 : next;
      });
      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [showIntro, isPlaying, inspectedElement]);

  const speakWithBrowserFallback = useCallback((text: string) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      setIsSpeaking(false);
      return;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = 'es-ES';
    utter.rate = 0.92;
    utter.pitch = 0.88;
    const esVoice = pickBestSpanishVoice(window.speechSynthesis.getVoices());
    if (esVoice) utter.voice = esVoice;

    utter.onend = () => setIsSpeaking(false);
    utter.onerror = () => setIsSpeaking(false);

    setVoiceSourceLabel('Voz navegador');
    setIsSpeaking(true);
    window.speechSynthesis.speak(utter);
  }, []);

  const playNarration = useCallback(
    async (text: string, audioFile?: string) => {
      stopNarration();
      if (!text.trim()) return;

      const playAudioElement = async (url: string, revokeAfterStop: boolean) => {
        audioUrlRef.current = revokeAfterStop ? url : null;
        const audio = new Audio(url);
        audioRef.current = audio;

        audio.onended = () => {
          setIsSpeaking(false);
        };
        audio.onerror = () => {
          setIsSpeaking(false);
        };

        setVoiceSourceLabel('ElevenLabs');
        setIsLoadingAudio(false);
        setIsSpeaking(true);
        await audio.play();
      };

      setIsLoadingAudio(true);
      try {
        const res = await fetch(getApiUrl('/api/tts'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text }),
        });

        if (res.ok && (res.headers.get('content-type') || '').includes('audio')) {
          const blob = await res.blob();
          const url = URL.createObjectURL(blob);
          await playAudioElement(url, true);
          return;
        }
      } catch {
        // Fall through to pre-rendered ElevenLabs audio or browser speech
      }

      if (audioFile) {
        try {
          const staticUrl = getStaticAudioUrl(audioFile);
          const staticCheck = await fetch(staticUrl, { method: 'HEAD' });
          if (staticCheck.ok) {
            await playAudioElement(staticUrl, false);
            return;
          }
        } catch {
          // Fall through to browser speech
        }
      }

      setIsLoadingAudio(false);
      speakWithBrowserFallback(text);
    },
    [stopNarration, speakWithBrowserFallback],
  );

  const handleToggleSpeak = () => {
    if (isSpeaking) {
      stopNarration();
    } else {
      void playNarration(scenario.narrationScript, scenario.audioFile);
    }
  };

  const handleSelectPreset = (preset: ChemistryScenario) => {
    stopNarration();
    setInspectedElement(null);
    setScenario(preset);
    setProgress(0);
    setIsPlaying(true);
    setAiError(null);
  };

  const handleSubmitPrompt = async (prompt: string) => {
    setIsGenerating(true);
    setAiError(null);
    stopNarration();

    const selectedSymbols = selectedElement ? [selectedElement.symbol] : [];
    const applyScenario = (nextScenario: ChemistryScenario) => {
      setInspectedElement(null);
      setScenario(nextScenario);
      setProgress(0);
      setIsPlaying(true);
      setIsGenerating(false);
      void playNarration(nextScenario.narrationScript, nextScenario.audioFile);
    };

    try {
      const res = await fetch(getApiUrl('/api/chemistry-scenario'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt,
          selectedElements: selectedSymbols,
        }),
      });

      const contentType = res.headers.get('content-type') || '';
      const isJson = contentType.includes('application/json');

      // Static hosting (e.g. GitHub Pages) has no Express backend: synthesize locally without errors
      if (res.status === 404 || res.status === 405 || !isJson) {
        applyScenario(buildLocalChemistryScenario(prompt, selectedSymbols));
        return;
      }

      const data = (await res.json()) as { scenario?: ChemistryScenario; error?: string };
      if (!res.ok || !data.scenario) {
        if (res.status >= 500) {
          applyScenario(buildLocalChemistryScenario(prompt, selectedSymbols));
          return;
        }
        setAiError(data.error ?? 'No se pudo generar el escenario tridimensional.');
        setIsGenerating(false);
        return;
      }

      applyScenario(data.scenario);
    } catch {
      applyScenario(buildLocalChemistryScenario(prompt, selectedSymbols));
    }
  };

  const handleAddElementToPrompt = (el: PeriodicElement) => {
    setPromptValue((prev) => {
      const token = `${el.name} (${el.symbol})`;
      if (!prev.trim()) return `Reacción química con ${token}`;
      if (prev.includes(el.symbol)) return prev;
      return `${prev.trim()} + ${token}`;
    });
  };

  return (
    <div className="h-screen w-screen flex flex-col bg-[#0B101B] text-slate-100 overflow-hidden">
      {showIntro && (
        <IntroVideo
          onComplete={() => {
            setShowIntro(false);
          }}
        />
      )}

      {/* Slim 3-Zone Top Bar */}
      <header className="h-12 px-4 sm:px-6 bg-[#0D1322] border-b border-slate-800/90 flex items-center justify-between gap-8 shrink-0">
        <span className="text-base font-display font-bold tracking-tight text-white whitespace-nowrap shrink-0">
          Química 3D Lab
        </span>

        <nav
          aria-label="Escenarios predefinidos"
          className="hidden md:flex items-center gap-6 text-xs font-medium text-slate-300"
        >
          {PRESET_SCENARIOS.map((preset) => {
            const active = !inspectedElement && scenario.id === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => handleSelectPreset(preset)}
                className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'border-sky-400 text-white'
                    : 'border-transparent hover:text-white hover:border-slate-600'
                }`}
              >
                {preset.id === 'combustion-metano'
                  ? 'Combustión'
                  : preset.id === 'electrolisis-agua'
                    ? 'Electrólisis'
                    : preset.id === 'enlace-ionico-nacl'
                      ? 'Cristal NaCl'
                      : 'Amoníaco'}
              </button>
            );
          })}
        </nav>

        <div className="shrink-0">
          <button
            type="button"
            onClick={() => {
              stopNarration();
              setShowIntro(true);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-100 bg-slate-800 hover:bg-slate-700 border border-slate-700/80 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Film className="w-3.5 h-3.5 text-sky-400" />
            <span>Ver prólogo</span>
          </button>
        </div>
      </header>

      {/* Top Compact Periodic Table ("arriba pequeño") */}
      <PeriodicTableStrip
        selectedElement={selectedElement}
        highlightedSymbols={scenario.highlightedElements}
        onSelectElement={(el) => setSelectedElement(el)}
        onInspectElement3D={(el) => {
          setSelectedElement(el);
          setInspectedElement(el);
        }}
        onAddElementToPrompt={handleAddElementToPrompt}
      />

      {/* Main 3D Viewport ("abajo un lugar tridimensional") */}
      <ChemistryViewport3D
        scenario={scenario}
        inspectedElement={inspectedElement}
        onExitElementInspect={() => setInspectedElement(null)}
        progress={progress}
        isPlaying={isPlaying}
        performanceMode={performanceMode}
        onTogglePerformanceMode={() =>
          setPerformanceMode((prev) => (prev === 'balanced' ? 'low' : 'balanced'))
        }
      />

      {/* Unified Collapsible Bottom AI & Voice Dock */}
      {!showIntro && (
        <ScenarioDock
          scenario={scenario}
          promptValue={promptValue}
          onPromptChange={setPromptValue}
          onSubmitPrompt={(p) => {
            void handleSubmitPrompt(p);
          }}
          isGenerating={isGenerating}
          aiError={aiError}
          isPlaying={isPlaying}
          onTogglePlay={() => setIsPlaying((prev) => !prev)}
          onResetTimeline={() => {
            setProgress(0);
            setIsPlaying(true);
          }}
          isSpeaking={isSpeaking}
          isLoadingAudio={isLoadingAudio}
          voiceSourceLabel={voiceSourceLabel}
          onToggleSpeak={handleToggleSpeak}
        />
      )}
    </div>
  );
}
