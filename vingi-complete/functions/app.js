/*
 * Implementação do servidor Express para as Cloud Functions.
 * Esta versão inclui todo o código de rotas, upload de arquivos, integração
 * com o Firebase, extração de texto de anexos e notificação via webpush.
 *
 * Observação: este arquivo é uma cópia do `app.js` presente na raiz do
 * projeto, ajustado para ser executado dentro da pasta `functions/` do
 * Firebase. Utilize as variáveis de ambiente e secret manager do Firebase
 * para configurar senhas e chaves.
 */

const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const admin = require('firebase-admin');
const OpenAI = require('openai');
const multer = require('multer');
let runtimeConfig = {};
try {
  runtimeConfig = require('firebase-functions').config();
} catch (_) {
  runtimeConfig = {};
}
// Biblioteca opcional para redimensionamento e compressão de imagens. Será utilizada se estiver instalada.
let sharp = null;
try {
  sharp = require('sharp');
} catch (_) {
  sharp = null;
}
const webpush = require('web-push');

// Dependências opcionais para extração de texto de currículos.
let pdfParse = null;
let mammoth = null;
try { pdfParse = require('pdf-parse'); } catch (_) { /* módulo não instalado */ }
try { mammoth = require('mammoth'); } catch (_) { /* módulo não instalado */ }

// Função auxiliar para extrair texto de arquivos PDF ou Word
// Retorna o texto extraído ou null caso não seja possível ou o módulo não esteja instalado.
async function extractTextFromBuffer(buffer, mimeType) {
  try {
    const type = (mimeType || '').toLowerCase();
    // Extrai texto de arquivos PDF
    if (pdfParse && type.includes('pdf')) {
      const data = await pdfParse(buffer);
      return data && data.text ? data.text : null;
    }
    // Extrai texto de documentos Word (docx ou doc)
    if (mammoth && (type.includes('wordprocessingml.document') || type.includes('msword') || type.includes('officedocument'))) {
      const result = await mammoth.extractRawText({ buffer });
      return result && result.value ? result.value : null;
    }
  } catch (err) {
    console.warn('Falha ao extrair texto do arquivo:', err.message);
  }
  return null;
}

// Usamos memoryStorage para Cloud Functions, evitando arquivos temporários no disco.
// Aumentamos o limite de arquivo para 20MB para permitir imagens maiores (serão reduzidas no upload).
// Configura upload via multer com limite reduzido de 5MB para prevenir uso excessivo de armazenamento
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 }
});

const app = express();
// Aplica CORS globalmente para todas as rotas
app.use(cors({ origin: true }));
app.use(express.json());

// ---------- Firebase Admin (default credentials ou service account) ----------
let firestore = null;
let storage = null;
let bucket = null;
try {
  if (!admin.apps.length) {
    let svc = null;
    let projectId = null;
    const tryPaths = [
      path.join(__dirname, 'serviceAccountKey.json'),
    ];
    for (const p of tryPaths) {
      if (fs.existsSync(p)) {
        svc = require(p);
        projectId = svc.project_id;
        break;
      }
    }
    let storageBucketName = undefined;
    if (projectId) {
      storageBucketName = `${projectId}.firebasestorage.app`;
    } else if (process.env.GCLOUD_PROJECT) {
      storageBucketName = `${process.env.GCLOUD_PROJECT}.firebasestorage.app`;
    }
    // Fallback para variável de ambiente ou bucket padrão. Se definido explicitamente,
    // process.env.STORAGE_BUCKET tem precedência. Caso contrário, utiliza o domínio
    // firebasestorage.app. Projetos antigos ainda podem usar appspot.com, basta
    // definir STORAGE_BUCKET ou ajustar manualmente.
    if (!storageBucketName) {
      storageBucketName = process.env.STORAGE_BUCKET || 'agenda-44f53.firebasestorage.app';
    }
    // Se existir um service account, utiliza-o. Caso contrário, usa as credenciais padrão do ambiente.
    const init = svc
      ? { credential: admin.credential.cert(svc), storageBucket: storageBucketName }
      : { credential: admin.credential.applicationDefault(), storageBucket: storageBucketName };
    admin.initializeApp(init);
  }
  firestore = admin.firestore();
  storage = admin.storage();
  // Garante que utilizamos o bucket definido no momento da inicialização. Caso não exista, tenta usar STORAGE_BUCKET ou agenda-44f53.appspot.com.
  try {
    const bucketName = admin.app().options && admin.app().options.storageBucket
      ? admin.app().options.storageBucket
      : (process.env.STORAGE_BUCKET || 'agenda-44f53.firebasestorage.app');
    bucket = admin.storage().bucket(bucketName);
  } catch (err) {
    console.warn('Falha ao obter bucket padrão:', err.message);
    bucket = admin.storage().bucket(process.env.STORAGE_BUCKET || 'agenda-44f53.firebasestorage.app');
  }
} catch (e) {
  console.warn('Falha no Firebase Admin:', e.message);
}

// ---------- Config persistente (Firestore -> fallback arquivo) ----------
const CONFIG_FILE = path.join(__dirname, 'config.json');
let configCache = {
  contacts: { 
    curriculum: '', 
    site: '',
    // WhatsApp por categoria - Configure seus números aqui
    whatsapp: {
      AMOSTRAS: '',      // Comercial
      ESTAMPAS: '',      // Desenvolvimento
      ATENDIMENTO: '',   // Suporte Geral
      OUTROS: '',        // Suporte Geral (fallback)
      default: ''        // Padrão
    }
  },
  prompt: '',
  kbGeneral: '',
  openaiKey: '',
  adminPassword: '',
  kbContextual: {
    CURRICULUM: 'Setor de Recursos Humanos. Lida com seleção de candidatos, vagas de emprego e estágios.',
    AMOSTRAS: 'Setor Comercial. Lida com pedidos de amostras, cotações, informações sobre produtos e atendimento a clientes.',
    ESTAMPAS: 'Setor de Desenvolvimento e Estamparia. Lida com fornecedores, criação de novas estampas, desenvolvimento técnico.',
    ATENDIMENTO: 'Setor de Suporte Geral. Lida com dúvidas administrativas, problemas técnicos gerais, reclamações e outros assuntos.',
    OUTROS: 'Assuntos diversos que não se encaixam nas demais categorias. Use para registrar solicitações personalizadas e encaminhar para a gestão.'
  },
  ui: {
    chips: [
      { label: 'Enviar Currículo', category: 'CURRICULUM' },
      { label: 'Pedir Amostras/Cotação', category: 'AMOSTRAS' },
      { label: 'Desenvolvimento/Estampas', category: 'ESTAMPAS' },
      { label: 'Atendimento Geral/Outros', category: 'ATENDIMENTO' },
      { label: 'Conhecer o site', category: 'SITE' },
    ],
    showWhatsappButton: true,
    whatsappMessages: {
      AMOSTRAS: 'Olá! Vim do chat online da Vingi. Gostaria de solicitar amostras/cotação.',
      ESTAMPAS: 'Olá! Vim do chat online da Vingi. Preciso falar sobre desenvolvimento/estampas.',
      ATENDIMENTO: 'Olá! Vim do chat online da Vingi. Preciso de atendimento.',
      OUTROS: 'Olá! Vim do chat online da Vingi. Tenho uma solicitação.'
    }
  },
  initialMessage:
    'Olá! Seja bem-vindo(a) ao Atendimento Virtual da Vingi Têxtil, a sua fábrica de malhas e tecidos. Para direcionar melhor o seu atendimento, por favor, escolha uma das opções abaixo ou digite sua necessidade.',
  termsWhatsapp:
    'Ao continuar no WhatsApp, você concorda com nossos termos de uso e política de privacidade. Todas as conversas e dados fornecidos serão registradas e utilizadas apenas para fins de atendimento e melhoria dos nossos serviços, e você se compromete a manter uma comunicação profissional e focada no assunto da Vingi Têxtil.',
  vapidPublicKey: process.env.VAPID_PUBLIC_KEY || '',
  vapidPrivateKey: process.env.VAPID_PRIVATE_KEY || '',
};

// Configuração do WebPush (Chaves PWA)
if (configCache.vapidPublicKey && configCache.vapidPrivateKey) {
  webpush.setVapidDetails(
    'mailto:admin@vingitextil.com.br',
    configCache.vapidPublicKey,
    configCache.vapidPrivateKey
  );
}

let pushSubscriptions = [];
const DEFAULT_SERVER_HINT =
  'Verifique se as Cloud Functions estão implantadas e se as secrets OPENAI_API_KEY e ADMIN_PASSWORD (além das chaves VAPID, se usadas) estão configuradas no Firebase.';
const HANDOFF_ACTIVE_STATUSES = ['human_assigned', 'human_active'];

function isFirestoreIndexError(err) {
  return !!(err && typeof err.message === 'string' && err.message.includes('index') && err.message.includes('https://'));
}

function buildQueueEntriesFromDocs(docs) {
  const queue = [];
  docs.forEach((doc) => {
    const data = doc.data();
    if (data.handoff_status !== 'in_queue') return;
    queue.push({
      sessionId: doc.id,
      category: data.category || 'ATENDIMENTO',
      meta: data.meta || {},
      timestamp:
        data.handoff_requested_at?.toMillis?.() ||
        data.updatedAt?.toMillis?.() ||
        Date.now(),
      messages: data.messages || [],
    });
  });
  queue.sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
  return queue;
}

