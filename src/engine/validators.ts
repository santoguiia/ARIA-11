/**
 * ARIA Quality Gate Engine - Funções Determinísticas de Validação
 * Módulo de validação em conformidade com Lei de Registros Públicos (Lei 6.015/73)
 * e Provimento CNJ nº 149/2023.
 */

export interface CPFValidationResult {
  valid: boolean;
  clean: string;
  error?: string;
  expectedCheckDigits?: string;
  suggestedValidCPF?: string;
  details?: {
    d1Calculated: number;
    d1Given: number;
    d2Calculated: number;
    d2Given: number;
  };
}

/**
 * Validação oficial do CPF (Cadastro de Pessoas Físicas)
 * Algoritmo dos dois dígitos verificadores em Módulo 11 (Ministério da Fazenda / Receita Federal).
 */
export function validateCPF(cpf: string): CPFValidationResult {
  if (!cpf) {
    return { valid: false, clean: '', error: 'CPF não informado' };
  }

  const clean = cpf.replace(/\D/g, '');

  if (clean.length !== 11) {
    return { valid: false, clean, error: `CPF deve possuir 11 dígitos numéricos (encontrados ${clean.length})` };
  }

  // Elimina CPFs com todos os dígitos iguais (ex: 111.111.111-11)
  if (/^(\d)\1{10}$/.test(clean)) {
    return { valid: false, clean, error: 'CPF inválido (sequência de 11 dígitos repetidos)' };
  }

  // Primeiro dígito verificador (pesos de 10 a 2)
  let soma1 = 0;
  for (let i = 0; i < 9; i++) {
    soma1 += parseInt(clean.charAt(i), 10) * (10 - i);
  }
  let resto1 = (soma1 * 10) % 11;
  if (resto1 === 10 || resto1 === 11) resto1 = 0;
  const d1Calculated = resto1;
  const d1Given = parseInt(clean.charAt(9), 10);

  // Segundo dígito verificador (pesos de 11 a 3 nos 9 primeiros dígitos, e peso 2 no primeiro dígito verificador calculado)
  let soma2 = 0;
  for (let i = 0; i < 9; i++) {
    soma2 += parseInt(clean.charAt(i), 10) * (11 - i);
  }
  soma2 += d1Calculated * 2;
  let resto2 = (soma2 * 10) % 11;
  if (resto2 === 10 || resto2 === 11) resto2 = 0;
  const d2Calculated = resto2;
  const d2Given = parseInt(clean.charAt(10), 10);

  const expectedCheckDigits = `${d1Calculated}${d2Calculated}`;
  const suggestedClean = clean.slice(0, 9) + expectedCheckDigits;
  const suggestedValidCPF = `${suggestedClean.slice(0, 3)}.${suggestedClean.slice(3, 6)}.${suggestedClean.slice(6, 9)}-${expectedCheckDigits}`;

  if (d1Given !== d1Calculated) {
    return { 
      valid: false, 
      clean, 
      error: `1º dígito verificador inconsistente (calculado: '${d1Calculated}', informado: '${d1Given}')`,
      expectedCheckDigits,
      suggestedValidCPF,
      details: { d1Calculated, d1Given, d2Calculated, d2Given }
    };
  }

  if (d2Given !== d2Calculated) {
    return { 
      valid: false, 
      clean, 
      error: `2º dígito verificador inconsistente (calculado: '${d2Calculated}', informado: '${d2Given}')`,
      expectedCheckDigits,
      suggestedValidCPF,
      details: { d1Calculated, d1Given, d2Calculated, d2Given }
    };
  }

  return { valid: true, clean };
}

/**
 * Formata CPF: 000.000.000-00
 */
export function formatCPF(cpf: string): string {
  const clean = cpf.replace(/\D/g, '');
  if (clean.length !== 11) return cpf;
  return clean.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4');
}

/**
 * Normaliza nomes para comparação (caixa alta, sem acentos, sem espaços duplos)
 */
export function normalizeName(name: string): string {
  if (!name) return '';
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Distância de Levenshtein para identificar divergências tipográficas em nomes
 */
export function levenshteinDistance(s1: string, s2: string): number {
  const a = normalizeName(s1);
  const b = normalizeName(s2);
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));

  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost
      );
    }
  }
  return dp[m][n];
}

/**
 * Similaridade entre dois nomes (0 a 1)
 */
export function nameSimilarity(s1: string, s2: string): number {
  const a = normalizeName(s1);
  const b = normalizeName(s2);
  if (a === b) return 1.0;
  const maxLen = Math.max(a.length, b.length);
  if (maxLen === 0) return 1.0;
  const dist = levenshteinDistance(a, b);
  return Math.max(0, 1 - dist / maxLen);
}

/**
 * Converte data string (YYYY-MM-DD ou DD/MM/YYYY) em objeto Date,
 * rejeitando estritamente anomalias de calendário (ex: 31/02, 29/02 em ano não bissexto).
 */
export function parseDate(dateStr: string): Date | null {
  if (!dateStr) return null;
  const trimmed = dateStr.trim();
  let year = 0;
  let month = 0;
  let day = 0;

  if (trimmed.includes('-')) {
    const parts = trimmed.split('-');
    if (parts.length !== 3) return null;
    year = parseInt(parts[0], 10);
    month = parseInt(parts[1], 10) - 1;
    day = parseInt(parts[2], 10);
  } else if (trimmed.includes('/')) {
    const parts = trimmed.split('/');
    if (parts.length !== 3) return null;
    day = parseInt(parts[0], 10);
    month = parseInt(parts[1], 10) - 1;
    year = parseInt(parts[2], 10);
  } else {
    return null;
  }

  if (isNaN(year) || isNaN(month) || isNaN(day) || month < 0 || month > 11 || day < 1 || day > 31) {
    return null;
  }

  const d = new Date(year, month, day);
  if (isNaN(d.getTime())) return null;

  // Validação estrita de overflow de dias no mês (rejeita 31/02, 30/02, etc.)
  if (d.getFullYear() !== year || d.getMonth() !== month || d.getDate() !== day) {
    return null;
  }

  return d;
}

/**
 * Calcula a idade na data do óbito
 */
export function calculateAge(birthStr: string, deathStr: string): number | null {
  const birth = parseDate(birthStr);
  const death = parseDate(deathStr);
  if (!birth || !death) return null;

  let age = death.getFullYear() - birth.getFullYear();
  const m = death.getMonth() - birth.getMonth();
  if (m < 0 || (m === 0 && death.getDate() < birth.getDate())) {
    age--;
  }
  return age;
}

/**
 * Validação de CRM (Conselho Regional de Medicina)
 */
export function validateCRM(crm: string): boolean {
  if (!crm) return false;
  const clean = crm.replace(/\D/g, '');
  return clean.length >= 4 && clean.length <= 7;
}

/**
 * Hash simples SHA-256 no browser para encadeamento da trilha de auditoria
 */
export async function computeHash(content: string): Promise<string> {
  try {
    if (typeof window !== 'undefined' && window.crypto && window.crypto.subtle) {
      const encoder = new TextEncoder();
      const data = encoder.encode(content);
      const hashBuffer = await window.crypto.subtle.digest('SHA-256', data);
      const hashArray = Array.from(new Uint8Array(hashBuffer));
      return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
    }
  } catch (e) {
    console.error('Crypto subtle failed, fallback to pseudo hash', e);
  }
  // Fallback determinístico
  let h = 0x811c9dc5;
  for (let i = 0; i < content.length; i++) {
    h ^= content.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return ('00000000' + (h >>> 0).toString(16)).slice(-8) + 'e89c3a2f89b1c7d6';
}
