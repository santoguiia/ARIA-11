const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { randomUUID, sign, createHash, generateKeyPairSync } = require('node:crypto');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aria-test-'));
const DAY = 86400000;
// Chaves efêmeras, sem acesso ao emissor. A privada de teste nunca é gravada.
const pair = generateKeyPairSync('ed25519');
let LicenseManager;

before(() => {
  fs.writeFileSync(path.join(root, 'license-public.pem'), pair.publicKey.export({ type: 'spki', format: 'pem' }));
  fs.copyFileSync('electron/licenseManager.cjs', path.join(root, 'licenseManager.cjs'));
  LicenseManager = require(path.join(root, 'licenseManager.cjs')).LicenseManager;
});
after(() => fs.rmSync(root, { recursive: true, force: true }));

function station() {
  const directory = fs.mkdtempSync(path.join(root, 'seat-'));
  return new LicenseManager({ getPath: () => directory });
}

function sample(manager, fields = {}, header = {}) {
  const data = [
    { alg: 'EdDSA', typ: 'JWT', app: 'ARIA_LEGAL_QUALITY_GATE', ver: 2, ...header },
    {
      sub: 'aria-license-token', license_key: randomUUID(), issued_at: new Date().toISOString(),
      license_tier: 'PRO_AI', device_hash: manager.deviceHash, org_id: 'TEST', org_name: 'Teste',
      valid_until: new Date(Date.now() + DAY).toISOString(), grace_period_days: 0, ...fields
    }
  ].map(v => Buffer.from(JSON.stringify(v)).toString('base64url')).join('.');
  return data + '.' + sign(null, Buffer.from(data), pair.privateKey).toString('base64url');
}