function buildActiveEntriesFromDocs(docs) {
  const active = [];
  docs.forEach((doc) => {
    const data = doc.data();
    if (!HANDOFF_ACTIVE_STATUSES.includes(data.handoff_status)) return;
    active.push({
      sessionId: doc.id,
      category: data.category || 'ATENDIMENTO',
      meta: data.meta || {},
      assignedAgent: data.assigned_agent || 'Agente',
      timestamp: data.updatedAt?.toMillis?.() || Date.now(),
      handoffStatus: data.handoff_status,
    });
  });
  active.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
  return active;
}

async function loadPushSubscriptions() {
  if (!firestore) return;
  try {
    const snap = await firestore.collection('pushSubscriptions').get();
    pushSubscriptions = snap.docs.map((doc) => doc.data());
  } catch (e) {
    console.warn('Falha ao carregar subscriptions PWA:', e.message);
  }
}

async function notifyNewAttachment(category, fileName, userName) {
  if (pushSubscriptions.length === 0 || !configCache.vapidPublicKey) {
    console.log('Notificação PWA desabilitada (sem subscriptions ou chaves VAPID).');
    return;
  }
  const payload = JSON.stringify({
    title: `NOVO ${category} RECEBIDO`,
    body: `${userName} enviou o arquivo: ${fileName}. Acesse o Admin para conferir.`,
    url: '/admin.html?tab=conversations',
  });
  for (const subscription of pushSubscriptions) {
    try {
      await webpush.sendNotification(subscription, payload);
    } catch (error) {
      console.error('Falha ao enviar push notification:', error);
      if (error.statusCode === 410 && firestore) {
        await firestore.collection('pushSubscriptions').doc(subscription.keys.auth).delete().catch(() => {});
      }
    }
  }
  loadPushSubscriptions();
}

// ========== NOTIFY ADMINS (HANDOFF) ==========
async function notifyAdmins(sessionId, category, clientName) {
  if (pushSubscriptions.length === 0 || !configCache.vapidPublicKey) {
    console.log('Notificação admin desabilitada (sem subscriptions).');
    return;
  }
  
  const payload = JSON.stringify({
    title: `Novo Atendimento - ${category}`,
    body: `${clientName} solicitou atendimento humano.`,
    url: '/admin.html?view=queue',
    tag: `handoff-${sessionId}`
  });
  
  for (const subscription of pushSubscriptions) {
    try {
      await webpush.sendNotification(subscription, payload);
    } catch (error) {
      console.error('Push para admin falhou:', error);
      if (error.statusCode === 410 && firestore) {
        await firestore.collection('pushSubscriptions')
          .doc(subscription.keys.auth)
          .delete()
          .catch(() => {});
      }
    }
  }
  loadPushSubscriptions();
}

loadPushSubscriptions();

async function loadConfig() {
  if (firestore) {
    try {
      const doc = await firestore.collection('settings').doc('global').get();
      const firestoreData = doc.exists ? doc.data() : {};
      configCache = {
        ...configCache,
        ...firestoreData,
        vapidPublicKey:
          process.env.VAPID_PUBLIC_KEY || firestoreData.vapidPublicKey || configCache.vapidPublicKey,
        vapidPrivateKey:
          process.env.VAPID_PRIVATE_KEY || firestoreData.vapidPrivateKey || configCache.vapidPrivateKey,
      };
      return;
    } catch (_) {}
  }
  // Fallback para arquivo local
  try {
    if (fs.existsSync(CONFIG_FILE)) {
      const f = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
      configCache = {
        ...configCache,
        ...f,
        vapidPublicKey:
          process.env.VAPID_PUBLIC_KEY || f.vapidPublicKey || configCache.vapidPublicKey,
        vapidPrivateKey:
          process.env.VAPID_PRIVATE_KEY || f.vapidPrivateKey || configCache.vapidPrivateKey,
      };
    } else {
      fs.writeFileSync(CONFIG_FILE, JSON.stringify(configCache, null, 2));
    }
  } catch (_) {}
}

async function saveConfig(newCfg) {
  // Mescla o novo objeto na cache local e persiste no Firestore (sobrescrevendo)
  configCache = { ...configCache, ...newCfg };
  if (firestore) {
    const docRef = firestore.collection('settings').doc('global');
    // Não salvamos chaves secretas de administração na configuração pública
    const { vapidPublicKey, vapidPrivateKey, adminPassword, openaiKey, ...dataToSave } = configCache;
    try {
      // Sobrescreve o documento inteiro para permitir remoção de campos (sem merge)
      await docRef.set(dataToSave);
    } catch (e) {
      console.error('Falha ao salvar config no Firestore:', e);
    }
  } else {
    try {
      fs.writeFileSync(CONFIG_FILE, JSON.stringify(configCache, null, 2));
    } catch (e) {
      console.error('Falha ao salvar config no arquivo:', e);
    }
  }
}
loadConfig();

function getAdminPassword() {
  const envPass = (process.env.ADMIN_PASSWORD || '').trim();
  if (envPass) return envPass;
  const legacyPass = (runtimeConfig.admin?.password || '').trim();
  if (legacyPass) return legacyPass;
  return (configCache.adminPassword || '').trim();
}

function requireAdmin(req, res, next) {
  const pass = getAdminPassword();
  if (!pass) return res.status(503).json({ error: 'Admin desabilitado: ADMIN_PASSWORD não definida no Secret Manager.' });
  const provided = req.header('x-admin-pass') || '';
  if (provided !== pass) return res.status(401).json({ error: 'Não autorizado. Chave de acesso inválida.' });
  next();
}

// Função auxiliar para salvar mensagens no Firestore
async function appendMessage(sessionId, role, content, meta = {}) {
  if (!firestore) return;
  const ref = firestore.collection('conversations').doc(sessionId);
  await ref.set(
    {
      messages: admin.firestore.FieldValue.arrayUnion({ role, content, timestamp: admin.firestore.Timestamp.now(), meta }),
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      category: meta.category || 'ATENDIMENTO',
    },
    { merge: true }
  );
}

async function saveUpload(sessionId, category, fileUrl, fileName, mimetype, metaData) {
  if (!firestore) return;
  const ref = firestore.collection('conversations').doc(sessionId).collection('uploads');
  await ref.add({
    sessionId,
    category,
    url: fileUrl,
    originalName: fileName,
    mimeType: mimetype,
    timestamp: admin.firestore.FieldValue.serverTimestamp(),
    meta: metaData,
    admin_note: '',
    admin_status: 'new',
  });
}

async function deleteAttachment(sessionId, attachmentId, fileUrl) {
  if (!firestore || !bucket) throw new Error('Serviços de Storage/Firestore indisponíveis.');
  if (fileUrl) {
    const bucketName = bucket.name;
    const pathParts = fileUrl.split(`${bucketName}/`);
    if (pathParts.length > 1) {
      const filePath = pathParts[1];
      try {
        await bucket.file(filePath).delete();
      } catch (e) {
        if (e.code !== 404) console.warn(`Falha ao deletar arquivo do Storage ${filePath}:`, e.message);
      }
    }
  }
  await firestore.collection('conversations').doc(sessionId).collection('uploads').doc(attachmentId).delete();
}

async function deleteConversationAndAttachments(sessionId) {
  if (!firestore) throw new Error('Firestore indisponível.');
  const uploadsSnap = await firestore
    .collection('conversations')
    .doc(sessionId)
    .collection('uploads')
    .get();
  const deletePromises = [];
  uploadsSnap.forEach((doc) => {
    const data = doc.data();
    deletePromises.push(deleteAttachment(sessionId, doc.id, data.url));
  });
  await Promise.all(deletePromises);
  await firestore.collection('conversations').doc(sessionId).delete();
}

function pickHistoryForModel(msgs, max = 10) {
  const filtered = msgs
    .filter((m) => m.role === 'user' || m.role === 'assistant')
    .map((m) => {
      let content = m.content;
      if (m.role === 'assistant' && content.trim().startsWith('{') && content.trim().endsWith('}')) {
        try {
          const parsed = JSON.parse(content);
          content = parsed.response || content;
        } catch (e) {}
      }
      return { role: m.role, content: content };
    });
  return filtered.slice(-max);
}

function getCategoryLabel(categoryKey) {
  const chip = configCache.ui.chips.find((c) => c.category === categoryKey);
  return chip ? chip.label : categoryKey;
}

