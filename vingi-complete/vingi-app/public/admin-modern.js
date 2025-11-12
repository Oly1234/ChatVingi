/*
 * Vingi Têxtil - Admin Dashboard Moderno
 * Sistema de Atendimento em Tempo Real
 */

const $ = (s) => document.querySelector(s);
const $$ = (s) => document.querySelectorAll(s);

// Estado
let adminPass = '';
let currentView = 'queue';
let currentChatSession = null;
let pollingInterval = null;
let agentName = localStorage.getItem('vingi_agent_name') || 'Atendente';
let lastQueueCheck = Date.now();
let config = {
  notifySound: true,
  notifyBrowser: true,
  blinkTitle: true
};
const DEFAULT_ADMIN_HINT =
  'Verifique se as Cloud Functions estão ativas e se as secrets OPENAI_API_KEY e ADMIN_PASSWORD foram configuradas no Firebase.';

// Audio de notificação
const notificationSound = new Audio('data:audio/wav;base64,UklGRnoGAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQoGAACBhYqFbF1fdJivrJBhNjVgodDbq2EcBj+a2/LDciUFLIHO8tiJNwgZaLvt559NEAxQp+PwtmMcBjiR1/LMeSwFJHfH8N2QQAoUXrTp66hVFApGn+DyvmwhBTGH0fPTgjMGHm7A7+OZSA0PVq3n77BdGAg+mdrz0HoqBSh+zPLaizsIGGS56+ibUBELTKXh8bllHAU2j9n0yoIyBSF1xe/el0YMDlOq5O+ybRsIO5LY88V5KgUme8rx3I4+CRZiuOvomFQRCEyj4PK8aB8FM4zX88yDNAYeb8Lv45ZLDBFYsOjvtGYdCDyU2fPJfC0GKoHO8dqMQAoVY7jq6plTEwtNpeHz');
notificationSound.volume = 0.3;

// ========== HELPERS ==========
function formatTime(timestamp) {
  if (!timestamp) return 'Agora';
  const date = new Date(timestamp);
  const now = new Date();
  const diff = now - date;
  
  if (diff < 60000) return 'Agora';
  if (diff < 3600000) return `${Math.floor(diff / 60000)}min atrás`;
  if (diff < 86400000) return `${Math.floor(diff / 3600000)}h atrás`;
  return date.toLocaleDateString('pt-BR');
}

function getCategoryIcon(category) {
  const icons = {
    'ATENDIMENTO': 'fa-headset',
    'AMOSTRAS': 'fa-box',
    'ESTAMPAS': 'fa-palette',
    'CURRICULUM': 'fa-file-alt',
    'OUTROS': 'fa-comment-dots'
  };
  return icons[category] || 'fa-comment';
}

function logAdminServerHint(prefix, errData) {
  if (errData && errData.hint) {
    console.warn(`${prefix} ${errData.hint}`);
  } else if (errData && errData.indexLink) {
    console.warn(`${prefix} Crie o índice sugerido acessando: ${errData.indexLink}`);
  } else {
    console.warn(`${prefix} ${DEFAULT_ADMIN_HINT}`);
  }
}

function showNotification(title, body, type = 'info') {
  // Toast notification
  const toast = $('#notification-toast');
  if (toast) {
    toast.className = `notification-toast ${type}`;
    toast.innerHTML = `
      <i class="fas ${type === 'success' ? 'fa-check-circle' : type === 'danger' ? 'fa-exclamation-circle' : 'fa-info-circle'}"></i>
      <div class="notification-content">
        <h4>${title}</h4>
        <p>${body}</p>
      </div>
    `;
    toast.style.display = 'flex';
    setTimeout(() => {
      toast.style.display = 'none';
    }, 5000);
  }
  
  // Browser notification
  if (config.notifyBrowser && 'Notification' in window && Notification.permission === 'granted') {
    new Notification(title, {
      body: body,
      icon: '/icons/ios-180.png',
      tag: 'vingi-admin'
    });
  }
  
  // Sound
  if (config.notifySound) {
    notificationSound.play().catch(() => {});
  }
  
  // Blink title
  if (config.blinkTitle) {
    blinkTitle(title);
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
  
  window.addEventListener('focus', () => {
    clearInterval(interval);
    document.title = original;
  }, { once: true });
}

// ========== AUTH ==========
async function attemptLogin(pw) {
  try {
    const r = await fetch('/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: pw })
    });
    const j = await r.json().catch(() => ({}));
    
    if (j.ok) {
      adminPass = pw;
      localStorage.setItem('vingi-admin-pass', pw);
      return true;
    }
    return false;
  } catch (e) {
    console.error('Login error:', e);
    return false;
  }
}

