# 🎯 Vingi Têxtil - Sistema de Atendimento Virtual

Sistema profissional de atendimento com IA, chat humano e WhatsApp contextual.

---

## ✨ Funcionalidades

### 🤖 Chat com IA
- OpenAI GPT-4
- Contexto por categoria
- Respostas personalizadas

### 💬 WhatsApp Contextual
- Números diferentes por setor
- Mensagens personalizadas
- Admin pode chamar candidatos (curriculum)

### 👥 Atendimento Humano
- Handoff IA → Humano
- Chat em tempo real
- Fila organizada

### 📱 PWA
- Instalável no celular
- Notificações push
- Vibração e sons
- Badge contador

### 📊 Painel Admin
- Fila em tempo real
- Atendimentos ativos
- Histórico completo
- Botão WhatsApp

---

## 🚀 Deploy

```bash
# 1. Login
firebase login

# 2. Configure secrets
firebase functions:secrets:set OPENAI_API_KEY
firebase functions:secrets:set ADMIN_PASSWORD

# 3. Deploy índices (aguardar 3min)
firebase deploy --only firestore:indexes

# 4. Deploy completo
firebase deploy
```

---

## 🌐 URLs

- Cliente: https://agenda-44f53.web.app/
- Admin: https://agenda-44f53.web.app/admin.html

---

## ⚙️ Configurações

### WhatsApp por Categoria

Edite `/functions/app.js`:

```javascript
whatsapp: {
  AMOSTRAS: 'SEU_NUMERO_COMERCIAL',
  ESTAMPAS: 'SEU_NUMERO_DESENVOLVIMENTO',
  ATENDIMENTO: 'SEU_NUMERO_SUPORTE'
}
```

Depois:
```bash
firebase deploy --only functions
```

---

## 📖 Documentação

- `DEPLOY.md` - Guia completo de deploy
- `CONFIGURACAO_WHATSAPP.md` - Configurar WhatsApp contextual

---

## 🔒 Segurança

✅ Secrets via Firebase Secret Manager
✅ Nenhuma chave no código
✅ .gitignore configurado

---

**✨ Sistema pronto para produção!**
