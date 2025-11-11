/*
 * Vingi Têxtil – Atendimento Virtual
 *
 * Este servidor Node.js é responsável por fornecer a interface de chat,
 * intermediar as chamadas para a API da OpenAI, receber uploads de
 * documentos (currículos, pedidos, amostras etc.), armazená‑los no
 * Firebase Storage e, opcionalmente, repassá‑los via WhatsApp usando a
 * API do Twilio. Também expõe um pequeno painel de configuração para
 * atualizar os números de destino utilizados em cada categoria de
 * atendimento.  Todas as rotas que retornam dados JSON seguem boas
 * práticas de CORS para serem consumidas pelo frontend hospedado em
 * ``public/``.
 */

const fs = require('fs');
const path = require('path');
const http = require('http');
const express = require('express');
const cors = require('cors');
const multer = require('multer');

// Biblioteca opcional para redimensionamento e compressão de imagens. Será utilizada se estiver instalada.
let sharp = null;
try {
  sharp = require('sharp');
} catch (_) {
  sharp = null;
}

// Essas dependências são opcionais. Para que o envio de mensagens via
// WhatsApp e o acesso ao Firestore/Storage funcionem é necessário
// instalar os respectivos pacotes e fornecer as credenciais adequadas.
let OpenAI;
let admin;
let twilio;
try {
  OpenAI = require('openai');
} catch (err) {
  console.warn(
    'Módulo "openai" não encontrado. Para utilizar o assistente é necessário instalar o pacote openai.\n' +
    'Execute "npm install openai" no diretório raiz do projeto.'
  );
}
try {
  admin = require('firebase-admin');
} catch (err) {
  console.warn(
    'Módulo "firebase-admin" não encontrado. Uploads para o Firebase Storage serão desabilitados.'
  );
}
try {
  twilio = require('twilio');
} catch (err) {
  console.warn(
    'Módulo "twilio" não encontrado. Envio de arquivos via WhatsApp será desabilitado.'
  );
}

// Carrega a configuração do Firebase fornecida pelo usuário. Estes
// valores são públicos e não concedem acesso administrativo; servem
// apenas para conectar os aplicativos web ao seu projeto Firebase. O
// servidor utiliza um service account separado (serviceAccountKey.json)
// para acesso administrativo ao Firestore e Storage.
const firebaseConfig = {
  apiKey: 'AIzaSyASzNgH9ryGsnX8wX3iQGHFSGPAZV82F_Y',
  authDomain: 'agenda-44f53.firebaseapp.com',
  projectId: 'agenda-44f53',
  // A partir de outubro de 2024, novos projetos Firebase usam o domínio
  // <project>.firebasestorage.app como bucket padrão. Ajuste conforme seu projeto.
  // Para projetos antigos (provisionados antes de 30/10/2024), o bucket permanece
  // <project>.appspot.com. Veja https://firebase.google.com/docs/storage/faqs-storage-changes-announced-sept-2024
  storageBucket: 'agenda-44f53.firebasestorage.app',
  messagingSenderId: '275665244985',
  appId: '1:275665244985:web:df6890622859f6c57ecee8',
};

// Arquivo onde persistiremos os números de contato configurados via painel
// administrativo. Ao iniciar, tentamos carregá‑lo; se não existir,
// inicializamos com valores padrão.
const CONFIG_FILE = path.join(__dirname, 'config.json');
let configCache = {
  contacts: {
    cv: '+55xxxxxxxxxxx', // Alterado
    amo: '+55xxxxxxxxxxx', // Novo
    dev: '+55xxxxxxxxxxx', // Novo
    sac: '+55xxxxxxxxxxx', // Alterado
    site: 'https://www.vingitextil.com.br'
  },
  adminPassword: '', // Adicionado
  prompt: '', // Adicionado
  kbGeneral: '', // Adicionado
  kbContextual: { // NOVO
    CV: 'Setor de Recursos Humanos. Lida com seleção de candidatos, vagas de emprego e estágios.',
    AMO: 'Setor Comercial. Lida com pedidos de amostras, cotações, informações sobre produtos e atendimento a clientes.',
    DEV: 'Setor de Desenvolvimento. Lida com fornecedores, criação de novas estampas e desenvolvimento técnico.',
    SAC: 'Setor de Suporte Geral. Lida com dúvidas administrativas, problemas técnicos gerais, reclamações e outros assuntos.'
  },
  ui: { chips: [
    { label: 'Enviar currículo', category: 'CV' },
    { label: 'Pedir amostras', category: 'AMO' },
    { label: 'Desenvolvimento', category: 'DEV' },
    { label: 'Atendimento Geral/Outros', category: 'SAC' }
  ] },
  initialMessage: 'Olá! Seja bem-vindo(a) ao Atendimento Virtual da Vingi Têxtil. Para direcionar melhor, por favor, escolha uma opção.', // NOVO
  termsWhatsapp: 'Ao continuar no WhatsApp, você concorda com nossos termos de uso e política de privacidade. Todas as conversas e dados fornecidos serão registrados e utilizados apenas para fins de atendimento e melhoria dos nossos serviços, e você se compromete a manter uma comunicação profissional e focada no assunto da Vingi Têxtil.', // Adicionado
};

// Substituir a lógica de carregamento de config por uma mais robusta
try {
  if (fs.existsSync(CONFIG_FILE)) {
    const f = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
    configCache = { ...configCache, ...f };
  } else fs.writeFileSync(CONFIG_FILE, JSON.stringify(configCache,null,2));
} catch (err) {
  console.log('Nenhuma configuração encontrada, usando valores padrão.', err.message);
}

async function loadConfig() {
    // Para server.js, a configuração é apenas no arquivo local
    try {
        if (fs.existsSync(CONFIG_FILE)) {
            const f = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
            configCache = { ...configCache, ...f };
        }
    } catch (_) { /* ignore */ }
}
async function saveConfig(newCfg) {
    configCache = { ...configCache, ...newCfg };
    try {
        fs.writeFileSync(CONFIG_FILE, JSON.stringify(configCache, null, 2));
    } catch (_) { /* ignore */ }
}

// Configuração da aplicação Express
const app = express();
const PORT = process.env.PORT || 3000;
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Armazena arquivos em memória em vez de salvar em disco. Aumenta limite para permitir
// arquivos maiores (serão reduzidos no servidor). Ajuste para 20MB.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 },
});