async function loginHandler() {
  const pw = $('#admin-pass').value.trim();
  if (!pw) {
    $('#login-status').textContent = 'Digite a chave de acesso.';
    return;
  }
  
  $('#login-status').textContent = 'Verificando...';
  const success = await attemptLogin(pw);
  
  if (success) {
    $('#login-status').textContent = 'Acesso concedido!';
    showAdminDashboard();
  } else {
    $('#login-status').textContent = 'Chave incorreta. Tente novamente.';
  }
}

function showLogin() {
  $('#admin-container').style.display = 'none';
  $('#login-area').style.display = 'block';
  adminPass = '';
  localStorage.removeItem('vingi-admin-pass');
}

function showAdminDashboard() {
  $('#login-area').style.display = 'none';
  $('#admin-container').style.display = 'grid';
  
  // Request notification permission
  if ('Notification' in window && Notification.permission === 'default') {
    Notification.requestPermission();
  }
  
  // Start polling
  startPolling();
  loadQueue();
  
  // Load config quando entrar no admin
  loadConfig();
}

if ($('#btn-login')) {
  $('#btn-login').onclick = loginHandler;
}

if ($('#admin-pass')) {
  $('#admin-pass').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') loginHandler();
  });
}

// ========== NAVIGATION ==========
function showView(viewName) {
  currentView = viewName;
  
  // Update nav
  $$('.nav-item').forEach(item => {
    item.classList.remove('active');
    if (item.dataset.view === viewName) {
      item.classList.add('active');
    }
  });
  
  // Hide all views
  $$('.view-content').forEach(view => {
    view.style.display = 'none';
  });
  
  // Show selected view
  const viewMap = {
    'queue': 'queue-view',
    'active': 'active-view',
    'chat': 'chat-view',
    'history': 'history-view',
    'config': 'config-view'
  };
  
  const viewId = viewMap[viewName];
  if (viewId) {
    $(`#${viewId}`).style.display = viewName === 'chat' ? 'grid' : 'block';
  }
  
  // Update title
  const titles = {
    'queue': 'Fila de Atendimento',
    'active': 'Meus Atendimentos',
    'chat': 'Chat',
    'history': 'Histórico',
    'config': 'Configurações'
  };
  $('#view-title').textContent = titles[viewName] || 'Admin';
  
  // Load data
  if (viewName === 'queue') loadQueue();
  else if (viewName === 'active') loadActiveChats();
  else if (viewName === 'history') loadHistory();
  else if (viewName === 'config') loadConfig();
}

$$('.nav-item').forEach(item => {
  if (item.dataset.view) {
    item.onclick = () => showView(item.dataset.view);
  }
});

// ========== QUEUE ==========
async function loadQueue() {
  if (!adminPass) return;
  
  try {
    const r = await fetch('/api/chat/queue', {
      headers: { 'x-admin-pass': adminPass }
    });
    
    if (r.status === 401) {
      showLogin();
      return;
    }
    
    // Se a resposta não for OK, tenta obter informações extras
    if (!r.ok) {
      if (r.status >= 500) {
        let errData = null;
        try {
          errData = await r.json();
        } catch (_) {}
        logAdminServerHint('Erro ao carregar a fila de atendimento.', errData);
      }
      return;
    }

    const data = await r.json();
    renderQueue(data.queue || []);
    
    // Update badge
    const badge = $('#queue-badge');
    if (data.queue && data.queue.length > 0) {
      badge.textContent = data.queue.length;
      badge.style.display = 'block';
    } else {
      badge.style.display = 'none';
    }
    
  } catch (e) {
    console.error('Load queue error:', e);
  }
}

