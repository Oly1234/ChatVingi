
/* admin_vingi_fixed.js
   Versão corrigida e ajustada por ChatGPT (GPT-5 Thinking mini)
   Compatível com admin.html fornecido pelo usuário.
   Mantém integrações com as APIs existentes (/api/conversations, /api/conversations/:id, /api/attachments/...)
*/

const $ = (s)=>document.querySelector(s);
const $$ = (s)=>document.querySelectorAll(s);

let adminPass = '';
const INITIAL_CATEGORIES = ['CURRICULUM', 'AMOSTRAS', 'ESTAMPAS', 'ATENDIMENTO', 'SITE', 'OUTROS']; 
let dynamicDepartments = []; 
let vapidPublicKey = '';
let isPwaSubscribed = false;

let currentConvFilter = '';

const BLOCK_DURATION_MS = 60 * 60 * 1000;
const MAX_ATTEMPTS = 3;

// Modais/elements
const docModal = $('#doc-modal');
const modalViewer = $('#modal-viewer');
const modalCloseDocBtn = docModal ? docModal.querySelector('.modal-close') : null;
const modalActions = $('#modal-actions');

const convDetailModal = $('#conv-detail-modal');
const modalCloseConvBtn = convDetailModal ? $('#conv-detail-close') : null;

// Small safe helper
function safeText(s){ return (s===undefined || s===null) ? '' : String(s); }

function formatTimestamp(ts) {
    if (!ts) return 'N/A';
    const time = (typeof ts === 'number' || /^\d+$/.test(ts)) ? parseInt(ts) : ts;
    const date = new Date(time); 
    if (isNaN(date.getTime())) return 'N/A';
    return date.toLocaleDateString('pt-BR'); 
}

function getCategoryLabel(categoryKey) {
    const chip = dynamicDepartments.find(c => c.key === categoryKey);
    if (!chip) return categoryKey.replace(/[^A-Z]/g, '') || categoryKey;
    return chip.label || categoryKey;
}

// Retorna um nome amigável para o tipo de anexo para fins de exibição e impressão.
function getFriendlyType(up) {
    const mime = up.mimeType || '';
    if (!mime) return 'Arquivo';
    if (mime.startsWith('image/')) return 'Imagem';
    if (mime.startsWith('video/')) return 'Vídeo';
    if (mime.startsWith('audio/')) return 'Áudio';
    if (mime === 'application/pdf') return 'PDF';
    if (mime.includes('spreadsheet') || mime.includes('excel')) return 'Planilha';
    if (mime.includes('msword') || mime.includes('officedocument')) return 'Documento';
    if (mime.startsWith('text/')) return 'Texto';
    return 'Arquivo';
}

// --- Attachment status update
async function updateAttachmentStatus(sessionId, attachmentId, status) {
    if (!adminPass) return;
    try {
        const r = await fetch(`/api/attachments/${sessionId}/${attachmentId}/note`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-admin-pass': adminPass },
            body: JSON.stringify({ admin_status: status })
        });
        if (r.ok) {
            if (docModal && docModal.style.display === 'block') { closeDocModal(); }
            await showConvDetail(sessionId);
        } else {
            alert('Falha ao atualizar status.');
        }
    } catch (e) {
        console.error('updateAttachmentStatus', e);
        alert('Erro ao atualizar status (ver console).');
    }
}

//
// Helpers para download de anexos
// Baixa o arquivo via fetch com cabeçalho de autenticação e inicia um download no navegador.
async function downloadAttachment(sessionId, attachmentId, fileName) {
    try {
        const url = `/api/attachments/${sessionId}/${attachmentId}/download`;
        const res = await fetch(url, { headers: { 'x-admin-pass': adminPass } });
        if (!res.ok) {
            const text = await res.text();
            console.error('Falha no download', text);
            throw new Error('Erro ao baixar arquivo');
        }
        const blob = await res.blob();
        const objUrl = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = objUrl;
        a.download = fileName || 'arquivo';
        document.body.appendChild(a);
        a.click();
        setTimeout(() => {
            URL.revokeObjectURL(objUrl);
            a.remove();
        }, 100);
    } catch (err) {
        console.error(err);
        alert('Erro ao baixar anexo. Verifique as permissões.');
    }
}
function closeDocModal() {
    if (!docModal) return;
    docModal.style.display = 'none';
    if (modalViewer) modalViewer.innerHTML = '<p class="doc-preview-unavailable">Carregando visualizador...</p>';
    if (modalActions) modalActions.innerHTML = '';
}

if (modalCloseDocBtn) modalCloseDocBtn.onclick = closeDocModal;
window.addEventListener('click', function(event) {
    if (event.target === docModal) closeDocModal();
    if (event.target === convDetailModal) closeConvDetailModal();
});

function closeConvDetailModal() {
    if (!convDetailModal) return;
    convDetailModal.style.display = 'none';
    const convListView = $('#conv-list-view');
    if (convListView) convListView.style.display = 'block';
    listConvs();
}
if (modalCloseConvBtn) modalCloseConvBtn.onclick = closeConvDetailModal;

