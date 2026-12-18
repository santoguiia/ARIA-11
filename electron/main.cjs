const { app, BrowserWindow, ipcMain, dialog, Menu, clipboard } = require('electron');
const path = require('path');
const fs = require('fs');
const { LocalLLMEngine } = require('./llmEngine.cjs');
const { LicenseManager } = require('./licenseManager.cjs');

/**
 * ARIA Desktop - Shell Electron para Windows 10/11 (x64)
 * Projeto PoC REF-11 / INE5448 - UFSC
 * Suporte nativo a LLM Local Qwen2.5-1.5B e Licenciamento SaaS Local-First
 */

let mainWindow;
let llmEngine;
let licenseManager;
let trustedUrl;

function handleIPC(channel, handler) {
  ipcMain.handle(channel, (event, ...args) => {
    if (!mainWindow || event.sender !== mainWindow.webContents ||
        event.senderFrame !== mainWindow.webContents.mainFrame || event.senderFrame.url !== trustedUrl) {
      throw new Error('Origem IPC inválida.');
    }
    return handler(event, ...args);
  });
}

async function manageLicense(win) {
  const status = licenseManager.getStatus();
  const validity = status.isValid
    ? (status.isWithinGrace ? 'Em carência desde ' : 'Válida até ') + new Date(status.validUntil).toLocaleString('pt-BR')
    : 'Sem licença válida. Apenas as funções básicas estão disponíveis.';
  const { response } = await dialog.showMessageBox(win, {
    title: 'Licença do ARIA Desktop', message: status.tierLabel,
    detail: validity + '\n\nPara solicitar uma licença, copie o identificador completo desta estação e envie-o ao emissor autorizado.',
    buttons: ['Copiar identificador', 'Importar licença…', 'Fechar'], cancelId: 2
  });
  if (response === 0) clipboard.writeText(status.deviceHash);
  if (response !== 1) return;
  const { canceled, filePaths } = await dialog.showOpenDialog(win, {
    properties: ['openFile'], filters: [{ name: 'Licença ARIA', extensions: ['lic'] }]
  });
  if (canceled) return;
  try {
    const stat = fs.statSync(filePaths[0]);
    if (!stat.isFile() || stat.size > 4096) throw new Error();
    const result = licenseManager.activateLicenseKey(fs.readFileSync(filePaths[0], 'utf8'));
    await dialog.showMessageBox(win, { type: result.success ? 'info' : 'warning', message: result.message });
  } catch {
    dialog.showErrorBox('Licença', 'Não foi possível ler a licença selecionada.');
  }
}

/**
 * Constrói o Menu de Aplicação Nativo do Windows.
 * Com 'autoHideMenuBar: true', o Windows mantém o menu oculto por padrão
 * e exibe a barra nativa do sistema operacional ao pressionar a tecla ALT.
 */
