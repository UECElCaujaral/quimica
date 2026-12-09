import express from 'express';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import type {
  ApparatusType,
  AtomSpec,
  ChemistryScenario,
  EnvironmentMood,
  MoleculeSpec,
  PrologueAct,
  PrologueChoreography,
  PrologueSubjectType,
  TimelinePhase,
} from './src/types/chemistry.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

const VALID_MOODS: EnvironmentMood[] = [
  'exothermic',
  'endothermic',
  'electrolysis',
  'acid_base',
  'crystal',
  'neutral',
];

const VALID_APPARATUS: ApparatusType[] = [
  'burner',
  'beaker',
  'electrodes',
  'flask',
  'catalyst',
  'open_stage',
];

const VALID_MOTION_TYPES = ['approach', 'recede', 'orbit', 'vibrate', 'rise', 'static'] as const;
const VALID_PARTICLE_TYPES = ['sparks', 'bubbles', 'electrons', 'heat', 'vapor', 'none'] as const;

function clamp(val: unknown, min: number, max: number, fallback: number): number {
  const n = typeof val === 'number' && Number.isFinite(val) ? val : fallback;
  return Math.max(min, Math.min(max, n));
}

function sanitizeVec3(val: unknown, bound = 4.5): [number, number, number] {
  if (!Array.isArray(val) || val.length < 3) return [0, 1.5, 0];
  return [
    clamp(val[0], -bound, bound, 0),
    clamp(val[1], -bound, bound, 1.5),
    clamp(val[2], -bound, bound, 0),
  ];
}

function sanitizeHexColor(val: unknown, fallback = '#38bdf8'): string {
  if (typeof val === 'string' && /^#[0-9a-fA-F]{6}$/.test(val.trim())) {
    return val.trim();
  }
  return fallback;
}