// Delete attachment global
window.deleteAttachment = async function(sessionId, attachmentId) {
    if (!adminPass) return;
    if (!confirm(`ATENÇÃO: Deseja deletar o anexo ID ${attachmentId.substring(0,8)}?`)) return;
    try {
        const r = await fetch(`/api/attachments/${sessionId}/${attachmentId}`, {
            method: 'DELETE',
            headers: { 'x-admin-pass': adminPass }
        });
        if (r.ok) {
            alert('Anexo deletado com sucesso.');
            if (docModal && docModal.style.display === 'block') closeDocModal();
            await showConvDetail(sessionId);
        } else {
            alert('Falha ao deletar anexo.');
        }
    } catch (e) {
        console.error('deleteAttachment', e);
        alert('Erro ao deletar anexo (ver console).');
    }
};

function openDocModal(up, sessionId) {
    if (!docModal) return;
    docModal.style.display = 'block';
    if (modalViewer) modalViewer.innerHTML = '<p class="doc-preview-unavailable">Carregando visualizador...</p>';
    if (modalActions) modalActions.innerHTML = '';

    try {
        const isImage = up.mimeType && up.mimeType.startsWith('image/');
        const isPdf = up.mimeType === 'application/pdf';
        const isVideo = up.mimeType && up.mimeType.startsWith('video/');
        const isAudio = up.mimeType && up.mimeType.startsWith('audio/');
        // Constrói URLs de stream e download utilizando os novos endpoints
        // Determina o ID correto do anexo (pode vir como id, _id ou attachmentId)
        const attachmentId = up.id || up._id || up.attachmentId;
        const streamUrl = `/api/attachments/${sessionId}/${attachmentId}/stream?disposition=inline`;
        const downloadUrl = `/api/attachments/${sessionId}/${attachmentId}/download`;

        /*
          Para pré‑visualizar anexos é necessário enviar o cabeçalho x-admin-pass nas
          requisições. Como elementos <img>, <video>, <audio> e <iframe> não
          permitem definir headers, fazemos o download via fetch e depois
          criamos um objeto URL a partir do blob. Dessa forma o arquivo é
          servido localmente e a autenticação é feita corretamente.
        */
        const loadAttachment = async () => {
            try {
                const res = await fetch(streamUrl, { headers: { 'x-admin-pass': adminPass } });
                if (!res.ok) {
                    throw new Error('Erro ao carregar anexo');
                }
                const blob = await res.blob();
                const objectUrl = URL.createObjectURL(blob);
                let html = '';
                if (isPdf) {
                    html = `<iframe id="doc-iframe" src="${objectUrl}" style="width:100%; height:100%; border:none;"></iframe>`;
                } else if (isImage) {
                    html = `<img id="doc-img" src="${objectUrl}" style="max-width:100%; max-height:100%; display:block; margin:auto;" alt="${safeText(up.originalName)}">`;
                } else if (isVideo) {
                    html = `<video controls src="${objectUrl}" style="max-width:100%; max-height:100%; display:block; margin:auto;"></video>`;
                } else if (isAudio) {
                    html = `<audio controls src="${objectUrl}" style="width:100%; margin-top:10px;"></audio>`;
                } else {
                    html = `
                        <div class="doc-preview-unavailable">
                            <i class="fas fa-file-alt fa-3x" style="margin-bottom:20px;"></i>
                            <p>Pré-visualização indisponível para o tipo de arquivo: <b>${safeText(up.mimeType)}</b>.</p>
                            <p>Use a opção <b>Baixar Arquivo</b> abaixo.</p>
                        </div>
                    `;
                }
                if (modalViewer) modalViewer.innerHTML = html;
            } catch (err) {
                console.error('Erro ao carregar anexo', err);
                if (modalViewer) modalViewer.innerHTML = `<p class="doc-preview-unavailable">Erro ao carregar o anexo.</p>`;
            }
        };
        loadAttachment();

        const whatsappClean = up.meta?.whatsapp ? up.meta.whatsapp.replace(/^55/, '') : '';
        const contactMessage = encodeURIComponent(`Olá ${up.meta?.name || ''}, vi seu ${up.category || ''} enviado ao atendimento da Vingi Têxtil.`);
        const waLink = whatsappClean ? `https://wa.me/55${whatsappClean}?text=${contactMessage}` : '#';
        const emailLink = up.meta?.email ? `mailto:${up.meta.email}?subject=Retorno%20Vingi%20Têxtil%20-%20${up.category || ''}` : '#';
        const extractedUrl = up.meta && up.meta.extractedUrl ? up.meta.extractedUrl : null;

        // Monta as ações do modal. Para download usamos um botão com evento que faz fetch
        if (modalActions) modalActions.innerHTML = `
            <button onclick="window.open('${streamUrl}', '_blank')" class="action-btn print" title="Abrir em nova aba"><i class="fas fa-expand"></i></button>
            <button id="modal-download-btn" class="action-btn download" title="Baixar Arquivo"><i class="fas fa-download"></i></button>
            ${whatsappClean ? `<a href="${waLink}" target="_blank" title="Contatar por WhatsApp" class="action-btn"><i class="fab fa-whatsapp"></i></a>` : ''}
            ${emailLink !== '#' ? `<a href="${emailLink}" target="_blank" title="Contatar por E-mail" class="action-btn"><i class="fas fa-envelope"></i></a>` : ''}
            ${extractedUrl ? `<a href="${extractedUrl}" target="_blank" title="Ver Texto Extraído" class="action-btn"><i class="fas fa-file-lines"></i></a>` : ''}
            <button onclick="deleteAttachment('${sessionId}', '${up.id || up._id || up.attachmentId}')" class="action-btn delete" title="Descartar e Deletar"><i class="fas fa-trash-alt"></i></button>
            <select id="modal-status-select" class="chip" style="margin-left:10px; font-weight:bold; padding:6px;">
                <option value="new">Novo</option>
                <option value="contact">Em Contato</option>
                <option value="future">Marcar para Futuro</option>
                <option value="discard">Descartado</option>
            </select>
            <button id="modal-save-status" class="action-btn" style="padding:6px 10px;"><i class="fas fa-check"></i> Salvar</button>
        `;

        // Configura o comportamento dos controles do modal
        const attachmentIdForDownload = up.id || up._id || up.attachmentId;
        const downloadBtn = document.getElementById('modal-download-btn');
        if (downloadBtn) {
            downloadBtn.onclick = () => downloadAttachment(sessionId, attachmentIdForDownload, up.originalName || 'arquivo');
        }
        const statusSelect = $('#modal-status-select');
        if (statusSelect) statusSelect.value = up.admin_status || 'new';
        const saveBtn = $('#modal-save-status');
        if (saveBtn) saveBtn.onclick = () => updateAttachmentStatus(sessionId, attachmentIdForDownload, statusSelect.value);

    } catch (e) {
        console.error('openDocModal error', e);
        if (modalViewer) modalViewer.innerHTML = '<p class="doc-preview-unavailable">Erro ao preparar visualização.</p>';
    }
}