// Inicialização do Firebase Admin SDK, se possível.
let bucket = null;
let firestore = null;
if (admin) {
  try {
    const serviceAccountPath = path.join(__dirname, 'serviceAccountKey.json');
    // Verifica se existe o arquivo de credenciais. Se existir, utiliza-o. Caso contrário,
    // usa as credenciais padrão do ambiente (Cloud Functions ou Google Cloud) e configura o bucket.
    if (fs.existsSync(serviceAccountPath)) {
      const serviceAccount = require(serviceAccountPath);
      admin.initializeApp({
        credential: admin.credential.cert(serviceAccount),
        storageBucket: firebaseConfig.storageBucket || `${firebaseConfig.projectId}.appspot.com`,
      });
      console.log('Firebase Admin inicializado com service account.');
    } else {
      // Fallback: usa credenciais padrão (application default) e define o storageBucket.
      admin.initializeApp({
        credential: admin.credential.applicationDefault(),
        storageBucket: firebaseConfig.storageBucket || `${firebaseConfig.projectId}.appspot.com`,
      });
      console.log('Firebase Admin inicializado com credenciais padrão do ambiente.');
    }
    // Seleciona explicitamente o bucket. Usa firebaseConfig.storageBucket se definido,
    // senão tenta process.env.STORAGE_BUCKET, caso contrário usa projectId.appspot.com ou fallback.
    const bucketName =
      (firebaseConfig && firebaseConfig.storageBucket) ||
      process.env.STORAGE_BUCKET ||
      (firebaseConfig && firebaseConfig.projectId ? `${firebaseConfig.projectId}.firebasestorage.app` : null) ||
      'agenda-44f53.firebasestorage.app';
    bucket = admin.storage().bucket(bucketName);
    firestore = admin.firestore();
  } catch (err) {
    console.warn('Falha ao inicializar Firebase Admin:', err.message);
  }
}

// Inicialização da API do OpenAI.
let openai = null;
let _openai = null;
function getOpenAI(){
    if (_openai) return _openai;
    const key = process.env.OPENAI_API_KEY;
    if (!key && !OpenAI) throw new Error('Módulo OpenAI não carregado. Execute "npm install openai".');
    if (!key) throw new Error('OPENAI_API_KEY não definida.');
    _openai = new OpenAI({ apiKey: key });
    return _openai;
}


// Inicialização do Twilio (opcional). Os envs TWILIO_SID, TWILIO_AUTH
// e TWILIO_FROM devem ser definidos para que o envio funcione.
let twilioClient = null;
if (twilio && process.env.TWILIO_SID && process.env.TWILIO_AUTH && process.env.TWILIO_FROM) {
  twilioClient = twilio(process.env.TWILIO_SID, process.env.TWILIO_AUTH);
}

// Armazenamento de sessões de chat em memória. (Fallback para Firestore)
const sessions = {}; 


// Função auxiliar para salvar mensagens no Firestore (ajustada)
async function appendMessage(sessionId, role, content, meta = {}){
  if (!firestore) return;
  const ref = firestore.collection('conversations').doc(sessionId);
  await ref.set({
    messages: admin.firestore.FieldValue.arrayUnion({ role, content, timestamp: admin.firestore.Timestamp.now(), meta }),
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
    category: meta.category || 'SAC' // Adicionado category para filtro
  }, { merge: true });
}

// Função auxiliar para salvar informações de upload (ajustada)
async function saveUpload(sessionId, category, fileUrl, fileName, mimetype) {
  if (!firestore) return;
  const ref = firestore.collection('conversations').doc(sessionId).collection('uploads');
  await ref.add({ 
    sessionId, 
    category, 
    url: fileUrl, 
    originalName: fileName,
    mimeType: mimetype,
    timestamp: admin.firestore.FieldValue.serverTimestamp() 
  });
}

// Lista de palavrões para bloquear linguagem ofensiva. 
const blockedWords = [
  'bosta', 'merda', 'porra', 'puta', 'caralho', 'vagabunda', 'vagabundo',
];

// Helper para histórico
function pickHistoryForModel(msgs, max=10){
    const filtered = msgs
        .filter(m => m.role === 'user' || m.role === 'assistant')
        .map(m => ({ role: m.role, content: m.content }));
    return filtered.slice(-max);
}

// System Prompt (ajustado para contexto e status awaiting_category)
function systemPrompt(contextualData){
  const categoryContext = contextualData.category && contextualData.category !== 'SAC' 
    ? configCache.kbContextual[contextualData.category] || configCache.kbContextual.SAC 
    : configCache.kbContextual.SAC;

  const rules = [
    'Você é o atendente virtual da Vingi Têxtil, uma fábrica de tecidos e malhas do Brasil. Seu tom deve ser simpático, acolhedor, profissional e objetivo.',
    'Responda sempre em português do Brasil.',
    'Seja econômico em tokens. Evite repetições desnecessárias.',
    'PRIORIDADE MÁXIMA: Se meta.status for "awaiting_category", sua única ação é guiar o usuário para escolher uma categoria (chip) ou identificar a categoria na mensagem. Nunca peça nome, whatsapp ou email antes disso.',
    'Se o usuário pedir para ser transferido, e a categoria já estiver definida (meta.category !== "SAC"), gere um *pequeno resumo* da conversa (até 150 caracteres) e defina `meta.transfer_ready: true`.',
    'O contexto atual da conversa é **'+contextualData.category+'**: '+categoryContext,
    'Use o `meta.status` (awaiting_name, awaiting_whatsapp, awaiting_email, awaiting_details, ready_to_transfer, awaiting_company_name) para guiar o fluxo.',
    'Se o usuário sair do contexto da Vingi Têxtil, avise educadamente que só pode tratar de assuntos relacionados à empresa.',
  ];
  const kb = configCache?.kbGeneral || '';
  const extra = configCache?.prompt ? '\nInstruções da empresa (customizadas):\n'+configCache.prompt : '';
  const base = rules.join(' ')+extra+(kb ? '\nBase de Conhecimento da Vingi:\n'+kb : '');
  return [{ role:'system', content: base }];
}

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