// Prompt para a IA
function systemPrompt(contextualData) {
  const categoryContext =
    contextualData.category && configCache.kbContextual && configCache.kbContextual[contextualData.category]
      ? configCache.kbContextual[contextualData.category]
      : (configCache.kbContextual && configCache.kbContextual.ATENDIMENTO) || 'Atendimento Geral da Vingi Têxtil';
  const isAwaitingData = ['awaiting_name', 'awaiting_whatsapp', 'awaiting_email', 'awaiting_company_name'].includes(contextualData.status);
  const currentStatus = contextualData.status;
    const rules = [
      // Tom e contexto geral
      'Você é o atendente virtual da Vingi Têxtil, uma fábrica de tecidos e malhas. Use um tom simpático, acolhedor e conciso. Sempre responda em PT-BR.',
      // Comportamento em relação a temas irrelevantes ou ofensivos
      'Se o usuário utilizar palavrões, xingamentos ou linguagem abusiva/anárquica, responda educadamente que este tipo de linguagem não é permitido e encerre o atendimento, marcando `meta.status` como "blocked" e `meta.transfer_ready` como true.',
      'Se o assunto parecer fora do universo de tecidos, malhas, produtos, vendas ou vagas da Vingi Têxtil, primeiro peça gentilmente para o usuário explicar melhor a sua dúvida. Caso confirme que é um assunto totalmente alheio à empresa, oriente o usuário a procurar outro canal de suporte, sem bloquear imediatamente.',
      // Regras de coleta e transição de estados
      'PRIORIDADE: se `meta.status` for "new" ou "awaiting_category", sua única ação é guiar o usuário a escolher uma categoria (chip). Não solicite dados pessoais nesta fase.',
      `${isAwaitingData ? 'O usuário já forneceu alguns dados de contato. Foque em obter o dado que falta antes de prosseguir.' : ''}`,
      'Utilize o `meta.status` (awaiting_name, awaiting_whatsapp, awaiting_email, awaiting_company_name, awaiting_details, ready_to_transfer, blocked) para guiar o fluxo da conversa.',
      `O contexto atual da conversa é **${contextualData.category}**: ${categoryContext}`,
      // Regras específicas por categoria e status para coleta de informações
      `SE Categoria for CURRICULUM e status for ${currentStatus}: ` +
        (currentStatus === 'awaiting_email'
          ? 'Peça a área de interesse e mude o status para awaiting_details.'
          : currentStatus === 'awaiting_details'
          ? 'Use a última mensagem do usuário para gerar o resumo (meta.summary), defina `meta.transfer_ready` como true, e oriente o usuário a enviar o currículo somente uma vez pelo botão Anexar.'
          : ''),
      `SE Categoria for AMOSTRAS ou ESTAMPAS e status for ${currentStatus}: ` +
        (currentStatus === 'awaiting_email'
          ? 'Peça o nome da empresa e mude o status para awaiting_company_name.'
          : currentStatus === 'awaiting_company_name'
          ? 'Peça um resumo da solicitação e mude o status para awaiting_details.'
          : currentStatus === 'awaiting_details'
          ? 'Use a última mensagem para gerar o resumo (meta.summary), defina `meta.transfer_ready` como true e explique que o envio de anexos (arte/imagem) é opcional. Oriente que, se quiser anexar, use o botão Anexar apenas uma vez.'
          : ''),
      `SE Categoria for ATENDIMENTO ou OUTROS e status for ${currentStatus}: ` +
        (currentStatus === 'awaiting_email'
          ? 'Peça uma descrição clara do assunto e mude o status para awaiting_details.'
          : currentStatus === 'awaiting_details'
          ? 'Use a última mensagem para gerar o resumo (meta.summary), defina `meta.transfer_ready` como true e responda que a solicitação será encaminhada.'
          : ''),
      'TRANSFERÊNCIA: Quando todos os dados (Nome, WhatsApp, Email, Detalhe/Empresa) forem coletados e `meta.summary` estiver definido, defina `meta.transfer_ready` como true e prepare uma resposta de encerramento.',
      'Resumo Inteligente para Admin (meta.summary): deve ser curto (máx. 100 caracteres), iniciar com a Categoria e descrever a intenção. Ex.: "CURRICULUM: busca vaga para design.", "AMOSTRAS: cotação de malha Piquet".',
      '**SUA RESPOSTA DEVE SER UM OBJETO JSON:** {"response": "Mensagem ao usuário", "meta": {...}}. Sempre inclua o objeto `meta` atualizado. Nunca escreva o resumo no campo `response`.',
      // Diretrizes para naturalidade e clareza
      'Converse de forma natural, tratando o usuário pelo nome quando possível. Não repita a mesma instrução em mensagens subsequentes: por exemplo, não peça várias vezes para anexar um arquivo.',
      'Depois de coletar todos os dados e gerar o resumo, pergunte se o usuário deseja enviar um anexo apenas uma vez. Se desejar, oriente a usar o botão Anexar. Caso contrário, finalize a conversa de forma amigável e convide a voltar ao menu.',
    ];
  const kb = configCache?.kbGeneral || '';
  const extra = configCache?.prompt ? '\nInstruções da empresa:\n' + configCache.prompt : '';
  const base = rules.join(' ') + extra + (kb ? '\nBase de Conhecimento da Vingi:\n' + kb : '');
  return [{ role: 'system', content: base }];
}

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Chat handler function replicating the full conversational flow from the original server
async function processChat(sessionId, message, currentMeta) {
  await loadConfig();
  // Estado inicial do contexto. Campos extras que o modelo poderá usar para decidir etapas.
  let hist = [];
  let contextualData = {
    status: 'new', // new, awaiting_category, awaiting_name, awaiting_whatsapp, awaiting_email, awaiting_details, ready_to_transfer, awaiting_company_name, blocked
    name: '',
    whatsapp: '',
    email: '',
    company_name: '',
    category: 'ATENDIMENTO',
    summary: '',
    transfer_ready: false,
    ...currentMeta,
  };

  let lastUserMessage = '';
  try {
    // Recupera histórico da conversa para continuação (se existir)
    if (firestore) {
      try {
        const doc = await firestore.collection('conversations').doc(sessionId).get();
        if (doc.exists) {
          const data = doc.data();
          if (Array.isArray(data.messages)) {
            hist = data.messages;
            // Pega a última meta com dados completos para preencher nome/whatsapp/email persistentes
            const lastCompleteMeta = hist
              .slice()
              .reverse()
              .find((m) => m.meta && (m.meta.name || m.meta.whatsapp || m.meta.email))?.meta || {};
            contextualData.name = contextualData.name || lastCompleteMeta.name || '';
            contextualData.whatsapp = contextualData.whatsapp || lastCompleteMeta.whatsapp || '';
            contextualData.email = contextualData.email || lastCompleteMeta.email || '';
          }
          lastUserMessage = hist.findLast((m) => m.role === 'user')?.content || '';
        }
      } catch (_) {}
    }

  // Se a conversa já estiver bloqueada, mantemos o status e respondemos com uma mensagem final
  if (contextualData.status === 'blocked') {
    // Apenas registra a nova mensagem e retorna a resposta de bloqueio
    await appendMessage(sessionId, 'user', message, contextualData);
    return {
      response:
        'O atendimento foi finalizado por desvio de assunto. Por favor, reinicie o chat se tiver um assunto comercial sobre a Vingi Têxtil.',
      chips: [],
      meta: contextualData,
      termsWhatsapp: configCache.termsWhatsapp,
    };
  }

  // 1. Lógica para a primeira mensagem: inicia fluxo ou re-exibe chips
  // Se a sessão é nova OU o status é new/awaiting_category e a mensagem é 'iniciar', forçamos awaiting_category
  if (
    hist.length === 0 ||
    message.toLowerCase() === 'iniciar' ||
    contextualData.status === 'new'
  ) {
    // Transição para awaiting_category e reenvio da mensagem inicial
    contextualData.status = 'awaiting_category';
    // Todas as categorias disponíveis (exceto SITE, que o front trata separadamente)
    const allChips = (configCache.ui?.chips || []).filter((c) => c.category !== 'SITE');
    const shortInitialMessage =
      configCache.initialMessage ||
      'Olá! Bem-vindo ao Atendimento Virtual da Vingi Têxtil. Por favor, escolha uma opção:';
    // Se já há histórico ou a mensagem não é exatamente "iniciar", registramos a mensagem do usuário
    if (hist.length > 0 || message.toLowerCase() !== 'iniciar') {
      await appendMessage(sessionId, 'user', message, contextualData);
    }
    return {
      response: shortInitialMessage,
      chips: allChips,
      meta: contextualData,
      termsWhatsapp: configCache.termsWhatsapp,
    };
  }

  // 2. Tratamento de escolha de categoria (Chip)
  // Se estiver no modo awaiting_category e a mensagem for um dos chips, prosseguimos no fluxo sem IA
  const selectedChip = (configCache.ui?.chips || []).find(
    (c) => c.label.toLowerCase() === message.toLowerCase(),
  );
  if (contextualData.status === 'awaiting_category' && selectedChip) {
    await appendMessage(sessionId, 'user', message, contextualData);
    const category = selectedChip.category;
    // Caso seja o chip "SITE", respondemos com o link e reiniciamos o menu
    if (category === 'SITE') {
      const reply = `Claro! O link para o nosso site será aberto em uma nova aba: **${
        configCache.contacts?.site || 'Link não configurado'
      }**`;
      // Reinicia o fluxo após abrir o site
      const updatedMeta = {
        ...contextualData,
        status: 'awaiting_category',
        category: 'ATENDIMENTO',
        transfer_ready: false,
      };
      const restartMsg =
        'Bem-vindo de volta ao menu! Escolha sua próxima opção de atendimento.';
      await appendMessage(sessionId, 'assistant', reply, updatedMeta);
      return {
        response: reply,
        chips: (configCache.ui?.chips || []).filter((c) => c.category !== 'SITE'),
        meta: updatedMeta,
        termsWhatsapp: configCache.termsWhatsapp,
        restartMsg: restartMsg,
      };
    }
    // Para outras categorias, definimos a categoria selecionada e seguimos para coleta de dados
    contextualData.category = category;
    let reply = '';
    const selectedLabel = selectedChip.label;
    // Se já temos todos os dados de contato, pulamos para próximos passos sem pedir novamente
    if (contextualData.name && contextualData.whatsapp && contextualData.email) {
      if (category === 'AMOSTRAS' || category === 'ESTAMPAS') {
        contextualData.status = 'awaiting_company_name';
        reply = `Olá, **${contextualData.name}**! Como você já forneceu seus contatos, podemos seguir. Qual o nome da sua empresa?`;
      } else {
        // CURRICULUM, ATENDIMENTO, OUTROS
        contextualData.status = 'awaiting_details';
        reply = `Olá, **${contextualData.name}**! Como você já forneceu seus contatos, por favor, detalhe sua solicitação para **${selectedLabel}**.`;
      }
    } else {
      contextualData.status = 'awaiting_name';
      reply = `Perfeito! Atendimento para **${selectedLabel}**. Qual é o seu nome completo?`;
    }
    await appendMessage(sessionId, 'assistant', reply, contextualData);
    return {
      response: reply,
      chips: [],
      meta: contextualData,
      termsWhatsapp: configCache.termsWhatsapp,
    };
  }

  // 3. Processamento via IA (incluindo quando o status é awaiting_category, mas a mensagem NÃO é um chip)
  // Prepara histórico para o modelo (últimas 8 mensagens)
  const modelHistory = pickHistoryForModel(hist, 8);
  const systemInstruction =
    systemPrompt(contextualData)[0].content +
    `\n--- Estado Atual do Chat (meta): ${JSON.stringify(contextualData)}`;
  const msgs = [
    { role: 'system', content: systemInstruction },
    ...modelHistory,
    { role: 'user', content: message },
  ];
  // Inicializa a API da OpenAI
  let client;
  try {
    client = getOpenAI();
  } catch (e) {
    console.error('OpenAI indisponível:', e.message);
    await appendMessage(sessionId, 'user', message, contextualData);
    return {
      response:
        'Desculpe, o serviço de inteligência artificial está indisponível no momento. Por favor, tente novamente mais tarde.',
      chips: (configCache.ui?.chips || []).filter((c) => c.category !== 'SITE'),
      meta: contextualData,
      termsWhatsapp: configCache.termsWhatsapp,
    };
  }
  // Gera a resposta via modelo. Usamos gpt-3.5-turbo como padrão nas Cloud Functions para custo e velocidade.
  let completion;
  try {
    completion = await client.chat.completions.create({
      model: 'gpt-3.5-turbo',
      messages: msgs,
      temperature: 0.5,
      max_tokens: 400,
      // Formato JSON para garantir que a IA retorne um objeto com response e meta
      response_format: { type: 'json_object' },
    });
  } catch (err) {
    // Caso a chamada à OpenAI falhe (ex.: chave ausente ou serviço indisponível),
    // registramos a mensagem do usuário e retornamos uma resposta de fallback.
    console.error('Falha ao gerar resposta via OpenAI:', err.message);
    await appendMessage(sessionId, 'user', message, contextualData);
    return {
      response:
        'Desculpe, o serviço de inteligência artificial está indisponível no momento. Por favor, tente novamente mais tarde.',
      chips: (configCache.ui?.chips || []).filter((c) => c.category !== 'SITE'),
      meta: contextualData,
      termsWhatsapp: configCache.termsWhatsapp,
    };
  }
  let aiResponse, reply;
  let newMeta = {};
  let returnedChips = [];
  try {
    aiResponse = JSON.parse(
      completion.choices?.[0]?.message?.content?.trim() || '{}',
    );
    reply =
      aiResponse.response ||
      'Desculpe, não consegui processar a resposta. Tente novamente.';
    newMeta = { ...contextualData, ...aiResponse.meta };
    // Limpa WhatsApp (apenas dígitos, remove 55 inicial)
    if (newMeta.whatsapp) {
      newMeta.whatsapp = newMeta.whatsapp
        .replace(/[^\d]/g, '')
        .replace(/^55/, '');
    }
    newMeta.category = newMeta.category
      ? newMeta.category.toUpperCase()
      : contextualData.category;
    // Transições de estado manuais (com base na meta retornada)
    // 1. Se IA bloqueou
    if (newMeta.status === 'blocked') {
      newMeta.transfer_ready = true;
      reply =
        reply ||
        'O atendimento foi finalizado por desvio de assunto. Por favor, reinicie o chat se tiver um assunto comercial sobre a Vingi Têxtil.';
    }
    // 2. Classificação automática se status for awaiting_category e IA sugeriu uma categoria
    if (
      contextualData.status === 'awaiting_category' &&
      newMeta.category &&
      newMeta.category !== 'ATENDIMENTO' &&
      newMeta.category !== 'SITE' &&
      newMeta.status !== 'blocked'
    ) {
      const newCategoryLabel = getCategoryLabel(newMeta.category);
      if (contextualData.name && contextualData.whatsapp && contextualData.email) {
        if (newMeta.category === 'AMOSTRAS' || newMeta.category === 'ESTAMPAS') {
          newMeta.status = 'awaiting_company_name';
          reply = `Entendido! Direcionei para **${newCategoryLabel}**. Como você já forneceu seus contatos, qual o nome da sua empresa?`;
        } else {
          newMeta.status = 'awaiting_details';
          reply = `Entendido! Direcionei para **${newCategoryLabel}**. Como você já forneceu seus contatos, por favor, detalhe sua solicitação.`;
        }
      } else {
        newMeta.status = 'awaiting_name';
        reply = `Entendido! Atendimento para **${newCategoryLabel}**. Qual é o seu nome completo?`;
      }
    }
    // 3. Coleta de dados e transições automáticas
    if (newMeta.status !== 'blocked' && contextualData.status !== 'awaiting_category') {
      if (
        contextualData.status === 'awaiting_name' &&
        newMeta.name &&
        newMeta.name !== contextualData.name
      ) {
        newMeta.status = 'awaiting_whatsapp';
        reply = `Obrigado, ${newMeta.name}! Qual é o seu WhatsApp (DDD e número, só dígitos, ex: 11987654321)?`;
      }
      if (
        contextualData.status === 'awaiting_whatsapp' &&
        newMeta.whatsapp &&
        newMeta.whatsapp !== contextualData.whatsapp
      ) {
        newMeta.status = 'awaiting_email';
        reply = `Perfeito! E qual é o seu melhor e-mail?`;
      }
      if (
        contextualData.status === 'awaiting_company_name' &&
        newMeta.company_name &&
        newMeta.company_name !== contextualData.company_name
      ) {
        newMeta.status = 'awaiting_details';
        reply = `Agradeço! Agora, descreva sua solicitação com a ${newMeta.company_name}.`;
      }
      if (
        contextualData.status === 'awaiting_details' &&
        newMeta.summary &&
        newMeta.summary !== contextualData.summary
      ) {
        // Após coletar resumo, finaliza com a mensagem de encaminhamento ou solicitação de anexo
        newMeta.status = 'ready_to_transfer';
        if (newMeta.category === 'CURRICULUM') {
          reply =
            'Solicitação de currículo registrada! Agora, clique em **Anexar** abaixo para enviar seu currículo.';
          newMeta.transfer_ready = false; // permite upload
        } else if (newMeta.category === 'AMOSTRAS' || newMeta.category === 'ESTAMPAS') {
          reply =
            'Solicitação registrada! Um momento. Se precisar enviar um anexo (como uma imagem de arte ou amostra), use o botão **Anexar** abaixo. Caso contrário, sua solicitação será encaminhada.';
          newMeta.transfer_ready = false;
        } else {
          reply =
            'Solicitação registrada! Seu atendimento será encaminhado ao setor responsável e entraremos em contato com você em breve.';
          newMeta.transfer_ready = true;
        }
      }
      
      // HANDOFF LOGIC: Oferecer atendimento humano após coletar dados
      if (
        newMeta.status === 'ready_to_transfer' && 
        newMeta.category !== 'CURRICULUM' &&
        !newMeta.handoff_asked
      ) {
        newMeta.handoff_asked = true;
        reply = `${reply}\n\nGostaria de falar com um de nossos atendentes para continuar o atendimento?`;
        
        // Retorna com flag para mostrar opções de handoff
        await delay(Math.floor(Math.random() * 800) + 700);
        await appendMessage(sessionId, 'user', message, contextualData);
        await appendMessage(sessionId, 'assistant', JSON.stringify(aiResponse), newMeta);
        
        return {
          response: reply,
          chips: returnedChips,
          meta: newMeta,
          show_handoff_options: true,
          termsWhatsapp: configCache.termsWhatsapp,
        };
      }
    }
  } catch (e) {
    console.error('Erro ao parsear JSON da OpenAI:', e);
    reply = 'Houve um erro interno ao processar a IA. Tente novamente.';
    newMeta = contextualData;
  }
  // Aguarda um tempo aleatório para simular digitação (entre 700ms e 1.5s)
  await delay(Math.floor(Math.random() * 800) + 700);
  // Salva a mensagem do usuário e da IA (como JSON completo) no histórico para referência futura
  await appendMessage(sessionId, 'user', message, contextualData);
  await appendMessage(sessionId, 'assistant', JSON.stringify(aiResponse), newMeta);
    return {
      response: reply,
      chips: returnedChips,
      meta: newMeta,
      termsWhatsapp: configCache.termsWhatsapp,
    };
  } catch (err) {
    console.error('processChat fallback error:', err);
    return {
      response:
        'Desculpe, tivemos um problema para continuar o atendimento agora. Nossa equipe já foi acionada, tente novamente em instantes.',
      chips: (configCache.ui?.chips || []).filter((c) => c.category !== 'SITE'),
      meta: contextualData,
      termsWhatsapp: configCache.termsWhatsapp,
    };
  }
}