// --- Login and Tabs ---

function showAdminContent() {
    const loginArea = $('#login-area');
    const adminContainer = $('#admin-container');
    if (loginArea) loginArea.style.display = 'none'; 
    if (adminContainer) adminContainer.style.display = 'block'; 
    loadConfig().then(()=>{
        setupCategoryFilters();
        showTab('config');
        if (vapidPublicKey && Notification.permission !== 'granted') {
            try { subscribeToPush(); } catch(e) {}
        }
    });
    if (docModal) docModal.style.display = 'none';
}

function showLogin() {
    const loginArea = $('#login-area');
    const adminContainer = $('#admin-container');
    if (loginArea) loginArea.style.display = 'block';
    if (adminContainer) adminContainer.style.display = 'none';
    adminPass = '';
    localStorage.removeItem('vingi-admin-pass');
    if ($('#admin-pass')) $('#admin-pass').value = '';
    if ($('#login-status')) $('#login-status').textContent = 'Sessão inválida. Por favor, faça login.';
    if (docModal) docModal.style.display = 'none';
}

function showTab(tabName) {
    $$('.tab-content').forEach(el => el.style.display = 'none');
    $$('.tab-buttons button').forEach(el => el.classList.remove('active'));
    const tab = $(`#tab-${tabName}`);
    if (tab) tab.style.display = 'block';
    const btn = $(`[data-tab="${tabName}"]`);
    if (btn) btn.classList.add('active');
    if (tabName === 'conversations') {
        $('#conv-list-view').style.display = 'block';
        convDetailModal.style.display = 'none';
        listConvs();
    } else if (tabName === 'config') loadConfig();
}
$$('.tab-buttons button').forEach(button => {
    button.onclick = () => showTab(button.dataset.tab);
});

async function attemptLogin(pw) {
    try {
        const r = await fetch('/api/admin/login', { 
            method:'POST', 
            headers:{'Content-Type':'application/json'}, 
            body: JSON.stringify({ password: pw }) 
        });
        const j = await r.json().catch(()=>({}));
        if (j.ok){
            adminPass = pw;
            localStorage.setItem('vingi-admin-pass', pw); 
            localStorage.removeItem('admin_login_attempts');
            localStorage.removeItem('admin_block_until');
            $('#login-status').textContent = 'Acesso concedido. Bem-vindo!';
            showAdminContent();
            return true;
        } else {
            $('#login-status').textContent = j.error || 'Chave de acesso inválida.';
            return false;
        }
    } catch (e) {
        console.error('attemptLogin', e);
        $('#login-status').textContent = 'Erro ao tentar autenticar.';
        return false;
    }
}

async function loginHandler(){
    const pw = $('#admin-pass').value.trim();
    if (!pw) {
        $('#login-status').textContent = 'Digite a chave de acesso.';
        return;
    }
    const blockUntil = parseInt(localStorage.getItem('admin_block_until') || 0);
    if (Date.now() < blockUntil) {
        const remainingTime = Math.ceil((blockUntil - Date.now()) / 60000);
        $('#login-status').textContent = `ACESSO BLOQUEADO: Tente novamente em aproximadamente ${remainingTime} minutos.`;
        return;
    }
    const success = await attemptLogin(pw);
    if (!success) {
        let attempts = parseInt(localStorage.getItem('admin_login_attempts') || 0) + 1;
        localStorage.setItem('admin_login_attempts', attempts);
        if (attempts >= MAX_ATTEMPTS) {
            const blockUntil = Date.now() + BLOCK_DURATION_MS;
            localStorage.setItem('admin_block_until', blockUntil);
            $('#login-status').textContent = `ATENÇÃO: Chave incorreta pela ${attempts}ª vez. O acesso está bloqueado por 1 hora.`;
        } else {
            $('#login-status').textContent = `AVISO DE SEGURANÇA: Chave incorreta. Mais ${MAX_ATTEMPTS - attempts} tentativas restantes.`;
        }
    }
}
if ($('#btn-login')) $('#btn-login').onclick = loginHandler;