async function processChat(sessionId, message, currentMeta = {}){
    let hist = [];
    let contextualData = {
        status: 'new', // new, awaiting_category, awaiting_name, awaiting_whatsapp, awaiting_email, awaiting_details, ready_to_transfer, awaiting_company_name
        name: '',
        whatsapp: '',
        email: '',
        company_name: '',
        category: 'SAC',
        summary: '',
        ...currentMeta // Recebe o meta do frontend
    };

    if (firestore){
        const doc = await firestore.collection('conversations').doc(sessionId).get();
        if (doc.exists && Array.isArray(doc.data().messages)) {
            hist = doc.data().messages;
            const lastMeta = hist.length > 0 ? hist[hist.length - 1].meta : {};
            contextualData = { ...contextualData, ...lastMeta }; // Atualiza com o meta do último histórico
        }
    } else { // Fallback para memória se Firestore não estiver ativo
        hist = sessions[sessionId] || [];
        const lastMeta = hist.length > 0 ? hist[hist.length - 1].meta : {};
        contextualData = { ...contextualData, ...lastMeta };
    }
    
    // 1. Lógica para a primeira mensagem: Exibir chips
    if ((contextualData.status === 'new' && message === 'iniciar') || hist.length === 0) {
        contextualData.status = 'awaiting_category';
        // Simulação: Salva a primeira mensagem no histórico local antes de responder
        if (!firestore) sessions[sessionId] = [...hist, { role: 'user', content: message, meta: contextualData }];
        else await appendMessage(sessionId, 'user', message, contextualData);
        
        return {
            response: configCache.initialMessage,
            chips: configCache.ui.chips.filter(c => c.category !== 'SITE'), 
            meta: contextualData,
            termsWhatsapp: configCache.termsWhatsapp,
        };
    }
    
    // 2. Tratamento de escolha de categoria após a mensagem inicial
    if (contextualData.status === 'awaiting_category' && configCache.ui.chips.some(c => c.label.toLowerCase() === message.toLowerCase())) {
        const selectedChip = configCache.ui.chips.find(c => c.label.toLowerCase() === message.toLowerCase());
        const category = selectedChip.category;

        if (category === 'SITE') {
            if (!firestore) sessions[sessionId] = [...hist, { role: 'user', content: message, meta: contextualData }];
            else await appendMessage(sessionId, 'user', message, contextualData);
            
            const reply = `Claro! Você pode visitar o nosso site oficial por aqui: ${configCache.contacts.site}`;
            
            if (!firestore) sessions[sessionId].push({ role: 'assistant', content: reply, meta: contextualData });
            else await appendMessage(sessionId, 'assistant', reply, contextualData);
            
            return {
                response: reply,
                chips: configCache.ui.chips.filter(c => c.category !== 'SITE'),
                meta: contextualData, 
                termsWhatsapp: configCache.termsWhatsapp,
            };
        }
        
        // Define a categoria e inicia a coleta de dados
        contextualData.category = category;
        contextualData.status = 'awaiting_name';
        
        if (!firestore) sessions[sessionId] = [...hist, { role: 'user', content: message, meta: contextualData }];
        else await appendMessage(sessionId, 'user', message, contextualData);
        
        const reply = `Perfeito! O atendimento foi direcionado para **${selectedChip.label}**. Para continuarmos, qual é o seu nome completo?`;
        
        if (!firestore) sessions[sessionId].push({ role: 'assistant', content: reply, meta: contextualData });
        else await appendMessage(sessionId, 'assistant', reply, contextualData);
        
        return {
            response: reply,
            chips: [],
            meta: contextualData,
            termsWhatsapp: configCache.termsWhatsapp,
        };
    }
    
    // 3. Processamento via IA (se já passou do awaiting_category ou se o usuário digitou algo diferente)
    
    const modelHistory = pickHistoryForModel(hist, 8);
    const systemInstruction = systemPrompt(contextualData)[0].content + 
        `\n--- Dados Coletados Atualmente (meta): ${JSON.stringify(contextualData)}`;
        
    const msgs = [
        { role:'system', content: systemInstruction }, 
        ...modelHistory, 
        { role:'user', content: message }
    ];

    const client = getOpenAI();
    const completion = await client.chat.completions.create({
        model: 'gpt-4o-mini',
        messages: msgs,
        temperature: 0.5,
        max_tokens: 350,
        response_format: { type: "json_object" } 
    });

    let aiResponse, reply, newMeta = {};
    let returnedChips = [];
    try {
        aiResponse = JSON.parse(completion.choices?.[0]?.message?.content?.trim() || '{}');
        reply = aiResponse.response || 'Desculpe, não consegui processar a resposta. Tente novamente.';
        newMeta = { ...contextualData, ...aiResponse.meta };

        // Ajuste no whatsapp: apenas dígitos, sem 55
        if (newMeta.whatsapp) newMeta.whatsapp = newMeta.whatsapp.replace(/[^\d]/g,'').replace(/^55/, '');
        
        // --- Lógica de Transição de Estado (Manual/IA) ---
        
        // 1. Transição: awaiting_name -> awaiting_whatsapp
        if (contextualData.status === 'awaiting_name' && newMeta.name && newMeta.name !== contextualData.name) {
            newMeta.status = 'awaiting_whatsapp';
            reply = `Obrigado, ${newMeta.name}! Agora, para contato, qual é o seu WhatsApp (DDD e o número, sem o 55, ex: 11987654321)?`;
        }
        
        // 2. Transição: awaiting_whatsapp -> awaiting_email
        if (contextualData.status === 'awaiting_whatsapp' && newMeta.whatsapp && newMeta.whatsapp !== contextualData.whatsapp) {
            newMeta.status = 'awaiting_email';
            reply = `Perfeito! E qual é o seu melhor e-mail para que possamos encaminhar informações?`;
        }
        
        // 3. Transição: awaiting_email -> Início da Coleta de Detalhes
        if (contextualData.status === 'awaiting_email' && newMeta.email && newMeta.email !== contextualData.email) {
            
            if (newMeta.category === 'AMO' || newMeta.category === 'DEV') {
                newMeta.status = 'awaiting_company_name';
                reply = `Ótimo! Para este atendimento (${newMeta.category}), por favor, me informe o nome da sua empresa.`;
            } else if (newMeta.category === 'CV') {
                newMeta.status = 'awaiting_details';
                reply = `Entendido! Por favor, envie uma breve descrição sobre a vaga ou área de interesse.`;
            } else if (newMeta.category === 'SAC') {
                newMeta.status = 'awaiting_details';
                reply = `Certo. Qual é o seu problema ou dúvida principal?`;
            }
        } 
        
        // 4. Transição: awaiting_company_name -> awaiting_details (após receber a empresa)
        if (contextualData.status === 'awaiting_company_name' && newMeta.company_name !== contextualData.company_name) {
             newMeta.status = 'awaiting_details';
             reply = `Agradeço! Agora, por favor, descreva em poucas palavras qual é a sua solicitação.`;
        }

        // 5. Transição: awaiting_details -> ready_to_transfer (após receber o resumo)
        if (contextualData.status === 'awaiting_details' && newMeta.summary && newMeta.summary !== contextualData.summary) {
            newMeta.status = 'ready_to_transfer';
            newMeta.transfer_ready = true; // Libera a transferência
        }
        
        // Regra de Transferência Final (se IA não fez, forçamos)
        if (newMeta.status === 'ready_to_transfer' && !newMeta.transfer_ready) {
             newMeta.transfer_ready = true;
        }


    } catch (e) {
        console.error('Erro ao parsear JSON da OpenAI:', e);
        reply = 'Houve um erro interno ao processar sua solicitação. Por favor, tente novamente.';
        newMeta = contextualData; 
    }

    await delay(Math.floor(Math.random() * 800) + 700);

    // Persistir no Firestore OU em memória
    if (firestore) {
        await appendMessage(sessionId, 'user', message, contextualData);
        await appendMessage(sessionId, 'assistant', reply, newMeta);
    } else { // Persistência em memória (apenas para simulação local)
        sessions[sessionId] = [...hist, { role: 'user', content: message, meta: contextualData }, { role: 'assistant', content: reply, meta: newMeta }];
    }
    
    return { 
        response: reply, 
        chips: returnedChips,
        meta: newMeta,
        termsWhatsapp: configCache.termsWhatsapp,
    };
}


