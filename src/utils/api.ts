export function getApiUrl(path: string): string {
  const base = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return base ? `${base}${normalizedPath}` : normalizedPath;
}

export function getStaticAudioUrl(fileName: string): string {
  const base = import.meta.env.BASE_URL || '/';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  return `${normalizedBase}audio/${fileName}`;
}

export function pickBestSpanishVoice(voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  const spanishVoices = voices.filter((v) => v.lang.toLowerCase().startsWith('es'));
  if (spanishVoices.length === 0) return null;

  const scoreVoice = (v: SpeechSynthesisVoice): number => {
    const name = v.name.toLowerCase();
    let score = 0;
    if (/natural|neural|online|wavenet|studio/.test(name)) score += 60;
    if (/google/.test(name)) score += 45;
    if (/alvaro|dalia|elvira|jorge|paulina|monica|helena|tomas/.test(name)) score += 30;
    if (/es-es|es-mx|es_es|es_mx/i.test(v.lang)) score += 10;
    if (!v.localService) score += 15;
    return score;
  };

  return [...spanishVoices].sort((a, b) => scoreVoice(b) - scoreVoice(a))[0] ?? spanishVoices[0];
}