// Departments rendering (kept mostly as-is)
function renderDepartments() {
    const listEl = $('#dept-list');
    if (!listEl) return;
    listEl.innerHTML = '';
    const headerHtml = `
        <div class="dept-item dept-header">
            <div>Rótulo (Aparece no Chat)</div>
            <div>Contextualização (Para a IA)</div>
            <div>Contato/WA Interno (Múltiplas Linhas)</div>
            <div></div>
        </div>
    `;
    listEl.innerHTML = headerHtml;
    dynamicDepartments.forEach((dept, index) => {
        const div = document.createElement('div');
        div.className = 'dept-item';
        div.dataset.index = index;
        const isFixed = INITIAL_CATEGORIES.includes(dept.key.toUpperCase());
        const removeTitle = isFixed ? 'Chave fixa do sistema. Apenas edite o Rótulo e Contexto.' : 'Remover esta categoria.';
        const removeSymbol = isFixed ? '&#x1F512;' : '❌';
        const removeDisabled = isFixed;
        div.innerHTML = `
            <input type="hidden" data-key="key" value="${dept.key.toUpperCase()}" />
            <div><textarea data-key="label">${dept.label || ''}</textarea></div>
            <div><textarea data-key="kbContextual">${dept.kbContextual || ''}</textarea></div>
            <div><textarea data-key="number">${dept.number || ''}</textarea></div>
            <div><button class="remove-btn" data-action="remove" title="${removeTitle}" ${removeDisabled ? 'disabled' : ''}>${removeSymbol}</button></div>
        `;
        listEl.appendChild(div);
        div.querySelectorAll('textarea').forEach(textarea => {
            textarea.style.height = 'auto';
            textarea.style.height = `${textarea.scrollHeight}px`;
        });
    });
    $('#add-dept-btn').onclick = () => {
         const newKey = `NOVO_${Date.now().toString().slice(-4)}`;
         dynamicDepartments.push({
             key: newKey,
             number: '',
             label: 'Nova Categoria',
             kbContextual: 'Contexto para a IA.',
         });
         renderDepartments();
         listEl.scrollTop = listEl.scrollHeight;
    };
    listEl.oninput = (e) => {
        const input = e.target;
        const item = input.closest('.dept-item');
        if (!item) return;
        const index = parseInt(item.dataset.index);
        const key = input.dataset.key;
        let value = input.value;
        if (dynamicDepartments[index]) {
            dynamicDepartments[index][key] = value;
        }
        if (input.tagName === 'TEXTAREA') {
            input.style.height = 'auto';
            input.style.height = `${input.scrollHeight}px`;
        }
    };
    listEl.onclick = (e) => {
        if (e.target.dataset.action === 'remove' && e.target.closest('button:disabled') === null) {
            const item = e.target.closest('.dept-item');
            const deptKey = dynamicDepartments[parseInt(item.dataset.index)].key;
            if (confirm(`ATENÇÃO: Você irá excluir a categoria "${deptKey}". Deseja continuar?`)) {
                dynamicDepartments.splice(parseInt(item.dataset.index), 1);
                renderDepartments(); 
                setupCategoryFilters(); 
            }
        }
    };
    const siteDept = dynamicDepartments.find(d => d.key === 'SITE');
    if (siteDept) {
        const placeholder = $('#c-site-url-placeholder');
        if (placeholder) {
            placeholder.value = siteDept.number || siteDept.kbContextual || '';
            placeholder.oninput = (e)=> { siteDept.number = e.target.value; };
        }
    }
}

function setupCategoryFilters() {
    const availableCategories = dynamicDepartments
        .filter(d => d.key && d.key !== 'SITE' && d.label && d.label.trim().length > 0) 
        .map(d => d.key.toUpperCase());
    const allUniqueKeys = new Set(['Todos', ...availableCategories]); 
    const filterCategoriesConv = Array.from(allUniqueKeys);
    const filters = [{ type: 'conv', categories: filterCategoriesConv, current: currentConvFilter }];
    filters.forEach(({ type, categories, current }) => {
        const filtersEl = $(`#category-chips-${type}`);
        if (!filtersEl) return;
        filtersEl.innerHTML = '';
        const filterToSet = categories.includes(current) ? current : 'Todos';
        if (filterToSet !== current) currentConvFilter = '';
        const chipsContainer = document.createElement('div');
        chipsContainer.className = 'filter-chips';
        categories.forEach(cat => {
            const chip = document.createElement('button');
            chip.className = 'chip-button'; 
            const label = dynamicDepartments.find(d => d.key === cat)?.label || cat.replace('_', ' ');
            chip.textContent = cat === 'Todos' ? 'Todos' : label.substring(0, 20); 
            chip.classList.toggle('active', cat === filterToSet);
            chip.onclick = () => filterData(type, cat === 'Todos' ? '' : cat);
            chipsContainer.appendChild(chip);
        });
        filtersEl.appendChild(chipsContainer);
        $(`#conv-filters`).style.display = categories.length > 1 ? 'flex' : 'none';
    });
}

function filterData(type, category) {
    if (type === 'conv') {
        currentConvFilter = category;
        listConvs();
    } 
    setupCategoryFilters(); 
}