function renderQueue(queue) {
  const list = $('#queue-list');
  const empty = $('#queue-empty');
  
  if (!queue || queue.length === 0) {
    list.innerHTML = '';
    empty.style.display = 'block';
    return;
  }
  
  empty.style.display = 'none';
  list.innerHTML = '';
  
  queue.forEach(item => {
    const div = document.createElement('div');
    div.className = 'queue-item new';
    div.innerHTML = `
      <div class="queue-item-header">
        <div class="queue-item-info">
          <h3>${item.meta?.name || 'Cliente'}</h3>
          <div class="contact">
            <i class="fas fa-phone"></i> ${item.meta?.whatsapp || 'N/A'}
            <i class="fas fa-envelope" style="margin-left:12px;"></i> ${item.meta?.email || 'N/A'}
          </div>
        </div>
        <div class="queue-item-meta">
          <div class="meta-badge category">
            <i class="fas ${getCategoryIcon(item.category)}"></i>
            ${item.category}
          </div>
          <div class="meta-badge time">
            <i class="fas fa-clock"></i>
            ${formatTime(item.timestamp)}
          </div>
          <div class="meta-badge waiting">
            <i class="fas fa-hourglass-half"></i>
            Aguardando
          </div>
        </div>
      </div>
      <div class="queue-item-summary">
        ${item.meta?.summary || 'Aguardando atendimento...'}
      </div>
      <div class="queue-item-actions">
        <button class="btn btn-primary" onclick="assignChat('${item.sessionId}')">
          <i class="fas fa-user-check"></i> Assumir Atendimento
        </button>
        <button class="btn btn-secondary" onclick="viewChatDetails('${item.sessionId}')">
          <i class="fas fa-eye"></i> Ver Detalhes
        </button>
        ${item.category === 'CURRICULUM' && item.meta?.whatsapp ? `
          <button class="btn btn-success" onclick="callClientWhatsApp('${item.meta.whatsapp}', '${item.meta.name || 'Candidato'}', '${item.sessionId}')">
            <i class="fab fa-whatsapp"></i> Chamar no WhatsApp
          </button>
        ` : ''}
      </div>
    `;
    list.appendChild(div);
  });
}

async function assignChat(sessionId) {
  if (!adminPass) return;
  
  try {
    const name = agentName || prompt('Seu nome:') || 'Atendente';
    if (name && name !== agentName) {
      agentName = name;
      localStorage.setItem('vingi_agent_name', name);
    }
    
    const r = await fetch('/api/chat/assign', {
      method: 'POST',
      headers: { 
        'Content-Type': 'application/json',
        'x-admin-pass': adminPass 
      },
      body: JSON.stringify({
        sessionId: sessionId,
        agentName: agentName
      })
    });
    
    const data = await r.json();
    
    if (data.ok) {
      showNotification('Atendimento Assumido', `Você assumiu o atendimento de ${data.clientName || 'cliente'}`, 'success');
      openChat(sessionId);
    } else {
      showNotification('Erro', data.error || 'Falha ao assumir atendimento', 'danger');
    }
    
  } catch (e) {
    console.error('Assign error:', e);
    showNotification('Erro', 'Falha ao assumir atendimento', 'danger');
  }
}

function viewChatDetails(sessionId) {
  openChat(sessionId);
}

function callClientWhatsApp(phone, name, sessionId) {
  if (!phone) {
    showNotification('Erro', 'Número de WhatsApp não disponível', 'warning');
    return;
  }
  
  // Remover formatação do número
  const cleanPhone = phone.replace(/\D/g, '');
  
  // Mensagem personalizada para curriculum
  const message = encodeURIComponent(
    `Olá ${name}! Sou da Vingi Têxtil.\n\nRecebi seu currículo através do nosso sistema de atendimento online e gostaria de conversar com você sobre as oportunidades em nossa empresa.\n\nQuando você tiver disponibilidade para conversar?`
  );
  
  const whatsappUrl = `https://wa.me/${cleanPhone}?text=${message}`;
  
  // Abrir WhatsApp
  window.open(whatsappUrl, '_blank');
  
  // Registrar ação
  if (sessionId && adminPass) {
    fetch('/api/chat/admin-action', {
      method: 'POST',
      headers: { 
        'Content-Type': 'application/json',
        'x-admin-pass': adminPass 
      },
      body: JSON.stringify({
        sessionId: sessionId,
        action: 'whatsapp_contact',
        agentName: agentName,
        timestamp: Date.now()
      })
    }).catch(() => {});
  }
  
  showNotification('WhatsApp', `Abrindo conversa com ${name}`, 'success');
}