function sanitizeScenario(raw: Record<string, unknown>, promptFallback: string): ChemistryScenario {
  const mood = VALID_MOODS.includes(raw.environmentMood as EnvironmentMood)
    ? (raw.environmentMood as EnvironmentMood)
    : 'neutral';

  const apparatus = VALID_APPARATUS.includes(raw.apparatus as ApparatusType)
    ? (raw.apparatus as ApparatusType)
    : 'beaker';

  const rawMolecules = Array.isArray(raw.molecules) ? raw.molecules.slice(0, 12) : [];
  const molecules: MoleculeSpec[] = rawMolecules.map((mRaw, idx) => {
    const m = (mRaw && typeof mRaw === 'object' ? mRaw : {}) as Record<string, unknown>;
    const rawAtoms = Array.isArray(m.atoms) ? m.atoms.slice(0, 26) : [];
    const atoms: AtomSpec[] = rawAtoms.map((aRaw) => {
      const a = (aRaw && typeof aRaw === 'object' ? aRaw : {}) as Record<string, unknown>;
      return {
        element: typeof a.element === 'string' ? a.element.slice(0, 3) : 'C',
        pos: sanitizeVec3(a.pos, 2.2),
        radius: typeof a.radius === 'number' ? clamp(a.radius, 0.14, 0.7, 0.32) : undefined,
        color: typeof a.color === 'string' ? sanitizeHexColor(a.color, '#94a3b8') : undefined,
      };
    });

    if (atoms.length === 0) {
      atoms.push({ element: 'C', pos: [0, 0, 0] });
    }

    const rawBonds = Array.isArray(m.bonds) ? m.bonds.slice(0, 36) : [];
    const bonds = rawBonds
      .map((bRaw) => {
        const b = (bRaw && typeof bRaw === 'object' ? bRaw : {}) as Record<string, unknown>;
        const from = Math.floor(clamp(b.from, 0, atoms.length - 1, 0));
        const to = Math.floor(clamp(b.to, 0, atoms.length - 1, 0));
        const order = b.order === 2 || b.order === 3 ? b.order : 1;
        return {
          from,
          to,
          order: order as 1 | 2 | 3,
          ionic: Boolean(b.ionic),
        };
      })
      .filter((b) => b.from !== b.to);

    const motionObj = (m.motion && typeof m.motion === 'object' ? m.motion : {}) as Record<string, unknown>;
    const motionType = VALID_MOTION_TYPES.includes(motionObj.type as (typeof VALID_MOTION_TYPES)[number])
      ? (motionObj.type as MoleculeSpec['motion']['type'])
      : 'orbit';

    const role =
      m.role === 'reactant' || m.role === 'product' || m.role === 'catalyst' || m.role === 'structure'
        ? m.role
        : 'reactant';

    const stage = m.stage === 'before' || m.stage === 'after' || m.stage === 'always' ? m.stage : 'always';

    return {
      id: typeof m.id === 'string' ? m.id.slice(0, 40) : `mol-${idx}`,
      name: typeof m.name === 'string' ? m.name.slice(0, 60) : `Molécula ${idx + 1}`,
      formula: typeof m.formula === 'string' ? m.formula.slice(0, 30) : 'X',
      role,
      stage,
      atoms,
      bonds,
      motion: {
        type: motionType,
        startPos: sanitizeVec3(motionObj.startPos, 3.8),
        endPos: sanitizeVec3(motionObj.endPos ?? motionObj.startPos, 3.8),
        speed: clamp(motionObj.speed, 0.1, 3.0, 1.0),
      },
    };
  });

  const rawPhases = Array.isArray(raw.phases) ? raw.phases.slice(0, 5) : [];
  const phases: TimelinePhase[] =
    rawPhases.length >= 2
      ? rawPhases.map((pRaw, idx) => {
          const p = (pRaw && typeof pRaw === 'object' ? pRaw : {}) as Record<string, unknown>;
          return {
            id: typeof p.id === 'string' ? p.id.slice(0, 32) : `phase-${idx}`,
            label: typeof p.label === 'string' ? p.label.slice(0, 60) : `Fase ${idx + 1}`,
            description: typeof p.description === 'string' ? p.description.slice(0, 220) : '',
            startProgress: clamp(p.startProgress, 0, 1, idx / rawPhases.length),
            endProgress: clamp(p.endProgress, 0, 1, (idx + 1) / rawPhases.length),
          };
        })
      : [
          {
            id: 'init',
            label: 'Estado inicial',
            description: 'Los reactivos se estabilizan en la cámara experimental.',
            startProgress: 0,
            endProgress: 0.35,
          },
          {
            id: 'activation',
            label: 'Energía de activación',
            description: 'Colisión molecular y reorganización de enlaces químicos.',
            startProgress: 0.35,
            endProgress: 0.7,
          },
          {
            id: 'products',
            label: 'Productos finales',
            description: 'Formación estable de las nuevas estructuras moleculares.',
            startProgress: 0.7,
            endProgress: 1,
          },
        ];

  const pObj = (raw.particles && typeof raw.particles === 'object' ? raw.particles : {}) as Record<string, unknown>;
  const particleType = VALID_PARTICLE_TYPES.includes(pObj.type as (typeof VALID_PARTICLE_TYPES)[number])
    ? (pObj.type as ChemistryScenario['particles']['type'])
    : 'bubbles';

  const highlightedElements = Array.isArray(raw.highlightedElements)
    ? raw.highlightedElements
        .filter((e): e is string => typeof e === 'string')
        .map((e) => e.slice(0, 3))
        .slice(0, 12)
    : [];

  return {
    id: `ai-${Date.now()}`,
    title: typeof raw.title === 'string' ? raw.title.slice(0, 90) : promptFallback.slice(0, 70),
    equation: typeof raw.equation === 'string' ? raw.equation.slice(0, 100) : 'A + B → AB',
    category: typeof raw.category === 'string' ? raw.category.slice(0, 50) : 'Simulación química',
    summary:
      typeof raw.summary === 'string'
        ? raw.summary.slice(0, 500)
        : 'Escenario tridimensional generado con dinámica molecular interactiva.',
    narrationScript:
      typeof raw.narrationScript === 'string'
        ? raw.narrationScript.slice(0, 1000)
        : 'Observamos la transformación molecular paso a paso en el laboratorio tridimensional.',
    environmentMood: mood,
    apparatus,
    liquidColor: sanitizeHexColor(raw.liquidColor, '#0ea5e9'),
    flameColor: sanitizeHexColor(raw.flameColor, '#f97316'),
    highlightedElements,
    phases,
    molecules,
    particles: {
      type: particleType,
      color: sanitizeHexColor(pObj.color, '#38bdf8'),
      count: Math.floor(clamp(pObj.count, 0, 75, 40)),
      origin: sanitizeVec3(pObj.origin, 2.5),
      spread: clamp(pObj.spread, 0.3, 3.2, 1.5),
    },
  };
}