async function loadConfig(){
  if (!adminPass) return;
  try {
    const r = await fetch('/api/config', { headers: { 'x-admin-pass': adminPass } });
    if (r.status === 401) { showLogin(); return; }
    if (!r.ok) return;
    const j = await r.json();
    const c = j.contacts || {};
    const chips = j.ui?.chips || []; 
    const kbContextual = j.kbContextual || {}; 
    vapidPublicKey = j.vapidPublicKey || '';
    
    const promptEl = $('#c-prompt');
    const kbGeneralEl = $('#c-kbgeneral');
    const termsWaEl = $('#c-terms-wa');
    const initialMsgEl = $('#c-initial-message');
    
    if (promptEl) promptEl.value = j.prompt || '';
    if (kbGeneralEl) kbGeneralEl.value = j.kbGeneral || ''; 
    if (termsWaEl) termsWaEl.value = j.termsWhatsapp || ''; 
    if (initialMsgEl) initialMsgEl.value = j.initialMessage || ''; 
    dynamicDepartments = [];
    const chipMap = new Map();
    if (Array.isArray(chips)) {
        chips.forEach(item => {
            if (item.category && item.label) {
               chipMap.set(item.category.toUpperCase(), { label: item.label });
            }
        });
    } 
    const allKeys = new Set([
        ...chips.map(ch => ch.category.toUpperCase()), 
        ...Object.keys(kbContextual).map(k => k.toUpperCase()),
        ...Object.keys(c).map(k => k.toUpperCase())
    ]);
    const keysToKeep = new Set();
    allKeys.forEach(key => {
        const contactKey = key.toLowerCase();
        const hasContact = c[contactKey];
        const hasChip = chipMap.has(key);
        const hasKb = kbContextual[key];
        const isFixed = INITIAL_CATEGORIES.includes(key);
        if (isFixed) { keysToKeep.add(key); return; }
        const labelExists = hasChip && chipMap.get(key).label.trim() !== '';
        const contextExists = hasKb && kbContextual[key].trim() !== '';
        if (labelExists || contextExists || hasContact) keysToKeep.add(key);
    });
    const uniqueDeptMap = new Map();
    keysToKeep.forEach(key => {
      const contactKey = key.toLowerCase();
      const number = contactKey === 'site' ? c.site || '' : (c[contactKey] || ''); 
      uniqueDeptMap.set(key, {
          key: key,
          number: number, 
          label: chipMap.get(key)?.label || key.replace('_', ' ').replace('ATENDIMENTO', 'Atendimento Geral').replace('OUTROS', 'Livre/Outros'),
          kbContextual: kbContextual[key] || '', 
      });
    });
    dynamicDepartments = [];
    INITIAL_CATEGORIES.forEach(key => {
        if (uniqueDeptMap.has(key)) {
            dynamicDepartments.push(uniqueDeptMap.get(key));
            uniqueDeptMap.delete(key); 
        }
    });
    uniqueDeptMap.forEach(dept => dynamicDepartments.push(dept));
    renderDepartments();
    setupCategoryFilters();
  } catch (e) {
    console.error('loadConfig', e);
  }
}

async function saveConfig(){
  if (!adminPass) {
      $('#saved').textContent = 'Erro: Você não está logado. Faça login novamente.';
      showLogin();
      return;
  }
  const contacts = {}; 
  const chips = [];
  const kbContextual = {}; 
  const siteUrl = $('#c-site-url-placeholder').value.trim();
  dynamicDepartments.forEach(dept => {
      const category = dept.key.toUpperCase().replace(/[^A-Z0-9_]/g, ''); 
      const label = dept.label.trim();
      const context = dept.kbContextual.trim();
      const contactKey = category.toLowerCase();
      if (category === 'SITE') {
         contacts.site = siteUrl;
         if (label) chips.push({ label: label, category: category });
      } else {
        const contactNumbers = dept.number.trim().split('\n').map(n => n.trim()).filter(n => n.replace(/[^\d]/g, '').length >= 10);
        if (contactKey && contactNumbers.length > 0) {
             contacts[contactKey] = contactNumbers[0]; 
        }
        if (label) chips.push({ label: label, category: category }); 
        if (context) kbContextual[category] = context; 
      }
  });
  const prompt = $('#c-prompt').value.trim();
  const kbGeneral = $('#c-kbgeneral').value.trim();
  const termsWhatsapp = $('#c-terms-wa').value.trim();
  const initialMessage = $('#c-initial-message').value.trim(); 
  const body = { 
      contacts, 
      kbContextual,
      prompt, 
      kbGeneral, 
      termsWhatsapp, 
      initialMessage, 
      ui:{ chips } 
  };
  const r = await fetch('/api/config', {
    method:'POST',
    headers:{'Content-Type':'application/json', 'x-admin-pass': adminPass}, 
    body: JSON.stringify(body)
  });
  if (r.ok) {
    $('#saved').textContent = 'Configurações salvas com sucesso.';
    await loadConfig(); 
  } else {
    const errorText = await r.text();
    let errorData = { error: `Erro no servidor (${r.status})` };
    try { errorData = JSON.parse(errorText); } catch(e) { }
    if (r.status === 401) {
        $('#saved').textContent = 'Falha ao salvar configurações: Não autorizado.';
        showLogin(); 
    } else {
        $('#saved').textContent = `Erro ${r.status} ao salvar: ${errorData.error || `Verifique o log do Firebase Functions.`}`;
    }
  }
  setTimeout(()=> $('#saved').textContent = '', 5000);
}
if ($('#c-save')) $('#c-save').onclick = saveConfig;