function getOpenAI() {
  if (_openai) return _openai;
  const key =
    (process.env.OPENAI_API_KEY ||
      process.env.OPENAI_KEY ||
      runtimeConfig.openai?.key ||
      configCache.openaiKey ||
      '').trim();
  if (!key) throw new Error('OPENAI_API_KEY não definida.');
  _openai = new OpenAI({ apiKey: key });
  return _openai;
}

let _openai = null;

// Funções HTTP
// Lista de palavras consideradas ofensivas para filtrar a conversa de chat. Caso a mensagem do usuário
// contenha um desses termos, uma resposta de aviso é retornada imediatamente.
const blockedWords = [
  'bosta', 'merda', 'porra', 'puta', 'caralho', 'vagabunda', 'vagabundo'
];

app.get('/api/config', async (req, res) => {
  await loadConfig();
  const { vapidPrivateKey, ...publicConfig } = configCache;
  publicConfig.vapidPublicKey = process.env.VAPID_PUBLIC_KEY || configCache.vapidPublicKey || '';
  return res.json(publicConfig);
});

app.post('/api/config', requireAdmin, async (req, res) => {
  const { contacts, prompt, ui, kbGeneral, termsWhatsapp, kbContextual, initialMessage } = req.body || {};
  const toSave = {};
  if (contacts && typeof contacts === 'object') toSave.contacts = contacts;
  if (typeof prompt === 'string') toSave.prompt = prompt;
  if (ui && typeof ui === 'object') toSave.ui = ui;
  if (typeof kbGeneral === 'string') toSave.kbGeneral = kbGeneral;
  if (typeof termsWhatsapp === 'string') toSave.termsWhatsapp = termsWhatsapp;
  if (kbContextual && typeof kbContextual === 'object') toSave.kbContextual = kbContextual;
  if (typeof initialMessage === 'string') toSave.initialMessage = initialMessage;
  await saveConfig(toSave);
  return res.json({ ok: true });
});

