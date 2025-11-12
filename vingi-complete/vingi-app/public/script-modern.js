/*
 * Vingi Têxtil - Cliente Moderno com Sistema de Handoff
 * Visual Windows 10 + Chat Inteligente + Notificações
 */

// UI Elements
const $ = (sel) => document.querySelector(sel);
const messagesEl = $('#messages');
const inputEl = $('#text');
const sendBtn = $('#send');
const chipsEl = $('#chips');
const adminLink = $('#admin-access-link');
const uploadArea = $('#upload-area');
const audioBtn = $('#audio-btn');
const whatsappBtn = $('#whatsapp-float-btn');
const agentInfo = $('#agent-info');
const agentNameEl = $('#agent-name');

// Reconhecimento de voz
let recognition = null;
let isRecognizing = false;

// Upload
let uploadInput = null;
let uploadBtn = null;
let filePreviewContainer = null;
let progressContainer = null;
let progressBar = null;
const uploadLimit = 5;

// PWA
let deferredInstallPrompt = null;
const isPWAInstalled = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone;

// Security
const BLOCK_DURATION_MS = 60 * 60 * 1000;
const MAX_ATTEMPTS = 3;

// Estado da Sessão
const state = {
  sessionId: localStorage.getItem('vingi_session_id') || `sess-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
  meta: {
    status: 'awaiting_category',
    category: 'ATENDIMENTO',
    transfer_ready: false,
    blocked: false,
    handoff_status: 'none', // none, requested, in_queue, human_assigned, human_active
    assigned_agent: null,
    name: localStorage.getItem('vingi_user_name') || '',
    whatsapp: localStorage.getItem('vingi_user_whatsapp') || '',
    email: localStorage.getItem('vingi_user_email') || ''
  },
  contacts: {},
  site: '',
  chips: [],
  vapidPublicKey: '',
  lastMessageTime: Date.now()
};
localStorage.setItem('vingi_session_id', state.sessionId);
const DEFAULT_CLIENT_HINT =
  'Verifique se as Secrets OPENAI_API_KEY e ADMIN_PASSWORD estão configuradas no Firebase e se o deploy das Cloud Functions foi realizado.';

// Polling para mensagens (quando em atendimento humano)
let pollingInterval = null;
let isTypingTimeout = null;

function logServerHint(prefix, errData) {
  if (errData && errData.hint) {
    console.warn(`${prefix} ${errData.hint}`);
  } else if (errData && errData.indexLink) {
    console.warn(`${prefix} Crie o índice sugerido acessando: ${errData.indexLink}`);
  } else {
    console.warn(`${prefix} ${DEFAULT_CLIENT_HINT}`);
  }
}

// ========== TOAST NOTIFICATIONS ==========
let toastContainer = null;

function initToastContainer() {
  if (!toastContainer) {
    toastContainer = document.createElement('div');
    toastContainer.className = 'toast-container';
    document.body.appendChild(toastContainer);
  }
}

function showToast(message, type = 'info', duration = 4000) {
  initToastContainer();
  
  const icons = {
    success: '✅',
    error: '❌',
    warning: '⚠️',
    info: 'ℹ️'
  };
  
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.innerHTML = `
    <div class="toast-icon">${icons[type] || icons.info}</div>
    <div class="toast-content">
      <div class="toast-message">${message}</div>
    </div>
    <button class="toast-close" onclick="this.parentElement.remove()">×</button>
  `;
  
  toastContainer.appendChild(toast);
  
  // Vibrar em erros e avisos
  if ((type === 'error' || type === 'warning') && 'vibrate' in navigator) {
    navigator.vibrate([100, 50, 100]);
  }
  
  // Auto-remover
  if (duration > 0) {
    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateX(400px)';
      setTimeout(() => toast.remove(), 300);
    }, duration);
  }
}

// ========== CONNECTION STATUS ==========
let connectionStatus = null;

function initConnectionStatus() {
  if (!connectionStatus) {
    connectionStatus = document.createElement('div');
    connectionStatus.className = 'connection-status';
    connectionStatus.innerHTML = '<span class="status-dot"></span><span>Sem conexão</span>';
    document.body.appendChild(connectionStatus);
  }
}

function updateConnectionStatus(online = true) {
  initConnectionStatus();
  if (online) {
    connectionStatus.classList.remove('offline', 'reconnecting');
    connectionStatus.classList.add('online');
    connectionStatus.innerHTML = '<span class="status-dot"></span><span>Conectado</span>';
    setTimeout(() => {
      connectionStatus.classList.remove('online');
    }, 2000);
  } else {
    connectionStatus.classList.add('offline');
    connectionStatus.classList.remove('online', 'reconnecting');
    connectionStatus.innerHTML = '<span class="status-dot"></span><span>Sem conexão</span>';
  }
}

// Monitorar conexão
if ('onLine' in navigator) {
  window.addEventListener('online', () => {
    updateConnectionStatus(true);
    showToast('Conexão restaurada!', 'success');
  });
  
  window.addEventListener('offline', () => {
    updateConnectionStatus(false);
    showToast('Você está offline', 'warning', 0);
  });
}

// ========== NOTIFICAÇÕES ==========
function requestNotificationPermission() {
  if ('Notification' in window && Notification.permission === 'default') {
    Notification.requestPermission().then(permission => {
      if (permission === 'granted') {
        showToast('Notificações ativadas!', 'success');
      }
    });
  }
}

function showNotification(title, body) {
  // Vibrar
  if ('vibrate' in navigator) {
    navigator.vibrate([200, 100, 200]);
  }
  
  // Som (opcional - criar elemento de áudio se necessário)
  try {
    const audio = new Audio('data:audio/wav;base64,UklGRnoGAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQoGAACBhYqFbF1fdJivrJBhNjVgodDbq2EcBj+a2/LDciUFLIHO8tiJNwgZaLvt559NEAxQp+PwtmMcBjiR1/LMeSwFJHfH8N2QQAoUXrTp66hVFApGn+DyvmwhBSuBzvLZiTYIHGy++tujVBING37K8N2MOAxXqOPwtWMcBjiRz/LMeCwFJHbH8N2RQAoWXrTp66hVFApGn+DyvmwhBSuBzvLZiTYIHGy++tujVBING37K8N2MOAxXqOPwtWMcBjiRz/LMeCwFJHbH8N2RQAoWXrTp66hVFApGn+DyvmwhBSuBzvLZiTYIHGy++tujVBING37K8N2MOAxXqOPwtWMcBjiRz/LMeCwFJHbH8N2RQAoWXrTp66hVFApGn+DyvmwhBSuBzvLZiTYIHGy++tujVBING37K8N2MOAxXqOPwtWMcBjiRz/LMeCwFJHbH8N2RQAoWXrTp66hVFApGn+DyvmwhBSuBzvLZiTYIHGy++tujVBING37K8N2MOAxXqOPwtWMcBjiRz/LMeCwFJHbH8N2RQAoWXrTp66hVFApGn+DyvmwhBSuBzvLZiTYIHGy++tujVBING37K8N2MOAxXqOPwtWMcBjiRz/LMeCwFJHbH8N2RQAoWXrTp66hVFApGn+DyvmwhBSuBzvLZiTYIHGy++tujVBING37K8N2MOAxXqOPwtWMcBjiRz/LMeCwFJHbH8N2RQAo=');
    audio.volume = 0.3;
    audio.play().catch(() => {});
  } catch (e) {}
  
  // Notificação
  if ('Notification' in window && Notification.permission === 'granted') {
    const notification = new Notification(title, {
      body: body,
      icon: '/icons/ios-180.png',
      badge: '/icons/ios-180.png',
      tag: 'vingi-chat',
      requireInteraction: false,
      vibrate: [200, 100, 200],
      silent: false
    });
    
    notification.onclick = () => {
      window.focus();
      notification.close();
    };
  }
}

function blinkTitle(message) {
  let original = document.title;
  let blinking = true;
  let count = 0;
  const interval = setInterval(() => {
    document.title = blinking ? '🔔 ' + message : original;
    blinking = !blinking;
    count++;
    if (count > 10) {
      clearInterval(interval);
      document.title = original;
    }
  }, 1000);
  
  // Parar quando usuário voltar para a aba
  window.addEventListener('focus', () => {
    clearInterval(interval);
    document.title = original;
  }, { once: true });
}

// ========== MENSAGENS ==========
function addMsg(text, cls = 'bot', isHtml = false) {
  const d = document.createElement('div');
  d.className = 'msg ' + cls;
  
  if (isHtml) {
    d.innerHTML = text;
  } else {
    let formattedText = text;
    formattedText = formattedText.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
    formattedText = formattedText.replace(/\n/g, '<br>');
    d.innerHTML = formattedText;
  }
  
  messagesEl.appendChild(d);
  messagesEl.scrollTop = messagesEl.scrollHeight;
  
  // Reproduz som de notificação se for mensagem do bot/atendente
  if (cls === 'bot' && document.hidden) {
    playNotificationSound();
  }
}

function playNotificationSound() {
  // Som sutil de notificação
  try {
    const audio = new Audio('data:audio/wav;base64,UklGRnoGAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQoGAACBhYqFbF1fdJivrJBhNjVgodDbq2EcBj+a2/LDciUFLIHO8tiJNwgZaLvt559NEAxQp+PwtmMcBjiR1/LMeSwFJHfH8N2QQAoUXrTp66hVFApGn+DyvmwhBTGH0fPTgjMGHm7A7+OZSA0PVq3n77BdGAg+mdrz0HoqBSh+zPLaizsIGGS56+ibUBELTKXh8bllHAU2j9n0yoIyBSF1xe/el0YMDlOq5O+ybRsIO5LY88V5KgUme8rx3I4+CRZiuOvomFQRCEyj4PK8aB8FM4zX88yDNAYeb8Lv45ZLDBFYsOjvtGYdCDyU2fPJfC0GKoHO8dqMQAoVY7jq6plTEwtNpeHz');
    audio.volume = 0.3;
    audio.play().catch(() => {});
  } catch (e) {}
}

function addTypingIndicator() {
  const existing = $('.typing-indicator');
  if (existing) return;
  
  const d = document.createElement('div');
  d.className = 'msg bot typing-indicator';
  d.innerHTML = '<div class="thinking-indicator"><span></span><span></span><span></span></div>';
  messagesEl.appendChild(d);
  messagesEl.scrollTop = messagesEl.scrollHeight;
}

function removeTypingIndicator() {
  const indicator = $('.typing-indicator');
  if (indicator) {
    indicator.remove();
  }
}

// ========== CHIPS ==========
function setChips(chipObjects) {
  chipsEl.innerHTML = '';
  chipsEl.classList.add('active');
  
  if (!chipObjects || chipObjects.length === 0) return;
  
  const chipsToRender = chipObjects.filter(item => item.category !== 'SITE');
  const container = document.createElement('div');
  container.className = 'chip-button-container';
  
  chipsToRender.forEach(item => {
    const label = typeof item === 'string' ? item : item.label;
    const category = typeof item === 'string' ? '' : item.category;
    
    const b = document.createElement('button');
    b.className = 'chip-button';
    
    let icon = '';
    if (category === 'CURRICULUM') icon = '<i class="fas fa-file-alt"></i> ';
    else if (category === 'AMOSTRAS') icon = '<i class="fas fa-box"></i> ';
    else if (category === 'ESTAMPAS') icon = '<i class="fas fa-palette"></i> ';
    else if (category === 'ATENDIMENTO') icon = '<i class="fas fa-headset"></i> ';
    else if (category) icon = '<i class="fas fa-comment-dots"></i> ';
    
    b.innerHTML = icon + label;
    b.onclick = () => {
      chipsEl.innerHTML = '';
      chipsEl.classList.remove('active');
      sendMessage(label, category);
    };
    container.appendChild(b);
  });
  
  chipsEl.appendChild(container);
}

// ========== HANDOFF SYSTEM ==========
function showHandoffOptions() {
  const container = document.createElement('div');
  container.className = 'chip-button-container';
  container.innerHTML = `
    <button class="chip-button" data-handoff="yes">
      <i class="fas fa-user-check"></i>
      Sim, quero falar com um atendente
    </button>
    <button class="chip-button" data-handoff="no">
      <i class="fas fa-times-circle"></i>
      Não, pode finalizar
    </button>
  `;
  
  chipsEl.innerHTML = '';
  chipsEl.appendChild(container);
  chipsEl.classList.add('active');
  
  container.querySelector('[data-handoff="yes"]').onclick = () => requestHandoff();
  container.querySelector('[data-handoff="no"]').onclick = () => declineHandoff();
}

async function requestHandoff() {
  chipsEl.innerHTML = '';
  chipsEl.classList.remove('active');
  
  addMsg('Solicitando atendimento humano...', 'user');
  addTypingIndicator();
  
  try {
    const r = await fetch('/api/chat/handoff', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: state.sessionId,
        category: state.meta.category,
        meta: state.meta
      })
    });
    
    // Se a resposta não for OK, tenta obter informações extras e encerra
    if (!r.ok) {
      if (r.status >= 500) {
        let errData = null;
        try {
          errData = await r.json();
        } catch (_) {}
        logServerHint('Erro ao solicitar atendimento humano.', errData);
      }
      removeTypingIndicator();
      addMsg('Desculpe, houve um erro ao solicitar atendimento. Tente novamente.', 'system');
      return;
    }

    const j = await r.json();
    removeTypingIndicator();
    
    if (j.ok) {
      state.meta.handoff_status = 'in_queue';
      addMsg(j.message || 'Você foi colocado na fila de atendimento. Um atendente entrará em contato em breve.', 'system');
      
      // Iniciar polling para verificar quando atendente assumir
      startPolling();
    } else {
      addMsg('Desculpe, houve um erro ao solicitar atendimento. Tente novamente.', 'system');
    }
  } catch (e) {
    removeTypingIndicator();
    addMsg('Erro ao conectar com o servidor. Verifique sua conexão.', 'system');
  }
}

function declineHandoff() {
  chipsEl.innerHTML = '';
  chipsEl.classList.remove('active');
  
  addMsg('Entendido! Sua solicitação foi registrada. Entraremos em contato em breve.', 'bot');
  state.meta.handoff_status = 'declined';
  state.meta.transfer_ready = true;
  
  // Oferece opção de reiniciar
  addRestartButton();
}

// ========== POLLING ==========
function startPolling() {
  if (pollingInterval) return;
  
  pollingInterval = setInterval(async () => {
    try {
      const r = await fetch(`/api/chat/messages/${state.sessionId}?since=${state.lastMessageTime}`);
      const j = await r.json();
      
      if (j.status) {
        state.meta.handoff_status = j.status;
        
        if (j.status === 'human_assigned' || j.status === 'human_active') {
          if (j.agent_name) {
            state.meta.assigned_agent = j.agent_name;
            addMsg(`✅ ${j.agent_name} assumiu o atendimento!`, 'system');
            updateUI(); // Atualizar UI para mostrar info do atendente
          }
        }
      }
      
      if (j.messages && j.messages.length > 0) {
        j.messages.forEach(msg => {
          if (msg.role === 'agent') {
            addMsg(msg.content, 'bot');
            showNotification('Vingi Têxtil', msg.content.substring(0, 100));
            blinkTitle('Nova mensagem!');
          }
          state.lastMessageTime = Math.max(state.lastMessageTime, msg.timestamp || Date.now());
        });
      }
      
      if (j.is_typing) {
        addTypingIndicator();
      } else {
        removeTypingIndicator();
      }
      
    } catch (e) {
      console.error('Polling error:', e);
    }
  }, 2000); // Poll a cada 2 segundos
}

function stopPolling() {
  if (pollingInterval) {
    clearInterval(pollingInterval);
    pollingInterval = null;
  }
}

// ========== CHAT ==========
async function fetchChatResponse(text, category) {
  if (state.meta.blocked) {
    addMsg('Você está bloqueado. Por favor, reinicie o atendimento.', 'system');
    addRestartButton();
    return;
  }
  
  addTypingIndicator();
  
  const metaToSend = {
    ...state.meta,
    name: localStorage.getItem('vingi_user_name') || state.meta.name,
    whatsapp: localStorage.getItem('vingi_user_whatsapp') || state.meta.whatsapp,
    email: localStorage.getItem('vingi_user_email') || state.meta.email
  };
  
  try {
    const r = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: state.sessionId,
        message: text,
        meta: metaToSend
      })
    });
    
    // Se a resposta não for OK, tenta obter informações extras antes de lançar erro
    if (!r.ok) {
      if (r.status >= 500) {
        let errData = null;
        try {
          errData = await r.json();
        } catch (_) {}
        if (errData && errData.errorCode === 'missing_openai_key') {
          console.warn('A secret OPENAI_API_KEY não está configurada. Defina-a no Firebase (Functions -> Secret Manager) ou no arquivo functions/.env quando estiver usando o emulador.');
        } else {
          logServerHint('Erro no servidor ao enviar mensagem.', errData);
        }
      }
      throw new Error(`Erro ${r.status}`);
    }
    
    const j = await r.json();
    removeTypingIndicator();
    
    if (j.error) {
      addMsg(`Erro: ${j.error}`, 'system');
      return;
    }
    
    state.meta = j.meta || state.meta;
    
    // Salvar dados coletados
    if (state.meta.name) localStorage.setItem('vingi_user_name', state.meta.name);
    if (state.meta.whatsapp) localStorage.setItem('vingi_user_whatsapp', state.meta.whatsapp);
    if (state.meta.email) localStorage.setItem('vingi_user_email', state.meta.email);
    
    if (Array.isArray(j.chips)) {
      state.chips = j.chips;
    }
    
    addMsg(j.response, 'bot');
    
    // Verificar se deve mostrar opções de handoff
    if (j.show_handoff_options) {
      showHandoffOptions();
    } else if (state.meta.status === 'awaiting_category' && state.chips.length > 0) {
      setChips(state.chips);
    } else {
      chipsEl.classList.remove('active');
      chipsEl.innerHTML = '';
    }
    
    updateUI();
    
    if (state.meta.blocked) {
      handleTransfer(state.meta.category, state.meta);
    } else if (state.meta.transfer_ready || state.meta.status === 'ready_to_transfer') {
      handleTransfer(state.meta.category, state.meta);
    }
    
  } catch (err) {
    removeTypingIndicator();
    addMsg(`Erro: ${err.message}. Tente novamente.`, 'system');
    
    if (state.meta.status === 'awaiting_category' || state.meta.status === 'new') {
      addRestartButton();
    }
  }
}

async function sendMessage(chipText, category) {
  // Se está em atendimento humano, enviar direto
  if (state.meta.handoff_status === 'human_active' || state.meta.handoff_status === 'human_assigned') {
    return sendMessageToAgent(chipText || inputEl.value.trim());
  }
  
  if (state.meta.blocked) return;
  
  const text = chipText || inputEl.value.trim();
  if (!text) return;
  
  if (!chipText) {
    addMsg(text, 'user');
    inputEl.value = '';
  }
  
  await fetchChatResponse(text, category);
}

async function sendMessageToAgent(text) {
  if (!text) return;
  
  addMsg(text, 'user');
  inputEl.value = '';
  
  try {
    const r = await fetch('/api/chat/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: state.sessionId,
        message: text,
        role: 'user'
      })
    });
    
    if (!r.ok) {
      if (r.status >= 500) {
        let errData = null;
        try {
          errData = await r.json();
        } catch (_) {}
        logServerHint('Erro ao enviar mensagem para o atendente.', errData);
      }
      throw new Error('Falha ao enviar mensagem');
    }
    
    state.lastMessageTime = Date.now();
  } catch (e) {
    addMsg('Erro ao enviar mensagem. Tente novamente.', 'system');
  }
}

function handleTransfer(category, meta) {
  if (meta.name) localStorage.setItem('vingi_user_name', meta.name);
  if (meta.whatsapp) localStorage.setItem('vingi_user_whatsapp', meta.whatsapp);
  if (meta.email) localStorage.setItem('vingi_user_email', meta.email);
  
  state.meta = { ...state.meta, ...meta };
  chipsEl.classList.remove('active');
  
  if (meta.status === 'blocked') {
    inputEl.disabled = true;
    sendBtn.disabled = true;
    uploadArea.style.display = 'none';
    addRestartButton();
    return;
  }
  
  if (meta.status === 'upload_complete') {
    uploadArea.style.display = 'none';
    addRestartButton();
    return;
  }
  
  if (meta.category === 'CURRICULUM' || meta.category === 'AMOSTRAS' || meta.category === 'ESTAMPAS') {
    uploadArea.style.display = 'flex';
  } else {
    uploadArea.style.display = 'none';
    addRestartButton();
  }
  
  state.meta.transfer_ready = false;
  chipsEl.innerHTML = '';
  inputEl.value = '';
  sendBtn.textContent = 'Enviar';
  updateUI();
}

function updateUI() {
  const isCollecting = state.meta.status !== 'new' && state.meta.status !== 'awaiting_category' && !state.meta.transfer_ready;
  inputEl.placeholder = isCollecting ? 'Digite sua resposta...' : 'Digite aqui...';
  
  const isAttachmentCategory = state.meta.category === 'CURRICULUM' || state.meta.category === 'AMOSTRAS' || state.meta.category === 'ESTAMPAS';
  const canUpload = isAttachmentCategory && state.meta.status === 'ready_to_transfer';
  
  if (canUpload) {
    uploadArea.style.display = 'flex';
    inputEl.style.display = 'none';
    sendBtn.style.display = 'none';
  } else {
    uploadArea.style.display = 'none';
    inputEl.style.display = '';
    sendBtn.style.display = '';
  }
  
  if (state.meta.blocked) {
    inputEl.disabled = true;
    sendBtn.disabled = true;
  } else {
    inputEl.disabled = false;
    sendBtn.disabled = false;
  }
  
  // Mostrar/ocultar botão WhatsApp (não mostrar em CURRICULUM)
  updateWhatsappButton();
  
  // Mostrar/ocultar info do atendente
  updateAgentInfo();
  
  messagesEl.scrollTop = messagesEl.scrollHeight;
}

function updateWhatsappButton() {
  if (!whatsappBtn) return;
  
  const showWhatsapp = state.ui?.showWhatsappButton !== false;
  const notCurriculum = state.meta.category !== 'CURRICULUM';
  const hasStarted = state.meta.status !== 'new' && state.meta.status !== 'awaiting_category';
  const notInHumanChat = state.meta.handoff_status !== 'human_active' && state.meta.handoff_status !== 'human_assigned';
  
  if (showWhatsapp && notCurriculum && hasStarted && notInHumanChat) {
    whatsappBtn.style.display = 'flex';
  } else {
    whatsappBtn.style.display = 'none';
  }
}

function updateAgentInfo() {
  if (!agentInfo) return;
  
  const isHumanChat = state.meta.handoff_status === 'human_active' || state.meta.handoff_status === 'human_assigned';
  
  if (isHumanChat && state.meta.assigned_agent) {
    agentInfo.style.display = 'flex';
    if (agentNameEl) {
      agentNameEl.textContent = state.meta.assigned_agent;
    }
  } else {
    agentInfo.style.display = 'none';
  }
}

function openWhatsApp() {
  const category = state.meta.category || 'ATENDIMENTO';
  
  // WhatsApp contextual por categoria
  let whatsappNumber = '';
  if (state.contacts?.whatsapp && typeof state.contacts.whatsapp === 'object') {
    whatsappNumber = state.contacts.whatsapp[category] || state.contacts.whatsapp.default || '';
  } else if (state.contacts?.whatsapp) {
    whatsappNumber = state.contacts.whatsapp;
  }
  
  if (!whatsappNumber) {
    showToast('WhatsApp não configurado', 'warning');
    return;
  }
  
  const clientName = state.meta.name || 'Cliente';
  const summary = state.meta.summary || '';
  
  // Mensagem personalizada por categoria
  let baseMessage = '';
  if (state.ui?.whatsappMessages && state.ui.whatsappMessages[category]) {
    baseMessage = state.ui.whatsappMessages[category];
  } else {
    baseMessage = `Olá! Vim do chat online da Vingi. Gostaria de atendimento.`;
  }
  
  // Adicionar informações do cliente
  const fullMessage = `${baseMessage}\n\n📋 Dados:\nNome: ${clientName}\nAssunto: ${summary}`;
  
  const message = encodeURIComponent(fullMessage);
  const whatsappUrl = `https://wa.me/${whatsappNumber}?text=${message}`;
  
  // Vibrar antes de abrir (se suportado)
  if ('vibrate' in navigator) {
    navigator.vibrate([50, 30, 50]);
  }
  
  window.open(whatsappUrl, '_blank');
  
  // Mensagem de feedback
  addMsg('✅ Redirecionando para o WhatsApp...', 'system');
  
  // Registrar no histórico
  if (state.sessionId) {
    fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: state.sessionId,
        message: `[Cliente optou por continuar via WhatsApp - ${category}]`,
        meta: { ...state.meta, redirected_to_whatsapp: true }
      })
    }).catch(() => {});
  }
}