const SYSTEM_PROMPT = `Eres un profesor experto de química computacional y director visual 3D.
Tu tarea es convertir cualquier escenario químico escrito por el usuario en un plano JSON estructurado y científicamente preciso para renderizarlo en tiempo real en Three.js (optimizado para PCs sencillas).

Responde ÚNICAMENTE con un objeto JSON válido (sin markdown, sin texto extra) con esta estructura exacta:
{
  "title": "Título claro y atractivo en español (máx 60 caracteres)",
  "equation": "Ecuación química balanceada con subíndices unicode (ej. CH₄ + 2O₂ → CO₂ + 2H₂O)",
  "category": "Categoría breve (ej. Combustión exotérmica, Enlace iónico, Electroquímica)",
  "summary": "Explicación científica clara en español de 2 a 3 frases.",
  "narrationScript": "Guion hablado en español con tono documental estilo Kurzgesagt: cálido, claro, fascinante y pausado (65 a 95 palabras, SIN símbolos raros, markdown ni asteriscos, pronunciando los nombres químicos completos como metano, oxígeno, dióxido de carbono), explicando con asombro qué ocurre en la escena 3D, cómo interactúan los átomos, la energía involucrada y el resultado final.",
  "environmentMood": "exothermic | endothermic | electrolysis | acid_base | crystal | neutral",
  "apparatus": "burner | beaker | electrodes | flask | catalyst | open_stage",
  "liquidColor": "#hex (si usa beaker, flask o electrodes)",
  "flameColor": "#hex (si usa burner)",
  "highlightedElements": ["C", "H", "O"],
  "phases": [
    { "id": "p1", "label": "Reactivos iniciales", "description": "Descripción breve", "startProgress": 0, "endProgress": 0.35 },
    { "id": "p2", "label": "Estado de transición", "description": "Descripción breve", "startProgress": 0.35, "endProgress": 0.7 },
    { "id": "p3", "label": "Productos estables", "description": "Descripción breve", "startProgress": 0.7, "endProgress": 1 }
  ],
  "molecules": [
    {
      "id": "m1",
      "name": "Nombre en español",
      "formula": "Fórmula",
      "role": "reactant | product | catalyst | structure",
      "stage": "before | after | always",
      "atoms": [
        { "element": "C", "pos": [0, 0, 0] },
        { "element": "H", "pos": [0.55, 0.55, 0.55] }
      ],
      "bonds": [
        { "from": 0, "to": 1, "order": 1, "ionic": false }
      ],
      "motion": {
        "type": "approach | recede | orbit | vibrate | rise | static",
        "startPos": [-2.2, 1.8, 0],
        "endPos": [-0.3, 1.8, 0],
        "speed": 1.0
      }
    }
  ],
  "particles": {
    "type": "sparks | bubbles | electrons | heat | vapor | none",
    "color": "#hex",
    "count": 42,
    "origin": [0, 1.3, 0],
    "spread": 1.4
  }
}

Reglas espaciales importantes:
- El laboratorio tiene la mesa en Y = 0, el aparato ocupa aproximadamente X:[-1.8..1.8], Y:[0..2.2], Z:[-1.8..1.8].
- Coloca las moléculas principales entre Y = 1.2 y Y = 3.0 y X entre -2.8 y 2.8 para que queden perfectamente visibles y centradas sobre el aparato.
- Usa geometrías moleculares reales (tetraédrica, angular 104.5° para agua, lineal 180° para CO₂, hexagonal para benceno, cúbica para red de NaCl).
- Incluye reactivos con "stage": "before" y "motion.type": "approach" convergiendo hacia el centro, y productos con "stage": "after" saliendo o formándose desde el centro ("recede" o "rise"), O usa "always" para estructuras cristalinas o modelos estables.
- Limita átomos por molécula a <= 18 y partículas <= 65 para fluidez en PCs antiguas.`;