// ========== ACTIVE CHATS ==========
async function loadActiveChats() {
  if (!adminPass) return;
  
  try {
    const r = await fetch('/api/chat/active', {
      headers: { 'x-admin-pass': adminPass }
    });
    
    if (r.status === 401) {
      showLogin();
      return;
    }
    
    // Se a resposta não for OK, tenta obter informações extras
    if (!r.ok) {
      if (r.status >= 500) {
        let errData = null;
        try {
          errData = await r.json();
        } catch (_) {}
        logAdminServerHint('Erro ao carregar atendimentos ativos.', errData);
      }
      return;
    }

    const data = await r.json();
    renderActiveChats(data.active || []);
    
    // Update badge
    const badge = $('#active-badge');
    if (data.active && data.active.length > 0) {
      badge.textContent = data.active.length;
      badge.style.display = 'block';
    } else {
      badge.style.display = 'none';
    }
    
  } catch (e) {
    console.error('Load active error:', e);
  }
}

function renderActiveChats(active) {
  const list = $('#active-list');
  const empty = $('#active-empty');
  
  if (!active || active.length === 0) {
    list.innerHTML = '';
    empty.style.display = 'block';
    return;
  }
  
  empty.style.display = 'none';
  list.innerHTML = '';
  
  active.forEach(item => {
    const div = document.createElement('div');
    div.className = 'queue-item in-progress';
    div.innerHTML = `
      <div class="queue-item-header">
        <div class="queue-item-info">
          <h3>${item.meta?.name || 'Cliente'}</h3>
          <div class="contact">
            <i class="fas fa-phone"></i> ${item.meta?.whatsapp || 'N/A'}
          </div>
        </div>
        <div class="queue-item-meta">
          <div class="meta-badge category">
            <i class="fas ${getCategoryIcon(item.category)}"></i>
            ${item.category}
          </div>
          <div class="meta-badge time">
            <i class="fas fa-user"></i>
            ${item.assignedAgent || 'Você'}
          </div>
        </div>
      </div>
      <div class="queue-item-summary">
        ${item.meta?.summary || 'Em atendimento...'}
      </div>
      <div class="queue-item-actions">
        <button class="btn btn-primary" onclick="openChat('${item.sessionId}')">
          <i class="fas fa-comments"></i> Abrir Chat
        </button>
        <button class="btn btn-secondary" onclick="pauseChat('${item.sessionId}')">
          <i class="fas fa-pause"></i> Pausar
        </button>
      </div>
    `;
    list.appendChild(div);
  });
}

// ========== CHAT ==========
async function openChat(sessionId) {
  currentChatSession = sessionId;
  showView('chat');
  
  try {
    const r = await fetch(`/api/conversations/${sessionId}`, {
      headers: { 'x-admin-pass': adminPass }
    });
    
    const data = await r.json();
    
    // Update header
    const name = data.messages?.find(m => m.meta?.name)?.meta?.name || 'Cliente';
    const whatsapp = data.messages?.find(m => m.meta?.whatsapp)?.meta?.whatsapp || 'N/A';
    const email = data.messages?.find(m => m.meta?.email)?.meta?.email || 'N/A';
    
    $('#chat-client-name').textContent = name;
    $('#chat-client-contact').innerHTML = `
      <i class="fas fa-phone"></i> ${whatsapp}
      <i class="fas fa-envelope\" style="margin-left:16px;"></i> ${email}
    `;
    $('#chat-avatar').textContent = name.charAt(0).toUpperCase();
    
    // Render messages
    renderChatMessages(data.messages || []);
    
    // Start chat polling
    startChatPolling(sessionId);
    
  } catch (e) {
    console.error('Open chat error:', e);
    showNotification('Erro', 'Falha ao carregar chat', 'danger');
  }
}

function renderChatMessages(messages) {
  const container = $('#chat-messages');
  container.innerHTML = '';
  
  messages.forEach(msg => {
    const div = document.createElement('div');
    const isAgent = msg.role === 'agent' || msg.role === 'assistant';
    div.className = `chat-message ${isAgent ? 'agent' : 'client'}`;
    
    const avatar = document.createElement('div');
    avatar.className = 'chat-message-avatar';
    avatar.textContent = isAgent ? 'A' : 'C';
    
    const content = document.createElement('div');
    content.className = 'chat-message-content';
    
    const bubble = document.createElement('div');
    bubble.className = 'chat-message-bubble';
    bubble.textContent = msg.content;
    
    const time = document.createElement('div');
    time.className = 'chat-message-time';
    time.textContent = formatTime(msg.timestamp);
    
    content.appendChild(bubble);
    content.appendChild(time);
    
    div.appendChild(avatar);
    div.appendChild(content);
    
    container.appendChild(div);
  });
  
  container.scrollTop = container.scrollHeight;
}

