import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Atom, Plus, Search } from 'lucide-react';
import {
  CATEGORY_LABELS_ES,
  CATEGORY_STYLES,
  PERIODIC_ELEMENTS,
} from '../data/periodicTable';
import type { ElementCategory, PeriodicElement } from '../types/chemistry';

interface PeriodicTableStripProps {
  selectedElement: PeriodicElement | null;
  highlightedSymbols: string[];
  onSelectElement: (element: PeriodicElement) => void;
  onInspectElement3D: (element: PeriodicElement) => void;
  onAddElementToPrompt: (element: PeriodicElement) => void;
}

export const PeriodicTableStrip: React.FC<PeriodicTableStripProps> = ({
  selectedElement,
  highlightedSymbols,
  onSelectElement,
  onInspectElement3D,
  onAddElementToPrompt,
}) => {
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<ElementCategory | 'all'>('all');

  const highlightedSet = useMemo(
    () => new Set(highlightedSymbols.map((s) => s.trim())),
    [highlightedSymbols],
  );

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const matchesFilter = (el: PeriodicElement) => {
    const catOk = activeCategory === 'all' || el.category === activeCategory;
    if (!catOk) return false;
    if (!normalizedQuery) return true;
    return (
      el.symbol.toLowerCase().includes(normalizedQuery) ||
      el.name.toLowerCase().includes(normalizedQuery) ||
      String(el.number) === normalizedQuery
    );
  };

  return (
    <section
      aria-label="Tabla periódica compacta"
      className="bg-[#0F1626] border-b border-slate-800/90 shrink-0"
    >
      {/* Compact control bar */}
      <div className="px-4 py-1.5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/70">
        <div className="flex items-center gap-3 min-w-0">
          <h2 className="text-xs font-display font-semibold text-slate-100 whitespace-nowrap shrink-0">
            Tabla Periódica
          </h2>
          <span className="text-xs text-slate-400 hidden sm:inline whitespace-nowrap">
            118 elementos · Haz clic para inspeccionar en 3D o combinar
          </span>
          {highlightedSymbols.length > 0 && (
            <span className="text-xs font-mono text-sky-300 truncate">
              Activos en escena: {highlightedSymbols.join(' · ')}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {!isCollapsed && (
            <>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar elemento..."
                  aria-label="Buscar elemento químico"
                  className="h-7 w-36 sm:w-44 pl-7 pr-2 text-xs bg-slate-900/90 border border-slate-700/80 rounded-md text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-400"
                />
              </div>

              <select
                value={activeCategory}
                onChange={(e) => setActiveCategory(e.target.value as ElementCategory | 'all')}
                aria-label="Filtrar por familia química"
                className="h-7 px-2 text-xs bg-slate-900/90 border border-slate-700/80 rounded-md text-slate-200 focus:outline-none focus:border-sky-400"
              >
                <option value="all">Todas las familias</option>
                {(Object.keys(CATEGORY_LABELS_ES) as ElementCategory[]).map((cat) => (
                  <option key={cat} value={cat}>
                    {CATEGORY_LABELS_ES[cat]}
                  </option>
                ))}
              </select>
            </>
          )}

          <button
            type="button"
            onClick={() => setIsCollapsed((prev) => !prev)}
            className="inline-flex items-center gap-1.5 h-7 px-2.5 text-xs font-medium text-slate-200 bg-slate-800/90 border border-slate-700/80 rounded-md hover:bg-slate-700/80 transition-colors whitespace-nowrap shrink-0"
          >
            {isCollapsed ? (
              <>
                <ChevronDown className="w-3.5 h-3.5" />
                <span>Mostrar tabla</span>
              </>
            ) : (
              <>
                <ChevronUp className="w-3.5 h-3.5" />
                <span>Contraer</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Compact 18-column Periodic Grid */}
      {!isCollapsed && (
        <div className="px-3 py-2 overflow-x-auto lab-scroll">
          <div
            className="mx-auto grid gap-[2px] min-w-[740px] max-w-[1320px]"
            style={{
              gridTemplateColumns: 'repeat(18, minmax(0, 1fr))',
              gridTemplateRows: 'repeat(10, 22px)',
            }}
          >
            {PERIODIC_ELEMENTS.map((el) => {
              const isSelected = selectedElement?.number === el.number;
              const isScenarioActive = highlightedSet.has(el.symbol);
              const isMatch = matchesFilter(el);
              const style = CATEGORY_STYLES[el.category];

              return (
                <button
                  key={el.number}
                  type="button"
                  onClick={() => onSelectElement(el)}
                  title={`${el.number} · ${el.name} (${el.symbol}) · ${el.mass} u`}
                  style={{
                    gridRow: el.gridRow,
                    gridColumn: el.gridCol,
                  }}
                  className={`relative flex flex-col items-center justify-center rounded-[3px] border text-center transition-transform duration-150 focus-visible:outline-2 focus-visible:outline-sky-400 ${
                    isSelected
                      ? style.activeBg
                      : `${style.bg} ${style.border} ${style.text}`
                  } ${
                    isScenarioActive && !isSelected
                      ? 'ring-1 ring-sky-400 border-sky-400'
                      : ''
                  } ${isMatch ? 'opacity-100' : 'opacity-25'}`}
                >
                  <span className="text-[7px] leading-none font-mono opacity-75 tabular-nums">
                    {el.number}
                  </span>
                  <span className="text-[10px] leading-tight font-semibold tracking-tight">
                    {el.symbol}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Selected Element 1-line Inspector Bar */}
      {selectedElement && (
        <div className="px-4 py-1.5 bg-[#131C30] border-t border-slate-800/90 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs min-w-0">
            <span
              className="inline-block w-2.5 h-2.5 rounded-[2px] border border-white/25 shrink-0"
              style={{ backgroundColor: selectedElement.cpkHex }}
            />
            <span className="font-mono font-semibold text-white tabular-nums">
              {selectedElement.number} · {selectedElement.symbol}
            </span>
            <span className="font-semibold text-slate-100">{selectedElement.name}</span>
            <span className="text-slate-400 font-mono tabular-nums">
              {selectedElement.mass} u
            </span>
            <span className="text-slate-400">·</span>
            <span className="text-slate-300">
              {CATEGORY_LABELS_ES[selectedElement.category]}
            </span>
            <span className="text-slate-400">·</span>
            <span className="font-mono text-sky-300">{selectedElement.electronConfig}</span>
            <span className="text-slate-400 hidden lg:inline truncate max-w-md">
              — {selectedElement.summary}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onInspectElement3D(selectedElement)}
              className="inline-flex items-center gap-1.5 h-7 px-3 text-xs font-medium text-sky-100 bg-sky-600/85 hover:bg-sky-500 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <Atom className="w-3.5 h-3.5" />
              <span>Ver átomo en 3D</span>
            </button>
            <button
              type="button"
              onClick={() => onAddElementToPrompt(selectedElement)}
              className="inline-flex items-center gap-1.5 h-7 px-3 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Usar en escenario</span>
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