function extractJsonObject(rawText: string): Record<string, unknown> {
  const trimmed = rawText.trim();
  const withoutFence = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    return JSON.parse(withoutFence) as Record<string, unknown>;
  } catch {
    const firstBrace = withoutFence.indexOf('{');
    const lastBrace = withoutFence.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(withoutFence.slice(firstBrace, lastBrace + 1)) as Record<string, unknown>;
    }
    throw new Error('La respuesta de IA no contenía un JSON válido.');
  }
}

function collectEnvApiKeys(primaryVar: string, pluralVar: string): string[] {
  const keys: string[] = [];
  const seen = new Set<string>();

  const addCandidate = (raw: string | undefined) => {
    if (!raw) return;
    for (const part of raw.split(/[,;\n\r\s]+/)) {
      const cleaned = part.trim().replace(/^["']|["']$/g, '');
      if (
        !cleaned ||
        cleaned === 'MY_GEMINI_API_KEY' ||
        /^MY_.*_KEY$/i.test(cleaned) ||
        /^YOUR_.*_KEY$/i.test(cleaned)
      ) {
        continue;
      }
      if (!seen.has(cleaned)) {
        seen.add(cleaned);
        keys.push(cleaned);
      }
    }
  };

  addCandidate(process.env[primaryVar]);
  addCandidate(process.env[pluralVar]);

  const numberedPrefix = `${primaryVar}_`;
  const numberedEntries = Object.keys(process.env)
    .filter((name) => new RegExp(`^${primaryVar}_\\d+$`).test(name))
    .sort((a, b) => {
      const na = Number(a.slice(numberedPrefix.length));
      const nb = Number(b.slice(numberedPrefix.length));
      return na - nb;
    });

  for (const envName of numberedEntries) {
    addCandidate(process.env[envName]);
  }

  // Also allow suffix variants like GROQ_API_KEY_BACKUP or ELEVENLABS_API_KEY_ALT
  const extraEntries = Object.keys(process.env)
    .filter(
      (name) =>
        name.startsWith(numberedPrefix) &&
        !new RegExp(`^${primaryVar}_\\d+$`).test(name),
    )
    .sort();

  for (const envName of extraEntries) {
    addCandidate(process.env[envName]);
  }

  return keys;
}

function getGroqApiKeys(): string[] {
  return collectEnvApiKeys('GROQ_API_KEY', 'GROQ_API_KEYS');
}

function getElevenLabsApiKeys(): string[] {
  return collectEnvApiKeys('ELEVENLABS_API_KEY', 'ELEVENLABS_API_KEYS');
}

const GROQ_PREFERRED_ORDER = [
  'llama-3.3-70b-versatile',
  'meta-llama/llama-4-maverick-17b-128e-instruct',
  'meta-llama/llama-4-scout-17b-16e-instruct',
  'openai/gpt-oss-120b',
  'qwen/qwen3-32b',
  'llama-3.1-8b-instant',
  'openai/gpt-oss-20b',
  'llama3-70b-8192',
  'llama3-8b-8192',
];

const cachedGroqModelsByKey = new Map<string, { models: string[]; fetchedAt: number }>();

async function getGroqCandidateModels(apiKey: string): Promise<string[]> {
  const now = Date.now();
  const cached = cachedGroqModelsByKey.get(apiKey);
  if (cached && now - cached.fetchedAt < 10 * 60 * 1000) {
    return cached.models;
  }

  try {
    const res = await fetch('https://api.groq.com/openai/v1/models', {
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    if (!res.ok) {
      return GROQ_PREFERRED_ORDER;
    }
    const payload = (await res.json()) as { data?: Array<{ id?: string; active?: boolean }> };
    const available = (payload.data ?? [])
      .filter((m) => typeof m.id === 'string' && m.active !== false)
      .map((m) => m.id as string)
      .filter((id) => !/whisper|tts|orpheus|guard|safeguard|embed/i.test(id));

    if (available.length === 0) {
      return GROQ_PREFERRED_ORDER;
    }

    const sorted = [...available].sort((a, b) => {
      const ia = GROQ_PREFERRED_ORDER.indexOf(a);
      const ib = GROQ_PREFERRED_ORDER.indexOf(b);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a.localeCompare(b);
    });

    cachedGroqModelsByKey.set(apiKey, { models: sorted, fetchedAt: now });
    return sorted;
  } catch {
    return GROQ_PREFERRED_ORDER;
  }
}

async function callGroqChat(
  apiKey: string,
  model: string,
  systemPrompt: string,
  userMessage: string,
  useJsonFormat: boolean,
  temperature = 0.35,
  maxTokens = 2200,
): Promise<Record<string, unknown>> {
  const body: Record<string, unknown> = {
    model,
    temperature,
    max_tokens: maxTokens,
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userMessage },
    ],
  };
  if (useJsonFormat) {
    body.response_format = { type: 'json_object' };
  }

  const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    const err = new Error(`Groq API error ${response.status} (${model}): ${errText.slice(0, 200)}`);
    (err as Error & { status?: number }).status = response.status;
    throw err;
  }

  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = data.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error(`Empty response from Groq (${model})`);
  }

  return extractJsonObject(content);
}

