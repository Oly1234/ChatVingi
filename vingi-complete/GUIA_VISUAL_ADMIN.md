# 🎨 GUIA VISUAL DO ADMIN MODERNIZADO

## 📍 COMO ACESSAR

**URL Local:** `http://localhost:5000/admin.html`
**URL Produção:** `https://agenda-44f53.web.app/admin.html`

**Senha:** A que você configurou (padrão será definida no deploy)

---

## 🖥️ INTERFACE DO ADMIN (VISUAL WINDOWS 10)

### LAYOUT GERAL

```
╔═══════════════════════════════════════════════════════════════╗
║                     ADMIN - VINGI TÊXTIL                      ║
╠════════════╦══════════════════════════════════════════════════╣
║            ║                                                  ║
║  SIDEBAR   ║              CONTEÚDO PRINCIPAL                 ║
║            ║                                                  ║
║  📥 Fila   ║  [Aqui aparece a fila/chat/histórico/config]   ║
║  💬 Meus   ║                                                  ║
║  📜 Hist   ║                                                  ║
║  ⚙️  Config║                                                  ║
║            ║                                                  ║
║  [Status]  ║                                                  ║
║  🟢 Online ║                                                  ║
║  [Sair]    ║                                                  ║
╚════════════╩══════════════════════════════════════════════════╝
```

---

## 📋 1. FILA DE ATENDIMENTO (Principal!)

**Como acessar:** Clique em "📥 Fila de Atendimento" na sidebar

**O que você vê:**

```
╔══════════════════════════════════════════════════════════╗
║  Fila de Atendimento                    [Filtros]       ║
╠══════════════════════════════════════════════════════════╣
║                                                          ║
║  ┌────────────────────────────────────────────────┐    ║
║  │  👤 João Silva                        🔴 Novo  │    ║
║  │  📞 11987654321  📧 joao@email.com             │    ║
║  │  🏷️  ATENDIMENTO                      ⏰ 2min   │    ║
║  │  ─────────────────────────────────────────────  │    ║
║  │  "Cliente solicitou informações sobre..."      │    ║
║  │                                                  │    ║
║  │  [🎯 Assumir Atendimento]  [👁️ Ver Detalhes]   │    ║
║  └────────────────────────────────────────────────┘    ║
║                                                          ║
║  ┌────────────────────────────────────────────────┐    ║
║  │  👤 Maria Santos                     🟡 Aguard │    ║
║  │  📞 11912345678  📧 maria@test.com             │    ║
║  │  🏷️  AMOSTRAS                        ⏰ 5min   │    ║
║  │  ─────────────────────────────────────────────  │    ║
║  │  "Preciso de amostras de malhas..."            │    ║
║  │                                                  │    ║
║  │  [🎯 Assumir Atendimento]  [👁️ Ver Detalhes]   │    ║
║  └────────────────────────────────────────────────┘    ║
║                                                          ║
╚══════════════════════════════════════════════════════════╝
```

**Badge:** Número vermelho ao lado de "Fila" mostra quantos aguardando

---

## 💬 2. CHAT COM CLIENTE (Após Assumir)

**Como chegar aqui:** Clique em "Assumir Atendimento" na fila

**Interface do Chat:**

```
╔══════════════════════════════════════════════════════════╗
║  ← Voltar    👤 João Silva                              ║
║              📞 11987654321  📧 joao@email.com          ║
║              [⏸️ Pausar]  [✅ Finalizar]                 ║
╠══════════════════════════════════════════════════════════╣
║                                                          ║
║  [MENSAGENS DO CHAT]                                    ║
║                                                          ║
║  👤 Cliente:                                            ║
║  ┌──────────────────────────────────────┐              ║
║  │ Olá, preciso de informações sobre    │              ║
║  │ tecidos para uniformes                │              ║
║  └──────────────────────────────────────┘              ║
║                                                12:30    ║
║                                                          ║
║                                      🧑‍💼 Você (Maria): ║
║              ┌──────────────────────────────────────┐  ║
║              │ Olá João! Claro, posso te ajudar.   │  ║
║              │ Que tipo de uniforme você precisa?  │  ║
║              └──────────────────────────────────────┘  ║
║                                                12:31    ║
║                                                          ║
║  [MAIS MENSAGENS...]                                    ║
║                                                          ║
╠══════════════════════════════════════════════════════════╣
║  ┌────────────────────────────────────────────────┐    ║
║  │ Digite sua mensagem...                         │    ║
║  │                                                 │    ║
║  └────────────────────────────────────────────────┘    ║
║                                       [📤 Enviar]       ║
╚══════════════════════════════════════════════════════════╝
```

**Funcionalidades:**
- ⏸️ **Pausar:** Pausa atendimento, cliente volta para fila
- ✅ **Finalizar:** Encerra e envia mensagem de despedida
- **Mensagens em tempo real:** Atualiza a cada 2 segundos
- **Notificações:** Som + título pisca quando cliente responde

---

## 🏃‍♂️ 3. MEUS ATENDIMENTOS

**Como acessar:** Clique em "💬 Meus Atendimentos" na sidebar

**O que mostra:** Chats que você está atendendo no momento

