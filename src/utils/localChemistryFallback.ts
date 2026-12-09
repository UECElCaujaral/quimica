import { PERIODIC_ELEMENTS } from '../data/periodicTable';
import { PRESET_SCENARIOS } from '../data/presetScenarios';
import type { ChemistryScenario, MoleculeSpec, PeriodicElement } from '../types/chemistry';

function normalizeText(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

const CURATED_SCENARIOS: Array<{
  keywords: RegExp;
  build: () => ChemistryScenario;
}> = [
  {
    keywords: /sodio.*agua|na\s*\+\s*h2o|naoh.*h2/i,
    build: () => ({
      id: `local-na-h2o-${Date.now()}`,
      title: 'Reacción del sodio metálico con agua',
      equation: '2Na + 2H₂O → 2NaOH + H₂↑',
      category: 'Reacción exotérmica alcalina',
      summary:
        'El sodio cede un electrón rápidamente al agua, formando hidróxido de sodio disuelto y liberando gas hidrógeno con intensa energía térmica.',
      narrationScript:
        'Observamos al sodio metálico entrar en contacto con el agua. Su electrón de valencia se transfiere de inmediato, rompiendo enlaces del agua para liberar hidrógeno gaseoso en burbujas rápidas y formar hidróxido de sodio alcalino con un marcado desprendimiento de calor.',
      audioFile: 'sodio-agua.mp3',
      environmentMood: 'exothermic',
      apparatus: 'beaker',
      liquidColor: '#ec4899',
      highlightedElements: ['Na', 'H', 'O'],
      phases: [
        {
          id: 'p1',
          label: '1. Contacto superficial',
          description: 'El sodio metálico se aproxima a las moléculas polares de agua.',
          startProgress: 0,
          endProgress: 0.35,
        },
        {
          id: 'p2',
          label: '2. Transferencia electrónica',
          description: 'El sodio se oxida a catión Na⁺ y reduce el hidrógeno del agua.',
          startProgress: 0.35,
          endProgress: 0.7,
        },
        {
          id: 'p3',
          label: '3. Liberación de H₂ y medio alcalino',
          description: 'Ascienden burbujas de hidrógeno mientras se forma NaOH en solución.',
          startProgress: 0.7,
          endProgress: 1,
        },
      ],
      molecules: [
        {
          id: 'na-metal',
          name: 'Sodio metálico',
          formula: 'Na',
          role: 'reactant',
          stage: 'before',
          atoms: [{ element: 'Na', pos: [0, 0, 0], radius: 0.44 }],
          bonds: [],
          motion: { type: 'approach', startPos: [-1.4, 2.5, 0], endPos: [-0.2, 1.45, 0], speed: 1.2 },
        },
        {
          id: 'h2o-react',
          name: 'Agua',
          formula: 'H₂O',
          role: 'reactant',
          stage: 'before',
          atoms: [
            { element: 'O', pos: [0, 0.1, 0] },
            { element: 'H', pos: [-0.46, -0.28, 0] },
            { element: 'H', pos: [0.46, -0.28, 0] },
          ],
          bonds: [
            { from: 0, to: 1, order: 1 },
            { from: 0, to: 2, order: 1 },
          ],
          motion: { type: 'approach', startPos: [1.3, 1.4, 0], endPos: [0.25, 1.45, 0], speed: 1.0 },
        },
        {
          id: 'naoh-prod',
          name: 'Hidróxido de sodio',
          formula: 'NaOH',
          role: 'product',
          stage: 'after',
          atoms: [
            { element: 'Na', pos: [-0.62, 0, 0], radius: 0.36 },
            { element: 'O', pos: [0.12, 0, 0] },
            { element: 'H', pos: [0.68, 0.18, 0] },
          ],
          bonds: [
            { from: 0, to: 1, order: 1, ionic: true },
            { from: 1, to: 2, order: 1 },
          ],
          motion: { type: 'recede', startPos: [-0.2, 1.45, 0], endPos: [-1.3, 1.75, 0.4], speed: 0.9 },
        },
        {
          id: 'h2-gas',
          name: 'Hidrógeno molecular',
          formula: 'H₂',
          role: 'product',
          stage: 'after',
          atoms: [
            { element: 'H', pos: [-0.28, 0, 0] },
            { element: 'H', pos: [0.28, 0, 0] },
          ],
          bonds: [{ from: 0, to: 1, order: 1 }],
          motion: { type: 'rise', startPos: [0.2, 1.45, 0], endPos: [0.4, 3.0, 0], speed: 1.3 },
        },
      ],
      particles: { type: 'sparks', color: '#f472b6', count: 50, origin: [0, 1.45, 0], spread: 1.4 },
    }),
  },
  {
    keywords: /neutralizacion|acido.*hidroxido|hcl.*naoh|acido.*base/i,
    build: () => ({
      id: `local-acid-base-${Date.now()}`,
      title: 'Neutralización ácido-base (HCl + NaOH)',
      equation: 'HCl + NaOH → NaCl + H₂O',
      category: 'Neutralización ácido-base',
      summary:
        'Un protón del ácido clorhídrico se combina con el grupo hidroxilo del hidróxido de sodio para producir agua neutra y cloruro de sodio disuelto.',
      narrationScript:
        'En esta neutralización, el ácido clorhídrico dona su protón hacia el grupo hidroxilo del hidróxido de sodio. Al unirse, forman moléculas estables de agua mientras los iones sodio y cloruro quedan en equilibrio formando sal común en solución.',
      audioFile: 'neutralizacion.mp3',
      environmentMood: 'acid_base',
      apparatus: 'flask',
      liquidColor: '#10b981',
      highlightedElements: ['H', 'Cl', 'Na', 'O'],
      phases: [
        {
          id: 'p1',
          label: '1. Ácido y base en disolución',
          description: 'HCl y NaOH se disocian en el matraz.',
          startProgress: 0,
          endProgress: 0.35,
        },
        {
          id: 'p2',
          label: '2. Transferencia de protón',
          description: 'El protón H⁺ se une al ion OH⁻.',
          startProgress: 0.35,
          endProgress: 0.7,
        },
        {
          id: 'p3',
          label: '3. Sal y agua neutra',
          description: 'Se obtienen H₂O estable y NaCl.',
          startProgress: 0.7,
          endProgress: 1,
        },
      ],
      molecules: [
        {
          id: 'hcl',
          name: 'Ácido clorhídrico',
          formula: 'HCl',
          role: 'reactant',
          stage: 'before',
          atoms: [
            { element: 'Cl', pos: [-0.25, 0, 0], radius: 0.4 },
            { element: 'H', pos: [0.38, 0, 0] },
          ],
          bonds: [{ from: 0, to: 1, order: 1 }],
          motion: { type: 'approach', startPos: [-1.8, 1.85, 0], endPos: [-0.35, 1.75, 0], speed: 1 },
        },
        {
          id: 'naoh',
          name: 'Hidróxido de sodio',
          formula: 'NaOH',
          role: 'reactant',
          stage: 'before',
          atoms: [
            { element: 'Na', pos: [0.6, 0, 0], radius: 0.38 },
            { element: 'O', pos: [-0.1, 0, 0] },
            { element: 'H', pos: [-0.58, 0.2, 0] },
          ],
          bonds: [
            { from: 0, to: 1, order: 1, ionic: true },
            { from: 1, to: 2, order: 1 },
          ],
          motion: { type: 'approach', startPos: [1.8, 1.85, 0], endPos: [0.35, 1.75, 0], speed: 1 },
        },
        {
          id: 'h2o-neutral',
          name: 'Agua',
          formula: 'H₂O',
          role: 'product',
          stage: 'after',
          atoms: [
            { element: 'O', pos: [0, 0.12, 0] },
            { element: 'H', pos: [-0.46, -0.28, 0] },
            { element: 'H', pos: [0.46, -0.28, 0] },
          ],
          bonds: [
            { from: 0, to: 1, order: 1 },
            { from: 0, to: 2, order: 1 },
          ],
          motion: { type: 'recede', startPos: [0, 1.75, 0], endPos: [-1.1, 2.25, 0.3], speed: 0.9 },
        },
        {
          id: 'nacl-pair',
          name: 'Cloruro de sodio',
          formula: 'NaCl',
          role: 'product',
          stage: 'after',
          atoms: [
            { element: 'Na', pos: [-0.38, 0, 0], radius: 0.35 },
            { element: 'Cl', pos: [0.38, 0, 0], radius: 0.42 },
          ],
          bonds: [{ from: 0, to: 1, order: 1, ionic: true }],
          motion: { type: 'recede', startPos: [0, 1.75, 0], endPos: [1.1, 2.2, -0.3], speed: 0.9 },
        },
      ],
      particles: { type: 'bubbles', color: '#34d399', count: 42, origin: [0, 1.35, 0], spread: 1.2 },
    }),
  },
  {
    keywords: /fotosintesis|glucosa/i,
    build: () => ({
      id: `local-photosynthesis-${Date.now()}`,
      title: 'Fotosíntesis: síntesis de glucosa y oxígeno',
      equation: '6CO₂ + 6H₂O → C₆H₁₂O₆ + 6O₂',
      category: 'Bioquímica endotérmica',
      summary:
        'Con energía lumínica, el dióxido de carbono y el agua se reorganizan en moléculas ricas en energía como la glucosa y liberan oxígeno molecular.',
      narrationScript:
        'Durante la fotosíntesis, la luz impulsa la transformación del dióxido de carbono y el agua. Sus átomos de carbono, hidrógeno y oxígeno se ensamblan en anillos energéticos de glucosa mientras liberan oxígeno puro hacia la atmósfera.',
      audioFile: 'fotosintesis.mp3',
      environmentMood: 'endothermic',
      apparatus: 'open_stage',
      highlightedElements: ['C', 'H', 'O'],
      phases: [
        {
          id: 'p1',
          label: '1. Captura de CO₂ y H₂O',
          description: 'Dióxido de carbono y agua convergen con energía lumínica.',
          startProgress: 0,
          endProgress: 0.35,
        },
        {
          id: 'p2',
          label: '2. Fijación de carbono',
          description: 'Los átomos de carbono comienzan a enlazarse en cadena.',
          startProgress: 0.35,
          endProgress: 0.7,
        },
        {
          id: 'p3',
          label: '3. Glucosa y oxígeno',
          description: 'Se forma el anillo orgánico y se libera O₂.',
          startProgress: 0.7,
          endProgress: 1,
        },
      ],
      molecules: [
        {
          id: 'co2-in',
          name: 'Dióxido de carbono',
          formula: 'CO₂',
          role: 'reactant',
          stage: 'before',
          atoms: [
            { element: 'C', pos: [0, 0, 0] },
            { element: 'O', pos: [-0.7, 0, 0] },
            { element: 'O', pos: [0.7, 0, 0] },
          ],
          bonds: [
            { from: 0, to: 1, order: 2 },
            { from: 0, to: 2, order: 2 },
          ],
          motion: { type: 'approach', startPos: [-2.1, 2.0, 0], endPos: [-0.3, 1.9, 0], speed: 1 },
        },
        {
          id: 'h2o-in',
          name: 'Agua',
          formula: 'H₂O',
          role: 'reactant',
          stage: 'before',
          atoms: [
            { element: 'O', pos: [0, 0.1, 0] },
            { element: 'H', pos: [-0.46, -0.28, 0] },
            { element: 'H', pos: [0.46, -0.28, 0] },
          ],
          bonds: [
            { from: 0, to: 1, order: 1 },
            { from: 0, to: 2, order: 1 },
          ],
          motion: { type: 'approach', startPos: [2.1, 2.0, 0], endPos: [0.3, 1.9, 0], speed: 1 },
        },
        {
          id: 'glucose-ring',
          name: 'Anillo de glucosa',
          formula: 'C₆H₁₂O₆',
          role: 'product',
          stage: 'after',
          atoms: [
            { element: 'C', pos: [0.75, 0, 0] },
            { element: 'C', pos: [0.38, 0.65, 0.1] },
            { element: 'C', pos: [-0.38, 0.65, -0.1] },
            { element: 'C', pos: [-0.75, 0, 0] },
            { element: 'C', pos: [-0.38, -0.65, 0.1] },
            { element: 'O', pos: [0.38, -0.65, -0.1] },
          ],
          bonds: [
            { from: 0, to: 1, order: 1 },
            { from: 1, to: 2, order: 1 },
            { from: 2, to: 3, order: 1 },
            { from: 3, to: 4, order: 1 },
            { from: 4, to: 5, order: 1 },
            { from: 5, to: 0, order: 1 },
          ],
          motion: { type: 'orbit', startPos: [-0.4, 2.0, 0], endPos: [-0.4, 2.0, 0], speed: 0.7 },
        },
        {
          id: 'o2-out',
          name: 'Oxígeno molecular',
          formula: 'O₂',
          role: 'product',
          stage: 'after',
          atoms: [
            { element: 'O', pos: [-0.36, 0, 0] },
            { element: 'O', pos: [0.36, 0, 0] },
          ],
          bonds: [{ from: 0, to: 1, order: 2 }],
          motion: { type: 'rise', startPos: [1.1, 1.8, 0], endPos: [1.6, 2.95, 0], speed: 1 },
        },
      ],
      particles: { type: 'electrons', color: '#4ade80', count: 38, origin: [0, 2.0, 0], spread: 1.6 },
    }),
  },
  {
    keywords: /benceno|aromatico|c6h6/i,
    build: () => {
      const rC = 0.85;
      const rH = 1.48;
      const atoms = [];
      const bonds = [];
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        atoms.push({ element: 'C', pos: [Math.cos(a) * rC, 0, Math.sin(a) * rC] as [number, number, number] });
      }
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        atoms.push({ element: 'H', pos: [Math.cos(a) * rH, 0, Math.sin(a) * rH] as [number, number, number] });
      }
      for (let i = 0; i < 6; i++) {
        bonds.push({ from: i, to: (i + 1) % 6, order: (i % 2 === 0 ? 2 : 1) as 1 | 2 });
        bonds.push({ from: i, to: i + 6, order: 1 as const });
      }
      return {
        id: `local-benzene-${Date.now()}`,
        title: 'Estructura aromática del benceno',
        equation: 'C₆H₆ (anillo conjugado)',
        category: 'Química orgánica aromática',
        summary:
          'Seis átomos de carbono forman un hexágono plano perfecto con enlaces conjugados resonantes, unidos cada uno a un átomo de hidrógeno.',
        narrationScript:
          'Observamos la elegante simetría hexagonal del benceno. Sus seis átomos de carbono comparten electrones deslocalizados alrededor del anillo, alternando enlaces simples y dobles en resonancia continua, lo que le otorga una estabilidad química extraordinaria.',
        audioFile: 'benceno.mp3',
        environmentMood: 'crystal',
        apparatus: 'open_stage',
        highlightedElements: ['C', 'H'],
        phases: [
          {
            id: 'p1',
            label: '1. Esqueleto hexagonal',
            description: 'Seis carbonos con hibridación sp² en un plano.',
            startProgress: 0,
            endProgress: 0.35,
          },
          {
            id: 'p2',
            label: '2. Enlaces conjugados',
            description: 'Los electrones pi se deslocalizan en todo el anillo.',
            startProgress: 0.35,
            endProgress: 0.7,
          },
          {
            id: 'p3',
            label: '3. Molécula aromática estable',
            description: 'Resonancia continua con simetría hexagonal.',
            startProgress: 0.7,
            endProgress: 1,
          },
        ],
        molecules: [
          {
            id: 'c6h6',
            name: 'Benceno',
            formula: 'C₆H₆',
            role: 'structure',
            stage: 'always',
            atoms,
            bonds,
            motion: { type: 'orbit', startPos: [0, 1.95, 0], endPos: [0, 1.95, 0], speed: 0.75 },
          },
        ],
        particles: { type: 'electrons', color: '#38bdf8', count: 32, origin: [0, 1.95, 0], spread: 1.3 },
      };
    },
  },
  {
    keywords: /magnesio|mg\s*\+\s*o2|mgo/i,
    build: () => ({
      id: `local-mg-o2-${Date.now()}`,
      title: 'Combustión del magnesio en oxígeno',
      equation: '2Mg + O₂ → 2MgO',
      category: 'Oxidación exotérmica',
      summary:
        'El magnesio metálico arde con una llama blanca brillante al reaccionar con el oxígeno del aire, produciendo óxido de magnesio sólido.',
      narrationScript:
        'Al calentar magnesio en presencia de oxígeno, los átomos metálicos ceden dos electrones al oxígeno generando una luz blanca muy intensa. Como resultado cristaliza óxido de magnesio blanco con enlaces iónicos muy fuertes.',
      audioFile: 'magnesio.mp3',
      environmentMood: 'exothermic',
      apparatus: 'burner',
      flameColor: '#e0f2fe',
      highlightedElements: ['Mg', 'O'],
      phases: [
        {
          id: 'p1',
          label: '1. Calentamiento del magnesio',
          description: 'Mg metálico y O₂ se aproximan sobre la llama.',
          startProgress: 0,
          endProgress: 0.35,
        },
        {
          id: 'p2',
          label: '2. Ignición luminosa',
          description: 'Ruptura de O=O y oxidación rápida del magnesio.',
          startProgress: 0.35,
          endProgress: 0.7,
        },
        {
          id: 'p3',
          label: '3. Óxido de magnesio',
          description: 'Se forman unidades iónicas estables de MgO.',
          startProgress: 0.7,
          endProgress: 1,
        },
      ],
      molecules: [
        {
          id: 'mg-atom',
          name: 'Magnesio',
          formula: 'Mg',
          role: 'reactant',
          stage: 'before',
          atoms: [{ element: 'Mg', pos: [0, 0, 0], radius: 0.42 }],
          bonds: [],
          motion: { type: 'approach', startPos: [-1.9, 1.95, 0], endPos: [-0.35, 1.9, 0], speed: 1 },
        },
        {
          id: 'o2-mg',
          name: 'Oxígeno',
          formula: 'O₂',
          role: 'reactant',
          stage: 'before',
          atoms: [
            { element: 'O', pos: [-0.36, 0, 0] },
            { element: 'O', pos: [0.36, 0, 0] },
          ],
          bonds: [{ from: 0, to: 1, order: 2 }],
          motion: { type: 'approach', startPos: [1.9, 1.95, 0], endPos: [0.35, 1.9, 0], speed: 1 },
        },
        {
          id: 'mgo-1',
          name: 'Óxido de magnesio',
          formula: 'MgO',
          role: 'product',
          stage: 'after',
          atoms: [
            { element: 'Mg', pos: [-0.36, 0, 0], radius: 0.36 },
            { element: 'O', pos: [0.36, 0, 0], radius: 0.38 },
          ],
          bonds: [{ from: 0, to: 1, order: 2, ionic: true }],
          motion: { type: 'recede', startPos: [0, 1.9, 0], endPos: [-1.1, 2.4, 0.3], speed: 0.9 },
        },
        {
          id: 'mgo-2',
          name: 'Óxido de magnesio',
          formula: 'MgO',
          role: 'product',
          stage: 'after',
          atoms: [
            { element: 'Mg', pos: [-0.36, 0, 0], radius: 0.36 },
            { element: 'O', pos: [0.36, 0, 0], radius: 0.38 },
          ],
          bonds: [{ from: 0, to: 1, order: 2, ionic: true }],
          motion: { type: 'recede', startPos: [0, 1.9, 0], endPos: [1.1, 2.4, -0.3], speed: 0.9 },
        },
      ],
      particles: { type: 'sparks', color: '#f8fafc', count: 55, origin: [0, 1.5, 0], spread: 1.5 },
    }),
  },
  {
    keywords: /metano|combustion/i,
    build: () => ({ ...PRESET_SCENARIOS[0], id: `local-comb-${Date.now()}` }),
  },
  {
    keywords: /electrolisis/i,
    build: () => ({ ...PRESET_SCENARIOS[1], id: `local-elec-${Date.now()}` }),
  },
  {
    keywords: /cloruro de sodio|nacl|sal/i,
    build: () => ({ ...PRESET_SCENARIOS[2], id: `local-nacl-${Date.now()}` }),
  },
  {
    keywords: /amoniaco|haber|nh3/i,
    build: () => ({ ...PRESET_SCENARIOS[3], id: `local-nh3-${Date.now()}` }),
  },
];