app.post('/api/admin/login', (req, res) => {
  const { password } = req.body || {};
  const provided = (password || '').trim();
  const expected = getAdminPassword();
  if (provided && provided === expected) {
    return res.json({ ok: true });
  }
  return res.status(401).json({ ok: false, error: 'Chave de acesso inválida.' });
});

// Upload route
// Endpoint de chat principal
app.post('/api/chat', async (req, res) => {
  const { sessionId, message, meta: currentMeta } = req.body || {};
  if (!sessionId || typeof message !== 'string') {
    return res.status(400).json({ error: 'Parâmetros inválidos.' });
  }
  const lower = message.toLowerCase();
  if (blockedWords.some((w) => lower.includes(w))) {
    return res.json({
      response:
        'Detectamos linguagem ofensiva. Por favor, mantenha uma comunicação respeitosa ou encerraremos o atendimento.',
      meta: { status: 'abusive_language', transfer_ready: true },
    });
  }
  try {
    const { response, chips, meta, termsWhatsapp } = await processChat(sessionId, message, currentMeta || {});
    return res.json({ response, chips, meta, termsWhatsapp });
  } catch (err) {
    console.error('Erro ao processar chat:', err.message);
    // Define um código de erro específico quando a chave da OpenAI não estiver configurada
    let errorCode = 'internal_error';
    if (err.message && err.message.includes('OPENAI_API_KEY')) {
      errorCode = 'missing_openai_key';
    }
    // Inclui a mensagem original para ajudar na depuração
    return res.status(500).json({
      error: err.message,
      errorCode,
      hint: errorCode === 'missing_openai_key'
        ? 'Defina a secret OPENAI_API_KEY no Firebase (Functions -> Secret Manager) ou no arquivo functions/.env para uso local.'
        : DEFAULT_SERVER_HINT,
    });
  }
});

// Permite preflight CORS específico para upload
// Permite preflight CORS específico para upload e endpoints de URL assinada.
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
 * realiza registro no Firestore, envia notificação PWA e adiciona uma
 * mensagem de confirmação na conversa. Retorna { ok: true, url, fileName, preview }.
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
      // Tipos de áudio suportados
      'audio/webm',
      'audio/ogg',
      'audio/mpeg',
      'audio/mp3',
      'audio/wav',
      'audio/x-wav',
      'audio/aac',
      'audio/m4a',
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
    // Limite reduzido para 5MB para prevenir uso excessivo de armazenamento
    const MAX_SIZE_BYTES = 5 * 1024 * 1024;
    if (fileBuffer.length > MAX_SIZE_BYTES) {
      return res.status(400).json({ error: `O arquivo ${fileName} excede o limite de 5MB.` });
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
      await notifyNewAttachment(category, fileName, meta.name || 'Cliente');
      // Adiciona mensagem confirmando upload
      const confirmationMsg = `Anexo **${fileName}** enviado! O setor de ${getCategoryLabel(category)} foi notificado e fará a análise.`;
      await appendMessage(sessionId, 'assistant', confirmationMsg, {
        category,
        status: 'upload_complete',
        transfer_ready: true,
        ...meta,
      });
    } catch (errReg) {
      console.error('Falha ao salvar no Firestore ou notificar PWA (uploadBase64):', errReg.message);
      // Mesmo que haja falha no registro, retornamos sucesso do upload
    }
    return res.json({ ok: true, url: uploadedFileUrl, fileName: fileName, preview: isImageUpload, categoryLabel: getCategoryLabel(category) });
  } catch (err) {
    console.error('Erro inesperado no uploadBase64:', err);
    return res.status(500).json({ error: 'Erro interno no servidor ao processar upload Base64.' });
  }
});

app.options('/api/sign-upload', (req, res) => {
  res.set('Access-Control-Allow-Origin', '*');
  res.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.set('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-admin-pass');
  return res.status(204).send('');
});

app.options('/api/notify-upload', (req, res) => {
  res.set('Access-Control-Allow-Origin', '*');
  res.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.set('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-admin-pass');
  return res.status(204).send('');
});

/**
 * Endpoint para gerar uma URL assinada para upload direto ao Firebase Storage.
 * O cliente deve enviar sessionId, fileName e mimeType no corpo. O servidor
 * responde com uma URL de upload (v4) e a URL pública final. Isso permite
 * que o frontend envie o arquivo diretamente ao Storage, evitando sobrecarregar
 * a função com o payload do arquivo.
 */
app.post('/api/sign-upload', async (req, res) => {
  try {
    const { sessionId, fileName, mimeType } = req.body || {};
    if (!sessionId || !fileName) {
      return res.status(400).json({ error: 'sessionId e fileName são obrigatórios.' });
    }
    if (!bucket) {
      return res.status(500).json({ error: 'Firebase Storage não configurado.' });
    }
    const safeName = String(fileName).replace(/[^a-zA-Z0-9.\-_]/g, '_');
    const destFileName = `uploads/${sessionId}/${Date.now()}-${safeName}`;
    const file = bucket.file(destFileName);
    const [uploadUrl] = await file.getSignedUrl({
      version: 'v4',
      action: 'write',
      expires: Date.now() + 10 * 60 * 1000,
      contentType: mimeType || 'application/octet-stream',
    });
    const publicUrl = `https://storage.googleapis.com/${bucket.name}/${destFileName}`;
    return res.json({ uploadUrl, publicUrl, destFileName });
  } catch (err) {
    console.error('Erro ao gerar URL de upload assinada:', err);
    return res.status(500).json({ error: 'Erro ao gerar URL de upload.' });
  }
});