// ---------- Rotas de Admin Auth (server.js) ----------
function getAdminPassword() {
  return (process.env.ADMIN_PASSWORD || configCache.adminPassword || '').trim();
}
function requireAdmin(req, res, next){
  const pass = getAdminPassword();
  if (!pass) return res.status(503).json({ error: 'Admin desabilitado: defina ADMIN_PASSWORD ou adminPassword no config.' });
  const provided = req.header('x-admin-pass') || '';
  if (provided !== pass) return res.status(401).json({ error: 'Não autorizado.' });
  next();
}

app.post('/api/admin/login', async (req,res)=>{
    await loadConfig();
    const pass = getAdminPassword();
    const { password } = req.body || {};
    if (!pass) return res.status(503).json({ error:'Admin desabilitado: defina ADMIN_PASSWORD ou adminPassword no config.' });
    if (password === pass) return res.json({ ok:true });
    return res.status(401).json({ error:'Senha inválida.' });
});


/**
 * Endpoint de chat (ajustado para usar a nova lógica)
 */
app.post('/api/chat', async (req, res) => {
  const { sessionId, message, meta: currentMeta } = req.body || {}; // Recebe o meta
  if (!sessionId || typeof message !== 'string') {
    return res.status(400).json({ error: 'Parâmetros inválidos.' });
  }
  // Verifica palavrões
  const lower = message.toLowerCase();
  if (blockedWords.some((w) => lower.includes(w))) {
    // A logica de encerramento pode ser feita pelo modelo com o meta.transfer_ready = true e uma resposta específica.
    return res.json({
      response:
        'Detectamos linguagem ofensiva. Por favor, mantenha uma comunicação respeitosa ou encerraremos o atendimento.',
      meta: { status: 'abusive_language', transfer_ready: true }, // Sinaliza para o frontend encerrar ou redirecionar
    });
  }
  try {
    const { response, chips, meta, termsWhatsapp } = await processChat(sessionId, message, currentMeta);
    return res.json({ response, chips, meta, termsWhatsapp });
  } catch (err) {
    console.error('Erro ao consultar OpenAI:', err.message);
    return res.status(500).json({ error: 'Falha na geração da resposta. Serviço de IA indisponível ou erro de chave.' });
  }
});

// Permite preflight CORS específico para upload
app.options('/api/upload', (req, res) => {
  res.set('Access-Control-Allow-Origin', '*');
  res.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
  // Permite cabeçalhos adicionais necessários para autenticação/admin e envio de multipart
  res.set('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-admin-pass');
  return res.status(204).send('');
});

// CORS preflight for base64 upload endpoint
app.options('/api/uploadBase64', (req, res) => {
  res.set('Access-Control-Allow-Origin', '*');
  res.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.set('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-admin-pass');
  return res.status(204).send('');
});

/**
 * Endpoint para upload de arquivos via Base64.
 * Esta rota aceita dados em JSON contendo sessionId, category, fileName,
 * fileType (mimetype), meta (opcional) e content (string Base64 ou dataURL).
 * Decodifica, valida e armazena o arquivo no Firebase Storage. Após salvar,
 * realiza registro no Firestore, envia notificação (PWA/Twilio) e adiciona
 * uma mensagem de confirmação na conversa. Retorna { ok: true, url, fileName, preview }.
 */