function extractElementsFromPrompt(prompt: string, selectedElements: string[]): PeriodicElement[] {
  const found: PeriodicElement[] = [];
  const seen = new Set<string>();

  const addEl = (el: PeriodicElement | undefined) => {
    if (el && !seen.has(el.symbol)) {
      seen.add(el.symbol);
      found.push(el);
    }
  };

  for (const sym of selectedElements) {
    addEl(PERIODIC_ELEMENTS.find((e) => e.symbol.toLowerCase() === sym.toLowerCase()));
  }

  const norm = normalizeText(prompt);
  for (const el of PERIODIC_ELEMENTS) {
    if (norm.includes(normalizeText(el.name))) {
      addEl(el);
    }
  }

  const symbolTokens = prompt.match(/\b[A-Z][a-z]?\b/g) ?? [];
  for (const tok of symbolTokens) {
    addEl(PERIODIC_ELEMENTS.find((e) => e.symbol === tok));
  }

  if (found.length === 0) {
    addEl(PERIODIC_ELEMENTS.find((e) => e.symbol === 'C'));
    addEl(PERIODIC_ELEMENTS.find((e) => e.symbol === 'O'));
  }

  return found.slice(0, 4);
}

export function buildLocalChemistryScenario(
  prompt: string,
  selectedElements: string[],
): ChemistryScenario {
  const normalized = normalizeText(prompt);

  for (const entry of CURATED_SCENARIOS) {
    if (entry.keywords.test(normalized)) {
      return entry.build();
    }
  }

  const elements = extractElementsFromPrompt(prompt, selectedElements);
  const symbols = elements.map((e) => e.symbol);
  const isIonic =
    elements.some((e) => e.category === 'alkali-metal' || e.category === 'alkaline-earth') &&
    elements.some((e) => e.category === 'halogen' || e.category === 'nonmetal');

  const reactantMolecules: MoleculeSpec[] = elements.map((el, idx) => {
    const spreadX = elements.length === 1 ? 0 : -1.6 + (idx / (elements.length - 1)) * 3.2;
    return {
      id: `react-${el.symbol}-${idx}`,
      name: el.name,
      formula: el.symbol,
      role: 'reactant',
      stage: 'before',
      atoms: [{ element: el.symbol, pos: [0, 0, 0], radius: 0.38, color: el.cpkHex }],
      bonds: [],
      motion: {
        type: 'approach',
        startPos: [spreadX, 1.9, idx % 2 === 0 ? 0.35 : -0.35],
        endPos: [spreadX * 0.22, 1.9, 0],
        speed: 1,
      },
    };
  });

  const combinedAtoms = elements.map((el, idx) => {
    const angle = (idx / Math.max(1, elements.length)) * Math.PI * 2;
    const dist = elements.length === 1 ? 0 : 0.55;
    return {
      element: el.symbol,
      pos: [Math.cos(angle) * dist, 0, Math.sin(angle) * dist] as [number, number, number],
      radius: 0.35,
      color: el.cpkHex,
    };
  });

  const combinedBonds =
    elements.length > 1
      ? elements.slice(1).map((_, idx) => ({
          from: 0,
          to: idx + 1,
          order: 1 as const,
          ionic: isIonic,
        }))
      : [];

  const formula = symbols.join(elements.length > 1 ? '' : '');
  const equation =
    elements.length > 1 ? `${symbols.join(' + ')} → ${formula}` : `${symbols[0]} (modelo atómico)`;

  return {
    id: `local-custom-${Date.now()}`,
    title: prompt.trim().slice(0, 65),
    equation,
    category: isIonic ? 'Interacción iónica' : 'Dinámica molecular interactiva',
    summary: `Simulación tridimensional interactiva de ${elements.map((e) => e.name).join(' y ')}, mostrando la aproximación de los átomos y la formación de la estructura molecular resultante.`,
    narrationScript: `Exploramos el escenario solicitado con ${elements.map((e) => e.name).join(' y ')}. Los átomos se aproximan al centro del laboratorio, reorganizan sus electrones de valencia y forman una estructura ${isIonic ? 'iónica' : 'molecular'} estable en equilibrio.`,
    environmentMood: isIonic ? 'crystal' : 'neutral',
    apparatus: isIonic ? 'open_stage' : 'beaker',
    liquidColor: '#0ea5e9',
    highlightedElements: symbols,
    phases: [
      {
        id: 'p1',
        label: '1. Aproximación atómica',
        description: `Los átomos (${symbols.join(', ')}) ingresan a la zona de interacción.`,
        startProgress: 0,
        endProgress: 0.35,
      },
      {
        id: 'p2',
        label: '2. Interacción de valencia',
        description: 'Reordenamiento electrónico entre las especies químicas.',
        startProgress: 0.35,
        endProgress: 0.7,
      },
      {
        id: 'p3',
        label: '3. Estructura resultante',
        description: `Formación estable del sistema ${formula}.`,
        startProgress: 0.7,
        endProgress: 1,
      },
    ],
    molecules: [
      ...reactantMolecules,
      {
        id: 'product-combined',
        name: `Complejo ${formula}`,
        formula,
        role: 'product',
        stage: elements.length > 1 ? 'after' : 'always',
        atoms: combinedAtoms,
        bonds: combinedBonds,
        motion: {
          type: 'orbit',
          startPos: [0, 1.95, 0],
          endPos: [0, 1.95, 0],
          speed: 0.85,
        },
      },
    ],
    particles: {
      type: isIonic ? 'electrons' : 'bubbles',
      color: '#38bdf8',
      count: 34,
      origin: [0, 1.65, 0],
      spread: 1.4,
    },
  };
}
