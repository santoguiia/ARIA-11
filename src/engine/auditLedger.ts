/**
 * ARIA Quality Gate - Trilha de Auditoria Criptográfica com Cadeia SHA-256
 * Projeto PoC REF-11 / INE5448 (UFSC)
 * 
 * Implementação em conformidade com Provimento CNJ nº 149/2023 (Art. 523 - Imutabilidade e Trilha de Auditoria)
 * Cada evento registral gera um bloco encadeado por SHA-256 criptográfico real.
 */

import { AuditBlock, AuditChainVerification } from '../types';

/**
 * Calcula o hash SHA-256 real (FIPS 180-4) para uma string
 * Suporta browser moderno (Web Crypto API) e ambiente de teste/servidor Node.js
 */
export async function computeRealSHA256(content: string): Promise<string> {
  const bytes = new TextEncoder().encode(content);
  const hash = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Cria a representação canônica serializada de um bloco para geração do hash
 */
export function serializeBlockForHashing(
  index: number,
  timestamp: string,
  action: string,
  user: string,
  payload: Record<string, any>,
  previousHash: string
): string {
  // Ordena as chaves do payload para hashing determinístico
  return JSON.stringify([index, timestamp, action, user, payload, previousHash], (_, value) =>
    value && typeof value === 'object' && !Array.isArray(value)
      ? Object.fromEntries(Object.keys(value).sort().map(key => [key, value[key]]))
      : value
  );
}

/**
 * Gera o bloco gênesis da trilha de auditoria
 */
export async function createGenesisBlock(systemName = 'ARIA Legal Quality Gate - PoC Acadêmica (INE5448/UFSC)'): Promise<AuditBlock> {
  const index = 0;
  const timestamp = new Date().toISOString();
  const action = 'SISTEMA_INICIALIZADO';
  const user = 'SISTEMA_ARIA_ON_DEVICE';
  const previousHash = '0000000000000000000000000000000000000000000000000000000000000000';
  const payload = {
    sistema: systemName,
    versao: '1.0.0-PoC',
    padrao: 'Provimento CNJ nº 149/2023 - Art. 523',
    algoritmo: 'SHA-256',
    autenticacao: 'IdRC - Sistema de Autenticação Eletrônica do Registro Civil (ICP-Brasil)'
  };

  const serialized = serializeBlockForHashing(index, timestamp, action, user, payload, previousHash);
  const hash = await computeRealSHA256(serialized);

  return {
    index,
    timestamp,
    action,
    user,
    payload,
    previousHash,
    hash
  };
}

/**
 * Anexa um novo bloco à cadeia de auditoria calculando o hash SHA-256 vinculado
 */
export async function appendAuditBlock(
  chain: AuditBlock[],
  action: string,
  user: string,
  payload: Record<string, any>
): Promise<{ chain: AuditBlock[]; newBlock: AuditBlock }> {
  const previousBlock = chain.length > 0 ? chain[chain.length - 1] : null;
  const previousHash = previousBlock ? previousBlock.hash : '0000000000000000000000000000000000000000000000000000000000000000';
  const index = chain.length;
  const timestamp = new Date().toISOString();

  const serialized = serializeBlockForHashing(index, timestamp, action, user, payload, previousHash);
  const hash = await computeRealSHA256(serialized);

  const newBlock: AuditBlock = {
    index,
    timestamp,
    action,
    user,
    payload,
    previousHash,
    hash
  };

  return {
    chain: [...chain, newBlock],
    newBlock
  };
}

/**
 * Validação formal da integridade da cadeia de blocos SHA-256
 * Detecta qualquer adulteração ou quebra de elo entre os blocos.
 */
export async function verifyAuditChainIntegrity(chain: AuditBlock[]): Promise<AuditChainVerification> {
  const startTime = Date.now();

  if (!chain || chain.length === 0) {
    return {
      isValid: false,
      totalBlocks: 0,
      details: 'A cadeia de blocos da trilha de auditoria está vazia.',
      verifiedAt: new Date().toISOString(),
      executionMs: Date.now() - startTime
    };
  }

  // Verifica o bloco Gênesis
  const genesis = chain[0];
  if (genesis.index !== 0 || genesis.previousHash !== '0000000000000000000000000000000000000000000000000000000000000000') {
    return {
      isValid: false,
      brokenIndex: 0,
      totalBlocks: chain.length,
      details: 'Falha no Bloco Gênesis: Índice ou previousHash incompatível com raiz de confiança.',
      verifiedAt: new Date().toISOString(),
      executionMs: Date.now() - startTime
    };
  }

  // Percorre e recalcula cada hash SHA-256
  for (let i = 0; i < chain.length; i++) {
    const current = chain[i];

    // Checa encadeamento com bloco anterior
    if (i > 0) {
      const prev = chain[i - 1];
      if (current.previousHash !== prev.hash) {
        return {
          isValid: false,
          brokenIndex: i,
          totalBlocks: chain.length,
          details: `Quebra de cadeia no Bloco #${i}: previousHash não coincide com o hash do Bloco #${i - 1} (${current.previousHash.slice(0, 10)}... ≠ ${prev.hash.slice(0, 10)}...).`,
          verifiedAt: new Date().toISOString(),
          executionMs: Date.now() - startTime
        };
      }
    }

    // Recalcula o hash do próprio bloco
    const serialized = serializeBlockForHashing(
      current.index,
      current.timestamp,
      current.action,
      current.user,
      current.payload,
      current.previousHash
    );
    const calculatedHash = await computeRealSHA256(serialized);

    if (current.index !== i || calculatedHash !== current.hash) {
      return {
        isValid: false,
        brokenIndex: i,
        totalBlocks: chain.length,
        details: `Adulteração detectada no Bloco #${i}: O payload ou metadados foram modificados. Hash gravado (${current.hash.slice(0, 12)}...) difere do hash recalculado (${calculatedHash.slice(0, 12)}...).`,
        verifiedAt: new Date().toISOString(),
        executionMs: Date.now() - startTime
      };
    }
  }

  return {
    isValid: true,
    totalBlocks: chain.length,
    rootHash: chain[0].hash,
    latestHash: chain[chain.length - 1].hash,
    details: `Cadeia de ${chain.length} blocos SHA-256 íntegra e sem adulterações. Todos os elos criptográficos verificados com sucesso.`,
    verifiedAt: new Date().toISOString(),
    executionMs: Date.now() - startTime
  };
}