async function callGroqWithFailover(
  systemPrompt: string,
  userMessage: string,
  options?: { temperature?: number; maxTokens?: number; maxModelsPerKey?: number },
): Promise<Record<string, unknown>> {
  const apiKeys = getGroqApiKeys();
  if (apiKeys.length === 0) {
    throw new Error('MISSING_GROQ_KEY');
  }

  const temperature = options?.temperature ?? 0.35;
  const maxTokens = options?.maxTokens ?? 2200;
  const maxModelsPerKey = options?.maxModelsPerKey ?? 4;

  let lastError: unknown = null;

  for (let keyIndex = 0; keyIndex < apiKeys.length; keyIndex++) {
    const apiKey = apiKeys[keyIndex];
    const candidates = await getGroqCandidateModels(apiKey);

    for (const model of candidates.slice(0, maxModelsPerKey)) {
      try {
        return await callGroqChat(apiKey, model, systemPrompt, userMessage, true, temperature, maxTokens);
      } catch (err) {
        const status = (err as Error & { status?: number }).status;
        if (status === 400) {
          // Retry without response_format in case the selected model dislikes json_object
          try {
            return await callGroqChat(
              apiKey,
              model,
              systemPrompt,
              userMessage,
              false,
              temperature,
              maxTokens,
            );
          } catch (retryErr) {
            lastError = retryErr;
            continue;
          }
        }
        lastError = err;
        // On auth/quota/rate-limit error for this key, switch immediately to the next key
        if (status === 401 || status === 402 || status === 403 || status === 429) {
          console.warn(
            `Groq key #${keyIndex + 1} unavailable (HTTP ${status}), failing over if another key exists.`,
          );
          break;
        }
      }
    }
  }

  throw lastError instanceof Error ? lastError : new Error('All Groq keys and models failed');
}

async function generateWithGroq(prompt: string, selectedElements: string[]): Promise<Record<string, unknown>> {
  const userMessage =
    selectedElements.length > 0
      ? `Escenario solicitado: "${prompt}". Elementos seleccionados en la tabla periódica: ${selectedElements.join(', ')}.`
      : `Escenario solicitado: "${prompt}".`;

  return callGroqWithFailover(SYSTEM_PROMPT, userMessage, {
    temperature: 0.35,
    maxTokens: 2200,
    maxModelsPerKey: 4,
  });
}