function resetChat() {
  if (confirm('Deseja reiniciar a sessão de chat?')) {
    messagesEl.innerHTML = '';
    stopPolling();
    
    state.meta = {
      status: 'awaiting_category',
      category: 'ATENDIMENTO',
      transfer_ready: false,
      blocked: false,
      handoff_status: 'none',
      assigned_agent: null,
      name: localStorage.getItem('vingi_user_name') || '',
      whatsapp: localStorage.getItem('vingi_user_whatsapp') || '',
      email: localStorage.getItem('vingi_user_email') || ''
    };
    state.sessionId = `sess-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
    localStorage.setItem('vingi_session_id', state.sessionId);
    
    addMsg('Seus dados serão usados apenas para contato pela Vingi Têxtil.', 'system');
    loadConfigAndStart();
  }
}

function addRestartButton() {
  chipsEl.classList.remove('active');
  chipsEl.innerHTML = '';
  const btn = document.createElement('button');
  btn.className = 'chip-button';
  btn.innerHTML = '<i class="fas fa-redo"></i> Recomeçar Atendimento';
  btn.onclick = resetChat;
  
  const container = document.createElement('div');
  container.className = 'chip-button-container';
  container.appendChild(btn);
  chipsEl.appendChild(container);
  chipsEl.classList.add('active');
}

// ========== UPLOAD ==========
async function handleUpload() {
  if (!uploadInput || uploadInput.files.length === 0) {
    alert('Selecione pelo menos um arquivo.');
    return;
  }
  
  const category = state.meta.category;
  if (!category || !state.meta.name || !state.meta.whatsapp) {
    alert('Complete os dados antes de enviar anexo.');
    return;
  }
  
  const files = Array.from(uploadInput.files);
  const MAX_SIZE_BYTES = uploadLimit * 1024 * 1024;
  
  for (const f of files) {
    if (f.size > MAX_SIZE_BYTES) {
      alert(`Arquivo ${f.name} excede ${uploadLimit}MB.`);
      return;
    }
  }
  
  uploadBtn.disabled = true;
  uploadBtn.textContent = 'Enviando...';
  inputEl.disabled = true;
  uploadInput.disabled = true;
  
  if (progressContainer) {
    progressContainer.style.display = 'block';
    progressBar.style.width = '0%';
  }
  
  addMsg(`Enviando ${files.length} arquivo(s)...`, 'user');
  
  let success = true;
  const totalFiles = files.length;
  let completedFiles = 0;
  
  try {
    for (const f of files) {
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error(`Falha ao ler ${f.name}`));
        reader.readAsDataURL(f);
      });
      
      const response = await fetch('/api/uploadBase64', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: state.sessionId,
          category: category,
          fileName: f.name,
          fileType: f.type,
          content: dataUrl,
          meta: JSON.stringify(state.meta)
        })
      });
      
      if (!response.ok) {
        throw new Error('Falha no upload');
      }
      
      completedFiles++;
      if (progressBar) {
        progressBar.style.width = `${Math.round((completedFiles / totalFiles) * 100)}%`;
      }
    }
    
    addMsg('✅ Arquivos enviados com sucesso!', 'system');
  } catch (err) {
    success = false;
    addMsg(`Falha ao enviar anexo: ${err.message}`, 'system');
  } finally {
    if (progressContainer) progressContainer.style.display = 'none';
    uploadBtn.disabled = false;
    uploadBtn.textContent = 'Anexar Arquivo';
    inputEl.disabled = false;
    uploadInput.disabled = false;
    uploadInput.value = '';
    if (filePreviewContainer) filePreviewContainer.innerHTML = '';
    uploadArea.style.display = 'none';
    
    if (success) {
      const finalMeta = { ...state.meta, status: 'upload_complete', transfer_ready: true };
      handleTransfer(category, finalMeta);
    }
    updateUI();
  }
}

function updateFilePreview() {
  if (!filePreviewContainer || !uploadInput) return;
  filePreviewContainer.innerHTML = '';
  const files = uploadInput.files || [];
  if (!files || files.length === 0) return;
  
  Array.from(files).forEach((file) => {
    const item = document.createElement('div');
    item.style.marginBottom = '8px';
    item.innerHTML = `<i class="fas fa-file"></i> ${file.name}`;
    filePreviewContainer.appendChild(item);
  });
}

// ========== VOZ ==========
function startVoiceRecognition() {
  if (isRecognizing) return;
  
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    alert('Reconhecimento de voz não suportado.');
    return;
  }
  
  recognition = new SpeechRecognition();
  recognition.lang = 'pt-BR';
  recognition.interimResults = false;
  recognition.maxAlternatives = 1;
  isRecognizing = true;
  
  if (audioBtn) audioBtn.classList.add('recording');
  sendBtn.disabled = true;
  inputEl.disabled = true;
  
  recognition.onresult = (event) => {
    if (event.results && event.results[0] && event.results[0][0]) {
      inputEl.value = event.results[0][0].transcript.trim();
    }
  };
  
  recognition.onend = () => stopVoiceRecognition();
  recognition.onerror = () => stopVoiceRecognition();
  
  try {
    recognition.start();
  } catch (err) {
    stopVoiceRecognition();
  }
}

function stopVoiceRecognition() {
  if (!isRecognizing) return;
  isRecognizing = false;
  try {
    if (recognition) recognition.stop();
  } catch (e) {}
  if (audioBtn) audioBtn.classList.remove('recording');
  sendBtn.disabled = false;
  inputEl.disabled = false;
}

function toggleVoiceRecognition() {
  if (isRecognizing) stopVoiceRecognition();
  else startVoiceRecognition();
}

// ========== ADMIN ACCESS ==========
function getAttempts() {
  const attempts = parseInt(localStorage.getItem('admin_login_attempts') || 0);
  const blockUntil = parseInt(localStorage.getItem('admin_block_until') || 0);
  return { attempts, blockUntil };
}

async function checkAdminAccess(e) {
  e.preventDefault();
  const { attempts, blockUntil } = getAttempts();
  
  if (Date.now() < blockUntil) {
    const remainingTime = Math.ceil((blockUntil - Date.now()) / 60000);
    alert(`Acesso bloqueado. Tente em ${remainingTime} minutos.`);
    return;
  }
  
  const key = prompt('Chave de acesso admin:');
  if (key === null) return;
  
  const r = await fetch('/api/admin/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: key })
  });
  
  const j = await r.json().catch(() => ({ ok: false }));
  
  if (j.ok) {
    localStorage.removeItem('admin_login_attempts');
    localStorage.removeItem('admin_block_until');
    localStorage.setItem('vingi-admin-pass', key);
    // Redireciona para a página de administração. A versão moderna usa
    // '/admin.html' como caminho, garantindo compatibilidade com a estrutura
    // de arquivos atual. Anteriormente utilizava '/admin-modern.html', que não
    // existe, causando erro 404. Esta alteração corrige esse problema.
    window.location.href = '/admin.html';
  } else {
    let newAttempts = attempts + 1;
    localStorage.setItem('admin_login_attempts', newAttempts);
    
    if (newAttempts >= MAX_ATTEMPTS) {
      localStorage.setItem('admin_block_until', Date.now() + BLOCK_DURATION_MS);
      alert(`Bloqueado por 1 hora após ${newAttempts} tentativas.`);
    } else {
      alert(`Chave incorreta. ${MAX_ATTEMPTS - newAttempts} tentativas restantes.`);
    }
  }
}

adminLink.addEventListener('click', checkAdminAccess);

// ========== PWA ==========
function setupInstallModal() {
  if (isPWAInstalled || !('serviceWorker' in navigator) || !('PushManager' in window)) return;
  
  const modalHtml = `
    <div id="pwa-install-modal" class="modal-pwa" style="display:none;">
      <div>
        <h3>Instale o App da Vingi!</h3>
        <p>Tenha nosso atendimento sempre à mão, como um aplicativo.</p>
        <button id="pwa-install-btn" class="btn btn-primary" style="width:100%; margin-bottom:12px;">
          <i class="fas fa-download"></i> Instalar App
        </button>
        <button id="pwa-close-btn" class="btn btn-secondary" style="width:100%;">Agora não</button>
      </div>
    </div>
  `;
  document.body.insertAdjacentHTML('beforeend', modalHtml);
  
  const installModal = $('#pwa-install-modal');
  const installBtn = $('#pwa-install-btn');
  const closeBtn = $('#pwa-close-btn');
  
  closeBtn.onclick = () => { installModal.style.display = 'none'; };
  
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    installModal.style.display = 'flex';
    
    installBtn.onclick = async () => {
      installModal.style.display = 'none';
      deferredInstallPrompt.prompt();
      const { outcome } = await deferredInstallPrompt.userChoice;
      deferredInstallPrompt = null;
    };
  });
}

// ========== INIT ==========
async function loadConfigAndStart(isRetry = false) {
  try {
    const r = await fetch('/api/config');
    if (!r.ok) throw new Error(`Config error: ${r.status}`);
    
    const cfg = await r.json();
    state.contacts = cfg?.contacts || {};
    state.site = (cfg?.contacts?.site || '').trim();
    state.chips = (cfg?.ui?.chips || []).filter(c => c.category !== 'SITE');
    state.ui = cfg?.ui || {};
    state.vapidPublicKey = cfg?.vapidPublicKey || '';
    
    const { blocked: isLocallyBlocked } = getAttempts();
    if (isLocallyBlocked) {
      state.meta.blocked = true;
    }
    
    if (state.meta.blocked) {
      inputEl.disabled = true;
      sendBtn.disabled = true;
      addMsg('Atendimento finalizado. Reinicie o chat se necessário.', 'system');
      addRestartButton();
      return;
    }
    
    if (messagesEl.children.length <= 1) {
      await fetchChatResponse('iniciar');
    } else if (state.meta.status === 'awaiting_category' && state.chips.length > 0) {
      setChips(state.chips);
    } else {
      updateUI();
    }
    
  } catch (e) {
    console.error('Config load error:', e);
    addMsg(`Erro ao carregar configurações: ${e.message}`, 'system');
    addRestartButton();
    
    if (!isRetry) {
      setTimeout(() => loadConfigAndStart(true), 15000);
    }
  }
}

function init() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('service-worker.js').catch(err => {
      console.warn('Service Worker registration failed:', err);
    });
  }
  
  setupInstallModal();
  requestNotificationPermission();
  
  uploadInput = $('#upload-input');
  uploadBtn = $('#upload-btn');
  filePreviewContainer = $('#file-preview');
  progressContainer = $('#progress-container');
  progressBar = $('#progress-bar');
  
  if (uploadBtn) uploadBtn.addEventListener('click', handleUpload);
  if (uploadInput) uploadInput.addEventListener('change', updateFilePreview);
  
  const skipBtn = $('#skip-upload-btn');
  if (skipBtn) {
    skipBtn.addEventListener('click', () => {
      uploadArea.style.display = 'none';
      addRestartButton();
    });
  }
  
  if (messagesEl.children.length === 0) {
    addMsg('Seus dados serão usados apenas para contato pela Vingi Têxtil.', 'system');
  }
  
  window.loadConfigAndStart = loadConfigAndStart;
  
  sendBtn.addEventListener('click', () => sendMessage());
  inputEl.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') sendMessage();
  });
  
  if (audioBtn) {
    audioBtn.addEventListener('click', toggleVoiceRecognition);
  }
  
  if (whatsappBtn) {
    whatsappBtn.addEventListener('click', openWhatsApp);
  }
  
  loadConfigAndStart();
  
  // Detectar quando usuário sai/volta para aba
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && state.meta.handoff_status === 'human_active') {
      // Usuário voltou, limpar notificações visuais
      document.title = 'Vingi Têxtil • Atendimento Virtual';
    }
  });
}

init();