function buildApplicationMenu(win) {
  const isMac = process.platform === 'darwin';

  const template = [
    {
      label: '&Arquivo',
      submenu: [
        {
          label: 'Nova Lavratura Limpa (Ambiente de Produção)',
          accelerator: 'CmdOrCtrl+N',
          click: () => win && win.webContents.send('menu-action', 'new-clean-lavratura')
        },
        { type: 'separator' },
        {
          label: 'Cenários de Homologação / Teste (PoC)',
          submenu: [
            {
              label: 'Caso 1: Óbito Consistente e Fluido (Carlos Eduardo)',
              click: () => win && win.webContents.send('menu-action', 'select-scenario', 'CASO_1_NORMAL')
            },
            {
              label: 'Caso 2: Divergência Crítica de Identidade (Mariana Alves)',
              click: () => win && win.webContents.send('menu-action', 'select-scenario', 'CASO_2_DIVERGENCIA_CRITICA')
            },
            {
              label: 'Caso 3: Divergência Cadastral e Cronológica (Sebastião)',
              click: () => win && win.webContents.send('menu-action', 'select-scenario', 'CASO_3_DIVERGENCIA_LEVE')
            },
            {
              label: 'Caso 4: Registro Extemporâneo e Causa Violenta (Juliana)',
              click: () => win && win.webContents.send('menu-action', 'select-scenario', 'CASO_4_EXTEMPORANEO_VIOLENTA')
            }
          ]
        },
        { type: 'separator' },
        {
          label: 'Exportar Laudo Oficial CNJ (.pdf)...',
          accelerator: 'CmdOrCtrl+P',
          click: () => win && win.webContents.send('menu-action', 'open-cnj-report')
        },
        {
          label: 'Exportar Trilha de Auditoria SHA-256 (.json)...',
          accelerator: 'CmdOrCtrl+S',
          click: () => win && win.webContents.send('menu-action', 'export-audit-json')
        },
        {
          label: 'Exportar Laudo Técnico (.txt)...',
          click: () => win && win.webContents.send('menu-action', 'export-report-txt')
        },
        { type: 'separator' },
        {
          label: 'Bloquear Estação de Trabalho',
          accelerator: 'CmdOrCtrl+L',
          click: () => win && win.webContents.send('menu-action', 'logout')
        },
        {
          label: 'Sair do ARIA Desktop',
          accelerator: isMac ? 'Cmd+Q' : 'Alt+F4',
          role: 'quit'
        }
      ]
    },
    {
      label: '&Quality Gate',
      submenu: [
        {
          label: 'Reavaliar Regras Determinísticas',
          accelerator: 'F5',
          click: () => win && win.webContents.send('menu-action', 'trigger-reevaluate')
        },
        { type: 'separator' },
        {
          label: 'Visualizar Minuta do Assento de Óbito',
          accelerator: 'CmdOrCtrl+M',
          click: () => win && win.webContents.send('menu-action', 'open-certificate')
        },
        {
          label: 'Inspecionar Evidências OCR da D.O.',
          accelerator: 'CmdOrCtrl+O',
          click: () => win && win.webContents.send('menu-action', 'open-ocr')
        }
      ]
    },
    {
      label: '&Segurança',
      submenu: [
        {
          label: 'Barramentos Federados & mTLS ICP-Brasil...',
          accelerator: 'CmdOrCtrl+T',
          click: () => win && win.webContents.send('menu-action', 'open-mtls')
        },
        {
          label: 'Trilha de Auditoria Criptográfica...',
          click: () => win && win.webContents.send('menu-action', 'open-audit')
        }
      ]
    },
    {
      label: '&Licença',
      submenu: [
        {
          label: 'Gerenciar licença...',
          accelerator: 'CmdOrCtrl+K',
          click: () => manageLicense(win)
        }
      ]
    },
    {
      label: '&Exibir',
      submenu: [
        {
          label: 'Alternar Modo Escuro / Claro',
          accelerator: 'CmdOrCtrl+Shift+D',
          click: () => win && win.webContents.send('menu-action', 'toggle-theme')
        },
        { type: 'separator' },
        { label: 'Recarregar', role: 'reload' },
        { label: 'Forçar Recarregamento', role: 'forceReload' },
        {
          label: 'Alternar Ferramentas do Desenvolvedor',
          accelerator: 'F12',
          role: 'toggleDevTools'
        },
        { type: 'separator' },
        { label: 'Alternar Tela Cheia', accelerator: 'F11', role: 'togglefullscreen' }
      ]
    },
    {
      label: 'A&juda',
      submenu: [
        {
          label: 'Guia de Empacotamento Windows (.EXE)...',
          accelerator: 'F2',
          click: () => win && win.webContents.send('menu-action', 'open-packager')
        },
        {
          label: 'Sobre o ARIA Desktop...',
          accelerator: 'F1',
          click: () => win && win.webContents.send('menu-action', 'open-about')
        }
      ]
    }
  ];

  return Menu.buildFromTemplate(template);
}