// --- Table actions and details ---

window.deleteConversation = async function(sessionId) {
    if (!adminPass) return;
    if (!confirm(`ATENÇÃO: Você tem certeza que deseja deletar a conversa ${sessionId.substring(0, 8)}? Esta ação é irreversível e excluirá todos os anexos!`)) return;
    try {
        const r = await fetch(`/api/conversations/${sessionId}`, {
            method: 'DELETE',
            headers: { 'x-admin-pass': adminPass }
        });
        if (r.ok) {
            alert('Conversa deletada com sucesso.');
            closeConvDetailModal();
        } else {
            alert('Falha ao deletar conversa.');
        }
    } catch (e) {
        console.error('deleteConversation', e);
        alert('Erro ao deletar conversa (ver console).');
    }
}

if ($('#delete-all-convs-btn')) $('#delete-all-convs-btn').onclick = async () => {
    if (!adminPass) return;
    if (!confirm("VOCÊ TEM CERTEZA ABSOLUTA? Esta ação irá deletar TODAS as conversas e anexos permanentemente.")) return;
    const confirmation = prompt("Confirme a exclusão digitando 'DELETAR TUDO':");
    if (confirmation === 'DELETAR TUDO') {
        alert("Recurso não implementado no backend por segurança extrema. Por favor, exclua via console do Firestore ou individualmente.");
    } else {
        alert("Confirmação incorreta. Nada foi deletado.");
    }
};

async function listConvs(){
  if (!adminPass) return;
  const filterCategory = currentConvFilter; 
  const query = filterCategory ? `?category=${encodeURIComponent(filterCategory)}` : '';
  try {
    const r = await fetch('/api/conversations' + query, { headers: { 'x-admin-pass': adminPass } });
    if (r.status === 401) { showLogin(); return; }
    const j = await r.json();
    const tbody = $('#conv-data-table tbody');
    if (!tbody) return;
    tbody.innerHTML = '';
    if (!Array.isArray(j) || j.length === 0) {
        $('#conv-empty-data').style.display = 'block';
        return; 
    }
    $('#conv-empty-data').style.display = 'none';
    j.forEach(conv => {
        const tr = document.createElement('tr');
        tr.dataset.sessionId = conv.sessionId || conv.id || '';
        const parts = (conv.contactInfo || '').split('/').map(p => p.trim());
        const name = parts[0] || 'N/A';
        const whatsapp = parts[1] || '';
        const email = parts[2] || '';
        const summary = conv.summary || 'N/A';
        // Indicator for attachments if API provides a flag
        // Exibe um indicador de anexo com contagem se a conversa tiver uploads
        const hasFiles = (conv.uploadsCount && conv.uploadsCount > 0) || conv.hasUploads || false;
        let clipHtml = '';
        if (hasFiles) {
            const count = conv.uploadsCount || 0;
            clipHtml = `<span class="attachments-indicator" title="Possui ${count} anexo(s)"><i class="fas fa-paperclip"></i>${count > 0 ? `<span class="count">${count}</span>` : ''}</span>`;
        }
        // Action buttons (icons explicit)
        let actionCellContent = '';
        if (whatsapp && whatsapp !== 'N/A' && whatsapp.replace(/[^\d]/g,'').length >= 10) {
            const wa = whatsapp.replace(/[^\d]/g,'').replace(/^55/,'');
            const waLink = `https://wa.me/55${wa}?text=Ol%C3%A1,%20vi%20sua%20solicita%C3%A7%C3%A3o...`;
            actionCellContent += `<a href="${waLink}" target="_blank" title="WhatsApp" class="action-btn" style="background:#25d366;"><i class="fab fa-whatsapp"></i></a>`;
        }
        if (email && email !== 'N/A' && email.includes('@')) {
            const mailLink = `mailto:${email}?subject=Retorno%20Vingi%20T%C3%AAxtil`;
            actionCellContent += `<a href="${mailLink}" target="_blank" title="E-mail" class="action-btn" style="background:#1f6feb;"><i class="fas fa-envelope"></i></a>`;
        }
        actionCellContent += `<button title="Visualizar Conversa" class="action-btn view-conv" style="background:#30363d;" data-id="${tr.dataset.sessionId}"><i class="fas fa-eye"></i></button>`;
        actionCellContent += `<button class="action-btn delete-conv" title="Deletar esta conversa e seus anexos" data-id="${tr.dataset.sessionId}" style="background:#991b1b;"><i class="fas fa-trash-alt"></i></button>`;
        tr.innerHTML = `
          <td>${formatTimestamp(conv.updatedAt)}</td>
          <td><span class="chip">${getCategoryLabel(conv.category) || 'N/A'}</span></td>
          <td><strong style="white-space:normal; word-break:break-word;">${name}<br>${whatsapp}</strong></td>
          <td>${summary} ${clipHtml}</td>
          <td style="display:flex; gap:6px; align-items:center; justify-content:flex-start;">${actionCellContent}</td>
        `;
        // row click opens details
        tr.onclick = (e) => {
            if (e.target.tagName === 'BUTTON' || e.target.closest('a') || e.target.closest('button')) return;
            showConvDetail(tr.dataset.sessionId);
        };
        tbody.appendChild(tr);
    });
    // delegate events for dynamic buttons
    tbody.querySelectorAll('.view-conv').forEach(btn => btn.onclick = (ev)=>{
        ev.stopPropagation();
        const id = btn.dataset.id;
        if (id) showConvDetail(id);
    });
    tbody.querySelectorAll('.delete-conv').forEach(btn => btn.onclick = async (ev)=>{
        ev.stopPropagation();
        const id = btn.dataset.id;
        if (id) deleteConversation(id);
    });
  } catch (e) {
    console.error('listConvs', e);
    $('#conv-empty-data').style.display = 'block';
  }
}

