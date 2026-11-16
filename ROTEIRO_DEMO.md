# ARIA Legal Quality Gate - Roteiro de Demonstração e Avaliação da PoC
**Disciplina: INE5448 - Trabalho de Conclusão / PoC Acadêmica (UFSC)**  
**Tema:** Assistente de Pré-Lavratura e Quality Gate Determinístico para Assentos de Óbito no RCPN  
**Legislação de Referência:** Lei nº 6.015/1973 (Lei de Registros Públicos) e Provimento CNJ nº 149/2023 (Código Nacional de Normas)

---

## 1. Visão Geral da Arquitetura & Supervisão Humana

A Prova de Conceito (PoC) implementa a filosofia registral estrita:
1. **A IA apenas extrai dados e sugere minutas preliminares:** Atua como leitora óptica e copiloto redacional.
2. **Motor Determinístico de 16 Regras decide:** As regras de conformidade legal são avaliadas de forma 100% determinística (sem alucinações de LLM).
3. **Supervisão Humana Obrigatória (Human-in-the-Loop):** Justificativas geradas pelo copiloto de IA são tratadas como **rascunho não homologado**. O escrevente deve revisar, editar e confirmar expressamente a fundamentação antes de anexá-la ao assento.
4. **Trilha Imutável com Encadeamento SHA-256:** Cada evento (login IdRC, confronto de fontes, justificativas, biometria e lavratura) gera um bloco criptográfico com hash SHA-256 encadeado no bloco anterior, permitindo auditoria matemática em tempo real.

---

## 2. Instruções de Execução Rápida

### 2.1. Execução dos Testes Automatizados das 16 Regras
Para reproduzir a bateria automatizada de testes do motor de regras:
```bash
npm run test:rules
```
*Saída esperada:* 36 asserções com 100% de aprovação (0 falhas), cobrindo unicidade na CRC, dígitos do CPF, anacronismo temporal, data inválida (ex: 31/02), idade núbil, ressalva do Art. 77 (2 testemunhas), cremação (2 médicos/legista), biometria como evidência complementar e detecção matemática de quebra de elo na cadeia SHA-256.

### 2.2. Execução da Aplicação Interativa
```bash
npm run dev
```
Acesse `http://localhost:3000` no navegador.

---

## 3. Roteiro Passo a Passo para Demonstração Interativa

### Passo 1: Autenticação do Escrevente Autorizado (IdRC)
- **Tela de Login:** O sistema adota o modelo **IdRC** (Sistema de Autenticação Eletrônica do Registro Civil - ON-RCPN / Arpen-Brasil).
- Selecione o escrevente titular (ex: *Guilherme Santos - Oficial Substituto, CNS 118492*).
- O PIN do token criptográfico A3 é digitado e a assinatura é autenticada.
- O sistema inicia com estado limpo em modo de demonstração acadêmica.

### Passo 2: Upload da Declaração de Óbito (D.O.) & Leitura Óptica
- Na tela principal, anexe a Declaração de Óbito digitalizada (via amarela do Ministério da Saúde).
- O pipeline de visão multimodal extrai os 18 campos oficiais e delimita os bounding boxes das âncoras na imagem.
- **Rejeição por Padrão:** Documentos que não sejam classificados com certeza como Declaração de Óbito são rejeitados com aviso impeditivo, garantindo a integridade dos autos.

### Passo 3: Confronto Trilateral de Fontes (Painel Comparativo)
- O painel exibe lado a lado:
  - **Fonte A (Declaração):** Dados informados na recepção cartorária.
  - **Fonte B (OCR):** Texto extraído diretamente da via amarela com score óptico de fidelidade.
  - **Fonte C (Base Centralizada - CRC Nacional):** Dados civis prévios (Livro A - Nascimento, Livro B - Casamento).
- O sistema destaca divergências tipográficas e patronímicos em tempo real com difusão de caracteres.

### Passo 4: Quality Gate - Avaliação das 16 Regras Declarativas
Abra a gaveta do **Quality Gate**. As 16 regras são avaliadas instantaneamente:

| ID Regra | Descrição da Regra | Severidade | Dispositivo Legal |
| :--- | :--- | :--- | :--- |
| **QG-UNI-001** | **Unicidade do Assento de Óbito na CRC Nacional** | **BLOQUEIO IMPEDIENTE** | Lei 6.015/73, Arts. 77 e 78; Prov. CNJ 149/2023 |
| **QG-CPF-001** | Validação Algorítmica dos Dígitos Verificadores do CPF (Módulo 11) | **BLOQUEIO IMPEDIENTE** | IN RFB 2.119/2022; Prov. CNJ 149/2023, Art. 518 |
| **QG-CPF-002** | CrossCheck de CPF (Declaração vs Base Federada RFB/CRC) | **ALERTA OBRIGATÓRIO** | Prov. CNJ 149/2023, Art. 519 |
| **QG-DOC-001** | CrossCheck de Documento de Identidade (RG e Órgão Emissor) | **ALERTA OBRIGATÓRIO** | Lei 6.015/73, Art. 80; Prov. CNJ 149/2023 |
| **QG-CRON-001** | Consistência Cronológica: Óbito posterior ao Nascimento (e rejeição de 31/02) | **BLOQUEIO IMPEDIENTE** | Lei 6.015/73, Arts. 77 e 80 |
| **QG-CRON-002** | Consistência Cronológica: Óbito anterior ao Tempo Atual (sem datas futuras) | **BLOQUEIO IMPEDIENTE** | Código Civil, Art. 6º |
| **QG-CRON-003** | Consistência Cronológica: Casamento prévio ao Falecimento | **BLOQUEIO IMPEDIENTE** | Código Civil, Art. 1.571, I |
| **QG-CRON-004** | Compatibilidade de Idade Núbil na Data do Casamento (mínimo 16 anos) | **ALERTA OBRIGATÓRIO** | Código Civil, Arts. 1.517 e 1.520 |
| **QG-FILI-001** | CrossCheck de Filiação Materna (Declaração vs Assento de Nascimento CRC) | **ALERTA OBRIGATÓRIO** | Lei 6.015/73, Art. 80, 5º |
| **QG-FILI-002** | CrossCheck de Filiação Paterna e Reconhecimento | **ALERTA OBRIGATÓRIO** | Lei 8.560/1992 |
| **QG-CIVIL-001** | Confronto de Estado Civil (Declaração vs Assentos Matrimoniais da CRC) | **ALERTA OBRIGATÓRIO** | Código Civil, Art. 1.571 |
| **QG-OCR-001** | Garantia de Fidelidade Óptica da D.O. (Threshold nos campos críticos) | **ALERTA OBRIGATÓRIO** | Manual do Ministério da Saúde / SVS |
| **QG-MED-001** | Habilitação do Médico Atestante (CRM) ou 2 Testemunhas Supletivas | **ALERTA OBRIGATÓRIO** | Lei 6.015/73, Art. 77, caput; CFM nº 2.384/2024 |
| **QG-CEM-001** | Destinação do Cadáver e Requisitos de Cremação (2 médicos ou legista) | **BLOQUEIO IMPEDIENTE** | Lei 6.015/73, Art. 77, § 2º e Art. 80, 4º |
| **QG-BIO-001** | Qualificação do Declarante e Biometria Complementar | **INFORMATIVO** | Lei 6.015/73, Arts. 79 e 81; Prov. CNJ 149/2023 |
| **QG-INFO-001** | Comunicação Obrigatória ao SIRC, SISOBI e Justiça Eleitoral | **INFORMATIVO** | Lei 13.846/2019 e Prov. CNJ 149/2023, Art. 524 |
| **QG-INFO-002** | Declaração Expressa de Bens, Filhos e Testamento | **INFORMATIVO** | Lei 6.015/73, Art. 80, 8º |

### Passo 5: Supervisão Humana na Justificativa de Alertas
1. Em qualquer regra que acusar `ALERTA_OBRIGATORIO` (ex: `QG-CIVIL-001` ou `QG-FILI-001`), clique em **"Sugerir Minuta com Copiloto de IA"**.
2. O sistema gera uma proposta fundamentada no Artigo correspondente e na certidão exibida.
3. **Card de Rascunho:** A proposta NÃO é aceita automaticamente. Ela aparece em destaque como *"Minuta sugerida pelo Copiloto de IA (Rascunho não homologado)"*.
4. O escrevente pode clicar em **"Adotar Rascunho para Edição e Assinatura"**, transferindo o texto para seu campo de edição onde revisa, adequa e assina com sua fé pública.

### Passo 6: Qualificação do Declarante e Biometria Complementar
- Conforme a Lei nº 6.015/1973 (Arts. 79 e 81), a declaração do óbito é feita pela pessoa legalmente qualificada, assinando fisicamente ou digitalmente o termo.
- O modal de captura permite a inclusão de amostras biométricas (facial / digital) como **evidência complementar de fé pública** (Provimento CNJ nº 149/2023).
- **Proteção Anti-Fraude:** O emulador virtual de software é expressamente **rejeitado** para vinculação oficial, exigindo sensor óptico físico real ou a assinatura documental do declarante.

### Passo 7: Emissão da Certidão Padronizada & Trilha SHA-256
1. Ao sanar os impedimentos e justificar os alertas obrigatórios, o botão **"Lavrar Ato Registral"** é liberado.
2. A certidão padronizada CNJ (Modelo A4 oficial com QR Code e marca d'água) é gerada em PDF de alta resolução.
3. Abra o modal **"Trilha de Auditoria & Imutabilidade Criptográfica"**.
4. Clique em **"Verificar Cadeia SHA-256"**: o motor recalcula e valida os hashes criptográficos FIPS 180-4 de cada bloco da cadeia, certificando a integridade da pré-lavratura.

---

## 4. Relação de Subsistemas Simulados na PoC

Em conformidade com as boas práticas de pesquisa acadêmica, declara-se a delimitação dos subsistemas:
- **Autenticação IdRC:** Modelada segundo a especificação oficial do Operador Nacional do Registro Civil (ON-RCPN), com suporte ao fluxo com Certificados Digitais ICP-Brasil A1/A3 sob estação de trabalho de teste.
- **Base Federada (CRC Nacional):** Os registros de consulta prévia utilizam o repositório canônico de cidadãos versionado no projeto, simulando com exatidão a resposta JSON das serventias brasileiras.
- **Barramento de Comunicação SIRC:** O SIRC (Sistema Integrado de Informações de Registro Civil) é tratado rigorosamente como **destino da comunicação pós-lavratura** (Lei 13.846/2019 e Art. 80-A da Lei 6.015/73), e não como base de consulta prévia.
- **Barramento mTLS:** Simulado em ambiente de teste para demonstração do tráfego seguro de certificados digitais.