test('dados de licenciamento e ativação ficam restritos ao menu nativo', () => {
  for (const filename of ['electron/preload.cjs', 'electron/main.cjs']) {
    assert.doesNotMatch(fs.readFileSync(filename, 'utf8'), /['"](?:license:|get-node-status)/);
  }
  const m = station();
  assert.ok(m.activateLicenseKey(sample(m)).success);
  const status = m.getStatus();
  for (const field of ['licenseKey', 'token', 'deviceHash', 'hwidFormatted', 'orgId', 'orgName']) {
    assert.ok(!Object.hasOwn(status, field));
  }
});

test('sem licença ou com arquivo inválido não há emissão nem privilégios', () => {
  const m = station();
  assert.equal(m.initStartupValidation().isValid, false);
  assert.equal(fs.existsSync(m.storagePath), false);
  for (const input of ['ARIA-ENT-TEST', {}, '', 'a.b.c', null]) assert.equal(m.activateLicenseKey(input).success, false);
  fs.writeFileSync(m.storagePath, '{}');
  assert.equal(m.initStartupValidation().tier, 'BASIC');
  assert.equal(m.canUseLocalLLM(), false);
  assert.equal(m.canUseFederatedMtls(), false);
});

test('ativação, reinício e substituição de licença sem expor o token', () => {
  const m = station();
  const token = sample(m);
  assert.equal(m.activateLicenseKey(token).success, true);
  assert.equal(fs.readFileSync(m.storagePath, 'utf8').includes(token), false);
  const next = new LicenseManager(m.app);
  const status = next.initStartupValidation();
  assert.ok(status.isValid && status.canUseLocalLLM && !status.canUseFederatedMtls);
  assert.equal(JSON.stringify(status).includes(token), false);
  assert.equal(next.activateLicenseKey(sample(next, { license_tier: 'ENTERPRISE_MTLS' })).success, true);
  assert.ok(next.canUseFederatedMtls());
  assert.equal(new LicenseManager(m.app).initStartupValidation().tier, 'ENTERPRISE_MTLS');
});

test('recusa assinatura externa, conteúdo adulterado, máquina errada e erro de persistência', () => {
  const m = station();
  const token = sample(m);
  const production = new (require('../electron/licenseManager.cjs').LicenseManager)(m.app);
  production.deviceHash = m.deviceHash;
  assert.equal(production.verifyLicenseToken(token).error, 'ASSINATURA_INVALIDA');
  assert.equal(m.activateLicenseKey(token + '=').success, false);
  assert.equal(m.activateLicenseKey(token.replace('.', 'x.')).success, false);
  assert.equal(m.activateLicenseKey(sample(m, { device_hash: 'a'.repeat(64) })).error, 'DEVICE_MISMATCH');
  m.saveSecureStore = () => false;
  assert.equal(m.activateLicenseKey(token).success, false);
  assert.equal(m.canUseLocalLLM(), false);
});

test('rejeita até tokens assinados com campos indevidos', () => {
  const m = station();
  for (const fields of [{ device_hash: undefined }, { device_hash: 'WILDCARD_DEVELOPER_SEAT' },
    { valid_until: 'inválido' }, { grace_period_days: -1 }, { grace_period_days: 31 },
    { license_tier: '__proto__' }, { issued_at: new Date(Date.now() + DAY).toISOString() }]) {
    assert.equal(m.verifyLicenseToken(sample(m, fields)).valid, false);
  }
  for (const fields of [{ alg: 'none' }, { app: 'outro' }, { ver: 1 }]) {
    assert.equal(m.verifyLicenseToken(sample(m, {}, fields)).valid, false);
  }
});

test('falha de substituição preserva a licença válida e limpa arquivos temporários', t => {
  const m = station();
  assert.ok(m.activateLicenseKey(sample(m)).success);
  const saved = fs.readFileSync(m.storagePath);
  t.mock.method(fs, 'renameSync', () => { throw new Error('falha simulada'); });
  assert.equal(m.activateLicenseKey(sample(m, { license_tier: 'ENTERPRISE_MTLS' })).success, false);
  assert.equal(m.initStartupValidation().tier, 'PRO_AI');
  assert.deepEqual(fs.readFileSync(m.storagePath), saved);
  assert.deepEqual(fs.readdirSync(path.dirname(m.storagePath)), [path.basename(m.storagePath)]);
});

for (const days of [0, 2]) {
  test('expira durante a sessão sem autorrenovação, carência ' + days, t => {
    const m = station();
    const end = Date.now() + DAY;
    const token = sample(m, { valid_until: new Date(end).toISOString(), grace_period_days: days });
    assert.ok(m.activateLicenseKey(token).success);
    t.mock.method(Date, 'now', () => end);
    assert.equal(m.getStatus().isWithinGrace, days > 0);
    assert.equal(m.canUseLocalLLM(), days > 0);
    Date.now.mock.mockImplementation(() => end + days * DAY);
    assert.equal(m.canUseLocalLLM(), false);
    assert.equal(m.initStartupValidation().isValid, false);
  });
}

test('SHA-256 cobre campos aninhados e rejeita alteração na trilha', async () => {
  const ledger = await import('../src/engine/auditLedger.ts');
  assert.equal(await ledger.computeRealSHA256('teste'), createHash('sha256').update('teste').digest('hex'));
  const { chain } = await ledger.appendAuditBlock([], 'ação', 'teste', { snapshot: { id: 1 } });
  assert.ok((await ledger.verifyAuditChainIntegrity(chain)).isValid);
  chain[0].payload.snapshot.id++;
  assert.equal((await ledger.verifyAuditChainIntegrity(chain)).isValid, false);
});

test('o desktop aceita apenas a chave pública atual e exclui o emissor do pacote', () => {
  const { SAAS_ED25519_PUBLIC_KEY: key } = require('../electron/licenseManager.cjs');
  const der = key.export({ format: 'der', type: 'spki' });
  assert.equal(key.type, 'public');
  assert.equal(key.asymmetricKeyType, 'ed25519');
  assert.notEqual(createHash('sha256').update(der).digest('hex'),
    'c96a625b6f37c559245ba15cab440aac05f90c70be94b9522b25d4e3e2ff97d7');
  const files = require('../electron-builder.json').files;
  assert.ok(files.includes('electron/license-public.pem'));
  assert.ok(!files.some(f => /^(?:issuer|tests|build)\/|\.md$/i.test(f)));
  assert.ok(!files.includes('dist/**/*'));
  for (const file of files.filter(f => f.startsWith('electron/'))) {
    assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /PRIVATE KEY|crypto\.sign\(|createPrivateKey|require\(.+issuer\//);
  }
});
