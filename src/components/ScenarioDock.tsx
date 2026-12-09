import React, { useState } from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  Volume2,
  VolumeX,
  Send,
  ChevronDown,
  ChevronUp,
  BookOpen,
  Loader2,
} from 'lucide-react';
import type { ChemistryScenario } from '../types/chemistry';

interface ScenarioDockProps {
  scenario: ChemistryScenario;
  promptValue: string;
  onPromptChange: (val: string) => void;
  onSubmitPrompt: (prompt: string) => void;
  isGenerating: boolean;
  aiError: string | null;
  isPlaying: boolean;
  onTogglePlay: () => void;
  onResetTimeline: () => void;
  isSpeaking: boolean;
  isLoadingAudio: boolean;
  voiceSourceLabel: string | null;
  onToggleSpeak: () => void;
}

const QUICK_SCENARIOS = [
  'Reacción del sodio metálico con agua',
  'Neutralización de ácido clorhídrico con hidróxido de sodio',
  'Fotosíntesis: CO₂ y agua formando glucosa y oxígeno',
  'Estructura molecular del benceno aromático',
];

export const ScenarioDock: React.FC<ScenarioDockProps> = ({
  scenario,
  promptValue,
  onPromptChange,
  onSubmitPrompt,
  isGenerating,
  aiError,
  isPlaying,
  onTogglePlay,
  onResetTimeline,
  isSpeaking,
  isLoadingAudio,
  voiceSourceLabel,
  onToggleSpeak,
}) => {
  const [isDockedHidden, setIsDockedHidden] = useState(false);
  const [showExplanation, setShowExplanation] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!promptValue.trim() || isGenerating) return;
    onSubmitPrompt(promptValue.trim());
  };

  return (
    <div
      className={`pointer-events-none fixed bottom-3 left-1/2 -translate-x-1/2 z-30 w-[min(960px,95vw)] transition-transform duration-200 ${
        isDockedHidden ? 'translate-y-[calc(100%-34px)]' : 'translate-y-0'
      }`}
    >
      {/* Top Collapse Handle */}
      <div className="flex justify-center">
        <button
          type="button"
          onClick={() => setIsDockedHidden((prev) => !prev)}
          className="pointer-events-auto inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium text-slate-300 bg-[#0F172A]/95 border border-b-0 border-slate-700/80 rounded-t-lg hover:text-white transition-colors whitespace-nowrap"
        >
          {isDockedHidden ? (
            <>
              <ChevronUp className="w-3.5 h-3.5" />
              <span>Mostrar controles e IA</span>
            </>
          ) : (
            <>
              <ChevronDown className="w-3.5 h-3.5" />
              <span>Ocultar controles</span>
            </>
          )}
        </button>
      </div>

      {/* Main Dock Surface (Solid dark slate rgba, zero backdrop-blur for old PCs) */}
      <div className="pointer-events-auto bg-[#0F172A]/95 border border-slate-700/85 rounded-xl p-3 shadow-2xl">
        {/* Expandable AI Scientific Explanation Drawer */}
        {showExplanation && (
          <div className="mb-3 p-3 bg-[#131D33] border border-slate-700/75 rounded-lg text-xs text-slate-200 space-y-1.5 max-h-40 overflow-y-auto lab-scroll">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-display font-semibold text-white text-sm">
                {scenario.title}
              </span>
              <span className="font-mono text-sky-300">{scenario.equation}</span>
            </div>
            <p className="text-slate-300 leading-relaxed">{scenario.summary}</p>
            <p className="text-slate-400 leading-relaxed border-t border-slate-800 pt-1.5">
              <span className="font-medium text-slate-200">Narración: </span>
              {scenario.narrationScript}
            </p>
          </div>
        )}

        {/* Row 1: Animation Playback + ElevenLabs Voice + Explanation Toggle */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-2.5 border-b border-slate-800/90">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onTogglePlay}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-100 border border-slate-700/80 transition-colors whitespace-nowrap shrink-0"
            >
              {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              <span>{isPlaying ? 'Pausar escena' : 'Reanudar escena'}</span>
            </button>

            <button
              type="button"
              onClick={onResetTimeline}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 border border-slate-700/80 transition-colors whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reiniciar</span>
            </button>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onToggleSpeak}
              disabled={isLoadingAudio}
              className={`inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                isSpeaking
                  ? 'bg-amber-500/20 border-amber-400/70 text-amber-200 hover:bg-amber-500/30'
                  : 'bg-slate-800 border-slate-700/80 text-slate-100 hover:bg-slate-700'
              }`}
            >
              {isLoadingAudio ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : isSpeaking ? (
                <VolumeX className="w-3.5 h-3.5" />
              ) : (
                <Volume2 className="w-3.5 h-3.5 text-sky-400" />
              )}
              <span>
                {isLoadingAudio
                  ? 'Generando voz...'
                  : isSpeaking
                    ? 'Detener voz'
                    : 'Explicar con voz'}
              </span>
              {voiceSourceLabel && !isLoadingAudio && (
                <span className="text-[11px] text-slate-400 font-normal">
                  · {voiceSourceLabel}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setShowExplanation((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                showExplanation
                  ? 'bg-sky-500/20 border-sky-400/70 text-sky-200'
                  : 'bg-slate-800 border-slate-700/80 text-slate-200 hover:bg-slate-700'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Explicación</span>
            </button>
          </div>
        </div>

        {/* Row 2: Small AI Chemistry Scenario Input Section */}
        <form onSubmit={handleSubmit} className="pt-2.5 flex flex-col gap-2">
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={promptValue}
              onChange={(e) => onPromptChange(e.target.value)}
              placeholder="Escribe un escenario químico para modelar en 3D (ej. combustión del magnesio en oxígeno)..."
              aria-label="Describe un escenario químico para la IA"
              maxLength={500}
              className="flex-1 h-9 px-3 text-sm bg-[#0A101D] border border-slate-700/90 rounded-lg text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-400"
            />
            <button
              type="submit"
              disabled={isGenerating || !promptValue.trim()}
              className="inline-flex items-center gap-2 h-9 px-4 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 disabled:opacity-45 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              {isGenerating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Creando 3D...</span>
                </>
              ) : (
                <>
                  <Send className="w-3.5 h-3.5" />
                  <span>Generar 3D</span>
                </>
              )}
            </button>
          </div>

          {aiError && (
            <p className="text-xs text-rose-300 bg-rose-950/50 border border-rose-500/40 rounded-md px-2.5 py-1.5">
              {aiError}
            </p>
          )}

          {/* Quick Prompt Starters (clean rectangular buttons, zero pills) */}
          <div className="flex items-center gap-1.5 overflow-x-auto lab-scroll pb-0.5">
            <span className="text-[11px] text-slate-400 whitespace-nowrap shrink-0 mr-1">
              Ideas:
            </span>
            {QUICK_SCENARIOS.map((idea) => (
              <button
                key={idea}
                type="button"
                disabled={isGenerating}
                onClick={() => {
                  onPromptChange(idea);
                  onSubmitPrompt(idea);
                }}
                className="px-2.5 py-1 text-[11px] text-slate-300 bg-slate-800/80 hover:bg-slate-700/90 border border-slate-700/70 rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                {idea}
              </button>
            ))}
          </div>
        </form>
      </div>
    </div>
  );
};