app.post('/api/uploadBase64', async (req, res) => {
  try {
    // Log bucket information for debugging
    try {
      const currentBucketName = bucket ? bucket.name : 'undefined';
      console.log('uploadBase64 -> bucket name:', currentBucketName);
      if (bucket) {
        const [exists] = await bucket.exists();
        console.log('uploadBase64 -> bucket exists:', exists);
      }
    } catch (logErr) {
      console.warn('Falha ao verificar bucket no uploadBase64:', logErr.message);
    }
    const { sessionId, category, fileName, fileType, content, meta: metaInput } = req.body || {};
    if (!sessionId || !category || !fileName || !fileType || !content) {
      return res.status(400).json({ error: 'Parâmetros obrigatórios ausentes.' });
    }
    if (!bucket) {
      return res.status(500).json({ error: 'Firebase Storage indisponível. Verifique a inicialização do Firebase Admin.' });
    }
    // Define tipos permitidos (mesmos do upload multipart)
    const allowedMimeTypes = [
      'image/jpeg',
      'image/png',
      'image/webp',
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'text/plain',
      'application/vnd.ms-excel',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'text/csv',
    ];
    const isImageUpload = fileType.startsWith('image/');
    if (!isImageUpload && !allowedMimeTypes.includes(fileType)) {
      return res.status(400).json({ error: `Tipo de arquivo não suportado para ${fileName}.` });
    }
    // Remove prefixo dataURL, se presente, e decodifica
    let base64Data = content;
    const commaIdx = base64Data.indexOf(',');
    if (commaIdx >= 0) {
      base64Data = base64Data.substring(commaIdx + 1);
    }
    const fileBuffer = Buffer.from(base64Data, 'base64');
    // Limite de tamanho (20MB)
    const MAX_SIZE_BYTES = 20 * 1024 * 1024;
    if (fileBuffer.length > MAX_SIZE_BYTES) {
      return res.status(400).json({ error: `O arquivo ${fileName} excede o limite de 20MB.` });
    }
    // Compressão opcional para imagens usando sharp
    let bufferToSave = fileBuffer;
    let contentType = fileType;
    if (sharp && isImageUpload) {
      try {
        let quality = 80;
        bufferToSave = await sharp(fileBuffer)
          .resize({ width: 1600, height: 1600, fit: 'inside' })
          .jpeg({ quality })
          .toBuffer();
        contentType = 'image/jpeg';
        while (bufferToSave.length > 5 * 1024 * 1024 && quality > 20) {
          quality -= 10;
          bufferToSave = await sharp(fileBuffer)
            .resize({ width: 1600, height: 1600, fit: 'inside' })
            .jpeg({ quality })
            .toBuffer();
        }
      } catch (compressErr) {
        console.warn('Falha ao redimensionar/comprimir imagem Base64:', compressErr.message);
        bufferToSave = fileBuffer;
        contentType = fileType;
      }
    }
    // Gera nome seguro e caminho de destino
    const safeName = String(fileName).replace(/[^a-zA-Z0-9.\-_]/g, '_');
    const dest = `uploads/${sessionId}/${Date.now()}-${safeName}`;
    // Salva no bucket
    let uploadedFileUrl;
    try {
      const gcsFile = bucket.file(dest);
      await gcsFile.save(bufferToSave, {
        metadata: {
          contentType: contentType,
          cacheControl: 'public, max-age=31536000',
        },
      });
      try {
        await gcsFile.makePublic();
        uploadedFileUrl = `https://storage.googleapis.com/${bucket.name}/${dest}`;
      } catch (makeErr) {
        console.warn('makePublic falhou (uploadBase64), gerando Signed URL V4:', makeErr.message);
        const [signedUrl] = await gcsFile.getSignedUrl({
          version: 'v4',
          action: 'read',
          expires: Date.now() + 7 * 24 * 60 * 60 * 1000,
        });
        uploadedFileUrl = signedUrl;
      }
    } catch (uploadErr) {
      console.error('Falha ao enviar arquivo Base64 para o Firebase Storage:', uploadErr.message);
      return res.status(500).json({ error: `Falha ao armazenar o arquivo no Storage: ${uploadErr.message}` });
    }
    // Extrai texto, se for documento
    let extractedUrl = null;
    if (!isImageUpload) {
      try {
        const extractedText = await extractTextFromBuffer(fileBuffer, fileType);
        if (extractedText && extractedText.trim()) {
          const txtName = `${Date.now()}-${safeName}.txt`;
          const txtPath = `uploads/${sessionId}/${txtName}`;
          const textFile = bucket.file(txtPath);
          await textFile.save(Buffer.from(extractedText, 'utf8'), {
            metadata: {
              contentType: 'text/plain',
              cacheControl: 'public, max-age=31536000',
            },
          });
          await textFile.makePublic().catch(() => {});
          extractedUrl = `https://storage.googleapis.com/${bucket.name}/${txtPath}`;
        }
      } catch (extractErr) {
        console.warn('Falha ao extrair ou salvar texto (uploadBase64):', extractErr.message);
      }
    }
    // Processa meta
    let meta = {};
    if (metaInput && typeof metaInput === 'string') {
      try {
        meta = JSON.parse(metaInput);
      } catch (_) {
        meta = {};
      }
    } else if (metaInput && typeof metaInput === 'object') {
      meta = metaInput;
    }
    // Registra no Firestore e notifica
    try {
      const metaForUpload = {
        name: meta.name || 'N/A',
        whatsapp: meta.whatsapp || 'N/A',
        email: meta.email || 'N/A',
        summary: meta.summary || 'Anexo',
      };
      if (extractedUrl) metaForUpload.extractedUrl = extractedUrl;
      await saveUpload(sessionId, category, uploadedFileUrl, fileName, fileType, metaForUpload);
      // Notificação Twilio, se configurada
      try {
        const categoryLabel = getCategoryLabel(category);
        const msg = `Novo anexo (${fileName}) na categoria ${categoryLabel}`;
        await notifyTwilio(msg);
      } catch (_) {}
      try {
        await notifyNewAttachment(category, fileName, meta.name || 'Cliente');
      } catch (_) {}
      // Mensagem de confirmação para chat (somente se appendMessage estiver disponível)
      try {
        const confirmationMsg = `Anexo **${fileName}** enviado! O setor de ${getCategoryLabel(category)} foi notificado e fará a análise.`;
        await appendMessage(sessionId, 'assistant', confirmationMsg, {
          category,
          status: 'upload_complete',
          transfer_ready: true,
          ...meta,
        });
      } catch (_) {}
    } catch (errReg) {
      console.error('Falha ao salvar no Firestore ou notificar (uploadBase64):', errReg.message);
    }
    return res.json({ ok: true, url: uploadedFileUrl, fileName: fileName, preview: isImageUpload, categoryLabel: getCategoryLabel(category) });
  } catch (err) {
    console.error('Erro inesperado no uploadBase64:', err);
    return res.status(500).json({ error: 'Erro interno no servidor ao processar upload Base64.' });
  }
});

/**
 * Novo endpoint para gerar URLs de upload assinadas.
 * Recebe sessionId, fileName e mimeType no corpo (JSON) e retorna
 * uma URL de upload (signed URL) e a URL pública final do arquivo.
 * Isso permite que o cliente envie arquivos diretamente ao bucket
 * sem sobrecarregar o servidor e evita erros 500 no upload.
 */
app.post('/api/sign-upload', async (req, res) => {
  try {
    const { sessionId, fileName, mimeType } = req.body || {};
    if (!sessionId || !fileName) {
      return res.status(400).json({ error: 'sessionId e fileName são obrigatórios.' });
    }
    if (!bucket) {
      return res.status(500).json({ error: 'Firebase Storage não está configurado.' });
    }
    // Gera um nome seguro e um caminho de destino
    const safeName = String(fileName).replace(/[^a-zA-Z0-9.\-_]/g, '_');
    const destFileName = `uploads/${sessionId}/${Date.now()}-${safeName}`;
    const file = bucket.file(destFileName);
    // Gera URL assinada para upload (escrita) com duração de 10 minutos
    const [uploadUrl] = await file.getSignedUrl({
      version: 'v4',
      action: 'write',
      expires: Date.now() + 10 * 60 * 1000,
      contentType: mimeType || 'application/octet-stream',
    });
    // URL pública final (após o upload, opcionalmente tornada pública)
    const publicUrl = `https://storage.googleapis.com/${bucket.name}/${destFileName}`;
    return res.json({ uploadUrl, publicUrl, destFileName });
  } catch (err) {
    console.error('Erro ao gerar URL de upload assinada:', err);
    return res.status(500).json({ error: 'Erro ao gerar URL de upload.' });
  }
});

/**
 * Endpoint para notificar o servidor que um upload foi concluído via URL assinada.
 * Espera sessionId, category, fileName, mimeType, publicUrl e meta (opcional) no corpo.
 * Registra o anexo no Firestore, envia notificação e adiciona mensagem à conversa.
 */
