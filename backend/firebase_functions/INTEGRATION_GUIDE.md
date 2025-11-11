# Guia de Integração - Sistema de Handoff

## Visão Geral
Este guia mostra como integrar as novas rotas de handoff ao arquivo `app.js` existente.

## Passo 1: Adicionar as Rotas

Copie todo o conteúdo de `handoff-routes.js` e adicione ao final do arquivo `app.js`, antes da linha `module.exports = app;`.

As seguintes rotas serão adicionadas:
- `POST /api/chat/handoff` - Cliente solicita atendimento humano
- `GET /api/chat/queue` - Lista fila de atendimento (admin)
- `GET /api/chat/active` - Lista atendimentos ativos (admin)
- `POST /api/chat/assign` - Atendente assume chat
- `POST /api/chat/send` - Envia mensagem no chat
- `GET /api/chat/messages/:sessionId` - Polling de mensagens
- `POST /api/chat/status` - Atualiza status do chat

## Passo 2: Modificar o processChat()

No final da função `processChat()`, após a lógica de `ready_to_transfer`, adicione:

```javascript
// Após newMeta.status === 'ready_to_transfer'
if (
  newMeta.status === 'ready_to_transfer' && 
  newMeta.category !== 'CURRICULUM' &&
  !newMeta.handoff_asked
) {
  // Oferecer handoff para atendimento humano
  newMeta.handoff_asked = true;
  reply = `${reply}\n\nGostaria de falar com um de nossos atendentes para continuar o atendimento?`;
  
  return {
    response: reply,
    chips: [],
    meta: newMeta,
    show_handoff_options: true,
    termsWhatsapp: configCache.termsWhatsapp
  };
}
```

## Passo 3: Adicionar Função notifyAdmins()

Adicione esta função helper antes das rotas (após a função `notifyNewAttachment`):

```javascript
async function notifyAdmins(sessionId, category, clientName) {
  if (!firestore || pushSubscriptions.length === 0) {
    console.log('Notificação admin desabilitada.');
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
      console.error('Push para admin falhou:', error);
      if (error.statusCode === 410 && firestore) {
        await firestore.collection('pushSubscriptions')
          .doc(subscription.keys.auth)
          .delete()
          .catch(() => {});
      }
    }
  }
}
```

## Passo 4: Estrutura de Dados

Certifique-se que os documentos de `conversations` no Firestore tenham os seguintes campos:

```javascript
{
  sessionId: string,
  messages: array,
  meta: object,
  category: string,
  
  // Novos campos para handoff:
  handoff_status: string,  // 'none' | 'in_queue' | 'human_assigned' | 'human_active' | 'on_hold' | 'resolved'
  handoff_requested_at: timestamp,
  assigned_agent: string,
  assigned_at: timestamp,
  updatedAt: timestamp
}
```

## Passo 5: Atualizar o System Prompt

No `systemPrompt()`, adicione estas regras:

```javascript
const rules = [
  // ... regras existentes ...
  
  // Regras de Handoff
  'HANDOFF: Após coletar todos os dados (nome, WhatsApp, email) e gerar o resumo, ' +
  'para categorias ATENDIMENTO, AMOSTRAS e ESTAMPAS, pergunte se o cliente deseja ' +
  'falar com um atendente humano.',
  
  'Para CURRICULUM, NÃO ofereça handoff. Apenas instrua sobre o anexo.',
  
  'Se o cliente aceitar handoff, defina `meta.handoff_ready` como true.'
];
```

## Passo 6: Deploy

Após fazer as modificações:

1. Teste localmente se possível
2. Deploy para Firebase Functions:
   ```bash
   firebase deploy --only functions
   ```

## Passo 7: Testar

### Teste do Cliente:
1. Acesse `/index-modern.html`
2. Escolha uma categoria (não currículo)
3. Preencha dados
4. Verifique se aparece opção de falar com atendente
5. Aceite e verifique se entra na fila

### Teste do Admin:
1. Acesse `/admin-modern.html`
2. Faça login
3. Vá para "Fila de Atendimento"
4. Assuma o chat
5. Envie mensagens
6. Verifique se cliente recebe
7. Finalize o atendimento

## Troubleshooting

### Cliente não recebe mensagens do atendente
- Verificar se polling está ativo (a cada 2s)
- Verificar logs do console
- Verificar se `/api/chat/messages/:sessionId` retorna dados

### Atendente não vê fila
- Verificar autenticação admin
- Verificar se `handoff_status` está sendo salvo corretamente no Firestore
- Verificar query no `/api/chat/queue`

### Notificações não funcionam
- Verificar permissões do navegador
- Verificar se VAPID keys estão configuradas
- Verificar service worker registrado

## Notas Importantes

1. **Firestore Indexes**: Pode ser necessário criar índices compostos:
   - `conversations` onde `handoff_status == 'in_queue'` order by `handoff_requested_at asc`
   - `conversations` onde `handoff_status in ['human_assigned', 'human_active']` order by `updatedAt desc`

2. **CORS**: Certifique-se que CORS está configurado para aceitar requests do frontend

3. **Admin Auth**: Todas as rotas admin usam `requireAdmin` middleware

4. **Polling**: O polling no cliente e admin consome recursos. Considere implementar WebSockets para produção.

## Melhorias Futuras

- [ ] WebSockets para mensagens em tempo real
- [ ] Indicador "está digitando..."
- [ ] Transferência entre atendentes
- [ ] Relatórios e analytics
- [ ] Chatbot com histórico de contexto
- [ ] Integração com WhatsApp Business API
