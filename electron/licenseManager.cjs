/**
 * ARIA Desktop - Gerenciador de Licenciamento SaaS Local-First
 * Modelo Seat-Based Criptográfico com Validação Assimétrica Ed25519 Offline
 * Identificação de hardware (Machine Fingerprint via node-machine-id + SHA-256)
 * Somente verificação. A carência é definida pelo emissor.
 */

const crypto = require('crypto');
const os = require('os');
const path = require('path');
const fs = require('fs');

const pem = fs.readFileSync(path.join(__dirname, 'license-public.pem'), 'utf8').trim();
if (!/^-----BEGIN PUBLIC KEY-----\r?\n[A-Za-z0-9+/=]+\r?\n-----END PUBLIC KEY-----$/.test(pem)) {
  throw new Error('Esperada somente uma chave pública SPKI.');
}
const SAAS_ED25519_PUBLIC_KEY = crypto.createPublicKey(pem);
if (SAAS_ED25519_PUBLIC_KEY.asymmetricKeyType !== 'ed25519') throw new Error('Chave pública inválida.');
const DAY = 86400000;

function isInstant(value) {
  return typeof value === 'string' && Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString() === value;
}

// Níveis de Licenciamento
const LICENSE_TIERS = {
  BASIC: {
    code: 'BASIC',
    label: 'ARIA Básico (Quality Gate OPA)',
    features: ['OPA_DETERMINISTIC_RULES', 'MANUAL_EDIT', 'EXPORT_TXT_JSON', 'AUDIT_TRAIL']
  },
  PRO_AI: {
    code: 'PRO_AI',
    label: 'ARIA Pro AI (Copiloto LLM Local Embutido)',
    features: [
      'OPA_DETERMINISTIC_RULES',
      'MANUAL_EDIT',
      'EXPORT_TXT_JSON',
      'AUDIT_TRAIL',
      'LOCAL_LLM_QWEN_JUSTIFICATIONS',
      'LOCAL_LLM_MINUTA_DRAFTING',
      'EXPLAINABILITY_AI'
    ]
  },
  ENTERPRISE_MTLS: {
    code: 'ENTERPRISE_MTLS',
    label: 'ARIA Enterprise (mTLS Federado + Copiloto AI)',
    features: [
      'OPA_DETERMINISTIC_RULES',
      'MANUAL_EDIT',
      'EXPORT_TXT_JSON',
      'AUDIT_TRAIL',
      'LOCAL_LLM_QWEN_JUSTIFICATIONS',
      'LOCAL_LLM_MINUTA_DRAFTING',
      'EXPLAINABILITY_AI',
      'FEDERATED_MTLS_CONNECTORS',
      'CRC_NACIONAL_SYNC',
      'ONR_SYNC',
      'SIRC_SISOBI_SYNC',
      'RECEITA_FEDERAL_SYNC',
      'MULTI_SEAT_CLERK_MANAGEMENT'
    ]
  }
};

class LicenseManager {
  constructor(appInstance) {
    this.app = appInstance;
    this.deviceHash = this.computeMachineFingerprint();
    this.hwidFormatted = this.formatHwid(this.deviceHash);
    this.storagePath = this.resolveStoragePath();
    this.token = null;
  }

  /**
   * Coletor de identificador único de hardware (machine fingerprint)
   * Usa node-machine-id combinado com hash SHA-256 de identificadores estáveis do sistema.
   */
  computeMachineFingerprint() {
    let rawMachineId = '';
    try {
      const { machineIdSync } = require('node-machine-id');
      rawMachineId = machineIdSync({ original: true });
    } catch (e) {
      rawMachineId = 'ARIA-STANDALONE-' + os.hostname();
    }

    // Identificadores estáveis da máquina
    const cpus = os.cpus();
    const cpuModel = cpus.length > 0 ? cpus[0].model : 'GENERIC_CPU';
    const totalMemGb = Math.round(os.totalmem() / (1024 * 1024 * 1024));
    
    // Obter primeiro MAC address não interno
    let macAddress = '00:00:00:00:00:00';
    const ifaces = os.networkInterfaces();
    for (const name of Object.keys(ifaces)) {
      for (const net of ifaces[name] || []) {
        if (!net.internal && net.mac && net.mac !== '00:00:00:00:00:00') {
          macAddress = net.mac;
          break;
        }
      }
      if (macAddress !== '00:00:00:00:00:00') break;
    }

    const payload = [
      rawMachineId,
      process.platform,
      process.arch,
      cpuModel,
      totalMemGb.toString(),
      macAddress
    ].join('###');

    return crypto.createHash('sha256').update(payload).digest('hex');
  }