app.post('/api/notify-upload', async (req, res) => {
  try {
    const { sessionId, category, fileName, mimeType, publicUrl, meta: metaString } = req.body || {};
    if (!sessionId || !category || !fileName || !publicUrl) {
      return res.status(400).json({ error: 'Parâmetros obrigatórios ausentes.' });
    }
    if (!bucket) {
      return res.status(500).json({ error: 'Firebase Storage não configurado.' });
    }
    // Fallback para meta
    let meta = {};
    if (metaString && typeof metaString === 'string') {
      try {
        meta = JSON.parse(metaString);
      } catch (_) {
        meta = {};
      }
    } else if (metaString && typeof metaString === 'object') {
      meta = metaString;
    }
    // Extrai o caminho do arquivo a partir da URL pública para torná-lo público (caso ainda não esteja)
    try {
      const prefix = `https://storage.googleapis.com/${bucket.name}/`;
      if (publicUrl.startsWith(prefix)) {
        const path = publicUrl.substring(prefix.length);
        const file = bucket.file(path);
        await file.makePublic().catch(() => {});
      }
    } catch (_) {}
    // Salva registro no Firestore
    await saveUpload(sessionId, category, publicUrl, fileName, mimeType);
    // Notifica via Twilio, se configurado
    try {
      const phone = configCache.contacts[category] || configCache.contacts.sac;
      if (twilioClient && phone && process.env.TWILIO_FROM) {
        const toPhone = phone.startsWith('+55') ? phone : '+55' + phone;
        await twilioClient.messages.create({
          from: 'whatsapp:' + process.env.TWILIO_FROM,
          to: 'whatsapp:' + toPhone,
          body: `Recebemos um novo arquivo (${category}) do assistente virtual da Vingi Têxtil para a sessão ${sessionId}.`,
          mediaUrl: publicUrl ? [publicUrl] : undefined,
        });
      }
    } catch (twilioErr) {
      console.warn('Falha ao enviar mensagem via Twilio:', twilioErr.message);
    }
    // Adiciona mensagem ao histórico
    try {
      const confirmationMsg = `Anexo **${fileName}** enviado! O setor de ${category} foi notificado e fará a análise.`;
      await appendMessage(sessionId, 'assistant', confirmationMsg, {
        category,
        status: 'upload_complete',
        transfer_ready: true,
        ...meta,
      });
    } catch (err) {
      console.error('Falha ao registrar mensagem de upload:', err.message);
    }
    return res.json({ ok: true, url: publicUrl });
  } catch (err) {
    console.error('Erro ao processar notificação de upload:', err);
    return res.status(500).json({ error: 'Erro ao processar notificação de upload.' });
  }
});

/**
 * Endpoint para upload de arquivo. 
 */
app.post('/api/upload', upload.any(), async (req, res) => {
  // Permite o upload de múltiplos arquivos em uma única requisição. Utiliza memória para armazenamento temporário.
  try {
    const { sessionId, category, meta: metaString } = req.body || {};
    const files = Array.isArray(req.files) ? req.files : (req.file ? [req.file] : []);
    if (!sessionId || !category || files.length === 0) {
      return res.status(400).json({ error: 'Arquivos, sessionId ou categoria inválidos/ausentes.' });
    }
    if (!bucket) {
      return res.status(500).json({ error: 'Firebase Storage indisponível. Verifique a inicialização do Firebase Admin.' });
    }
    // Converte meta, se fornecido, para objeto. Pode conter dados de contato e resumo.
    let meta = {};
    try {
      meta = metaString ? JSON.parse(metaString) : {};
    } catch (_) {
      meta = {};
    }
    // Define tipos de arquivos aceitos além de imagens (PDF, Word, plain text, planilhas). Pode expandir conforme necessidade.
    const allowedMimeTypes = [
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'text/plain',
      'application/vnd.ms-excel',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'text/csv'
    ];
    const MAX_UPLOAD_SIZE_MB = 20;
    const results = [];
    for (const file of files) {
      // Validação de tamanho
      if (file.size > MAX_UPLOAD_SIZE_MB * 1024 * 1024) {
        return res.status(400).json({ error: `O arquivo ${file.originalname} excede o limite de ${MAX_UPLOAD_SIZE_MB}MB.` });
      }
      const isImageUpload = file.mimetype && file.mimetype.startsWith('image/');
      if (!isImageUpload && !allowedMimeTypes.includes(file.mimetype)) {
        return res.status(400).json({ error: `Tipo de arquivo não suportado: ${file.originalname}` });
      }
      // Gera caminho de destino e nome seguro
      const safeName = file.originalname.replace(/[^a-zA-Z0-9.\-_]/g, '_');
      const destFileName = `uploads/${sessionId}/${Date.now()}-${safeName}`;
      // Prepara buffer e tipo de conteúdo
      let bufferToSave = file.buffer;
      let contentType = file.mimetype;
      if (sharp && isImageUpload) {
        try {
          let quality = 80;
          bufferToSave = await sharp(file.buffer)
            .resize({ width: 1600, height: 1600, fit: 'inside' })
            .jpeg({ quality })
            .toBuffer();
          contentType = 'image/jpeg';
          while (bufferToSave.length > 5 * 1024 * 1024 && quality > 20) {
            quality -= 10;
            bufferToSave = await sharp(file.buffer)
              .resize({ width: 1600, height: 1600, fit: 'inside' })
              .jpeg({ quality })
              .toBuffer();
          }
        } catch (compressErr) {
          console.warn('Falha ao redimensionar/comprimir imagem:', compressErr.message);
          bufferToSave = file.buffer;
          contentType = file.mimetype;
        }
      }
      // Salva no bucket
      let uploadedFileUrl = null;
      try {
        const gcsFile = bucket.file(destFileName);
        await gcsFile.save(bufferToSave, {
          metadata: {
            contentType: contentType,
            cacheControl: 'public, max-age=31536000',
          },
        });
        try {
          await gcsFile.makePublic();
          uploadedFileUrl = `https://storage.googleapis.com/${bucket.name}/${destFileName}`;
        } catch (makeErr) {
          console.warn('makePublic falhou, gerando Signed URL V4:', makeErr.message);
          const [signedUrl] = await gcsFile.getSignedUrl({
            version: 'v4',
            action: 'read',
            expires: Date.now() + 7 * 24 * 60 * 60 * 1000,
          });
          uploadedFileUrl = signedUrl;
        }
      } catch (uploadErr) {
        console.warn('Falha ao enviar arquivo para o Firebase Storage:', uploadErr.message);
        return res.status(500).json({ error: `Falha ao armazenar o arquivo no Storage: ${uploadErr.message}` });
      }
      // Notifica via WhatsApp (opcional) por anexo
      try {
        const phone = configCache.contacts[category] || configCache.contacts.sac;
        if (twilioClient && phone && process.env.TWILIO_FROM) {
          const toPhone = phone.startsWith('+55') ? phone : '+55' + phone;
          await twilioClient.messages.create({
            from: 'whatsapp:' + process.env.TWILIO_FROM,
            to: 'whatsapp:' + toPhone,
            body: `Recebemos um novo arquivo (${category || 'geral'}) do assistente virtual da Vingi Têxtil para a sessão ${sessionId}.`,
            mediaUrl: uploadedFileUrl ? [uploadedFileUrl] : undefined,
          });
        }
      } catch (twilioErr) {
        console.warn('Falha ao enviar mensagem via Twilio:', twilioErr.message);
      }
      // Salva registro no Firestore
      await saveUpload(sessionId, category || 'geral', uploadedFileUrl, file.originalname, file.mimetype).catch(() => {});
      results.push({ fileName: file.originalname, url: uploadedFileUrl, preview: isImageUpload });
    }
    // Registra uma mensagem no chat com o resumo dos uploads
    try {
      const names = results.map((r) => r.fileName).join(', ');
      const plural = results.length > 1 ? 'arquivos' : 'arquivo';
      await appendMessage(sessionId, 'assistant', `Recebi ${results.length} ${plural} (${names}) na categoria ${category || 'geral'}. O que mais posso fazer por você?`).catch(() => {});
    } catch (_) {
      // ignora erros de Firestore
    }
    return res.json({ ok: true, files: results });
  } catch (err) {
    console.error('Erro inesperado no upload:', err);
    return res.status(500).json({ error: 'Erro interno no servidor ao processar upload.' });
  }
});

