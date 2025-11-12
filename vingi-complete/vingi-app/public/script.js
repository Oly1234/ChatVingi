// UI helpers
const $ = (sel) => document.querySelector(sel);
const messagesEl = $('#messages');
const inputEl    = $('#text');
const sendBtn    = $('#send');
const chipsEl    = $('#chips');
const adminLink  = $('#admin-access-link');
const uploadArea = $('#upload-area'); 
const chatContainer = $('#chat'); // Referência para o container do chat

// Referência para o botão de áudio (gravação por voz)
const audioBtn   = document.getElementById('audio-btn');

// Variáveis para reconhecimento de voz
let recognition = null;
let isRecognizing = false;

// Variáveis de upload declaradas aqui para serem globais
let uploadInput = null;
let uploadBtn = null;
let filePreviewContainer = null;
let progressContainer = null;
let progressBar = null;
// Limite de upload em MB (5MB para evitar anexos grandes que sobrecarreguem o servidor).
let uploadLimit = 5;

// Variável global para o evento de instalação do PWA
let deferredInstallPrompt = null;
const isPWAInstalled = window.matchMedia('(display-mode: standalone)').matches || (window.navigator.standalone) || document.referrer.includes('android-app');


// Removida a ADMIN_KEY fixa do frontend para maior segurança
const BLOCK_DURATION_MS = 60 * 60 * 1000;
const MAX_ATTEMPTS = 3;

// Vídeo Institucional
const VIDEO_URL = 'https://vimeo.com/1127836747?share=copy&fl=sv&fe=ci';
const VIDEO_TITLE = 'Conhecer a Vingi Têxtil';