async function sendAgentMessage() {
  const input = $('#agent-message-input');
  const text = input.value.trim();
  
  if (!text || !currentChatSession) return;
  
  try {
    const r = await fetch('/api/chat/send', {
      method: 'POST',
      headers: { 
        'Content-Type': 'application/json',
        'x-admin-pass': adminPass 
      },
      body: JSON.stringify({
        sessionId: currentChatSession,
        message: text,
        role: 'agent',
        agentName: agentName
      })
    });
    
    if (r.ok) {
      input.value = '';
      
      // Add message to UI immediately
      const container = $('#chat-messages');
      const div = document.createElement('div');
      div.className = 'chat-message agent';
      div.innerHTML = `
        <div class="chat-message-avatar">A</div>
        <div class="chat-message-content">
          <div class="chat-message-bubble">${text}</div>
          <div class="chat-message-time">Agora</div>
        </div>
      `;
      container.appendChild(div);
      container.scrollTop = container.scrollHeight;
    }
    
  } catch (e) {
    console.error('Send message error:', e);
    showNotification('Erro', 'Falha ao enviar mensagem', 'danger');
  }
}

if ($('#agent-send-btn')) {
  $('#agent-send-btn').onclick = sendAgentMessage;
}

if ($('#agent-message-input')) {
  $('#agent-message-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendAgentMessage();
    }
  });
}

let chatPollingInterval = null;
let lastChatMessageTime = 0;

function startChatPolling(sessionId) {
  stopChatPolling();
  
  chatPollingInterval = setInterval(async () => {
    try {
      const r = await fetch(`/api/chat/messages/${sessionId}?since=${lastChatMessageTime}`, {
        headers: { 'x-admin-pass': adminPass }
      });
      
      const data = await r.json();
      
      if (data.messages && data.messages.length > 0) {
        const container = $('#chat-messages');
        
        data.messages.forEach(msg => {
          if (msg.role === 'user') {
            const div = document.createElement('div');
            div.className = 'chat-message client';
            div.innerHTML = `
              <div class="chat-message-avatar">C</div>
              <div class="chat-message-content">
                <div class="chat-message-bubble">${msg.content}</div>
                <div class="chat-message-time">${formatTime(msg.timestamp)}</div>
              </div>
            `;
            container.appendChild(div);
            container.scrollTop = container.scrollHeight;
            
            // Notify agent
            if (document.hidden) {
              showNotification('Nova Mensagem', msg.content.substring(0, 100), 'info');
            }
          }
          
          lastChatMessageTime = Math.max(lastChatMessageTime, msg.timestamp || Date.now());
        });
      }
      
    } catch (e) {
      console.error('Chat polling error:', e);
    }
  }, 2000);
}

function stopChatPolling() {
  if (chatPollingInterval) {
    clearInterval(chatPollingInterval);
    chatPollingInterval = null;
  }
}

// ========== CHAT ACTIONS ==========
if ($('#btn-back-to-queue')) {
  $('#btn-back-to-queue').onclick = () => {
    stopChatPolling();
    currentChatSession = null;
    showView('queue');
  };
}

async function pauseChat(sessionId) {
  if (!adminPass) return;
  
  try {
    const r = await fetch('/api/chat/status', {
      method: 'POST',
      headers: { 
        'Content-Type': 'application/json',
        'x-admin-pass': adminPass 
      },
      body: JSON.stringify({
        sessionId: sessionId || currentChatSession,
        status: 'on_hold'
      })
    });
    
    if (r.ok) {
      showNotification('Chat Pausado', 'O atendimento foi pausado', 'success');
      stopChatPolling();
      showView('queue');
    }
    
  } catch (e) {
    console.error('Pause error:', e);
  }
}

if ($('#btn-on-hold')) {
  $('#btn-on-hold').onclick = () => pauseChat();
}

