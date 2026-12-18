const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');
const { randomUUID, sign, createHash } = require('node:crypto');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aria-test-'));
const keys = path.join(root, 'keys');
const DAY = 86400000;
const run = (...args) => spawnSync(process.execPath, ['issuer/license.cjs', ...args], { encoding: 'utf8' });
let LicenseManager;

before(() => {
  const initialized = run('init', keys);
  assert.equal(initialized.status, 0, initialized.stderr);
  // Usa somente o par descartável do teste, sem opção de trocar a chave em tempo de execução.
  fs.copyFileSync('electron/licenseManager.cjs', path.join(keys, 'licenseManager.cjs'));
  LicenseManager = require(path.join(keys, 'licenseManager.cjs')).LicenseManager;
});
after(() => fs.rmSync(root, { recursive: true, force: true }));

function station() {
  const directory = fs.mkdtempSync(path.join(root, 'seat-'));
  return new LicenseManager({ getPath: () => directory });
}

function issue(manager, fields = {}) {
  const grant = path.join(root, randomUUID() + '.json');
  const output = grant + '.lic';
  fs.writeFileSync(grant, JSON.stringify({
    license_tier: 'PRO_AI', device_hash: manager.deviceHash, org_id: 'TEST', org_name: 'Teste',
    valid_until: new Date(Date.now() + DAY).toISOString(), ...fields
  }));
  const result = run('issue', keys, grant, output);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, '');
  return fs.readFileSync(output, 'utf8');
}

test('emissor não sobrescreve chaves e mantém a privada fora do projeto', () => {
  assert.notEqual(run('init', keys).status, 0);
  assert.notEqual(run('init', 'electron/keys-test').status, 0);
  if (process.platform !== 'win32') assert.equal(fs.statSync(path.join(keys, 'private.pem')).mode & 0o777, 0o600);
});

test('sem licença ou com arquivo inválido não há emissão nem privilégios', () => {
  const m = station();
  assert.equal(m.initStartupValidation().isValid, false);
  assert.equal(m.executeHeartbeat().success, false);
  assert.equal(fs.existsSync(m.storagePath), false);
  for (const input of ['ARIA-ENT-TEST', {}, '', 'a.b.c', null]) assert.equal(m.activateLicenseKey(input).success, false);
  fs.writeFileSync(m.storagePath, '{}');
  assert.equal(m.initStartupValidation().tier, 'BASIC');
  assert.equal(m.canUseLocalLLM(), false);
  assert.equal(m.canUseFederatedMtls(), false);
});

test('emissão, ativação, reinício e reemissão autorizada sem expor o token', () => {
  const m = station();
  const token = issue(m);
  assert.equal(m.activateLicenseKey(token).success, true);
  assert.equal(fs.readFileSync(m.storagePath, 'utf8').includes(token), false);
  const next = new LicenseManager(m.app);
  const status = next.initStartupValidation();
  assert.ok(status.isValid && status.canUseLocalLLM && !status.canUseFederatedMtls);
  assert.equal(JSON.stringify(status).includes(token), false);
  assert.equal(next.activateLicenseKey(issue(next, { license_tier: 'ENTERPRISE_MTLS' })).success, true);
  assert.ok(next.canUseFederatedMtls());
  assert.notEqual(next.getStatus().licenseKey, status.licenseKey);
});

test('recusa assinatura externa, conteúdo adulterado, máquina errada e erro de persistência', () => {
  const m = station();
  const token = issue(m);
  const production = new (require('../electron/licenseManager.cjs').LicenseManager)(m.app);
  production.deviceHash = m.deviceHash;
  assert.equal(production.verifyLicenseToken(token).error, 'ASSINATURA_INVALIDA');
  assert.equal(m.activateLicenseKey(token + '=').success, false);
  assert.equal(m.activateLicenseKey(token.replace('.', 'x.')).success, false);
  assert.equal(m.activateLicenseKey(issue(m, { device_hash: 'a'.repeat(64) })).error, 'DEVICE_MISMATCH');
  m.saveSecureStore = () => false;
  assert.equal(m.activateLicenseKey(token).success, false);
  assert.equal(m.canUseLocalLLM(), false);
});

test('rejeita até tokens assinados com campos indevidos', () => {
  const m = station();
  const [h, p] = issue(m).split('.', 2).map(x => JSON.parse(Buffer.from(x, 'base64url')));
  function check(header, payload) {
    const input = [header, payload].map(x => Buffer.from(JSON.stringify(x)).toString('base64url')).join('.');
    const sig = sign(null, Buffer.from(input), fs.readFileSync(path.join(keys, 'private.pem')));
    assert.equal(m.verifyLicenseToken(input + '.' + sig.toString('base64url')).valid, false);
  }
  for (const fields of [{ device_hash: undefined }, { device_hash: 'WILDCARD_DEVELOPER_SEAT' },
    { valid_until: 'inválido' }, { grace_period_days: -1 }, { grace_period_days: 31 },
    { license_tier: '__proto__' }, { issued_at: p.valid_until }]) check(h, { ...p, ...fields });
  for (const fields of [{ alg: 'none' }, { app: 'outro' }, { ver: 1 }]) check({ ...h, ...fields }, p);
});

for (const days of [0, 2]) {
  test('expira durante a sessão sem autorrenovação, carência ' + days, t => {
    const m = station();
    const end = Date.now() + DAY;
    const token = issue(m, { valid_until: new Date(end).toISOString(), grace_period_days: days });
    assert.ok(m.activateLicenseKey(token).success);
    t.mock.method(Date, 'now', () => end);
    assert.equal(m.getStatus().isWithinGrace, days > 0);
    assert.equal(m.canUseLocalLLM(), days > 0);
    Date.now.mock.mockImplementation(() => end + days * DAY);
    assert.equal(m.canUseLocalLLM(), false);
    assert.equal(m.executeHeartbeat().success, false);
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
  for (const file of files.filter(f => f.startsWith('electron/'))) {
    assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /PRIVATE KEY|crypto\.sign\(|createPrivateKey|require\(.+issuer\//);
  }
});