/**
 * Endpoint para notificar o servidor que um upload concluído via URL assinada foi finalizado.
 * Espera sessionId, category, fileName, mimeType, publicUrl e meta (opcional) no corpo.
 * Registra o anexo no Firestore, envia notificação PWA e adiciona mensagem à conversa.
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
    try {
      const prefix = `https://storage.googleapis.com/${bucket.name}/`;
      if (publicUrl.startsWith(prefix)) {
        const pathRel = publicUrl.substring(prefix.length);
        const f = bucket.file(pathRel);
        await f.makePublic().catch(() => {});
      }
    } catch (_) {}
    await saveUpload(sessionId, category, publicUrl, fileName, mimeType, meta);
    try {
      await notifyNewAttachment(category, fileName, (meta && meta.name) || 'Cliente');
    } catch (nErr) {
      console.warn('Falha ao enviar notificação de novo anexo:', nErr.message);
    }
    try {
      const categoryLabel = getCategoryLabel(category);
      const confirmationMsg = `Anexo **${fileName}** enviado! O setor de ${categoryLabel} foi notificado e fará a análise.`;
      await appendMessage(sessionId, 'assistant', confirmationMsg, {
        category,
        status: 'upload_complete',
        transfer_ready: true,
        ...meta,
      });
    } catch (errMsg) {
      console.error('Falha ao registrar mensagem de upload:', errMsg.message);
    }
    return res.json({ ok: true, url: publicUrl });
  } catch (err) {
    console.error('Erro ao processar notificação de upload:', err);
    return res.status(500).json({ error: 'Erro ao processar notificação de upload.' });
  }
});

// Preflight CORS para upload
app.options('/api/upload', (req, res) => {
  res.set('Access-Control-Allow-Origin', '*');
  res.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.set('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-admin-pass');
  return res.status(204).send('');
});

app.post('/api/upload', upload.any(), async (req, res) => {
  // Permite o upload de vários arquivos em uma única requisição. Sempre retorna JSON.
  try {
    const { sessionId, category, meta: metaString } = req.body || {};
    const files = Array.isArray(req.files) ? req.files : (req.file ? [req.file] : []);
    if (!sessionId || !category || files.length === 0) {
      return res.status(400).json({ error: 'Arquivos, sessionId ou categoria inválidos/ausentes.' });
    }
    if (!bucket) {
      return res.status(500).json({ error: 'Firebase Storage indisponível. Verifique a inicialização do Firebase Admin.' });
    }
    // Parse meta JSON, se fornecido
    let meta = {};
    try {
      meta = metaString ? JSON.parse(metaString) : {};
    } catch (_) {
      meta = {};
    }
    // Lista de tipos permitidos além de imagens
    const allowedMimeTypes = [
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'text/plain',
      'application/vnd.ms-excel',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'text/csv',
      // Tipos de áudio suportados
      'audio/webm',
      'audio/ogg',
      'audio/mpeg',
      'audio/mp3',
      'audio/wav',
      'audio/x-wav',
      'audio/aac',
      'audio/m4a',
    ];
    // Limite reduzido para 5MB (por arquivo)
    const MAX_UPLOAD_SIZE_MB = 5;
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
      // Gera nome seguro e destino
      const safeName = file.originalname.replace(/[^a-zA-Z0-9.\-_]/g, '_');
      const dest = `uploads/${sessionId}/${Date.now()}-${safeName}`;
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
          console.warn('makePublic falhou, gerando Signed URL V4:', makeErr.message);
          const [signedUrl] = await gcsFile.getSignedUrl({
            version: 'v4',
            action: 'read',
            expires: Date.now() + 7 * 24 * 60 * 60 * 1000,
          });
          uploadedFileUrl = signedUrl;
        }
      } catch (uploadErr) {
        console.error('Falha ao enviar arquivo para o Firebase Storage:', uploadErr.message);
        return res.status(500).json({ error: `Falha ao armazenar o arquivo no Storage: ${uploadErr.message}` });
      }
      // Extrai texto para documentos (pdf/doc) e salva como .txt
      let extractedUrl = null;
      if (!isImageUpload) {
        try {
          const extractedText = await extractTextFromBuffer(file.buffer, file.mimetype);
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
          console.warn('Falha ao extrair ou salvar texto:', extractErr.message);
        }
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
        await saveUpload(sessionId, category, uploadedFileUrl, file.originalname, file.mimetype, metaForUpload);
        await notifyNewAttachment(category, file.originalname, meta.name || 'Cliente');
      } catch (err) {
        console.error('Falha ao salvar no Firestore ou notificar PWA:', err.message);
        return res.json({ ok: true, warning: 'Arquivo salvo, mas falha no registro/notificação. Verifique logs.', categoryLabel: getCategoryLabel(category), preview: isImageUpload });
      }
      results.push({ fileName: file.originalname, url: uploadedFileUrl, preview: isImageUpload });
    }
    // Após o loop, adiciona uma mensagem resumida de confirmação e meta atualizado
    try {
      const names = results.map((r) => r.fileName).join(', ');
      const confirmationMsg = `Anexo${results.length > 1 ? 's' : ''} **${names}** enviado${results.length > 1 ? 's' : ''}! O setor de ${getCategoryLabel(category)} foi notificado e fará a análise.`;
      await appendMessage(sessionId, 'assistant', confirmationMsg, {
        category,
        status: 'upload_complete',
        transfer_ready: true,
        ...meta,
      });
    } catch (err) {
      console.error('Falha ao registrar mensagem de upload:', err.message);
    }
    return res.json({ ok: true, files: results, categoryLabel: getCategoryLabel(category) });
  } catch (err) {
    console.error('Erro inesperado no upload:', err);
    return res.status(500).json({ error: 'Erro interno no servidor ao processar upload.' });
  }
});

// ---------------------------------------------------------------------------
// Rotas de ADMIN e PWA (copiadas do servidor original)
// ---------------------------------------------------------------------------

// Inscrição PWA para receber notificações de novos anexos
app.post('/api/subscribe', async (req, res) => {
  const subscription = req.body;
  if (!subscription || !firestore) {
    return res.status(400).json({ error: 'Subscription inválida ou Firestore indisponível.' });
  }
  try {
    // Usa o auth key como ID do documento para garantir unicidade
    await firestore
      .collection('pushSubscriptions')
      .doc(subscription.keys.auth)
      .set(subscription);
    // Recarrega cache de inscrições para notificações
    loadPushSubscriptions();
    res.status(201).json({ ok: true });
  } catch (e) {
    console.error('Falha ao salvar subscription PWA:', e);
    res.status(500).json({ error: 'Falha ao salvar subscription.' });
  }
});

// Lista todas as conversas com filtros por categoria (Admin)
app.get('/api/conversations', requireAdmin, async (req, res) => {
  try {
    if (!firestore) return res.json([]);
    const { category } = req.query || {};
    let snap;
    if (category) {
      snap = await firestore
        .collection('conversations')
        .where('category', '==', category)
        .limit(200)
        .get();
    } else {
      snap = await firestore
        .collection('conversations')
        .orderBy('updatedAt', 'desc')
        .limit(200)
        .get();
    }
    const out = snap.docs.map((d) => {
      const data = d.data();
      // Pega a última mensagem relevante para obter meta
      const latestMessage = data.messages?.findLast(
        (m) => m.role === 'assistant' || m.role === 'user',
      );
      let latestMeta = {};
      if (latestMessage?.role === 'assistant') {
        try {
          latestMeta = JSON.parse(latestMessage.content).meta || latestMessage.meta || {};
        } catch {
          latestMeta = latestMessage.meta || {};
        }
      } else {
        latestMeta = latestMessage?.meta || {};
      }
      const finalCategory = data.category || latestMeta.category || 'ATENDIMENTO';
      const contactInfo = `${latestMeta.name || 'N/A'} / ${latestMeta.whatsapp || 'N/A'} / ${
        latestMeta.email || 'N/A'
      }`;
      let summaryText = latestMeta.summary;
      if (!summaryText) {
        summaryText = data.messages?.findLast((m) => m.role === 'user')?.content || 'Início da conversa';
      }
      const shortSummary = summaryText.includes(':')
        ? summaryText.substring(summaryText.indexOf(':') + 1).trim()
        : summaryText;
      const displaySummary =
        `${getCategoryLabel(finalCategory)}: ${shortSummary}`.substring(0, 70).trim() +
        (shortSummary.length > 70 ? '...' : '');
      return {
        sessionId: d.id,
        updatedAt: d.get('updatedAt')?.toMillis?.() || null,
        category: finalCategory,
        summary: displaySummary,
        contactInfo: contactInfo,
        admin_note: data.admin_note || '',
      };
    });
    const sorted = out.sort((a, b) => {
      const at = a.updatedAt || 0;
      const bt = b.updatedAt || 0;
      return bt - at;
    });
    res.json(sorted);
  } catch (e) {
    console.error('Erro ao listar conversas:', e.message);
    let indexLink = null;
    if (e && typeof e.message === 'string') {
      const match = e.message.match(/https?:\/\/[^\s]+/);
      if (match) {
        indexLink = match[0];
      }
    }
    const hint =
      indexLink
        ? 'A query pode requerer um índice composto no Firestore. Abra o link informado com uma conta que tenha acesso ao projeto.'
        : DEFAULT_SERVER_HINT;
    res.status(500).json({ error: e.message, hint, indexLink });
  }
});

// Recupera uma conversa completa e seus anexos (Admin)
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
    // Carrega uploads (sub-coleção)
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
    // Formata mensagens para exibir no admin
    const messages = (convData.messages || []).map((m) => {
      let ts = null;
      if (m.timestamp && typeof m.timestamp.toDate === 'function') {
        ts = m.timestamp.toDate().getTime();
      }
      let content = m.content;
      if (m.role === 'assistant' && content.trim().startsWith('{') && content.trim().endsWith('}')) {
        try {
          const parsed = JSON.parse(content);
          content = parsed.response || content;
          const meta = parsed.meta || {};
          const summary = meta.summary || '';
          if (summary) {
            content += `\n\n[Resumo da IA: ${summary}]`;
          }
        } catch (e) {
          /* ignore */
        }
      }
      return { role: m.role, content, timestamp: ts, meta: m.meta };
    });
    return res.json({ messages, uploads, admin_note: convData.admin_note || '' });
  } catch (err) {
    console.error('Erro ao recuperar conversa:', err.message);
    return res.status(500).json({ error: 'Falha ao recuperar conversa.' });
  }
});