```
╔══════════════════════════════════════════════════════════╗
║  Meus Atendimentos Ativos                    [2 ativos] ║
╠══════════════════════════════════════════════════════════╣
║                                                          ║
║  ┌────────────────────────────────────────────────┐    ║
║  │  👤 João Silva                     🟢 Ativo    │    ║
║  │  🏷️  ATENDIMENTO                   👤 Você     │    ║
║  │  ─────────────────────────────────────────────  │    ║
║  │  "Em atendimento..."                            │    ║
║  │                                                  │    ║
║  │  [💬 Abrir Chat]  [⏸️ Pausar]                   │    ║
║  └────────────────────────────────────────────────┘    ║
║                                                          ║
╚══════════════════════════════════════════════════════════╝
```

---

## 📜 4. HISTÓRICO

**Como acessar:** Clique em "📜 Histórico" na sidebar

**O que mostra:** Atendimentos finalizados

```
╔══════════════════════════════════════════════════════════╗
║  Histórico de Conversas                                  ║
╠══════════════════════════════════════════════════════════╣
║                                                          ║
║  ┌────────────────────────────────────────────────┐    ║
║  │  👤 João Silva                                  │    ║
║  │  📅 11/11/2024  ⏱️  15:30                       │    ║
║  │  🏷️  ATENDIMENTO                  ✅ Finalizado │    ║
║  │  ─────────────────────────────────────────────  │    ║
║  │  "Atendimento sobre tecidos..."                 │    ║
║  │                                                  │    ║
║  │  [👁️ Ver Detalhes]                              │    ║
║  └────────────────────────────────────────────────┘    ║
║                                                          ║
╚══════════════════════════════════════════════════════════╝
```

---

## ⚙️ 5. CONFIGURAÇÕES

**Como acessar:** Clique em "⚙️ Configurações" na sidebar

**O que tem:**

```
╔══════════════════════════════════════════════════════════╗
║  Configurações do Sistema                                ║
╠══════════════════════════════════════════════════════════╣
║                                                          ║
║  📋 Configurações de Equipe                             ║
║  ┌────────────────────────────────────────────────┐    ║
║  │  👥 ATENDIMENTO GERAL                          │    ║
║  │  Responsável por dúvidas e suporte geral       │    ║
║  │                                       [✏️ Editar]│    ║
║  └────────────────────────────────────────────────┘    ║
║                                                          ║
║  ┌────────────────────────────────────────────────┐    ║
║  │  📦 AMOSTRAS & COTAÇÕES                        │    ║
║  │  Responsável por pedidos de amostras           │    ║
║  │                                       [✏️ Editar]│    ║
║  └────────────────────────────────────────────────┘    ║
║                                                          ║
║  🔔 Notificações                                        ║
║  ☑️  Som de notificação                                 ║
║  ☑️  Notificações do navegador                          ║
║  ☑️  Piscar título da aba                               ║
║                                                          ║
║  [💾 Salvar Configurações]                              ║
╚══════════════════════════════════════════════════════════╝
```

---

## 🔔 NOTIFICAÇÕES

### Quando Cliente Entra na Fila:
```
┌─────────────────────────────────┐
│  🔔 Novo Atendimento            │
│                                 │
│  João Silva solicitou           │
│  atendimento humano.            │
│                                 │
│  [Abrir Admin]                  │
└─────────────────────────────────┘
```

### Quando Cliente Envia Mensagem:
- 🔊 **Som toca**
- 🔔 **Notificação aparece**
- 📍 **Título pisca:** "🔔 Nova mensagem!"

---

## 🎯 COMO CONFIGURAR EQUIPES/DEPARTAMENTOS

**Atualmente:** Sistema básico, qualquer um pode assumir

**Para configurar no futuro:**

1. Ir em "Configurações"
2. Seção "Configurações de Equipe"
3. Clicar em "Editar" em cada departamento
4. Definir:
   - Nome do responsável
   - Email/contato
   - Categorias que atende

**No código (avançado):**

Editar `admin-modern.js` e adicionar lógica de roteamento:

```javascript
// Exemplo de roteamento
const teamRouting = {
  'ATENDIMENTO': ['Maria', 'João'],
  'AMOSTRAS': ['Carlos'],
  'ESTAMPAS': ['Ana', 'Pedro']
};
```

---

## ✅ CHECKLIST PARA VER O ADMIN FUNCIONANDO

- [ ] Backend rodando (sem erro 500)
- [ ] Chave OpenAI configurada
- [ ] Cliente consegue conversar com IA
- [ ] Cliente preenche dados (nome, WhatsApp, email)
- [ ] IA pergunta "Quer falar com atendente?"
- [ ] Cliente clica "Sim"
- [ ] Abrir admin.html
- [ ] Login com senha
- [ ] Ver sidebar moderna (azul Windows 10)
- [ ] Clicar em "Fila de Atendimento"
- [ ] Ver card do cliente aguardando
- [ ] Clicar "Assumir Atendimento"
- [ ] Chat abre
- [ ] Enviar mensagem para cliente
- [ ] Cliente recebe em tempo real
- [ ] Finalizar atendimento

---

## 🎨 CORES E VISUAL

**Tema Windows 10:**
- Azul primário: #0078D4
- Cinza claro: #F3F3F3
- Branco: #FFFFFF
- Fonte: Segoe UI
- Ícones: Font Awesome 6.5.2
- Bordas arredondadas: 8-16px
- Sombras suaves

---

**🎉 Interface completa e moderna! Só precisa do backend rodando!**