  formatHwid(hash) {
    const clean = hash.toUpperCase();
    return `HWID-${clean.substring(0, 4)}-${clean.substring(4, 8)}-${clean.substring(8, 12)}-${clean.substring(12, 16)}`;
  }

  resolveStoragePath() {
    if (this.app && this.app.getPath) {
      try {
        const userData = this.app.getPath('userData');
        return path.join(userData, 'aria_license_secure.dat');
      } catch (e) {
        // Fallback
      }
    }
    return path.join(os.homedir(), '.aria_license_secure.dat');
  }

  /**
   * Criptografia AES-256-GCM para a base local persistente
   */
  getEncryptionKey() {
    return crypto.scryptSync(this.deviceHash, 'aria-local-salt-ine5448', 32);
  }

  saveSecureStore(data) {
    try {
      const key = this.getEncryptionKey();
      const iv = crypto.randomBytes(12);
      const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
      
      const plaintext = JSON.stringify({
        ...data,
        persistedAt: new Date().toISOString(),
        deviceHash: this.deviceHash
      });

      let encrypted = cipher.update(plaintext, 'utf8', 'hex');
      encrypted += cipher.final('hex');
      const tag = cipher.getAuthTag().toString('hex');

      const payload = JSON.stringify({
        iv: iv.toString('hex'),
        tag,
        data: encrypted
      });

      fs.writeFileSync(this.storagePath, payload, { mode: 0o600 });
      return true;
    } catch (err) {
      console.warn('[ARIA LICENSE] Erro ao salvar store seguro:', err.message);
      return false;
    }
  }

  loadSecureStore() {
    try {
      if (!fs.existsSync(this.storagePath)) {
        return null;
      }
      const raw = fs.readFileSync(this.storagePath, 'utf-8');
      const envelope = JSON.parse(raw);
      const key = this.getEncryptionKey();
      const decipher = crypto.createDecipheriv(
        'aes-256-gcm', 
        key, 
        Buffer.from(envelope.iv, 'hex')
      );
      decipher.setAuthTag(Buffer.from(envelope.tag, 'hex'));

      let decrypted = decipher.update(envelope.data, 'hex', 'utf8');
      decrypted += decipher.final('utf8');
      return JSON.parse(decrypted);
    } catch (err) {
      console.warn('[ARIA LICENSE] Falha ao decifrar licença persistida:', err.message);
      return null;
    }
  }

