/*
 * Vingi Têxtil - Rotas de Handoff
 * Sistema de transferência IA → Atendimento Humano
 * 
 * Este arquivo contém as rotas adicionais para o sistema de handoff.
 * Adicione estas rotas ao app.js principal.
 */

// ========== HANDOFF API ==========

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
    const snap = await firestore
      .collection('conversations')
      .where('handoff_status', '==', 'in_queue')
      .orderBy('handoff_requested_at', 'asc')
      .limit(50)
      .get();
    
    const queue = [];
    snap.forEach(doc => {
      const data = doc.data();
      queue.push({
        sessionId: doc.id,
        category: data.category || 'ATENDIMENTO',
        meta: data.meta || {},
        timestamp: data.handoff_requested_at?.toMillis?.() || Date.now(),
        messages: data.messages || []
      });
    });
    
    return res.json({ queue });
    
  } catch (e) {
    console.error('Queue error:', e);
    return res.status(500).json({ queue: [], error: e.message });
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
    const snap = await firestore
      .collection('conversations')
      .where('handoff_status', 'in', ['human_assigned', 'human_active'])
      .orderBy('updatedAt', 'desc')
      .limit(50)
      .get();
    
    const active = [];
    snap.forEach(doc => {
      const data = doc.data();
      active.push({
        sessionId: doc.id,
        category: data.category || 'ATENDIMENTO',
        meta: data.meta || {},
        assignedAgent: data.assigned_agent || 'Agente',
        timestamp: data.updatedAt?.toMillis?.() || Date.now(),
        handoffStatus: data.handoff_status
      });
    });
    
    return res.json({ active });
    
  } catch (e) {
    console.error('Active chats error:', e);
    return res.status(500).json({ active: [], error: e.message });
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
      is_typing: false // TODO: implementar indicador de digitação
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

// ========== HELPER FUNCTIONS ==========

/**
 * Notifica admins sobre novo atendimento na fila
 */
async function notifyAdmins(sessionId, category, clientName) {
  if (!firestore || pushSubscriptions.length === 0) {
    console.log('Notificação admin desabilitada (sem subscriptions).');
    return;
  }
  
  const payload = JSON.stringify({
    title: `Novo Atendimento - ${category}`,
    body: `${clientName} solicitou atendimento humano.`,
    url: '/admin-modern.html?view=queue',
    tag: `handoff-${sessionId}`
  });
  
  for (const subscription of pushSubscriptions) {
    try {
      await webpush.sendNotification(subscription, payload);
    } catch (error) {
      console.error('Falha ao enviar push para admin:', error);
      if (error.statusCode === 410 && firestore) {
        await firestore.collection('pushSubscriptions').doc(subscription.keys.auth).delete().catch(() => {});
      }
    }
  }
}

// ========== MODIFICAÇÕES NO CHAT HANDLER ==========

/**
 * Adicione esta lógica ao processChat() existente:
 * 
 * Após coletar todos os dados (nome, whatsapp, email), a IA deve
 * perguntar se o cliente deseja falar com um atendente.
 * 
 * No final do processChat, adicione:
 */

/*
// Dentro do processChat, após verificar ready_to_transfer:

if (newMeta.status === 'ready_to_transfer' && newMeta.category !== 'CURRICULUM') {
  // Para categorias que não são CURRICULUM, oferecer handoff
  return {
    response: reply,
    chips: [],
    meta: newMeta,
    show_handoff_options: true, // Flag para mostrar opções de handoff
    termsWhatsapp: configCache.termsWhatsapp
  };
}
*/

/**
 * Exemplo de integração completa no processChat:
 * 
 * 1. Após coletar dados, verificar se deve oferecer handoff
 * 2. Se categoria !== CURRICULUM, retornar show_handoff_options: true
 * 3. Cliente escolhe se quer falar com humano
 * 4. Se sim, chama /api/chat/handoff
 * 5. Se não, finaliza normalmente
 */

module.exports = {
  // Exporta funções se necessário
  notifyAdmins
};