function createWindow() {
  const iconPath = path.join(__dirname, 'icon.ico');
  const windowConfig = {
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 700,
    title: 'ARIA - Assistente de Pré-Lavratura e Quality Gate para Atos de Óbito',
    backgroundColor: '#020617',
    frame: true,
    // autoHideMenuBar: true no Windows oculta a barra e a exibe nativamente ao pressionar ALT
    autoHideMenuBar: true,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.cjs'),
      sandbox: true,
      webSecurity: true
    }
  };

  if (fs.existsSync(iconPath)) {
    windowConfig.icon = iconPath;
  }

  mainWindow = new BrowserWindow(windowConfig);

  // Configura o Menu de Aplicação nativo do Windows
  const appMenu = buildApplicationMenu(mainWindow);
  Menu.setApplicationMenu(appMenu);

  const distHtmlPath = path.join(__dirname, '../dist/index.html');
  const contents = mainWindow.webContents;
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
  contents.on('will-navigate', event => event.preventDefault());
  contents.on('will-redirect', event => event.preventDefault());

  const devUrl = !app.isPackaged && process.env.ELECTRON_START_URL;
  if (devUrl && !['http://localhost:3000', 'http://127.0.0.1:3000'].includes(devUrl.replace(/\/$/, ''))) {
    throw new Error('URL de desenvolvimento inválida.');
  }
  if (devUrl || (!app.isPackaged && !fs.existsSync(distHtmlPath))) {
    trustedUrl = new URL(devUrl || 'http://127.0.0.1:3000').href;
  } else {
    trustedUrl = require('node:url').pathToFileURL(distHtmlPath).href;
  }
  mainWindow.loadURL(trustedUrl).catch(() => {
    dialog.showErrorBox('ARIA Desktop', 'Falha ao carregar o aplicativo. Confira a instalação ou execute npm run build.');
  });

  // F12 para DevTools
  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.key === 'F12' || (input.control && input.shift && input.key.toLowerCase() === 'i')) {
      mainWindow.webContents.toggleDevTools();
      event.preventDefault();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// Inicialização dos motores principais
app.whenReady().then(() => {
  // 1. Motor de Licenciamento SaaS Local-First
  licenseManager = new LicenseManager(app);
  licenseManager.initStartupValidation();

  // 2. Motor de LLM/VLM Multimodal (Qwen2-VL com mmproj via llama.exe)
  llmEngine = new LocalLLMEngine(app);
  createWindow();
});

// ==========================================
// IPC Handlers: Licenciamento SaaS & Feature Flags
// ==========================================

handleIPC('license:get-status', async () => {
  if (!licenseManager) return { isValid: false, tier: 'BASIC' };
  return licenseManager.getStatus();
});

handleIPC('license:get-machine-id', async () => {
  if (!licenseManager) return { deviceHash: 'UNKNOWN', hwidFormatted: 'HWID-UNKNOWN' };
  return {
    deviceHash: licenseManager.deviceHash,
    hwidFormatted: licenseManager.hwidFormatted
  };
});

handleIPC('license:activate', async (event, licenseKey) => {
  if (!licenseManager) return { success: false, message: 'Gerenciador de licenças inativo.' };
  return licenseManager.activateLicenseKey(licenseKey);
});

handleIPC('license:heartbeat', async () => {
  if (!licenseManager) return { success: false };
  return licenseManager.executeHeartbeat();
});

// ==========================================
// IPC Handlers: LLM Local On-Device (Qwen2.5-1.5B)
// ==========================================

handleIPC('llm:generate-justification', async (event, params) => {
  // Verificação estrita de Feature Flag de Licenciamento
  if (!licenseManager || !licenseManager.canUseLocalLLM()) {
    return {
      success: false,
      error: 'UPGRADE_REQUIRED',
      requiredTier: 'PRO_AI',
      message: 'Acesso bloqueado: O Copiloto LLM Local Qwen2.5 requer a licença Pro AI ou superior.'
    };
  }

  if (!llmEngine) {
    return { success: false, message: 'Motor LLM não inicializado.' };
  }

  return await llmEngine.generateJustification(params);
});

handleIPC('llm:draft-minuta', async (event, params) => {
  // Verificação estrita de Feature Flag de Licenciamento
  if (!licenseManager || !licenseManager.canUseLocalLLM()) {
    return {
      success: false,
      error: 'UPGRADE_REQUIRED',
      requiredTier: 'PRO_AI',
      message: 'Acesso bloqueado: A geração de minuta com IA Local requer a licença Pro AI ou superior.'
    };
  }

  if (!llmEngine) {
    return { success: false, message: 'Motor LLM não inicializado.' };
  }

  return await llmEngine.draftMinuta(params);
});

handleIPC('llm:get-status', async () => {
  if (!llmEngine) return { isLoaded: false };
  return llmEngine.getStatus();
});

handleIPC('llm:process-ocr', async (event, params) => {
  if (!licenseManager?.canUseLocalLLM()) {
    return { success: false, error: 'UPGRADE_REQUIRED', requiredTier: 'PRO_AI' };
  }
  if (!llmEngine) {
    return { success: false, message: 'Motor multimodal LLM não inicializado.' };
  }
  try {
    return await llmEngine.processOCR(params);
  } catch (err) {
    return { success: false, error: err.message };
  }
});

handleIPC('llm:unload', async () => {
  if (!llmEngine) return { success: false };
  await llmEngine.shutdown();
  return { success: true };
});

// ==========================================
// IPC Handlers: Barramentos Federados & mTLS
// ==========================================

handleIPC('test-mtls-handshake', async (event, busId) => {
  // Verificação de Feature Flag Enterprise
  if (!licenseManager || !licenseManager.canUseFederatedMtls()) {
    return {
      success: false,
      error: 'UPGRADE_REQUIRED',
      requiredTier: 'ENTERPRISE_MTLS',
      message: 'Acesso bloqueado: A sincronização via mTLS com barramentos federados (CRC/SIRC/ONR) exige a licença Enterprise.'
    };
  }

  return {
    success: true,
    busId,
    timestamp: new Date().toISOString(),
    tlsVersion: 'TLSv1.3 (mTLS Bidirecional)',
    cipher: 'TLS_AES_256_GCM_SHA384',
    clientCert: '1º OFÍCIO DE REGISTRO CIVIL E TABELIONATO (ICP-Brasil A1/A3)',
    caCert: 'AC NOTARIAL v5 / ICP-Brasil',
    handshakeDurationMs: Math.floor(Math.random() * 30) + 25,
    ocspStatus: 'VÁLIDO / NÃO REVOGADO',
    licenseTier: 'ENTERPRISE_MTLS'
  };
});

// ==========================================
// IPC Handlers: Auditoria e Laudo Técnico
// ==========================================

handleIPC('save-audit-log', async (event, logData) => {
  const { filePath } = await dialog.showSaveDialog(mainWindow, {
    title: 'Exportar Trilha de Auditoria ARIA',
    defaultPath: `ARIA_Auditoria_${Date.now()}.json`,
    filters: [{ name: 'JSON Files', extensions: ['json'] }]
  });

  if (filePath) {
    fs.writeFileSync(filePath, JSON.stringify(logData, null, 2), 'utf-8');
    return { success: true, path: filePath };
  }
  return { success: false };
});

handleIPC('save-report-txt', async (event, textContent) => {
  const { filePath } = await dialog.showSaveDialog(mainWindow, {
    title: 'Exportar Laudo Técnico de Quality Gate',
    defaultPath: `ARIA_Laudo_Conformidade_${Date.now()}.txt`,
    filters: [{ name: 'Text Documents', extensions: ['txt'] }]
  });

  if (filePath) {
    fs.writeFileSync(filePath, textContent, 'utf-8');
    return { success: true, path: filePath };
  }
  return { success: false };
});

handleIPC('get-node-status', async () => {
  const licStatus = licenseManager ? licenseManager.getStatus() : null;
  const llmStatus = llmEngine ? llmEngine.getStatus() : null;

  return {
    isDesktop: true,
    platform: process.platform,
    arch: process.arch,
    nodeVersion: process.version,
    localFirstEngine: 'OPA / Rego Determinístico (Local Edge)',
    localDb: 'Licença em arquivo AES-256-GCM',
    ledger: 'SHA-256 Encadeado Local',
    license: licStatus,
    llm: llmStatus
  };
});

app.on('before-quit', () => {
  if (llmEngine) {
    llmEngine.shutdown();
  }
});

app.on('window-all-closed', () => {
  if (llmEngine) {
    llmEngine.shutdown();
  }
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});