  verifyLicenseToken(token) {
    const invalid = { valid: false, error: 'TOKEN_INVALIDO', message: 'Token inválido. Solicite nova emissão.' };
    if (typeof token !== 'string' || token.length > 4096) return invalid;
    const parts = token.split('.');
    if (parts.length !== 3 || parts.some(p => !p || Buffer.from(p, 'base64url').toString('base64url') !== p)) {
      return invalid;
    }
    try {
      const [header, body, signature] = parts;
      const bytes = Buffer.from(signature, 'base64url');
      if (bytes.length !== 64 || !crypto.verify(null, Buffer.from(header + '.' + body), SAAS_ED25519_PUBLIC_KEY, bytes)) {
        return { valid: false, error: 'ASSINATURA_INVALIDA', message: 'Assinatura inválida ou de emissor antigo.' };
      }
      const h = JSON.parse(Buffer.from(header, 'base64url').toString());
      const payload = JSON.parse(Buffer.from(body, 'base64url').toString());
      const { issued_at, valid_until, grace_period_days, license_tier } = payload;
      const now = Date.now();
      if (h.alg !== 'EdDSA' || h.typ !== 'JWT' || h.app !== 'ARIA_LEGAL_QUALITY_GATE' || h.ver !== 2 ||
          payload.sub !== 'aria-license-token' || typeof license_tier !== 'string' ||
          !Object.hasOwn(LICENSE_TIERS, license_tier) ||
          !isInstant(issued_at) || !isInstant(valid_until) ||
          Date.parse(issued_at) > now || Date.parse(issued_at) >= Date.parse(valid_until) ||
          !Number.isInteger(grace_period_days) || grace_period_days < 0 || grace_period_days > 30 ||
          ![payload.license_key, payload.org_id, payload.org_name].every(v => typeof v === 'string' && v.trim() && v.length <= 150)) {
        return invalid;
      }
      if (payload.device_hash !== this.deviceHash) {
        return { valid: false, error: 'DEVICE_MISMATCH', message: 'Licença de outra estação.' };
      }
      const remaining = Date.parse(valid_until) - now;
      if (remaining + grace_period_days * DAY <= 0) {
        return { valid: false, error: 'LICENCA_EXPIRADA', message: 'Licença expirada. Solicite renovação ao emissor.' };
      }
      return {
        valid: true, payload, tier: license_tier, isWithinGrace: remaining <= 0,
        daysRemaining: Math.max(0, Math.ceil(remaining / DAY))
      };
    } catch {
      return invalid;
    }
  }

  initStartupValidation() {
    this.token = this.loadSecureStore()?.token ?? null;
    return this.getStatus();
  }

  activateLicenseKey(input) {
    const token = typeof input === 'string' ? input.trim() : '';
    const result = this.verifyLicenseToken(token);
    if (!result.valid) return { success: false, error: result.error, message: result.message };
    if (!this.saveSecureStore({ token })) {
      return { success: false, message: 'Falha ao salvar a licença neste dispositivo.' };
    }
    this.token = token;
    return { success: true, license: this.getStatus(), message: 'Licença ativada nesta estação.' };
  }

  // A verificação periódica nunca prorroga a validade de uma licença.
  executeHeartbeat() {
    const status = this.getStatus();
    return { success: status.isValid, mode: status.syncStatus };
  }

  hasFeature(featureCode) {
    return this.getStatus().features.includes(featureCode);
  }

  canUseLocalLLM() {
    return this.hasFeature('LOCAL_LLM_QWEN_JUSTIFICATIONS');
  }

  canUseFederatedMtls() {
    return this.hasFeature('FEDERATED_MTLS_CONNECTORS');
  }

  getStatus() {
    // Verificar novamente em cada acesso, inclusive se o aplicativo ficou aberto durante o vencimento.
    const result = this.verifyLicenseToken(this.token);
    const tier = result.valid ? result.tier : 'BASIC';
    const tierConfig = LICENSE_TIERS[tier];
    const payload = result.payload;
    return {
      isValid: result.valid,
      tier,
      tierLabel: tierConfig.label,
      features: [...tierConfig.features],
      licenseKey: payload?.license_key ?? null,
      orgId: payload?.org_id ?? null,
      orgName: payload?.org_name ?? null,
      deviceHash: this.deviceHash,
      hwidFormatted: this.hwidFormatted,
      validUntil: payload?.valid_until ?? null,
      daysRemaining: result.daysRemaining ?? 0,
      isWithinGrace: !!result.isWithinGrace,
      syncStatus: result.valid ? 'LOCAL_OFFLINE_VERIFIED' : (this.token ? result.error : 'UNLICENSED'),
      lastSyncDate: new Date().toISOString(),
      canUseLocalLLM: tierConfig.features.includes('LOCAL_LLM_QWEN_JUSTIFICATIONS'),
      canUseFederatedMtls: tierConfig.features.includes('FEDERATED_MTLS_CONNECTORS'),
      asymmetricAlgorithm: 'Ed25519',
      localDatabase: 'AES-256-GCM'
    };
  }
}

module.exports = { LicenseManager, LICENSE_TIERS, SAAS_ED25519_PUBLIC_KEY };