window.showConvDetail = async function(sessionId) {
    if (!adminPass) return;
    try {
        const r = await fetch(`/api/conversations/${sessionId}`, { headers: { 'x-admin-pass': adminPass } });
        if (r.status === 401) { showLogin(); return; }
        const j = await r.json();
        // Armazena os dados da conversa globalmente para uso em impressão
        window.currentConversationData = j;
        $('#conv-list-view').style.display = 'none';
        if (convDetailModal) convDetailModal.style.display = 'block';
        $('#detail-id').textContent = sessionId;
        const noteArea = $('#note-area-detail');
        if (noteArea) {
            noteArea.innerHTML = `
                <h4 style="margin-top:30px;">Notas Gerais do Administrador (Sobre a Conversa)</h4>
                <textarea id="admin-note-detail-input" style="width:100%; min-height:80px;">${j.admin_note || ''}</textarea>
                <button id="save-note-detail-btn" class="action-btn" style="margin-top:10px;"><i class="fas fa-save"></i> Salvar Nota</button>
            `;
            $('#save-note-detail-btn').onclick = async ()=>{
                const note = $('#admin-note-detail-input').value;
                const res = await fetch(`/api/conversations/${sessionId}/note`, {
                    method:'POST',
                    headers:{ 'Content-Type':'application/json', 'x-admin-pass': adminPass},
                    body: JSON.stringify({ note })
                });
                if (res.ok) {
                    $('#admin-note-detail-input').style.border = '2px solid #25d366';
                    setTimeout(()=> $('#admin-note-detail-input').style.border = '', 1000);
                } else alert('Falha ao salvar nota.');
            };
        }
        $('#btn-delete-conv-detail').onclick = ()=> deleteConversation(sessionId);
        // Associa evento de impressão da conversa
        const printBtn = $('#btn-print-conv');
        if (printBtn) {
            printBtn.onclick = () => printConversation(sessionId);
        }
        const msgEl = $('#detail-messages');
        if (msgEl) {
            msgEl.innerHTML = '';
            (j.messages || []).forEach(msg=>{
                const d = document.createElement('div');
                d.className = 'msg ' + (msg.role === 'user' ? 'user' : 'bot');
                d.style.fontSize = '16px';
                d.innerHTML = safeText(msg.content).replace(/\n/g,'<br>');
                msgEl.appendChild(d);
            });
            msgEl.scrollTop = msgEl.scrollHeight;
        }
        const uploadsEl = $('#detail-uploads');
        if (uploadsEl) {
            uploadsEl.innerHTML = '';
            if (!j.uploads || j.uploads.length === 0) {
                uploadsEl.innerHTML = '<p style="margin-top:15px; color:#9fbad1;">Nenhum anexo nesta conversa.</p>';
            } else {
                j.uploads.forEach(up => {
                    const li = document.createElement('li');
                    li.style.marginBottom = '20px';
                    li.style.border = '1px solid #30363d';
                    li.style.padding = '15px';
                    li.style.borderRadius = '12px';
                    const name = up.meta?.name || 'N/A';
                    const whatsappClean = up.meta?.whatsapp ? up.meta.whatsapp.replace(/^55/, '') : '';
                    const email = up.meta?.email || '';
                    const currentStatus = up.admin_status || 'new';
                    const statusChipHtml = `<span class="status-chip ${currentStatus}">${currentStatus.toUpperCase()}</span>`;

                    // Cria a estrutura principal do item
                    const headerDiv = document.createElement('div');
                    headerDiv.style.fontWeight = 'bold';
                    headerDiv.style.display = 'flex';
                    headerDiv.style.alignItems = 'center';
                    headerDiv.style.justifyContent = 'space-between';
                    headerDiv.innerHTML = `
                        <span style="display:flex; align-items:center; gap:12px; cursor:pointer;">
                            <i class="fas fa-file-alt"></i><span>${safeText(up.originalName)}</span>
                            ${statusChipHtml}
                        </span>
                        <span style="font-size:14px; color:#9fbad1;">${formatTimestamp(up.timestamp)}</span>
                    `;
                    li.appendChild(headerDiv);

                    const bodyDiv = document.createElement('div');
                    bodyDiv.style.marginTop = '12px';
                    bodyDiv.style.display = 'flex';
                    bodyDiv.style.justifyContent = 'space-between';
                    bodyDiv.style.alignItems = 'center';

                    const infoDiv = document.createElement('div');
                    infoDiv.innerHTML = `
                        <div style="font-size:16px; font-weight:500;">Cliente: ${safeText(name)}</div>
                        <div style="color:#9fbad1; margin-top:8px;">Resumo: <strong>${safeText(up.meta?.summary || 'N/A')}</strong></div>
                    `;
                    bodyDiv.appendChild(infoDiv);

                    const actionsDiv = document.createElement('div');
                    actionsDiv.style.display = 'flex';
                    actionsDiv.style.gap = '8px';

                    // WhatsApp link
                    if (whatsappClean && whatsappClean.length >= 10) {
                        const waAnchor = document.createElement('a');
                        waAnchor.href = `https://wa.me/55${whatsappClean}`;
                        waAnchor.target = '_blank';
                        waAnchor.className = 'action-btn';
                        waAnchor.innerHTML = '<i class="fab fa-whatsapp"></i>';
                        actionsDiv.appendChild(waAnchor);
                    }
                    // Email link
                    if (email && email.includes('@')) {
                        const mailAnchor = document.createElement('a');
                        mailAnchor.href = `mailto:${email}`;
                        mailAnchor.className = 'action-btn';
                        mailAnchor.innerHTML = '<i class="fas fa-envelope"></i>';
                        actionsDiv.appendChild(mailAnchor);
                    }
                    // Visualizar / Gerenciar button
                    const viewBtn = document.createElement('button');
                    viewBtn.className = 'action-btn';
                    viewBtn.innerHTML = '<i class="fas fa-eye"></i> Visualizar / Gerenciar';
                    viewBtn.style.background = '#30363d';
                    viewBtn.onclick = () => openDocModal(up, sessionId);
                    actionsDiv.appendChild(viewBtn);

                    bodyDiv.appendChild(actionsDiv);
                    li.appendChild(bodyDiv);
                    uploadsEl.appendChild(li);
                });
            }
        }
    } catch (e) {
        console.error('showConvDetail', e);
        alert('Erro ao carregar detalhes da conversa. Verifique o console.');
    }
};