async function resolveChat() {
  if (!currentChatSession || !adminPass) return;
  
  if (!confirm('Deseja finalizar este atendimento?')) return;
  
  try {
    const r = await fetch('/api/chat/status', {
      method: 'POST',
      headers: { 
        'Content-Type': 'application/json',
        'x-admin-pass': adminPass 
      },
      body: JSON.stringify({
        sessionId: currentChatSession,
        status: 'resolved'
      })
    });
    
    if (r.ok) {
      // Send final message
      await fetch('/api/chat/send', {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'x-admin-pass': adminPass 
        },
        body: JSON.stringify({
          sessionId: currentChatSession,
          message: 'Atendimento finalizado. Obrigado por entrar em contato com a Vingi Têxtil!',
          role: 'agent',
          agentName: agentName
        })
      });
      
      showNotification('Atendimento Finalizado', 'O chat foi encerrado com sucesso', 'success');
      stopChatPolling();
      currentChatSession = null;
      showView('queue');
    }
    
  } catch (e) {
    console.error('Resolve error:', e);
    showNotification('Erro', 'Falha ao finalizar atendimento', 'danger');
  }
}

if ($('#btn-resolve')) {
  $('#btn-resolve').onclick = resolveChat;
}

// ========== HISTORY ==========
async function loadHistory() {
  if (!adminPass) return;
  
  try {
    const r = await fetch('/api/conversations?status=resolved', {
      headers: { 'x-admin-pass': adminPass }
    });
    
    // Se a resposta não for OK, tenta obter informações extras
    if (!r.ok) {
      if (r.status >= 500) {
        let errData = null;
        try {
          errData = await r.json();
        } catch (_) {}
        logAdminServerHint('Erro ao carregar o histórico de conversas.', errData);
      }
      return;
    }

    const data = await r.json();
    renderHistory(data || []);
    
  } catch (e) {
    console.error('Load history error:', e);
  }
}

function renderHistory(conversations) {
  const list = $('#history-list');
  
  if (!conversations || conversations.length === 0) {
    list.innerHTML = '<div class="empty-state"><i class="fas fa-history"></i><h3>Nenhuma conversa no histórico</h3></div>';
    return;
  }
  
  list.innerHTML = '';
  
  conversations.forEach(conv => {
    const div = document.createElement('div');
    div.className = 'queue-item';
    div.innerHTML = `
      <div class="queue-item-header">
        <div class="queue-item-info">
          <h3>${conv.contactInfo?.split('/')[0] || 'Cliente'}</h3>
          <div class="contact">
            ${conv.summary || 'Atendimento finalizado'}
          </div>
        </div>
        <div class="queue-item-meta">
          <div class="meta-badge time">
            <i class="fas fa-calendar"></i>
            ${formatTime(conv.updatedAt)}
          </div>
        </div>
      </div>
      <div class="queue-item-actions">
        <button class="btn btn-secondary" onclick="viewChatDetails('${conv.sessionId}')">
          <i class="fas fa-eye"></i> Ver Detalhes
        </button>
      </div>
    `;
    list.appendChild(div);

// ========== CONFIG MANAGEMENT (exportadas para window) ==========
window.loadConfig = async function loadConfig() {
  if (!adminPass) return;
  
  try {
    const r = await fetch('/api/admin/config', {
      headers: { 'x-admin-pass': adminPass }
    });
    
    if (!r.ok) {
      console.error('Failed to load config:', r.status);
      return;
    }
    
    const config = await r.json();
    
    // Preencher campos WhatsApp
    if (config.whatsapp) {
      $('#whatsapp-amostras').value = config.whatsapp.AMOSTRAS || '';
      $('#whatsapp-estampas').value = config.whatsapp.ESTAMPAS || '';
      $('#whatsapp-atendimento').value = config.whatsapp.ATENDIMENTO || '';
      $('#whatsapp-default').value = config.whatsapp.default || '';
    }
    
    // Preencher mensagens
    if (config.whatsappMessages) {
      $('#msg-amostras').value = config.whatsappMessages.AMOSTRAS || '';
      $('#msg-estampas').value = config.whatsappMessages.ESTAMPAS || '';
      $('#msg-atendimento').value = config.whatsappMessages.ATENDIMENTO || '';
    }
    
  } catch (e) {
    console.error('Load config error:', e);
  }
};

window.saveWhatsAppConfig = async function saveWhatsAppConfig() {
  if (!adminPass) return;
  
  const whatsapp = {
    AMOSTRAS: $('#whatsapp-amostras').value.trim(),
    ESTAMPAS: $('#whatsapp-estampas').value.trim(),
    ATENDIMENTO: $('#whatsapp-atendimento').value.trim(),
    OUTROS: $('#whatsapp-atendimento').value.trim(), // Mesmo que atendimento
    default: $('#whatsapp-default').value.trim()
  };
  
  // Validar formato
  const phoneRegex = /^55\d{10,11}$/;
  for (const [key, value] of Object.entries(whatsapp)) {
    if (value && !phoneRegex.test(value)) {
      showNotification('Erro', `Número ${key} inválido. Use formato: 5511999999999`, 'danger');
      return;
    }
  }
  
  try {
    const r = await fetch('/api/admin/config/whatsapp', {
      method: 'POST',
      headers: { 
        'Content-Type': 'application/json',
        'x-admin-pass': adminPass 
      },
      body: JSON.stringify({ whatsapp })
    });
    
    const data = await r.json();
    
    if (data.ok) {
      showNotification('Sucesso!', 'Configurações WhatsApp salvas com sucesso', 'success');
    } else {
      showNotification('Erro', data.error || 'Falha ao salvar', 'danger');
    }
    
  } catch (e) {
    console.error('Save WhatsApp error:', e);
    showNotification('Erro', 'Falha ao salvar configurações', 'danger');
  }
};

window.saveMessagesConfig = async function saveMessagesConfig() {
  if (!adminPass) return;
  
  const whatsappMessages = {
    AMOSTRAS: $('#msg-amostras').value.trim(),
    ESTAMPAS: $('#msg-estampas').value.trim(),
    ATENDIMENTO: $('#msg-atendimento').value.trim(),
    OUTROS: $('#msg-atendimento').value.trim()
  };
  
  try {
    const r = await fetch('/api/admin/config/messages', {
      method: 'POST',
      headers: { 
        'Content-Type': 'application/json',
        'x-admin-pass': adminPass 
      },
      body: JSON.stringify({ whatsappMessages })
    });
    
    const data = await r.json();
    
    if (data.ok) {
      showNotification('Sucesso!', 'Mensagens salvas com sucesso', 'success');
    } else {
      showNotification('Erro', data.error || 'Falha ao salvar', 'danger');
    }
    
  } catch (e) {
    console.error('Save messages error:', e);
    showNotification('Erro', 'Falha ao salvar mensagens', 'danger');
  }
}

  });
}

