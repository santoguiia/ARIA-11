import React, { useState } from 'react';
import { 
  X, 
  History, 
  Download, 
  FileText, 
  ShieldCheck, 
  Copy, 
  Check, 
  Hash, 
  Clock, 
  UserCheck, 
  Search,
  Filter,
  Fingerprint,
  Camera
} from 'lucide-react';
import { AuditLogEntry, AuditBlock, AuditChainVerification } from '../types';
import { verifyAuditChainIntegrity } from '../engine/auditLedger';

interface AuditTrailModalProps {
  isOpen: boolean;
  onClose: () => void;
  logs: AuditLogEntry[];
  onExportJSON: () => void;
  onExportTXT: () => void;
  auditBlocks?: AuditBlock[];
}

export const AuditTrailModal: React.FC<AuditTrailModalProps> = ({
  isOpen,
  onClose,
  logs,
  onExportJSON,
  onExportTXT,
  auditBlocks = []
}) => {
  const [copiedHash, setCopiedHash] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [verificationResult, setVerificationResult] = useState<AuditChainVerification | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);
  const [simulatedTamperActive, setSimulatedTamperActive] = useState(false);

  if (!isOpen) return null;

  const runChainVerification = async (tamperMode = simulatedTamperActive) => {
    setIsVerifying(true);
    try {
      const baseBlocks: AuditBlock[] = auditBlocks.length > 0
        ? auditBlocks.map(b => ({ ...b, payload: { ...b.payload } }))
        : [...logs].reverse().map((l, idx) => ({
            index: idx,
            timestamp: l.timestamp,
            action: l.action,
            user: l.operador,
            payload: {
              resumo: l.resumo,
              justifications: l.justifications,
              justificationsOrigins: l.justificationsOrigins,
              snapshot: l.snapshotData
            },
            previousHash: l.previousHash,
            hash: l.sha256Hash
          }));

      if (tamperMode && baseBlocks.length > 0) {
        const targetIdx = Math.min(1, baseBlocks.length - 1);
        baseBlocks[targetIdx] = {
          ...baseBlocks[targetIdx],
          payload: {
            ...baseBlocks[targetIdx].payload,
            resumo: '[ADULTERADO EM MEMÓRIA - TESTE STRIDE TAMPERING] Registro modificado indevidamente sem recálculo da raiz SHA-256'
          }
        };
      }

      const res = await verifyAuditChainIntegrity(baseBlocks);
      setVerificationResult(res);
    } catch (e: any) {
      setVerificationResult({
        isValid: false,
        totalBlocks: logs.length,
        details: `Erro durante verificação criptográfica: ${e.message}`,
        verifiedAt: new Date().toISOString(),
        executionMs: 0
      });
    } finally {
      setIsVerifying(false);
    }
  };

  const handleVerifyChain = () => runChainVerification(simulatedTamperActive);

  const handleToggleTamperSimulation = async () => {
    const nextTamper = !simulatedTamperActive;
    setSimulatedTamperActive(nextTamper);
    await runChainVerification(nextTamper);
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedHash(text);
    setTimeout(() => setCopiedHash(null), 2000);
  };

  const filteredLogs = logs.filter(l => 
    l.resumo.toLowerCase().includes(searchTerm.toLowerCase()) ||
    l.operador.toLowerCase().includes(searchTerm.toLowerCase()) ||
    l.sha256Hash.toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
      <div className="bg-slate-900 border border-slate-700 rounded-xl shadow-2xl w-full max-w-4xl max-h-[85vh] flex flex-col text-slate-100 overflow-hidden">
        
        {/* Header */}
        <div className="px-5 py-3.5 bg-slate-800 border-b border-slate-700 flex items-center justify-between">
          <div className="flex items-center space-x-2.5">
            <div className="p-1.5 rounded-lg bg-cyan-950 text-cyan-400 border border-cyan-800">
              <History className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-white flex items-center space-x-2">
                <span>Trilha de Auditoria & Imutabilidade Criptográfica</span>
                <span className="text-[10px] bg-slate-700 text-cyan-300 px-1.5 py-0.5 rounded font-mono border border-slate-600">
                  SHA-256 Ledger
                </span>
              </h2>
              <p className="text-xs text-slate-400">
                Registro encadeado de pré-lavratura cartorária em conformidade com o Provimento CNJ nº 149/2023.
              </p>
            </div>
          </div>

          <div className="flex items-center space-x-2">
            <button
              onClick={handleVerifyChain}
              disabled={isVerifying}
              className="inline-flex items-center space-x-1.5 px-3 py-1 bg-cyan-600 hover:bg-cyan-500 text-white font-semibold rounded text-xs shadow-xs transition-colors cursor-pointer disabled:opacity-50"
              title="Recalcula e valida todos os hashes SHA-256 (FIPS 180-4) da cadeia de blocos"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-cyan-200" />
              <span>{isVerifying ? 'Verificando...' : 'Verificar Cadeia SHA-256'}</span>
            </button>
            <button
              onClick={handleToggleTamperSimulation}
              disabled={isVerifying}
              className={`inline-flex items-center space-x-1.5 px-2.5 py-1 font-semibold rounded text-xs border transition-colors cursor-pointer ${
                simulatedTamperActive
                  ? 'bg-emerald-900/70 hover:bg-emerald-800 text-emerald-200 border-emerald-600'
                  : 'bg-rose-950/70 hover:bg-rose-900 text-rose-200 border-rose-700'
              }`}
              title="Simula ataque de Tampering (STRIDE) alterando 1 bloco sem recalcular a cadeia para demonstrar a detecção criptográfica"
            >
              <span>{simulatedTamperActive ? 'Restaurar Cadeia Íntegra' : 'Simular Adulteração (STRIDE)'}</span>
            </button>
            <button
              onClick={onExportJSON}
              className="inline-flex items-center space-x-1.5 px-2.5 py-1 bg-slate-700 hover:bg-slate-600 text-slate-200 rounded text-xs border border-slate-600 transition-colors"
              title="Exportar registros em formato JSON compatível com SQLite"
            >
              <Download className="w-3.5 h-3.5 text-cyan-400" />
              <span>Exportar JSON</span>
            </button>
            <button
              onClick={onExportTXT}
              className="inline-flex items-center space-x-1.5 px-2.5 py-1 bg-slate-700 hover:bg-slate-600 text-slate-200 rounded text-xs border border-slate-600 transition-colors"
              title="Exportar laudo técnico para arquivo texto (.txt)"
            >
              <FileText className="w-3.5 h-3.5 text-emerald-400" />
              <span>Laudo TXT</span>
            </button>
            <button
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-700 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Verification Result Banner if verified */}
        {verificationResult && (
          <div className={`px-5 py-3 border-b text-xs flex items-start justify-between ${
            verificationResult.isValid
              ? 'bg-emerald-950/60 border-emerald-700/80 text-emerald-200'
              : 'bg-rose-950/60 border-rose-700/80 text-rose-200'
          }`}>
            <div className="flex items-start space-x-2.5">
              <ShieldCheck className={`w-4 h-4 mt-0.5 shrink-0 ${verificationResult.isValid ? 'text-emerald-400' : 'text-rose-400'}`} />
              <div>
                <div className="font-bold">
                  {verificationResult.isValid ? 'Cadeia SHA-256 Válida & Íntegra' : 'Falha na Integridade da Cadeia'}
                </div>
                <div className="text-[11px] opacity-90 mt-0.5">
                  {verificationResult.details}
                </div>
                {verificationResult.latestHash && (
                  <div className="text-[10px] font-mono mt-1 opacity-75 truncate">
                    Último Hash: {verificationResult.latestHash} • Tempo: {verificationResult.executionMs}ms
                  </div>
                )}
              </div>
            </div>
            <button
              onClick={() => setVerificationResult(null)}
              className="text-slate-400 hover:text-white text-xs ml-4"
            >
              ✕
            </button>
          </div>
        )}

        {/* Filter bar */}
        <div className="px-5 py-2.5 bg-slate-900 border-b border-slate-800 flex items-center justify-between text-xs">
          <div className="relative w-72">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-2" />
            <input
              type="text"
              placeholder="Buscar por operador, hash ou termo..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full bg-slate-950 border border-slate-700 rounded pl-8 pr-2 py-1 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500"
            />
          </div>
          <div className="text-slate-400 text-[11px]">
            Total de eventos encadeados: <strong className="text-cyan-400">{logs.length}</strong>
          </div>
        </div>

        {/* Log list */}
        <div className="flex-1 overflow-y-auto p-5 space-y-3">
          {filteredLogs.length === 0 ? (
            <div className="text-center py-12 text-slate-500 text-xs">
              Nenhum registro de auditoria corresponde ao filtro.
            </div>
          ) : (
            filteredLogs.map((entry) => (
              <div
                key={entry.id}
                className="bg-slate-950 border border-slate-800 rounded-lg p-3.5 text-xs hover:border-slate-700 transition-colors"
              >
                {/* Header row */}
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center space-x-2">
                    <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                      entry.action === 'LAVRATURA_APROVADA'
                        ? 'bg-emerald-950 text-emerald-300 border border-emerald-800'
                        : entry.action === 'LAVRATURA_BLOQUEADA'
                        ? 'bg-rose-950 text-rose-300 border border-rose-800'
                        : entry.action === 'JUSTIFICATION_SUBMITTED'
                        ? 'bg-amber-950 text-amber-300 border border-amber-800'
                        : entry.action === 'BIOMETRIC_CAPTURE' || entry.action === 'SIGNATURE_ATTACHED'
                        ? 'bg-indigo-950 text-indigo-300 border border-indigo-700'
                        : 'bg-slate-800 text-slate-300 border border-slate-700'
                    }`}>
                      {entry.action === 'BIOMETRIC_CAPTURE' ? 'BIOMETRIA CAPTURADA' : entry.action}
                    </span>
                    <span className="font-semibold text-slate-200">{entry.resumo}</span>
                  </div>

                  <div className="flex items-center space-x-3 text-[11px] text-slate-400 font-mono">
                    <span className="flex items-center space-x-1">
                      <Clock className="w-3 h-3" />
                      <span>{entry.timestamp}</span>
                    </span>
                    <span className="flex items-center space-x-1 text-slate-300">
                      <UserCheck className="w-3 h-3 text-cyan-400" />
                      <span>{entry.operador}</span>
                    </span>
                  </div>
                </div>

                {/* Biometric Record Details & Thumbnail if present */}
                {entry.biometricRecord && (
                  <div className="mt-2.5 p-2.5 bg-slate-900 border border-indigo-900/60 rounded-lg flex items-start space-x-3">
                    <div className="relative shrink-0">
                      <img
                        src={entry.biometricRecord.imageBase64}
                        alt="Amostra biométrica"
                        className="w-14 h-14 object-contain rounded border border-indigo-500/40 bg-slate-950 shadow"
                      />
                    </div>
                    <div className="flex-1 min-w-0 text-[11px] space-y-1">
                      <div className="flex items-center space-x-2">
                        <span className="px-1.5 py-0.5 rounded bg-indigo-950 text-indigo-300 border border-indigo-700 font-bold text-[9px] flex items-center space-x-1">
                          <Fingerprint className="w-3 h-3" />
                          <span>{entry.biometricRecord.typeLabel}</span>
                        </span>
                        <span className="text-emerald-400 text-[10px] flex items-center space-x-1 font-semibold">
                          <ShieldCheck className="w-3 h-3" />
                          <span>Provimento CNJ nº 149/2023</span>
                        </span>
                      </div>
                      <div className="text-slate-300 truncate">
                        Declarante: <strong className="text-white uppercase">{entry.biometricRecord.declaranteNome}</strong>
                      </div>
                      <div className="text-[10px] text-indigo-300 font-mono truncate" title={entry.biometricRecord.sha256Hash}>
                        SHA-256 Selado: <span className="text-white">{entry.biometricRecord.sha256Hash}</span>
                      </div>
                    </div>
                  </div>
                )}

                {/* Justifications if any */}
                {entry.justifications && Object.keys(entry.justifications).length > 0 && (
                  <div className="mt-2 p-2 bg-amber-950/20 border border-amber-900/40 rounded text-[11px] text-amber-200">
                    <div className="font-bold text-[10px] uppercase text-amber-400 mb-1 flex items-center justify-between">
                      <span>Motivações Jurídicas Registradas pelo Operador:</span>
                      <span className="text-[9px] font-mono text-amber-300/80">Proveniência Auditada (Item ix)</span>
                    </div>
                    {Object.entries(entry.justifications).map(([ruleId, text]) => {
                      const origin = entry.justificationsOrigins?.[ruleId] || 'MANUAL_ESCREVENTE';
                      return (
                        <div key={ruleId} className="space-y-0.5 py-0.5 border-b border-amber-900/20 last:border-0">
                          <div className="flex items-center justify-between">
                            <span className="font-mono text-amber-300 font-semibold">{ruleId}: </span>
                            <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-slate-900 text-cyan-300 border border-slate-700">
                              Origem: {origin}
                            </span>
                          </div>
                          <div className="italic text-slate-200">"{text}"</div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Snapshot data */}
                {entry.snapshotData && (
                  <div className="mt-2 text-[11px] text-slate-400 flex items-center space-x-4 bg-slate-900/60 px-2 py-1 rounded">
                    <span>Falecido: <strong className="text-slate-200">{entry.snapshotData.nomeFalecido}</strong></span>
                    <span>CPF: <strong className="font-mono text-slate-200">{entry.snapshotData.cpf}</strong></span>
                    <span>DO: <strong className="font-mono text-slate-200">{entry.snapshotData.numeroDO}</strong></span>
                  </div>
                )}

                {/* Crypto hashes */}
                <div className="mt-2.5 pt-2 border-t border-slate-900 grid grid-cols-1 md:grid-cols-2 gap-2 text-[10px] font-mono text-slate-400">
                  <div className="flex items-center space-x-1.5 truncate">
                    <span className="text-slate-500">Hash Bloco:</span>
                    <span className="text-cyan-400 truncate">{entry.sha256Hash}</span>
                    <button
                      onClick={() => copyToClipboard(entry.sha256Hash)}
                      className="text-slate-500 hover:text-cyan-300 p-0.5"
                      title="Copiar Hash SHA-256"
                    >
                      {copiedHash === entry.sha256Hash ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                    </button>
                  </div>
                  <div className="flex items-center space-x-1.5 truncate">
                    <span className="text-slate-500">Hash Anterior:</span>
                    <span className="text-slate-400 truncate">{entry.previousHash}</span>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 bg-slate-800/80 border-t border-slate-700 flex items-center justify-between text-xs text-slate-400">
          <div className="flex items-center space-x-2">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <span>Encadeamento Criptográfico Local Ativo (Impedimento de Adulteração)</span>
          </div>
          <button
            onClick={onClose}
            className="px-4 py-1.5 bg-slate-700 hover:bg-slate-600 text-white rounded text-xs font-semibold transition-colors"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
};