/**
 * Endpoint para buscar a configuração atual.
 */
app.get('/api/config', async (req, res) => {
    await loadConfig();
    return res.json(configCache);
});

/**
 * Endpoint para atualizar a configuração. (Protegido por admin)
 */
app.post('/api/config', requireAdmin, async (req, res) => {
  const { contacts, prompt, ui, kbGeneral, adminPassword, termsWhatsapp, kbContextual, initialMessage } = req.body || {}; // NOVO
  const toSave = {};
  if (contacts && typeof contacts === 'object') toSave.contacts = contacts;
  if (typeof prompt === 'string') toSave.prompt = prompt;
  if (ui && typeof ui === 'object') toSave.ui = ui;
  if (typeof kbGeneral === 'string') toSave.kbGeneral = kbGeneral;
  if (typeof adminPassword === 'string') toSave.adminPassword = adminPassword;
  if (typeof termsWhatsapp === 'string') toSave.termsWhatsapp = termsWhatsapp; 
  if (kbContextual && typeof kbContextual === 'object') toSave.kbContextual = kbContextual; // NOVO
  if (typeof initialMessage === 'string') toSave.initialMessage = initialMessage; // NOVO
  await saveConfig(toSave);
  res.json({ ok:true });
});

/**
 * Endpoint para listar conversas (Protegido por admin).
 */
app.get('/api/conversations', requireAdmin, async (req, res) => {
  if (!firestore) {
    // Para o server.js rodando local sem firestore, não tem como listar
    return res.json([]); 
  }
  try{
    let query = firestore.collection('conversations').orderBy('updatedAt','desc').limit(200);
    const { category } = req.query;
    if (category) {
        query = query.where('category', '==', category);
    }

    const snap = await query.get();
    const out = snap.docs.map(d=>{
        const data = d.data();
        const latestMeta = data.messages?.[data.messages.length - 1]?.meta || {};
        const finalCategory = data.category || latestMeta.category || 'N/A';
        const contactInfo = `${latestMeta.name || 'N/A'} / ${latestMeta.whatsapp || 'N/A'}`; // Informação de contato
        
        // Prioriza o summary gerado pela IA no meta. Se não existir, usa a última mensagem do assistente.
        let summary = latestMeta.summary || data.messages?.findLast(m => m.role === 'assistant')?.content;
        if (!summary) summary = data.messages?.findLast(m => m.role === 'user')?.content || 'Início da conversa';
        summary = `${finalCategory}: ${summary.substring(0, 100).trim()}${summary.length > 100 ? '...' : ''}`;
        
        return { 
            sessionId: d.id, 
            updatedAt: data.updatedAt ? data.updatedAt.toDate().toISOString() : null,
            category: finalCategory, 
            summary: summary,
            contactInfo: contactInfo, // Novo campo
        }
    });
    res.json(out);
  }catch(e){ res.status(500).json({ error: e.message }); }
});

/**
 * Endpoint para recuperar a conversa completa de uma sessão (Protegido por admin).
 */
app.get('/api/conversations/:sessionId', requireAdmin, async (req, res) => {
  if (!firestore) {
    return res.status(404).json({ error: 'Firestore não configurado.' });
  }
  const { sessionId } = req.params;
  try {
    const doc = await firestore.collection('conversations').doc(sessionId).get();
    if (!doc.exists) {
      return res.status(404).json({ error: 'Conversa não encontrada.' });
    }
    const convData = doc.data();
    // Busca uploads relacionados (ajustado para usar sub-coleção)
    const uploadsSnap = await firestore
      .collection('conversations')
      .doc(sessionId)
      .collection('uploads')
      .orderBy('timestamp', 'asc')
      .get();

    const uploads = [];
    uploadsSnap.forEach((u) => {
      const d = u.data();
      let ts = null;
      if (d.timestamp && typeof d.timestamp.toDate === 'function') {
        ts = d.timestamp.toDate().toISOString();
      }
      uploads.push({ id: u.id, ...d, timestamp: ts });
    });
    // Converte timestamps nas mensagens para ISO strings
    const messages = (convData.messages || []).map((m) => {
      let ts = null;
      if (m.timestamp && typeof m.timestamp.toDate === 'function') {
        ts = m.timestamp.toDate().toISOString();
      }
      return { ...m, timestamp: ts };
    });
    return res.json({
      sessionId,
      messages,
      uploads,
    });
  } catch (err) {
    console.error('Erro ao recuperar conversa:', err.message);
    return res.status(500).json({ error: 'Falha ao recuperar conversa.' });
  }
});



/**
 * Lista todos os anexos de uma conversa específica. Útil para o painel admin.
 */