// ========== POLLING ==========
function startPolling() {
  if (pollingInterval) return;
  
  pollingInterval = setInterval(() => {
    if (currentView === 'queue') {
      loadQueue();
    } else if (currentView === 'active') {
      loadActiveChats();
    }
  }, 5000); // Poll a cada 5 segundos
}

function stopPolling() {
  if (pollingInterval) {
    clearInterval(pollingInterval);
    pollingInterval = null;
  }
}

// ========== REFRESH ==========
if ($('#refresh-btn')) {
  $('#refresh-btn').onclick = () => {
    if (currentView === 'queue') loadQueue();
    else if (currentView === 'active') loadActiveChats();
    else if (currentView === 'history') loadHistory();
  };
}

// ========== LOGOUT ==========
if ($('#logout-btn')) {
  $('#logout-btn').onclick = () => {
    if (confirm('Deseja sair do painel admin?')) {
      stopPolling();
      stopChatPolling();
      showLogin();
    }
  };
}

// ========== INIT ==========
document.addEventListener('DOMContentLoaded', () => {
  const storedPass = localStorage.getItem('vingi-admin-pass');
  
  if (storedPass) {
    adminPass = storedPass;
    attemptLogin(storedPass).then(success => {
      if (success) {
        showAdminDashboard();
      } else {
        showLogin();
      }
    });
  } else {
    showLogin();
  }
  
  // Load config
  const savedConfig = localStorage.getItem('vingi_admin_config');
  if (savedConfig) {
    try {
      config = JSON.parse(savedConfig);
    } catch (e) {}
  }
  
  // Event listeners para configurações
  const btnSaveWhatsApp = $('#btn-save-whatsapp');
  const btnSaveMessages = $('#btn-save-messages');
  
  if (btnSaveWhatsApp) {
    btnSaveWhatsApp.addEventListener('click', saveWhatsAppConfig);
  }
  
  if (btnSaveMessages) {
    btnSaveMessages.addEventListener('click', saveMessagesConfig);
  }
});

// Global functions
window.assignChat = assignChat;
window.viewChatDetails = viewChatDetails;
window.openChat = openChat;
window.pauseChat = pauseChat;