async function generateWithGemini(prompt: string, selectedElements: string[]): Promise<Record<string, unknown>> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('MISSING_GEMINI_KEY');
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const userMessage =
    selectedElements.length > 0
      ? `Escenario solicitado: "${prompt}". Elementos seleccionados en la tabla periódica: ${selectedElements.join(', ')}.`
      : `Escenario solicitado: "${prompt}".`;

  const candidateModels = ['gemini-4-hydrogen', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'];
  let lastError: unknown = null;

  for (const model of candidateModels) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: userMessage,
        config: {
          systemInstruction: SYSTEM_PROMPT,
          responseMimeType: 'application/json',
        },
      });

      const text = response.text;
      if (!text) {
        throw new Error(`Empty response from Gemini (${model})`);
      }

      return extractJsonObject(text);
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      // Try next candidate only if model was not found / unsupported
      if (/404|NOT_FOUND|no longer available/i.test(msg)) {
        continue;
      }
      throw err;
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Gemini scenario generation failed');
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));
  app.use('/api', (req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') {
      return res.sendStatus(204);
    }
    return next();
  });

  app.get('/api/capabilities', (_req, res) => {
    const groqKeys = getGroqApiKeys();
    const elevenLabsKeys = getElevenLabsApiKeys();
    res.json({
      hasGroq: groqKeys.length > 0,
      groqKeyCount: groqKeys.length,
      hasElevenLabs: elevenLabsKeys.length > 0,
      elevenLabsKeyCount: elevenLabsKeys.length,
      hasGemini: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
    });
  });

  app.post('/api/chemistry-scenario', async (req, res) => {
    try {
      const body = req.body as { prompt?: unknown; selectedElements?: unknown };
      const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';

      if (!prompt || prompt.length < 3 || prompt.length > 600) {
        return res.status(400).json({
          error: 'Escribe un escenario químico válido (entre 3 y 600 caracteres).',
        });
      }

      const selectedElements = Array.isArray(body.selectedElements)
        ? body.selectedElements.filter((s): s is string => typeof s === 'string').slice(0, 8)
        : [];

      let rawJson: Record<string, unknown> | null = null;
      let provider = 'groq';

      if (getGroqApiKeys().length > 0) {
        try {
          rawJson = await generateWithGroq(prompt, selectedElements);
        } catch (groqErr) {
          console.warn('All Groq keys failed, attempting Gemini fallback:', groqErr);
        }
      }

      if (!rawJson) {
        provider = 'gemini';
        rawJson = await generateWithGemini(prompt, selectedElements);
      }

      const scenario = sanitizeScenario(rawJson, prompt);
      return res.json({ scenario, provider });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Error generando escenario';
      console.error('Scenario generation error:', message);
      return res.status(503).json({
        error:
          'No se pudo conectar con la IA de química. Verifica GROQ_API_KEY o GEMINI_API_KEY en los secretos del proyecto.',
      });
    }
  });

  app.post('/api/prologue-animation', async (_req, res) => {
    const PROLOGUE_SYSTEM_PROMPT = `Eres director de animación científica estilo Kurzgesagt - In a Nutshell.
Crea una coreografía animada 2D y 3D en 4 actos secuenciales (de tStart=0 a tEnd=1) junto con un guion narrado en español que explique la Tabla Periódica antes de entrar al simulador químico 3D.

Responde ÚNICAMENTE con JSON válido con esta estructura exacta:
{
  "narrationScript": "Guion narrado en español estilo Kurzgesagt (65 a 90 palabras, cálido, claro, fascinante, SIN símbolos raros ni markdown) explicando cómo la tabla periódica organiza los 118 elementos del universo por protones, electrones, metales, no metales y gases nobles, invitando al laboratorio 3D.",
  "acts": [
    {
      "id": "act-1",
      "tStart": 0,
      "tEnd": 0.25,
      "subjectType": "fusion_star",
      "skyTop": "#060B24",
      "skyBottom": "#132257",
      "accentColor": "#FFB830",
      "glowColor": "#FF4E6A",
      "cameraPos": [0, 0.3, 10.8],
      "highlightedCategory": "all",
      "ringCount": 3,
      "cometCount": 4,
      "spinSpeed": 0.9,
      "particleCount": 36
    }
  ]
}

Reglas:
- Devuelve exactamente 4 actos cubriendo [0..0.25], [0.25..0.52], [0.52..0.78], [0.78..1.0].
- Usa exactamente estos subjectType válidos: "fusion_star", "bohr_atom", "periodic_wall", "planet_molecules", "reaction_burst". Incluye "periodic_wall" en el acto 2 o 3 para mostrar los 118 elementos.
- Usa exactamente estos highlightedCategory válidos: "all", "alkali-metal", "transition-metal", "nonmetal", "noble-gas".
- Colores vibrantes estilo Kurzgesagt (índigo oscuro, cian eléctrico #00C8FF, coral #FF4E6A, ámbar #FFB830, esmeralda #3EF0A8, violeta #B77CFF).`;

    const VALID_SUBJECTS: PrologueSubjectType[] = [
      'fusion_star',
      'bohr_atom',
      'periodic_wall',
      'planet_molecules',
      'reaction_burst',
    ];
    const VALID_CATS: PrologueAct['highlightedCategory'][] = [
      'all',
      'alkali-metal',
      'transition-metal',
      'nonmetal',
      'noble-gas',
    ];

    const defaultChoreography: PrologueChoreography = {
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

    try {
      let rawJson: Record<string, unknown> | null = null;
      if (getGroqApiKeys().length > 0) {
        try {
          rawJson = await callGroqWithFailover(
            PROLOGUE_SYSTEM_PROMPT,
            'Genera un prólogo animado 2D y 3D creativo estilo Kurzgesagt sobre la tabla periódica y los elementos químicos.',
            { temperature: 0.55, maxTokens: 1400, maxModelsPerKey: 3 },
          );
        } catch (groqErr) {
          console.warn('Prologue Groq failover exhausted, trying Gemini fallback:', groqErr);
          rawJson = null;
        }
      }

      if (!rawJson && process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY') {
        try {
          const ai = new GoogleGenAI({
            apiKey: process.env.GEMINI_API_KEY,
            httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
          });
          for (const model of ['gemini-4-hydrogen', 'gemini-3.5-flash-lite']) {
            try {
              const r = await ai.models.generateContent({
                model,
                contents:
                  'Genera un prólogo animado 2D y 3D creativo estilo Kurzgesagt sobre la tabla periódica.',
                config: {
                  systemInstruction: PROLOGUE_SYSTEM_PROMPT,
                  responseMimeType: 'application/json',
                },
              });
              if (r.text) {
                rawJson = extractJsonObject(r.text);
                break;
              }
            } catch {
              continue;
            }
          }
        } catch {
          rawJson = null;
        }
      }

      if (!rawJson) {
        return res.json({ choreography: defaultChoreography, source: 'preset' });
      }

      const rawActs = Array.isArray(rawJson.acts) ? rawJson.acts.slice(0, 5) : [];
      const acts: PrologueAct[] =
        rawActs.length >= 3
          ? rawActs.map((aRaw, idx) => {
              const a = (aRaw && typeof aRaw === 'object' ? aRaw : {}) as Record<string, unknown>;
              const def = defaultChoreography.acts[idx % defaultChoreography.acts.length];
              const sub = VALID_SUBJECTS.includes(a.subjectType as PrologueSubjectType)
                ? (a.subjectType as PrologueSubjectType)
                : def.subjectType;
              const cat = VALID_CATS.includes(a.highlightedCategory as PrologueAct['highlightedCategory'])
                ? (a.highlightedCategory as PrologueAct['highlightedCategory'])
                : def.highlightedCategory;
              const cam = Array.isArray(a.cameraPos) && a.cameraPos.length >= 3
                ? ([
                    clamp(a.cameraPos[0], -3.5, 3.5, def.cameraPos[0]),
                    clamp(a.cameraPos[1], -1.5, 2.5, def.cameraPos[1]),
                    clamp(a.cameraPos[2], 8.5, 13.5, def.cameraPos[2]),
                  ] as [number, number, number])
                : def.cameraPos;
              return {
                id: typeof a.id === 'string' ? a.id.slice(0, 20) : `act-${idx + 1}`,
                tStart: idx === 0 ? 0 : idx / rawActs.length,
                tEnd: idx === rawActs.length - 1 ? 1 : (idx + 1) / rawActs.length,
                subjectType: sub,
                skyTop: sanitizeHexColor(a.skyTop, def.skyTop),
                skyBottom: sanitizeHexColor(a.skyBottom, def.skyBottom),
                accentColor: sanitizeHexColor(a.accentColor, def.accentColor),
                glowColor: sanitizeHexColor(a.glowColor, def.glowColor),
                cameraPos: cam,
                highlightedCategory: cat,
                ringCount: Math.floor(clamp(a.ringCount, 2, 5, def.ringCount)),
                cometCount: Math.floor(clamp(a.cometCount, 2, 7, def.cometCount)),
                spinSpeed: clamp(a.spinSpeed, 0.4, 2.0, def.spinSpeed),
                particleCount: Math.floor(clamp(a.particleCount, 15, 55, def.particleCount)),
              };
            })
          : defaultChoreography.acts;

      const narrationScript =
        typeof rawJson.narrationScript === 'string' && rawJson.narrationScript.trim().length > 30
          ? rawJson.narrationScript.trim().slice(0, 1000)
          : defaultChoreography.narrationScript;

      return res.json({
        choreography: { narrationScript, acts },
        source: 'ai',
      });
    } catch {
      return res.json({ choreography: defaultChoreography, source: 'preset' });
    }
  });

  app.post('/api/tts', async (req, res) => {
    try {
      const apiKeys = getElevenLabsApiKeys();
      if (apiKeys.length === 0) {
        return res.status(503).json({
          fallback: true,
          error: 'Ninguna clave ELEVENLABS_API_KEY configurada en las variables de entorno del servidor.',
        });
      }

      const body = req.body as { text?: unknown; voiceId?: unknown };
      const text = typeof body.text === 'string' ? body.text.trim() : '';
      if (!text || text.length > 1500) {
        return res.status(400).json({ error: 'Texto inválido para narración.' });
      }

      // Warm, calm, resonant documentary narrator voice (George, Kurzgesagt-style) validated strictly against allowlist regex
      const rawVoice = typeof body.voiceId === 'string' ? body.voiceId.trim() : 'JBFqnCBsd6RMkjVDRZzb';
      const primaryVoiceId = /^[a-zA-Z0-9_-]{8,64}$/.test(rawVoice) ? rawVoice : 'JBFqnCBsd6RMkjVDRZzb';
      const voiceCandidates =
        primaryVoiceId === 'JBFqnCBsd6RMkjVDRZzb'
          ? ['JBFqnCBsd6RMkjVDRZzb', 'onwK4e9ZLuTAKqWW03F9']
          : [primaryVoiceId, 'JBFqnCBsd6RMkjVDRZzb'];

      let elevenResponse: Response | null = null;
      for (let keyIndex = 0; keyIndex < apiKeys.length; keyIndex++) {
        const apiKey = apiKeys[keyIndex];

        for (const candidateVoice of voiceCandidates) {
          try {
            const attempt = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${candidateVoice}`, {
              method: 'POST',
              headers: {
                'xi-api-key': apiKey,
                'Content-Type': 'application/json',
                Accept: 'audio/mpeg',
              },
              body: JSON.stringify({
                text,
                model_id: 'eleven_multilingual_v2',
                voice_settings: {
                  stability: 0.56,
                  similarity_boost: 0.8,
                  style: 0.3,
                  use_speaker_boost: true,
                },
              }),
            });

            if (attempt.ok) {
              elevenResponse = attempt;
              break;
            }

            const errText = await attempt.text().catch(() => '');
            console.warn(
              `ElevenLabs key #${keyIndex + 1} error ${attempt.status} (${candidateVoice}): ${errText.slice(0, 180)}`,
            );

            // Key-level failure (auth, quota, payment, rate-limit): move straight to next API key
            if (
              attempt.status === 401 ||
              attempt.status === 402 ||
              attempt.status === 403 ||
              attempt.status === 429
            ) {
              break;
            }
          } catch (keyErr) {
            console.warn(`ElevenLabs key #${keyIndex + 1} request failed:`, keyErr);
            break;
          }
        }

        if (elevenResponse) {
          break;
        }
      }

      if (!elevenResponse) {
        return res.status(503).json({
          fallback: true,
          error: 'Todas las claves de ElevenLabs devolvieron error. Usando síntesis de voz del navegador.',
        });
      }

      const arrayBuffer = await elevenResponse.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);
      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('Content-Length', buffer.length);
      res.setHeader('Cache-Control', 'no-store');
      return res.send(buffer);
    } catch (err) {
      console.error('TTS route error:', err);
      return res.status(503).json({
        fallback: true,
        error: 'No se pudo generar audio con ElevenLabs.',
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Química 3D Lab server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