app.get('/api/conversations/:sessionId/attachments', requireAdmin, async (req, res) => {
  if (!firestore) {
    return res.status(503).json({ error: 'Firestore indisponível.' });
  }
  const { sessionId } = req.params;
  try {
    const uploadsSnap = await firestore
      .collection('conversations')
      .doc(sessionId)
      .collection('uploads')
      .orderBy('timestamp', 'asc')
      .get();
    const uploads = [];
    uploadsSnap.forEach((doc) => {
      const d = doc.data();
      let ts = null;
      if (d.timestamp && typeof d.timestamp.toDate === 'function') {
        ts = d.timestamp.toDate().toISOString();
      }
      uploads.push({ id: doc.id, ...d, timestamp: ts });
    });
    return res.json({ items: uploads });
  } catch (e) {
    console.error('Erro ao listar anexos da conversa:', e.message);
    return res.status(500).json({ error: e.message });
  }
});

/**
 * Lista anexos globais com suporte a paginação. Query: limit (max 200) e startAfter (timestamp em ms).
 */
app.get('/api/attachments', requireAdmin, async (req, res) => {
  if (!firestore) {
    return res.status(503).json({ error: 'Firestore indisponível.' });
  }
  const limit = Math.min(parseInt(req.query.limit) || 50, 200);
  const startAfterMs = req.query.startAfter ? parseInt(req.query.startAfter) : null;
  try {
    let q = firestore.collectionGroup('uploads').orderBy('timestamp', 'desc');
    if (!isNaN(startAfterMs)) {
      q = q.startAfter(admin.firestore.Timestamp.fromMillis(startAfterMs));
    }
    q = q.limit(limit + 1);
    const snapshot = await q.get();
    const items = [];
    snapshot.forEach((doc) => {
      const data = doc.data();
      let ts = null;
      if (data.timestamp && typeof data.timestamp.toDate === 'function') {
        ts = data.timestamp.toDate().toISOString();
      }
      items.push({ id: doc.id, sessionId: doc.ref.parent.parent.id, ...data, timestamp: ts });
    });
    let nextCursor = null;
    if (items.length > limit) {
      const last = items[limit - 1];
      nextCursor = last && last.timestamp ? new Date(last.timestamp).getTime() : null;
    }
    return res.json({ items: items.slice(0, limit), nextCursor });
  } catch (err) {
    console.error('Erro ao listar uploads:', err.message);
    return res.status(500).json({ error: 'Falha ao buscar uploads.' });
  }
});

/**
 * Função utilitária para transmitir um anexo do Firebase Storage. Define cabeçalhos adequados
 * e faz streaming do arquivo para o cliente. O tipo de disposição (inline ou attachment)
 * é extraído de req.query.disposition.
 */
async function streamAttachmentByDoc(docRef, req, res) {
  const docSnap = await docRef.get();
  if (!docSnap.exists) {
    res.status(404).json({ error: 'Anexo não encontrado.' });
    return;
  }
  const data = docSnap.data();
  if (!bucket) {
    res.status(503).json({ error: 'Bucket de Storage indisponível.' });
    return;
  }
  const fileUrl = data.url;
  const bucketName = bucket.name;
  const idx = fileUrl.indexOf(bucketName + '/');
  if (idx === -1) {
    res.status(500).json({ error: 'URL do arquivo inválida.' });
    return;
  }
  const filePath = fileUrl.substring(idx + bucketName.length + 1);
  const file = bucket.file(filePath);
  let metadata;
  try {
    [metadata] = await file.getMetadata();
  } catch (err) {
    res.status(404).json({ error: 'Arquivo não encontrado no Storage.' });
    return;
  }
  const mimeType = metadata.contentType || data.mimeType || 'application/octet-stream';
  const disposition = req.query.disposition === 'attachment' ? 'attachment' : 'inline';
  const fileName = data.originalName || metadata.name || 'download';
  res.setHeader('Content-Type', mimeType);
  res.setHeader('Content-Disposition', `${disposition}; filename="${fileName}"`);
  res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition');
  const stream = file.createReadStream();
  stream.on('error', (err) => {
    console.error('Erro ao ler arquivo do Storage:', err.message);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Falha ao ler arquivo.' });
    } else {
      res.end();
    }
  });
  stream.pipe(res);
}

// Streaming de anexo via sessionId/attachmentId
app.get('/api/attachments/:sessionId/:attachmentId/stream', requireAdmin, async (req, res) => {
  const { sessionId, attachmentId } = req.params;
  try {
    const docRef = firestore
      .collection('conversations')
      .doc(sessionId)
      .collection('uploads')
      .doc(attachmentId);
    await streamAttachmentByDoc(docRef, req, res);
  } catch (err) {
    console.error('Erro ao fazer streaming do anexo:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// Streaming de anexo via attachmentId (busca global)
app.get('/api/attachments/:attachmentId/stream', requireAdmin, async (req, res) => {
  const { attachmentId } = req.params;
  try {
    const snap = await firestore
      .collectionGroup('uploads')
      .where(admin.firestore.FieldPath.documentId(), '==', attachmentId)
      .limit(1)
      .get();
    if (snap.empty) return res.status(404).json({ error: 'Anexo não encontrado.' });
    const docRef = snap.docs[0].ref;
    await streamAttachmentByDoc(docRef, req, res);
  } catch (err) {
    console.error('Erro ao localizar anexo global para streaming:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// Download de anexo (sessionId)
app.get('/api/attachments/:sessionId/:attachmentId/download', requireAdmin, async (req, res) => {
  req.query.disposition = 'attachment';
  const { sessionId, attachmentId } = req.params;
  try {
    const docRef = firestore
      .collection('conversations')
      .doc(sessionId)
      .collection('uploads')
      .doc(attachmentId);
    await streamAttachmentByDoc(docRef, req, res);
  } catch (err) {
    console.error('Erro ao baixar anexo:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// Download de anexo global (sem sessionId)
app.get('/api/attachments/:attachmentId/download', requireAdmin, async (req, res) => {
  req.query.disposition = 'attachment';
  const { attachmentId } = req.params;
  try {
    const snap = await firestore
      .collectionGroup('uploads')
      .where(admin.firestore.FieldPath.documentId(), '==', attachmentId)
      .limit(1)
      .get();
    if (snap.empty) return res.status(404).json({ error: 'Anexo não encontrado.' });
    const docRef = snap.docs[0].ref;
    await streamAttachmentByDoc(docRef, req, res);
  } catch (err) {
    console.error('Erro ao baixar anexo global:', err.message);
    res.status(500).json({ error: err.message });
  }
});


// Inicia o servidor apenas quando o módulo é executado diretamente.
if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Servidor iniciado em http://localhost:${PORT}`);
  });
}

// Exporta a aplicação Express para uso por servidores externos (Cloud Functions)
module.exports = app;