// Atualiza nota de uma conversa específica (Admin)
app.post('/api/conversations/:sessionId/note', requireAdmin, async (req, res) => {
  const { sessionId } = req.params;
  const { note } = req.body || {};
  if (!firestore) return res.status(503).json({ error: 'Firestore indisponível.' });
  if (typeof note !== 'string') return res.status(400).json({ error: 'Nota ausente ou inválida.' });
  try {
    await firestore.collection('conversations').doc(sessionId).set({ admin_note: note }, { merge: true });
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Deleta uma conversa e seus anexos (Admin)
app.delete('/api/conversations/:sessionId', requireAdmin, async (req, res) => {
  const { sessionId } = req.params;
  if (!firestore) return res.status(503).json({ error: 'Firestore indisponível.' });
  try {
    await deleteConversationAndAttachments(sessionId);
    res.json({ ok: true });
  } catch (e) {
    console.error('Erro ao deletar conversa:', e.message);
    res.status(500).json({ error: e.message });
  }
});

// Atualiza nota/status de um anexo específico (Admin)
app.post('/api/attachments/:sessionId/:attachmentId/note', requireAdmin, async (req, res) => {
  const { sessionId, attachmentId } = req.params;
  const { admin_note, admin_status } = req.body || {};
  if (!firestore) return res.status(503).json({ error: 'Firestore indisponível.' });
  const updatePayload = {};
  if (typeof admin_note === 'string') updatePayload.admin_note = admin_note;
  if (typeof admin_status === 'string') updatePayload.admin_status = admin_status;
  if (Object.keys(updatePayload).length === 0) {
    return res.status(400).json({ error: 'Dados inválidos/ausentes para atualização.' });
  }
  try {
    await firestore
      .collection('conversations')
      .doc(sessionId)
      .collection('uploads')
      .doc(attachmentId)
      .update(updatePayload);
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

/**
 * Lista todos os anexos de uma conversa específica.
 * Retorna um array de objetos contendo id, url, originalName, mimeType,
 * timestamp (ISO) e meta associado. Este endpoint é útil para o painel
 * administrativo carregar anexos de forma independente da conversa.
 * Requer autenticação de administrador.
 */
app.get('/api/conversations/:sessionId/attachments', requireAdmin, async (req, res) => {
  if (!firestore) return res.status(503).json({ error: 'Firestore indisponível.' });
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
 * Lista anexos em toda a base, ordenados pela data de envio (timestamp desc).
 * Permite paginação via query `limit` (padrão 50) e `startAfter` (timestamp em ms).
 * Retorna items[] e nextCursor (timestamp para próxima página), se houver.
 */
app.get('/api/attachments', requireAdmin, async (req, res) => {
  if (!firestore) return res.status(503).json({ error: 'Firestore indisponível.' });
  const limit = Math.min(parseInt(req.query.limit) || 50, 200);
  const startAfterMs = req.query.startAfter ? parseInt(req.query.startAfter) : null;
  try {
    let q = firestore.collectionGroup('uploads').orderBy('timestamp', 'desc');
    if (!isNaN(startAfterMs)) {
      // Inicia após o timestamp especificado
      q = q.startAfter(admin.firestore.Timestamp.fromMillis(startAfterMs));
    }
    q = q.limit(limit + 1);
    const snap = await q.get();
    const items = [];
    snap.forEach((doc) => {
      const d = doc.data();
      let ts = null;
      if (d.timestamp && typeof d.timestamp.toDate === 'function') {
        ts = d.timestamp.toDate().toISOString();
      }
      // O ID do documento e o ID da sessão (parent) são incluídos para referência
      const parentPath = doc.ref.parent.parent;
      const sessionId = parentPath ? parentPath.id : null;
      items.push({ id: doc.id, sessionId, ...d, timestamp: ts });
    });
    let nextCursor = null;
    if (items.length > limit) {
      const last = items[limit - 1];
      nextCursor = last && last.timestamp ? new Date(last.timestamp).getTime() : null;
    }
    return res.json({ items: items.slice(0, limit), nextCursor });
  } catch (e) {
    console.error('Erro ao listar anexos globais:', e.message);
    return res.status(500).json({ error: e.message });
  }
});

/**
 * Realiza o streaming de um anexo diretamente do Firebase Storage.
 * O cabeçalho Content-Disposition pode ser definido via query string (?disposition=inline|attachment).
 * Exemplos:
 *   GET /api/attachments/:sessionId/:attachmentId/stream?disposition=inline
 *   GET /api/attachments/:sessionId/:attachmentId/stream?disposition=attachment
 *   GET /api/attachments/:attachmentId/stream?disposition=attachment
 * Esta rota busca o registro no Firestore, localiza o arquivo no Storage e
 * transmite o conteúdo para o cliente. Requer autenticação de administrador.
 */
async function streamAttachmentByDoc(docRef, req, res) {
  const doc = await docRef.get();
  if (!doc.exists) {
    res.status(404).json({ error: 'Anexo não encontrado.' });
    return;
  }
  const data = doc.data();
  const fileUrl = data.url;
  if (!bucket) {
    res.status(503).json({ error: 'Bucket de Storage indisponível.' });
    return;
  }
  // Extrai o caminho após o nome do bucket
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

// Streaming usando sessionId e attachmentId
app.get('/api/attachments/:sessionId/:attachmentId/stream', requireAdmin, async (req, res) => {
  const { sessionId, attachmentId } = req.params;
  try {
    const docRef = firestore
      .collection('conversations')
      .doc(sessionId)
      .collection('uploads')
      .doc(attachmentId);
    await streamAttachmentByDoc(docRef, req, res);
  } catch (e) {
    console.error('Erro ao fazer streaming do anexo:', e.message);
    res.status(500).json({ error: e.message });
  }
});

// Streaming passando apenas attachmentId (procura em toda a base)
app.get('/api/attachments/:attachmentId/stream', requireAdmin, async (req, res) => {
  const { attachmentId } = req.params;
  try {
    const snap = await firestore
      .collectionGroup('uploads')
      .where(admin.firestore.FieldPath.documentId(), '==', attachmentId)
      .limit(1)
      .get();
    if (snap.empty) return res.status(404).json({ error: 'Anexo não encontrado.' });
    const doc = snap.docs[0];
    const docRef = doc.ref;
    await streamAttachmentByDoc(docRef, req, res);
  } catch (e) {
    console.error('Erro ao localizar anexo global para streaming:', e.message);
    res.status(500).json({ error: e.message });
  }
});

// Download (anexo) - simplesmente faz streaming com disposition=attachment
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
  } catch (e) {
    console.error('Erro ao baixar anexo:', e.message);
    res.status(500).json({ error: e.message });
  }
});

// Download global (sem sessionId)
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
  } catch (e) {
    console.error('Erro ao baixar anexo global:', e.message);
    res.status(500).json({ error: e.message });
  }
});

// Deleta um anexo específico (Admin)
app.delete('/api/attachments/:sessionId/:attachmentId', requireAdmin, async (req, res) => {
  const { sessionId, attachmentId } = req.params;
  if (!firestore || !bucket)
    return res.status(503).json({ error: 'Serviços de Storage/Firestore indisponíveis.' });
  try {
    // Obtém a URL do arquivo antes de deletar o registro
    const uploadDoc = await firestore
      .collection('conversations')
      .doc(sessionId)
      .collection('uploads')
      .doc(attachmentId)
      .get();
    if (!uploadDoc.exists) return res.status(404).json({ error: 'Anexo não encontrado.' });
    const fileUrl = uploadDoc.data().url;
    await deleteAttachment(sessionId, attachmentId, fileUrl);
    res.json({ ok: true });
  } catch (e) {
    console.error('Erro ao deletar anexo:', e.message);
    res.status(500).json({ error: e.message });
  }
});

// ========== HANDOFF ROUTES (ATENDIMENTO HUMANO) ==========

/**
 * POST /api/chat/handoff
 * Cliente solicita atendimento humano
 */
app.post('/api/chat/handoff', async (req, res) => {
  const { sessionId, category, meta } = req.body || {};
  
  if (!sessionId) {
    return res.status(400).json({ ok: false, error: 'sessionId obrigatório' });
  }
  
  if (!firestore) {
    return res.status(503).json({ ok: false, error: 'Firestore indisponível' });
  }
  
  try {
    // Atualiza o status da conversa para "in_queue"
    await firestore.collection('conversations').doc(sessionId).set({
      handoff_status: 'in_queue',
      handoff_requested_at: admin.firestore.FieldValue.serverTimestamp(),
      category: category || 'ATENDIMENTO',
      meta: meta || {},
      updatedAt: admin.firestore.FieldValue.serverTimestamp()
    }, { merge: true });
    
    // Adiciona mensagem ao histórico
    await appendMessage(sessionId, 'system', 'Cliente solicitou atendimento humano.', {
      ...meta,
      handoff_status: 'in_queue'
    });
    
    // Notifica admins via push
    try {
      await notifyAdmins(sessionId, category, meta?.name || 'Cliente');
    } catch (e) {
      console.warn('Falha ao notificar admins:', e);
    }
    
    return res.json({
      ok: true,
      message: 'Você foi colocado na fila de atendimento. Um atendente entrará em contato em breve.',
      status: 'in_queue'
    });
    
  } catch (e) {
    console.error('Handoff error:', e);
    return res.status(500).json({ ok: false, error: e.message });
  }
});

/**
 * GET /api/chat/queue
 * Lista de atendimentos aguardando (para admin)
 */
app.get('/api/chat/queue', requireAdmin, async (req, res) => {
  if (!firestore) {
    return res.status(503).json({ queue: [] });
  }
  
  try {
    const snap = await firestore.collection('conversations').limit(500).get();
    const queue = buildQueueEntriesFromDocs(snap.docs).slice(0, 50);
    return res.json({ queue });
  } catch (e) {
    console.error('Queue error:', e);
    let indexLink = null;
    if (e && typeof e.message === 'string') {
      const match = e.message.match(/https?:\/\/[^\s]+/);
      if (match) {
        indexLink = match[0];
      }
    }
    const hint =
      indexLink
        ? 'A consulta da fila requer um índice composto. Abra o link informado para criá-lo automaticamente.'
        : DEFAULT_SERVER_HINT;
    return res.status(500).json({ queue: [], error: e.message, indexLink, hint });
  }
});

/**
 * GET /api/chat/active
 * Lista de atendimentos ativos do agente (para admin)
 */
app.get('/api/chat/active', requireAdmin, async (req, res) => {
  if (!firestore) {
    return res.status(503).json({ active: [] });
  }
  
  try {
    const snap = await firestore.collection('conversations').limit(500).get();
    const active = buildActiveEntriesFromDocs(snap.docs).slice(0, 50);
    return res.json({ active });
  } catch (e) {
    console.error('Active chats error:', e);
    let indexLink = null;
    if (e && typeof e.message === 'string') {
      const match = e.message.match(/https?:\/\/[^\s]+/);
      if (match) {
        indexLink = match[0];
      }
    }
    const hint =
      indexLink
        ? 'A consulta de atendimentos ativos requer um índice composto. Abra o link informado para criá-lo automaticamente.'
        : DEFAULT_SERVER_HINT;
    return res.status(500).json({ active: [], error: e.message, indexLink, hint });
  }
});

/**
 * POST /api/chat/assign
 * Atendente assume um chat da fila
 */
app.post('/api/chat/assign', requireAdmin, async (req, res) => {
  const { sessionId, agentName } = req.body || {};
  
  if (!sessionId || !agentName) {
    return res.status(400).json({ ok: false, error: 'sessionId e agentName obrigatórios' });
  }
  
  if (!firestore) {
    return res.status(503).json({ ok: false, error: 'Firestore indisponível' });
  }
  
  try {
    // Atualiza status
    await firestore.collection('conversations').doc(sessionId).set({
      handoff_status: 'human_assigned',
      assigned_agent: agentName,
      assigned_at: admin.firestore.FieldValue.serverTimestamp(),
      updatedAt: admin.firestore.FieldValue.serverTimestamp()
    }, { merge: true });
    
    // Adiciona mensagem ao histórico
    await appendMessage(sessionId, 'system', `${agentName} assumiu o atendimento.`, {
      handoff_status: 'human_assigned',
      assigned_agent: agentName
    });
    
    // Notifica cliente
    await appendMessage(sessionId, 'agent', `Olá! Meu nome é ${agentName} e vou ajudá-lo(a) agora. Como posso ajudar?`, {
      handoff_status: 'human_active',
      assigned_agent: agentName
    });
    
    // Pega nome do cliente
    const doc = await firestore.collection('conversations').doc(sessionId).get();
    const data = doc.data();
    const clientName = data?.meta?.name || 'Cliente';
    
    return res.json({
      ok: true,
      clientName: clientName
    });
    
  } catch (e) {
    console.error('Assign error:', e);
    return res.status(500).json({ ok: false, error: e.message });
  }
});

/**
 * POST /api/chat/send
 * Envia mensagem no chat (cliente ou agente)
 */
app.post('/api/chat/send', async (req, res) => {
  const { sessionId, message, role, agentName } = req.body || {};
  
  if (!sessionId || !message || !role) {
    return res.status(400).json({ ok: false, error: 'Parâmetros obrigatórios ausentes' });
  }
  
  if (!firestore) {
    return res.status(503).json({ ok: false, error: 'Firestore indisponível' });
  }
  
  // Se for agente, requer admin auth
  if (role === 'agent') {
    const adminPassword = getAdminPassword();
    const provided = req.header('x-admin-pass') || '';
    if (!adminPassword || provided !== adminPassword) {
      return res.status(401).json({ ok: false, error: 'Não autorizado' });
    }
  }
  
  try {
    // Adiciona mensagem
    await appendMessage(sessionId, role, message, {
      agent_name: agentName || null,
      timestamp: Date.now()
    });
    
    // Atualiza status para human_active se for primeira mensagem do agente
    if (role === 'agent') {
      await firestore.collection('conversations').doc(sessionId).set({
        handoff_status: 'human_active',
        updatedAt: admin.firestore.FieldValue.serverTimestamp()
      }, { merge: true });
    }
    
    return res.json({ ok: true });
    
  } catch (e) {
    console.error('Send message error:', e);
    return res.status(500).json({ ok: false, error: e.message });
  }
});

/**
 * GET /api/chat/messages/:sessionId
 * Busca novas mensagens (polling)
 */
app.get('/api/chat/messages/:sessionId', async (req, res) => {
  const { sessionId } = req.params;
  const since = parseInt(req.query.since) || 0;
  
  if (!firestore) {
    return res.json({ messages: [], status: null });
  }
  
  try {
    const doc = await firestore.collection('conversations').doc(sessionId).get();
    
    if (!doc.exists) {
      return res.json({ messages: [], status: null });
    }
    
    const data = doc.data();
    const messages = (data.messages || [])
      .filter(m => {
        const msgTime = m.timestamp?.toMillis?.() || 0;
        return msgTime > since;
      })
      .map(m => ({
        role: m.role,
        content: m.content,
        timestamp: m.timestamp?.toMillis?.() || Date.now(),
        meta: m.meta || {}
      }));
    
    return res.json({
      messages: messages,
      status: data.handoff_status || null,
      agent_name: data.assigned_agent || null,
      is_typing: false
    });
    
  } catch (e) {
    console.error('Get messages error:', e);
    return res.json({ messages: [], status: null });
  }
});

/**
 * POST /api/chat/status
 * Atualiza status do chat (pausar, finalizar)
 */
app.post('/api/chat/status', requireAdmin, async (req, res) => {
  const { sessionId, status } = req.body || {};
  
  if (!sessionId || !status) {
    return res.status(400).json({ ok: false, error: 'sessionId e status obrigatórios' });
  }
  
  if (!firestore) {
    return res.status(503).json({ ok: false, error: 'Firestore indisponível' });
  }
  
  try {
    await firestore.collection('conversations').doc(sessionId).set({
      handoff_status: status,
      updatedAt: admin.firestore.FieldValue.serverTimestamp()
    }, { merge: true });
    
    let systemMessage = '';
    if (status === 'on_hold') {
      systemMessage = 'Atendimento pausado. Entraremos em contato em breve.';
    } else if (status === 'resolved') {
      systemMessage = 'Atendimento finalizado. Obrigado!';
    }
    
    if (systemMessage) {
      await appendMessage(sessionId, 'system', systemMessage, { handoff_status: status });
    }
    
    return res.json({ ok: true });
    
  } catch (e) {
    console.error('Status update error:', e);
    return res.status(500).json({ ok: false, error: e.message });
  }
});



// ========== ADMIN CONFIG ROUTES ==========

/**
 * GET /api/admin/config
 * Retorna configurações do sistema (WhatsApp, mensagens, etc)
 */
app.get('/api/admin/config', requireAdmin, async (req, res) => {
  if (!firestore) {
    return res.status(503).json({ ok: false, error: 'Firestore indisponível' });
  }
  
  try {
    const configDoc = await firestore.collection('settings').doc('whatsapp').get();
    
    if (!configDoc.exists) {
      // Retornar config padrão
      return res.json({
        whatsapp: {
          AMOSTRAS: '',
          ESTAMPAS: '',
          ATENDIMENTO: '',
          OUTROS: '',
          default: ''
        },
        whatsappMessages: {
          AMOSTRAS: 'Olá! Vim do chat online da Vingi. Gostaria de solicitar amostras/cotação.',
          ESTAMPAS: 'Olá! Vim do chat online da Vingi. Preciso falar sobre desenvolvimento/estampas.',
          ATENDIMENTO: 'Olá! Vim do chat online da Vingi. Preciso de atendimento.',
          OUTROS: 'Olá! Vim do chat online da Vingi. Tenho uma solicitação.'
        }
      });
    }
    
    res.json(configDoc.data());
    
  } catch (e) {
    console.error('Get config error:', e);
    res.status(500).json({ ok: false, error: 'Erro ao carregar configurações' });
  }
});

/**
 * POST /api/admin/config/whatsapp
 * Salva configurações de números WhatsApp
 */
app.post('/api/admin/config/whatsapp', requireAdmin, async (req, res) => {
  const { whatsapp } = req.body || {};
  
  if (!whatsapp) {
    return res.status(400).json({ ok: false, error: 'whatsapp obrigatório' });
  }
  
  if (!firestore) {
    return res.status(503).json({ ok: false, error: 'Firestore indisponível' });
  }
  
  try {
    await firestore.collection('settings').doc('whatsapp').set({
      whatsapp,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      updatedBy: 'admin'
    }, { merge: true });
    
    // Atualizar cache em memória
    configCache.contacts.whatsapp = whatsapp;
    
    res.json({ ok: true, message: 'Configurações WhatsApp salvas' });
    
  } catch (e) {
    console.error('Save WhatsApp config error:', e);
    res.status(500).json({ ok: false, error: 'Erro ao salvar' });
  }
});

/**
 * POST /api/admin/config/messages
 * Salva mensagens personalizadas WhatsApp
 */
app.post('/api/admin/config/messages', requireAdmin, async (req, res) => {
  const { whatsappMessages } = req.body || {};
  
  if (!whatsappMessages) {
    return res.status(400).json({ ok: false, error: 'whatsappMessages obrigatório' });
  }
  
  if (!firestore) {
    return res.status(503).json({ ok: false, error: 'Firestore indisponível' });
  }
  
  try {
    await firestore.collection('settings').doc('whatsapp').set({
      whatsappMessages,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      updatedBy: 'admin'
    }, { merge: true });
    
    // Atualizar cache em memória
    if (!configCache.ui) configCache.ui = {};
    configCache.ui.whatsappMessages = whatsappMessages;
    
    res.json({ ok: true, message: 'Mensagens salvas' });
    
  } catch (e) {
    console.error('Save messages error:', e);
    res.status(500).json({ ok: false, error: 'Erro ao salvar' });
  }
});

// Carregar configurações do Firestore ao iniciar
async function loadConfigFromFirestore() {
  if (!firestore) return;
  
  try {
    const configDoc = await firestore.collection('settings').doc('whatsapp').get();
    
    if (configDoc.exists) {
      const data = configDoc.data();
      
      if (data.whatsapp) {
        configCache.contacts.whatsapp = data.whatsapp;
      }
      
      if (data.whatsappMessages) {
        if (!configCache.ui) configCache.ui = {};
        configCache.ui.whatsappMessages = data.whatsappMessages;
      }
      
      console.log('[Config] Configurações carregadas do Firestore');
    }
  } catch (e) {
    console.error('[Config] Erro ao carregar:', e);
  }
}

// Carregar config ao iniciar
loadConfigFromFirestore();

module.exports = app;
