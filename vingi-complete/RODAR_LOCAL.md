# 🚀 COMO RODAR O SISTEMA LOCALMENTE

## ⚠️ PROBLEMA IDENTIFICADO

**Erro 500 na API /api/chat** = Backend não está rodando OU chave OpenAI não configurada

---

## 📝 PASSO A PASSO PARA RODAR LOCAL

### 1️⃣ Configurar Chave OpenAI

Você tem 2 opções:

#### **OPÇÃO A: Via variável de ambiente (Recomendado para teste local)**

Abra o arquivo `/app/vingi-complete/functions/app.js` e encontre a linha que busca a chave OpenAI (por volta da linha 30-50):

```javascript
const openaiKey = functions.config().openai?.key || process.env.OPENAI_API_KEY;
```

Defina a variável antes de rodar:
```bash
export OPENAI_API_KEY="sk-proj-SUA-CHAVE-AQUI"
```

#### **OPÇÃO B: Hardcode temporário (só para testes)**

Edite `/app/vingi-complete/functions/app.js` e adicione sua chave diretamente:

Procure por:
```javascript
const openaiKey = functions.config().openai?.key || process.env.OPENAI_API_KEY;
```

Mude para:
```javascript
const openaiKey = "sk-proj-SUA-CHAVE-AQUI"; // TEMPORÁRIO!
```

⚠️ **IMPORTANTE:** Remova isso antes do deploy!

---

### 2️⃣ Rodar Backend (Firebase Functions Localmente)

```bash
# 1. Ir para pasta
cd /app/vingi-complete

# 2. Instalar Firebase Emulator (se não tiver)
npm install -g firebase-tools

# 3. Rodar emulador
firebase emulators:start
```

Isso vai rodar:
- Functions em: `http://localhost:5001`
- Hosting em: `http://localhost:5000`

---

### 3️⃣ OU Rodar Backend Standalone (Mais Simples)

Se o emulator não funcionar, rode direto:

```bash
cd /app/vingi-complete/functions

# Definir variável de ambiente
export OPENAI_API_KEY="sk-proj-SUA-CHAVE-AQUI"

# Rodar com Node
node index.js
```

---

### 4️⃣ Configurar Frontend para Backend Local

Se o backend está rodando local, você precisa atualizar a URL.

**TEMPORARIAMENTE**, edite os arquivos JS:

**script-modern.js** - Trocar URL da API:
```javascript
// Linha ~550, trocar de:
const r = await fetch('/api/chat', {

// Para:
const r = await fetch('http://localhost:5001/api/chat', {
```

**admin-modern.js** - Mesma coisa:
```javascript
// Trocar todas as chamadas /api/ para:
http://localhost:5001/api/
```

---

## 🔑 ONDE CONSEGUIR CHAVE OPENAI

1. Acesse: https://platform.openai.com/api-keys
2. Login com sua conta OpenAI
3. Clique em "Create new secret key"
4. Copie a chave (começa com `sk-proj-...`)
5. Use nos passos acima

---

## 🧪 TESTAR SE ESTÁ FUNCIONANDO

### Teste 1: Backend respondendo
```bash
curl http://localhost:5001/api/config
```

Deve retornar JSON com configurações.

### Teste 2: Chat funcionando
```bash
curl -X POST http://localhost:5001/api/chat \
  -H "Content-Type: application/json" \
  -d '{
    "sessionId": "test123",
    "message": "oi",
    "meta": {"status": "new"}
  }'
```

Deve retornar resposta da IA.

---

## 🎯 PROBLEMA: ADMIN NÃO MOSTRA HANDOFF

O admin moderno JÁ ESTÁ LÁ! Mas você só verá a fila quando:

1. **Backend estiver rodando** ✅
2. **Cliente solicitar atendimento humano** ✅
3. **Acessar a aba "Fila de Atendimento"** ✅

### Como Testar Handoff:

1. Acesse: `http://localhost:5000/` (cliente)
2. Escolha categoria "Atendimento"
3. Preencha: Nome, WhatsApp, Email
4. IA vai perguntar: "Quer falar com atendente?"
5. Clique: "Sim, quero falar com um atendente"
6. Agora abra: `http://localhost:5000/admin.html`
7. Login com senha
8. Vá em "Fila de Atendimento"
9. Você verá o cliente aguardando! ✅

### Interface Admin Moderno:

```
╔════════════════════════════════════════╗
║  SIDEBAR                               ║
║  ├─ Fila de Atendimento  (com badge)  ║  ← Clique aqui!
║  ├─ Meus Atendimentos                 ║
║  ├─ Histórico                          ║
║  └─ Configurações                      ║
╚════════════════════════════════════════╝

Quando clicar em "Fila de Atendimento":
- Verá cards com clientes aguardando
- Botão "Assumir Atendimento"
- Info do cliente (nome, WhatsApp, categoria)
```

---

## 📂 CONFIGURAÇÃO DE EQUIPES (No Futuro)

Atualmente o sistema está com configuração básica.

Para configurar equipes/departamentos:

1. No Firestore, criar collection `teams`:
```json
{
  "atendimento": {
    "name": "Atendimento Geral",
    "members": ["Maria", "João"]
  },
  "desenvolvimento": {
    "name": "Desenvolvimento",
    "members": ["Carlos"]
  }
}
```

2. No admin, aba "Configurações" → Gerenciar Equipes

**Mas isso é avançado!** Por ora, qualquer atendente pode assumir qualquer chat.

---

## 🚀 PARA PRODUÇÃO (DEPLOY)

Quando estiver funcionando local:

### 1. Remover hardcoded da chave (se usou)
```bash
# Editar functions/app.js e remover chave hardcoded
```

### 2. Configurar chave no Firebase
```bash
cd /app/vingi-complete
firebase functions:config:set openai.key="sk-proj-SUA-CHAVE"
```

### 3. Deploy
```bash
firebase deploy
```

### 4. URLs de Produção
```
Cliente: https://agenda-44f53.web.app/
Admin: https://agenda-44f53.web.app/admin.html
```

---

## 🎯 RESUMO DOS COMANDOS

```bash
# 1. Configurar chave OpenAI
export OPENAI_API_KEY="sk-proj-SUA-CHAVE"

# 2. Rodar localmente
cd /app/vingi-complete
firebase emulators:start

# 3. Acessar
# Cliente: http://localhost:5000/
# Admin: http://localhost:5000/admin.html

# 4. Testar handoff
# - Cliente solicita atendimento
# - Admin vê na fila
# - Admin assume
# - Chat funciona!
```

---

## 📞 CHECKLIST

- [ ] Chave OpenAI configurada
- [ ] Backend rodando (emulator ou standalone)
- [ ] Cliente abre sem erro 500
- [ ] IA responde no chat
- [ ] Cliente pode preencher dados
- [ ] IA pergunta se quer atendente
- [ ] Admin abre sem erro
- [ ] Admin mostra sidebar moderna
- [ ] Fila de atendimento funciona
- [ ] Chat em tempo real funciona

---

**🎉 Depois que tudo funcionar local, aí sim fazer deploy!**