/**
 * Abre uma nova janela com o conteúdo da conversa detalhada e aciona a impressão.
 * Copia apenas as mensagens, anexos e notas, aplicando o estilo existente.
 */
function printConversation(sessionId) {
    // Gera um PDF/HTML para impressão com cabeçalhos e layout amigável.
    const convData = window.currentConversationData;
    if (!convData) {
        alert('Dados da conversa não estão disponíveis para impressão.');
        return;
    }
    const win = window.open('', '_blank');
    win.document.write('<html lang="pt-br"><head><meta charset="utf-8"><title>Vingi Têxtil - Relatório de Atendimento</title>');
    // Estilos embutidos para o relatório
    win.document.write('<style>\n'
        + 'body{font-family: Arial, Helvetica, sans-serif; color:#333; padding:20px;}\n'
        + 'h1{font-size:26px; margin-bottom:5px;}\n'
        + 'h2{font-size:20px; margin:5px 0 15px;}\n'
        + '.section{margin-bottom:25px;}\n'
        + '.message{margin-bottom:8px; line-height:1.4;}\n'
        + '.message.admin{color:#1f6feb;}\n'
        + '.message.user{color:#10b981;}\n'
        + '.attachment{border:1px solid #d1d5db; border-radius:8px; padding:10px; margin-bottom:10px; background:#f9fafb;}\n'
        + '.attachment strong{display:block; font-size:14px; margin-bottom:4px;}\n'
        + '.meta{font-size:12px; color:#6b7280;}\n'
        + '</style>');
    win.document.write('</head><body>');
    // Cabeçalho principal
    win.document.write('<h1>Vingi Têxtil - Relatório de Atendimento</h1>');
    win.document.write(`<h2>Sessão: ${sessionId}</h2>`);
    win.document.write(`<p class="meta"><strong>Data de geração:</strong> ${new Date().toLocaleString()}</p>`);
    // Histórico de mensagens
    win.document.write('<div class="section">');
    win.document.write('<h3>Histórico do Chat</h3>');
    (convData.messages || []).forEach(msg => {
        const who = msg.role === 'admin' ? 'Admin' : 'Usuário';
        const cls = msg.role === 'admin' ? 'admin' : 'user';
        const content = safeText(msg.content).replace(/\n/g, '<br>');
        win.document.write(`<div class="message ${cls}"><strong>${who}:</strong> ${content}</div>`);
    });
    win.document.write('</div>');
    // Lista de anexos
    win.document.write('<div class="section">');
    win.document.write('<h3>Anexos</h3>');
    if (convData.uploads && convData.uploads.length > 0) {
        convData.uploads.forEach(up => {
            const timestamp = formatTimestamp(up.timestamp);
            const friendly = getFriendlyType(up);
            win.document.write(`<div class="attachment"><strong>${friendly}: ${safeText(up.originalName)}</strong>`);
            win.document.write(`<div class="meta">Data: ${timestamp} | Resumo: ${safeText(up.meta?.summary || 'N/A')}</div>`);
            win.document.write('</div>');
        });
    } else {
        win.document.write('<p class="meta">Nenhum anexo nesta conversa.</p>');
    }
    win.document.write('</div>');
    win.document.write('</body></html>');
    win.document.close();
    win.focus();
    win.print();
}

if ($('#btn-conv-back')) $('#btn-conv-back').onclick = ()=>{
    $('#conv-list-view').style.display = 'block';
    if (convDetailModal) convDetailModal.style.display = 'none';
    listConvs();
};

// Init
document.addEventListener('DOMContentLoaded', ()=>{
    const storedPass = localStorage.getItem('vingi-admin-pass');
    if (storedPass && window.location.pathname.includes('admin.html')) {
        attemptLogin(storedPass);
    } else {
        if (docModal) docModal.style.display = 'none';
        showLogin();
    }
});