// Estado da Sessão
const state = { 
  sessionId: localStorage.getItem('vingi_session_id') || `sess-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
  // CRÍTICO: Estado inicial definido como 'awaiting_category' para forçar a exibição dos chips no início
  meta: { 
    status: 'awaiting_category', 
    category: 'ATENDIMENTO', 
    transfer_ready: false, 
    blocked: false,
    // Dados de contato salvos localmente
    name: localStorage.getItem('vingi_user_name') || '',
    whatsapp: localStorage.getItem('vingi_user_whatsapp') || '',
    email: localStorage.getItem('vingi_user_email') || ''
  }, 
  contacts: {}, 
  site: '',
  termsWhatsapp: '',
  chips: [],
  vapidPublicKey: '',
  isPwaSubscribed: false,
};
localStorage.setItem('vingi_session_id', state.sessionId);

// --- PWA Service Worker e Inscrição (Mantido) ---

function urlBase64ToUint8Array(base64String) {
    const padding = '='.repeat((4 - base64String.length % 4) % 4);
    const base64 = (base64String + padding)
        .replace(/\-/g, '+')
        .replace(/_/g, '/');

    const rawData = window.atob(base64);
    const outputArray = new Uint8Array(rawData.length);

    for (let i = 0; i < rawData.length; ++i) {
        outputArray[i] = rawData.charCodeAt(i);
    }
    return outputArray;
}

// A inscrição PWA é agora controlada pelo admin.js. 
async function subscribeToPush() {
    return; 
}


// --- Funções do Modal de Instalação PWA ---

function setupInstallModal() {
    // Não mostra se já estiver instalado ou se o evento não for suportado
    if (isPWAInstalled || !('serviceWorker' in navigator) || !('PushManager' in window)) return;

    // 1. Injeta o modal no body
    const modalHtml = `
        <div id="pwa-install-modal" class="modal-pwa" style="display:none; position:fixed; z-index:100; left:0; top:0; width:100%; height:100%; background:rgba(0,0,0,0.8); backdrop-filter: blur(5px); justify-content: center; align-items: center; display: flex;">
            <div style="background:#0b141a; padding: 25px; border-radius:15px; max-width:400px; text-align:center; border: 1px solid #1f2937;">
                <h3 style="color:#e6edf3;">Instale o App da Vingi!</h3>
                <p style="color:#9fbad1; margin-bottom: 25px;">Tenha nosso atendimento sempre à mão, como um aplicativo no seu celular ou desktop.</p>
                <button id="pwa-install-btn" class="chip-button" style="background:#25d366; width:100%; margin-bottom: 10px;">
                    <i class="fas fa-download"></i> Instalar App (Recomendado)
                </button>
                <button id="pwa-close-btn" class="chip-button" style="background:#30363d; width:100%;">Fechar</button>
            </div>
        </div>
    `;
    document.body.insertAdjacentHTML('beforeend', modalHtml);

    const installModal = $('#pwa-install-modal');
    const installBtn = $('#pwa-install-btn');
    const closeBtn = $('#pwa-close-btn');

    closeBtn.onclick = () => { installModal.style.display = 'none'; };
    
    // 2. Captura o evento de prompt de instalação
    window.addEventListener('beforeinstallprompt', (e) => {
        e.preventDefault();
        deferredInstallPrompt = e;
        installModal.style.display = 'flex'; // Usar flex para centralizar

        installBtn.onclick = async () => {
            installModal.style.display = 'none';
            deferredInstallPrompt.prompt();
            const { outcome } = await deferredInstallPrompt.userChoice;
            deferredInstallPrompt = null;
            if (outcome === 'accepted') {
                console.log('PWA: Usuário aceitou a instalação');
            } else {
                console.log('PWA: Usuário recusou a instalação');
            }
        };
    });
}

// --- Funções de Segurança Admin ---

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
        alert(`ACESSO BLOQUEADO: Tente novamente em aproximadamente ${remainingTime} minutos.`);
        return;
    }

    const key = prompt('ACESSO ADMIN: Por favor, insira a chave de acesso:');

    if (key === null) return;
    
    const r = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: key })
    });
    
    const j = await r.json().catch(()=>({ok:false}));
    
    if (j.ok) { 
        localStorage.removeItem('admin_login_attempts');
        localStorage.removeItem('admin_block_until');
        localStorage.setItem('vingi-admin-pass', key); 
        window.location.href = '/admin.html';
    } else {
        let newAttempts = attempts + 1;
        localStorage.setItem('admin_login_attempts', newAttempts);
        
        if (newAttempts >= MAX_ATTEMPTS) {
            const newBlockUntil = Date.now() + BLOCK_DURATION_MS;
            localStorage.setItem('admin_block_until', newBlockUntil);
            alert(`ATENÇÃO: Chave incorreta pela ${newAttempts}ª vez. O acesso ao painel admin está bloqueado por 1 hora.`);
        } else {
            alert(`AVISO DE SEGURANÇA: Chave incorreta. Você tem mais ${MAX_ATTEMPTS - newAttempts} tentativas antes do bloqueio.`);
        }
    }
}
adminLink.addEventListener('click', checkAdminAccess);

// --- Funções de Chat ---

function addMsg(text, cls='bot', isHtml=false){
  const d = document.createElement('div');
  d.className = 'msg ' + cls;
  if (isHtml) {
    d.innerHTML = text;
  } else {
    // Adiciona suporte a formatação markdown simples
    let formattedText = text;
    formattedText = formattedText.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>'); // **bold**
    formattedText = formattedText.replace(/\n/g, '<br>'); // Nova linha
    d.innerHTML = formattedText;
  }
  messagesEl.appendChild(d);
  // Garante que o scroll vá para o final
  messagesEl.scrollTop = messagesEl.scrollHeight; 
}

function watchVideo() {
    // Abre o vídeo em uma nova aba (mantido para não ser invasivo na mesma janela)
    window.open(VIDEO_URL, '_blank');
    addMsg(`Abrindo vídeo: **${VIDEO_TITLE}** em nova aba.`, 'bot');
    
    // CRÍTICO: Volta para o estado inicial para re-exibir os chips imediatamente
    const updatedMeta = { ...state.meta, status: 'awaiting_category', category: 'ATENDIMENTO', transfer_ready: false };
    state.meta = updatedMeta;
    
    // Exibe a mensagem de retorno e renderiza os chips
    addMsg("Bem-vindo de volta ao menu! Escolha sua próxima opção de atendimento.", 'bot');
    setChips(state.chips);
    updateUI(); 
}

function setChips(chipObjects){
    chipsEl.innerHTML = '';
    chipsEl.classList.add('active'); // Garante que a área de chips esteja visível

    if (!chipObjects || chipObjects.length === 0) return;
    
    const chipsToRender = chipObjects.filter(item => item.category !== 'SITE');
    
    // Remove o botão flutuante se existir (reversão completa)
    const floatingBtn = $('#floating-chips-btn');
    if (floatingBtn) floatingBtn.remove();
    
    const container = document.createElement('div');
    container.className = 'chip-button-container'; 
    
    // Adiciona o chip de Vídeo Institucional
    const videoChip = document.createElement('button');
    videoChip.className = 'chip-button video-chip';
    videoChip.innerHTML = '<i class="fas fa-video"></i> ' + VIDEO_TITLE;
    videoChip.onclick = watchVideo; 
    container.appendChild(videoChip);
    
    // Adiciona os chips de categoria
    (chipsToRender||[]).forEach(item=>{
        const label = typeof item === 'string' ? item : item.label; 
        const category = typeof item === 'string' ? '' : item.category;

        const b = document.createElement('button');
        b.className = 'chip-button'; 
        
        let icon = '';
        if (category === 'CURRICULUM') icon = '<i class="fas fa-file-invoice"></i> ';
        else if (category === 'AMOSTRAS') icon = '<i class="fas fa-box"></i> ';
        else if (category === 'ESTAMPAS') icon = '<i class="fas fa-palette"></i> ';
        else if (category === 'ATENDIMENTO') icon = '<i class="fas fa-headset"></i> ';
        else if (category) icon = '<i class="fas fa-comment-dots"></i> ';
        
        b.innerHTML = icon + label;
        b.onclick = ()=> {
            chipsEl.innerHTML = ''; // Limpa os chips após a seleção
            chipsEl.classList.remove('active');
            sendMessage(label, category); 
        }; 
        container.appendChild(b);
    });
    chipsEl.appendChild(container);
}


function resetChat() {
    if (confirm('Deseja reiniciar a sessão de chat?')) {
        messagesEl.innerHTML = '';
        
        // Remove o botão flutuante temporariamente (reversão completa)
        const floatingBtn = $('#floating-chips-btn');
        if (floatingBtn) floatingBtn.remove();
        
        state.meta = { 
            status: 'awaiting_category', // CRÍTICO: Força o status correto
            category: 'ATENDIMENTO', 
            transfer_ready: false, 
            blocked: false,
            // Mantém os dados de contato salvos localmente
            name: localStorage.getItem('vingi_user_name') || '', 
            whatsapp: localStorage.getItem('vingi_user_whatsapp') || '',
            email: localStorage.getItem('vingi_user_email') || ''
        };
        state.sessionId = `sess-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`; 
        localStorage.setItem('vingi_session_id', state.sessionId);
        
        // Mensagem de Aviso simplificada
        addMsg("Atenção: Seus dados serão usados apenas para retorno de contato pela Vingi Têxtil.", 'system');
        
        loadConfigAndStart(); 
    }
}

function addRestartButton() {
    chipsEl.classList.remove('active');
    chipsEl.innerHTML = ''; 
    const btn = document.createElement('button');
    btn.className = 'chip-button'; 
    btn.textContent = '🔄 Recomeçar Atendimento';
    btn.style.marginTop = '15px';
    btn.style.width = '100%';
    btn.onclick = resetChat;
    
    const container = document.createElement('div');
    container.className = 'chip-button-container'; 
    container.appendChild(btn);

    chipsEl.appendChild(container);
    chipsEl.classList.add('active'); 
}

function addReturnToMenuButton(message) {
    // Remove qualquer chip existente
    chipsEl.classList.remove('active');
    chipsEl.innerHTML = '';
    // Mostra a mensagem final de forma elegante
    addMsg(message, 'bot');
    // Ao finalizar, não reiniciamos automaticamente. Oferecemos apenas o botão de recomeçar.
    addRestartButton();
}

// Atualiza o preview dos arquivos selecionados
function updateFilePreview() {
    if (!filePreviewContainer || !uploadInput) return;
    // Limpa pré-visualização anterior
    filePreviewContainer.innerHTML = '';
    const files = uploadInput.files || [];
    if (!files || files.length === 0) return;
    Array.from(files).forEach((file) => {
        const item = document.createElement('div');
        item.style.display = 'flex';
        item.style.alignItems = 'center';
        item.style.marginBottom = '4px';
        if (file.type && file.type.startsWith('image/')) {
            const img = document.createElement('img');
            img.src = URL.createObjectURL(file);
            img.style.width = '50px';
            img.style.height = '50px';
            img.style.objectFit = 'cover';
            img.style.borderRadius = '6px';
            img.style.marginRight = '8px';
            item.appendChild(img);
            const label = document.createElement('span');
            label.textContent = file.name;
            label.style.fontSize = '14px';
            item.appendChild(label);
        } else {
            const icon = document.createElement('i');
            icon.className = 'fas fa-file-alt';
            icon.style.marginRight = '8px';
            const label = document.createElement('span');
            label.textContent = file.name;
            label.style.fontSize = '14px';
            item.appendChild(icon);
            item.appendChild(label);
        }
        filePreviewContainer.appendChild(item);
    });
}


function handleTransfer(category, meta, uploadSuccessMessage = null) {
    
    // Atualiza os dados persistentes (se existirem)
    if (meta.name) localStorage.setItem('vingi_user_name', meta.name);
    if (meta.whatsapp) localStorage.setItem('vingi_user_whatsapp', meta.whatsapp);
    if (meta.email) localStorage.setItem('vingi_user_email', meta.email);

    // Sincroniza o estado local com os metadados recebidos. Isso garante que o status seja atualizado
    // (por exemplo, de 'ready_to_transfer' para 'upload_complete'), evitando que a interface exiba
    // a área de upload após a conclusão do fluxo. Sem essa atualização a UI considerava o status antigo.
    state.meta = { ...state.meta, ...meta };

    chipsEl.classList.remove('active');
    
    // Se a IA bloqueou
    if (meta.status === 'blocked') {
        inputEl.disabled = true;
        sendBtn.disabled = true;
        uploadArea.style.display = 'none';
        addRestartButton();
        return;
    }
    
    // Caso de sucesso de Upload (chamado após o upload no handleUpload)
    if (meta.status === 'upload_complete') {
        // Garante que a área de anexo fique oculta ao finalizar
        uploadArea.style.display = 'none';
        // Mensagem final amigável com estimativa de retorno
        addReturnToMenuButton("Obrigado! Sua solicitação foi encaminhada ao setor responsável. Vamos analisar e entraremos em contato em breve. Deseja iniciar um novo atendimento agora?");
        return;
    }
    
    // Caso de Transferência de Dados (sem upload) ou Anexo não obrigatório
    if (meta.category === 'CURRICULUM' || meta.category === 'AMOSTRAS' || meta.category === 'ESTAMPAS') {
        // Para categorias com anexo, apenas exibe a área de upload
        // O fluxo de mensagem já foi tratado pela IA, então não adicionamos mensagem extra aqui
        uploadArea.style.display = 'flex';
        // Não resetamos para o menu aqui; o usuário pode enviar anexo ou voltar manualmente
    } else {
        // ATENDIMENTO / OUTROS: sem anexo
        uploadArea.style.display = 'none';
        addReturnToMenuButton("Obrigado! Sua solicitação foi encaminhada ao setor responsável. Vamos analisar e entraremos em contato em breve. Deseja iniciar um novo atendimento agora?");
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
    
    // O botão flutuante não existe mais
    const floatingBtn = $('#floating-chips-btn');
    if (floatingBtn) floatingBtn.remove();
    
    // CRÍTICO: Mostra o upload APENAS se:
    const isAttachmentCategory = state.meta.category === 'CURRICULUM' || state.meta.category === 'AMOSTRAS' || state.meta.category === 'ESTAMPAS';
    /**
     * O upload só deve aparecer quando a IA já coletou todos os dados
     * e gerou o resumo (status 'ready_to_transfer'). Dessa forma evitamos
     * mostrar a área de anexo durante a coleta de nome/WhatsApp/email.
     */
    const canUpload = isAttachmentCategory && state.meta.status === 'ready_to_transfer';

    if (canUpload) {
        // Exibe a área de upload e oculta os controles de envio de mensagem para evitar confusão
        uploadArea.style.display = 'flex';
        if (uploadInput) {
            uploadInput.title = `Tamanho máximo: ${uploadLimit}MB`;
            uploadInput.placeholder = `Selecione seu arquivo (Max ${uploadLimit}MB)...`;
        }
        // Oculta o campo de texto e o botão de enviar durante o upload
        inputEl.style.display = 'none';
        sendBtn.style.display = 'none';
    } else {
        // Oculta a área de upload e restaura os controles de mensagem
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
    
    // Força a rolagem para baixo ao atualizar o UI, garantindo que o chat esteja no final
    messagesEl.scrollTop = messagesEl.scrollHeight;
}

function showThinking(show) {
    if (show) {
        sendBtn.disabled = true;
        inputEl.disabled = true;
        inputEl.placeholder = 'Digitando...';
        addMsg('...', 'bot', true); 
        messagesEl.lastChild.id = 'thinking-msg';
    } else {
        sendBtn.disabled = false;
        inputEl.disabled = false;
        sendBtn.textContent = 'Enviar';
        const thinkingMsg = $('#thinking-msg');
        if (thinkingMsg) messagesEl.removeChild(thinkingMsg);
    }
    updateUI();
}

async function fetchChatResponse(text, category){
     if (category === 'SITE') {
        return; 
    }
    
    // CRÍTICO: Verifica se já está bloqueado, se sim, só mostra o botão de recomeçar
    if (state.meta.blocked) {
        addMsg(text, 'user');
        addMsg("Você está bloqueado. Por favor, reinicie o atendimento.", 'system');
        addRestartButton();
        return;
    }

    showThinking(true);
    let r;
    
    // CRÍTICO: Atualiza o meta com os dados persistentes antes de enviar
    const metaToSend = {
         ...state.meta,
         name: localStorage.getItem('vingi_user_name') || state.meta.name,
         whatsapp: localStorage.getItem('vingi_user_whatsapp') || state.meta.whatsapp,
         email: localStorage.getItem('vingi_user_email') || state.meta.email
    };
    
    try {
        r = await fetch('/api/chat', { 
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ 
                sessionId: state.sessionId, 
                message: text,
                meta: metaToSend 
            })
        });
        
        if (!r.ok) {
             const errorText = await r.text();
             let errorJson = { error: `Erro de Servidor (${r.status})` };
             try {
                errorJson = JSON.parse(errorText);
             } catch {}
             // CRÍTICO: Exibe erro claro sobre a IA
             throw new Error(errorJson.error || `Falha no processamento do chat. Serviço de IA indisponível ou erro de chave.`);
        }
        
        const j = await r.json();
        
        if (j.error) {
            addMsg(`Erro: ${j.error}`, 'system');
            return null;
        }

        const oldStatus = state.meta.status;
        state.meta = j.meta || state.meta;
        state.meta.blocked = j.meta.status === 'blocked'; 
        
        // Salva os dados de contato que a IA conseguiu coletar
        if (state.meta.name) localStorage.setItem('vingi_user_name', state.meta.name);
        if (state.meta.whatsapp) localStorage.setItem('vingi_user_whatsapp', state.meta.whatsapp);
        if (state.meta.email) localStorage.setItem('vingi_user_email', state.meta.email);
        
        // Atualiza chips do estado local com a resposta do servidor
        if (Array.isArray(j.chips)) {
            state.chips = j.chips;
        }
        
        showThinking(false);

        // Se o backend enviar uma mensagem de reinício (SITE), não duplica a resposta
        if (!j.restartMsg) {
             addMsg(j.response, 'bot');
        }
        
        // Se estiver aguardando categoria, renderiza os chips.
        if (state.meta.status === 'awaiting_category' && state.chips.length > 0) {
            // CRÍTICO: Exibe a mensagem inicial apenas se o histórico estiver vazio no front, ou se o site foi clicado
            if (messagesEl.children.length <= 1 || j.restartMsg) {
                 // A mensagem inicial já está no j.response (para o fluxo new/iniciar)
                 // Se for restartMsg, a mensagem "Bem-vindo de volta ao menu..." já foi enviada no handleTransfer (addReturnToMenuButton)
            }
            setChips(state.chips);
        } else {
             chipsEl.classList.remove('active');
             chipsEl.innerHTML = '';
        }
        
        updateUI();
        
        // Verifica se a transferência ou bloqueio é necessário
        if (state.meta.blocked) {
            handleTransfer(state.meta.category, state.meta);
        } else if (state.meta.transfer_ready || state.meta.status === 'ready_to_transfer') { 
            handleTransfer(state.meta.category, state.meta);
        }
        

    } catch (err) {
        showThinking(false);
        const errMsg = err.message.includes('404 Hosting') 
            ? 'Erro: Serviço de chat não encontrado.' 
            : `Erro: ${err.message}. Tente novamente.`;
        addMsg(errMsg, 'system');
        console.error('Chat error:', err);
        
        // CRÍTICO: Se a falha é no início, exibe as opções de recomeçar
        if (state.meta.status === 'awaiting_category' || state.meta.status === 'new') {
             addRestartButton();
        }
    }
}

async function sendMessage(chipText, category){
  if (state.meta.blocked) return;
  
  const text = chipText || inputEl.value.trim();
  if (!text) return;

  // Reset meta if user selects a new category after a finished conversation.
  // When transfer_ready is true or the status is ready_to_transfer or upload_complete,
  // it means the previous flow has ended. Selecting a new chip should start a new conversation.
  if (chipText && (state.meta.transfer_ready || state.meta.status === 'ready_to_transfer' || state.meta.status === 'upload_complete')) {
    state.meta = {
      status: 'awaiting_category',
      category: 'ATENDIMENTO',
      transfer_ready: false,
      blocked: false,
      // Preserve existing contact details stored locally or from current meta
      name: state.meta.name || localStorage.getItem('vingi_user_name') || '',
      whatsapp: state.meta.whatsapp || localStorage.getItem('vingi_user_whatsapp') || '',
      email: state.meta.email || localStorage.getItem('vingi_user_email') || '',
      summary: '',
      company_name: ''
    };
    // Hide the upload area and restore the message controls
    uploadArea.style.display = 'none';
    inputEl.style.display = '';
    sendBtn.style.display = '';
  }

  if (!chipText) {
    addMsg(text, 'user');
    inputEl.value = '';
  }
  
  await fetchChatResponse(text, category);
}

// --- Funções de Upload ---

async function handleUpload() {
    if (!uploadInput || uploadInput.files.length === 0) {
        alert('Selecione pelo menos um arquivo para enviar.');
        return;
    }
    const category = state.meta.category;
    // Verifica se a coleta de dados está completa
    if (!category || !state.meta.name || !state.meta.whatsapp) {
        alert('Por favor, complete a coleta de Nome, WhatsApp e escolha uma categoria válida antes de enviar o anexo.');
        return;
    }
    const files = Array.from(uploadInput.files);
    // Validação local de tamanho e tipos
    const MAX_SIZE_BYTES = uploadLimit * 1024 * 1024;
    const allowedMimeTypes = [
        'application/pdf',
        'application/msword',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'text/plain',
        'application/vnd.ms-excel',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'text/csv'
    ];
    for (const f of files) {
        if (f.size > MAX_SIZE_BYTES) {
            alert(`O arquivo ${f.name} excede o limite de ${uploadLimit}MB. Por favor, selecione um arquivo menor.`);
            return;
        }
        const isImg = f.type && f.type.startsWith('image/');
        if (!isImg && !allowedMimeTypes.includes(f.type)) {
            alert(`Formato de arquivo não suportado para ${f.name}. Por favor, envie uma imagem, PDF, DOC, DOCX, TXT, CSV ou planilha.`);
            return;
        }
    }
    // Indica ao usuário que o upload iniciou
    uploadBtn.disabled = true;
    const originalText = uploadBtn.textContent;
    uploadBtn.textContent = 'Enviando...';
    inputEl.disabled = true;
    uploadInput.disabled = true;
    // Exibe progresso
    if (progressContainer) {
        progressContainer.style.display = 'block';
        progressBar.style.width = '0%';
    }
    addMsg(`Enviando ${files.length} arquivo${files.length > 1 ? 's' : ''}...`, 'user');
    // Nova lógica: envia arquivos como Base64 via /api/uploadBase64.
    // Para cada arquivo, converte para base64 no cliente, envia em JSON
    // e acompanha o progresso geral a cada etapa. Se houver falha, não
    // avança para a transferência. Caso contrário, após todos os arquivos,
    // passa para a próxima etapa.
    let success = true;
    let finalCategoryLabel = category;
    // Reinicia a barra de progresso
    if (progressBar) progressBar.style.width = '0%';
    if (progressContainer) progressContainer.style.display = 'block';
    const totalFiles = files.length;
    let completedFiles = 0;
    try {
        for (const f of files) {
            // Converte o arquivo em Base64
            const dataUrl = await new Promise((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = () => resolve(reader.result);
                reader.onerror = () => reject(new Error(`Falha ao ler arquivo ${f.name}`));
                reader.readAsDataURL(f);
            });
            // Envia ao backend via POST JSON
            const response = await fetch('/api/uploadBase64', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    sessionId: state.sessionId,
                    category: category,
                    fileName: f.name,
                    fileType: f.type,
                    content: dataUrl,
                    meta: JSON.stringify(state.meta),
                }),
            });
            if (!response.ok) {
                const data = await response.json().catch(() => ({}));
                throw new Error(data.error || `Falha no upload. Status ${response.status}.`);
            }
            const result = await response.json().catch(() => ({}));
            if (result && result.categoryLabel) {
                finalCategoryLabel = result.categoryLabel;
            }
            // Atualiza progresso por arquivo concluído
            completedFiles++;
            if (progressBar) {
                const percent = Math.round((completedFiles / totalFiles) * 100);
                progressBar.style.width = `${percent}%`;
            }
        }
    } catch (err) {
        console.error('Falha ao enviar arquivo(s) via Base64:', err);
        success = false;
        addMsg(`Falha ao enviar o anexo. Tente novamente. (${err.message})`, 'system');
    } finally {
        // Oculta a barra de progresso ao finalizar
        if (progressContainer) {
            progressContainer.style.display = 'none';
        }
        // Restaura o estado da UI
        uploadBtn.disabled = false;
        uploadBtn.textContent = originalText;
        inputEl.disabled = false;
        uploadInput.disabled = false;
        uploadInput.value = '';
        if (filePreviewContainer) filePreviewContainer.innerHTML = '';
        uploadArea.style.display = 'none';
        if (success) {
            const finalMeta = { ...state.meta, status: 'upload_complete', transfer_ready: true };
            handleTransfer(finalCategoryLabel, finalMeta, null);
        }
        updateUI();
    }
}

// Permite finalizar o atendimento sem enviar um anexo. Oculta a área de upload e sinaliza a transferência.
function finalizeWithoutUpload() {
    // Verifica se a coleta de dados está completa antes de finalizar
    const category = state.meta.category;
    if (!category || !state.meta.name || !state.meta.whatsapp) {
         alert('Por favor, complete a coleta de Nome, WhatsApp e escolha uma categoria válida antes de finalizar.');
         return;
    }
    // Adiciona uma mensagem ao chat informando que o usuário optou por finalizar sem anexo
    addMsg('Finalizando atendimento sem enviar anexo.', 'user');
    // Monta o meta final com status de upload completo e transfer_ready
    const finalMeta = { ...state.meta, status: 'upload_complete', transfer_ready: true };
    handleTransfer(category, finalMeta, null);
}

// === Funções de Reconhecimento de Voz ===
/**
 * Inicializa e inicia o reconhecimento de voz usando a Web Speech API. O texto
 * reconhecido será inserido no campo de texto, permitindo edição antes do envio.
 * Se o navegador não suportar a API, informa o usuário. O reconhecimento
 * termina automaticamente quando o usuário para de falar.
 */
function startVoiceRecognition() {
    if (isRecognizing) return;
    // Verifica suporte à API
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
        alert('O reconhecimento de voz não é suportado neste navegador.');
        return;
    }
    recognition = new SpeechRecognition();
    recognition.lang = 'pt-BR';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    isRecognizing = true;
    // Atualiza UI: indica gravação com cor e desabilita envio
    if (audioBtn) audioBtn.classList.add('recording');
    sendBtn.disabled = true;
    inputEl.disabled = true;
    // Quando houver resultado final, atualiza o campo de texto
    recognition.onresult = (event) => {
        if (!event.results || !event.results[0] || !event.results[0][0]) return;
        const transcript = event.results[0][0].transcript;
        inputEl.value = transcript.trim();
    };
    // Ao terminar (usuário parou de falar) encerra o reconhecimento e restaura a UI
    recognition.onend = () => {
        stopVoiceRecognition();
    };
    recognition.onerror = (e) => {
        console.error('Erro no reconhecimento de voz:', e.error);
        stopVoiceRecognition();
    };
    try {
        recognition.start();
    } catch (err) {
        console.error('Falha ao iniciar reconhecimento de voz:', err);
        stopVoiceRecognition();
    }
}

/**
 * Encerra o reconhecimento de voz e restaura os controles de mensagem.
 */
function stopVoiceRecognition() {
    if (!isRecognizing) return;
    isRecognizing = false;
    try {
        if (recognition) recognition.stop();
    } catch(e) {}
    if (audioBtn) audioBtn.classList.remove('recording');
    sendBtn.disabled = false;
    inputEl.disabled = false;
}

/**
 * Alterna o estado do reconhecimento de voz quando o usuário clica no botão.
 */
function toggleVoiceRecognition() {
    if (isRecognizing) {
        stopVoiceRecognition();
    } else {
        startVoiceRecognition();
    }
}


// Inicialização
function init(){
    // 0. Registra o service worker para ativar funcionalidades PWA
    if ('serviceWorker' in navigator) {
        navigator.serviceWorker.register('service-worker.js').catch(err => {
            console.warn('Falha ao registrar o Service Worker:', err);
        });
    }
    // 1. Configura o modal de instalação PWA (Deve ser chamado antes de loadConfig)
    setupInstallModal();

    // 2. Injeta a área de upload no DOM (agora na área fixa do footer)
    const composerEl = $('#composer');
    uploadArea.style.display = 'none'; 
    uploadArea.className = 'upload-controls composer'; 
    uploadArea.innerHTML = `
        <input type="file" id="upload-input" multiple style="flex:1; padding: 12px 18px; border-radius: 14px;" />
        <button id="upload-btn" class="composer button" style="background: #1f6feb; min-width: 120px; font-size: 16px;">
            <i class="fas fa-paperclip"></i> Anexar
        </button>
        <button id="skip-upload-btn" class="composer button" style="background: #6b7280; color: #fff; margin-left: 8px; min-width: 120px; font-size: 16px;">
            Finalizar sem Anexo
        </button>
        <div id="file-preview" style="width: 100%; margin-top: 10px; font-size: 14px;"></div>
        <div id="progress-container" style="width: 100%; height: 6px; background: #2e3b45; border-radius: 4px; overflow: hidden; margin-top: 8px; display:none;">
            <div id="progress-bar" style="height:100%; width:0%; background:#1f6feb;"></div>
        </div>
    `;
    // Coloca a área de upload logo acima do composer
    composerEl.insertAdjacentElement('beforebegin', uploadArea);
    
    uploadInput = $('#upload-input');
    uploadBtn = $('#upload-btn');
    filePreviewContainer = $('#file-preview');
    progressContainer = $('#progress-container');
    progressBar = $('#progress-bar');
    uploadBtn.addEventListener('click', handleUpload);
    // Botão para finalizar sem anexar
    const skipBtn = $('#skip-upload-btn');
    if (skipBtn) skipBtn.addEventListener('click', finalizeWithoutUpload);

    // Atualiza preview quando o usuário seleciona arquivos
    uploadInput.addEventListener('change', updateFilePreview);

    // Mensagem de Aviso simplificada (Adicionada apenas UMA vez)
    if (messagesEl.children.length === 0) {
        addMsg("Atenção: Seus dados serão usados apenas para retorno de contato pela Vingi Têxtil.", 'system');
    }
    
    async function loadConfigAndStart(isRetry = false){
      try {
        const r = await fetch('/api/config');
        
        if (!r.ok) {
             throw new Error(`Configurações não carregadas. Status: ${r.status}`);
        }
        
        const cfg = await r.json();
        state.contacts = cfg?.contacts || {};
        state.site = (cfg?.contacts?.site || '').trim();
        
        // Filtra o chip SITE, que é coberto pelo botão de vídeo
        state.chips = (cfg?.ui?.chips || []).filter(c => c.category !== 'SITE'); 
        state.vapidPublicKey = cfg?.vapidPublicKey || '';
        
        // CRÍTICO: Verifica se há bloqueio persistente no Local Storage
        const { blocked: isLocallyBlocked } = getAttempts();
        if (isLocallyBlocked) {
            state.meta.blocked = true;
        }

        // Se a IA bloqueou na última sessão (persistiu no estado) ou está bloqueado localmente, não chama o 'iniciar', apenas exibe o botão
        if (state.meta.blocked) {
            inputEl.disabled = true;
            sendBtn.disabled = true;
            addMsg("O atendimento foi finalizado por desvio de assunto. Por favor, reinicie o chat se tiver um assunto comercial sobre a Vingi Têxtil.", 'system');
            addRestartButton();
            return;
        }

        // CRÍTICO: Se o histórico estiver vazio, enviamos o 'iniciar' para obter a primeira mensagem e os chips
        if (messagesEl.children.length <= 1) { 
             await fetchChatResponse('iniciar');
        } else if (state.meta.status === 'awaiting_category' && state.chips.length > 0) {
             // Se já tem histórico, mas o status é 'awaiting_category', apenas exibe os chips
             setChips(state.chips);
        } else {
             // Caso contrário, apenas atualiza a UI (deve estar em algum estágio de coleta de dados)
             updateUI();
        }
        
      } catch(e) { 
          console.error('Falha ao carregar config inicial:', e); 
          addMsg(`ERRO: O serviço de atendimento está indisponível. (${e.message})`, 'system');
          
          // CRÍTICO: Se a falha é na primeira carga, exibe o botão de recomeçar
          addRestartButton();

          // Tenta novamente em 15 segundos (apenas se for o erro inicial)
          if (!isRetry) {
             setTimeout(() => loadConfigAndStart(true), 15000);
          }
          return;
      }
    }
    
    window.loadConfigAndStart = loadConfigAndStart;
    
    sendBtn.addEventListener('click', () => sendMessage());
    inputEl.addEventListener('keydown', (ev)=>{ if (ev.key==='Enter') sendMessage(); });

    // Configura o botão de áudio para alternar o reconhecimento de voz
    if (audioBtn) {
        audioBtn.addEventListener('click', toggleVoiceRecognition);
    }
    
    loadConfigAndStart();
}

init();