# 🔧 Solução de Problemas

## 🎯 Problema: Admin Erro 500 na Fila

### Erro Exato:
```
GET /api/chat/queue 500 (Internal Server Error)
Erro: A consulta da fila requer um índice composto
```

### Causa Raiz:
Índices do Firestore não foram criados ou ainda não estão ativos.

### Solução Definitiva:

**Passo 1: Criar índices via Firebase CLI**
```bash
cd /app/vingi-complete
firebase deploy --only firestore:indexes
```

**Passo 2: Aguardar ativação (2-3 minutos)**

**Passo 3: Verificar no Console**
```
https://console.firebase.google.com/project/agenda-44f53/firestore/indexes
```

Deve mostrar 2 índices:
- `conversations`: handoff_status + handoff_requested_at
- `conversations`: handoff_status + updatedAt

Status: ✅ Enabled (verde)

**Passo 4: Testar novamente**
```
https://agenda-44f53.web.app/admin.html
```

---

## 🤖 Problema: IA Não Responde

### Erro:
Cliente envia mensagem, mas não recebe resposta da IA.

### Causa:
OPENAI_API_KEY não configurada ou inválida.

### Solução:

**Passo 1: Configurar secret**
```bash
firebase functions:secrets:set OPENAI_API_KEY
# Cole sua chave: sk-proj-...
```

**Passo 2: Redeploy functions**
```bash
firebase deploy --only functions
```

**Passo 3: Verificar logs**
```bash
firebase functions:log --limit 20
```

Procure por erros relacionados a OpenAI.

**Passo 4: Testar**
```
https://agenda-44f53.web.app/
```

---

## 🔐 Problema: Login Admin Falha

### Erro:
Senha não aceita ou retorna 401.

### Causa:
ADMIN_PASSWORD não configurada ou incorreta.

### Solução:

**Passo 1: Configurar senha**
```bash
firebase functions:secrets:set ADMIN_PASSWORD
# Digite: v1ng1t3x
```

**Passo 2: Redeploy**
```bash
firebase deploy --only functions
```

**Passo 3: Limpar cache do navegador**
```
Ctrl + Shift + R (Windows/Linux)
Cmd + Shift + R (Mac)
```

**Passo 4: Tentar login**
```
Senha: v1ng1t3x
```

---

## 📱 Problema: WhatsApp Não Abre

### Erro:
Botão WhatsApp não faz nada ou abre vazio.

### Causa:
Números WhatsApp não configurados.

### Solução:

**Passo 1: Editar app.js**
```bash
nano /app/vingi-complete/functions/app.js
```

**Passo 2: Configurar números (linha 133)**
```javascript
whatsapp: {
  AMOSTRAS: '55119XXXXXXXX',      // Seu número comercial
  ESTAMPAS: '55118XXXXXXXX',      // Seu número desenvolvimento
  ATENDIMENTO: '55117XXXXXXXX'    // Seu número suporte
}
```

**Passo 3: Redeploy**
```bash
firebase deploy --only functions
```

**Passo 4: Testar**
Clique no botão WhatsApp → Deve abrir com mensagem.

---

## 🔄 Problema: Mudanças Não Aparecem

### Causa:
Cache do navegador ou service worker antigo.

### Solução:

**Passo 1: Limpar cache**
```
F12 → Application → Clear storage → Clear site data
```

**Passo 2: Hard reload**
```
Ctrl + Shift + R
```

**Passo 3: Abrir em aba anônima**
```
Ctrl + Shift + N
```

**Passo 4: Verificar service worker**
```
F12 → Application → Service Workers → Unregister
```

---

## 🚫 Problema: CORS Error

### Erro:
```
Access to fetch at '...' from origin '...' has been blocked by CORS
```

### Causa:
Configuração CORS no backend.

### Solução:

**Verificar app.js tem:**
```javascript
app.use(cors({ 
  origin: true, 
  credentials: true 
}));
```

**Redeploy:**
```bash
firebase deploy --only functions
```

---

## 🐛 Problema: Deploy Falha

### Erro Comum 1: "Error: HTTP Error: 403"

**Causa:** Sem permissões no projeto

**Solução:**
```bash
firebase login --reauth
firebase use agenda-44f53
```

### Erro Comum 2: "Functions Deploy Failed"

**Causa:** Erro no código ou dependências

**Solução:**
```bash
cd functions
npm install
npm test  # Se tiver testes
cd ..
firebase deploy --only functions --debug
```

### Erro Comum 3: "Index already exists"

**Causa:** Tentando criar índice duplicado

**Solução:**
```bash
# Deletar índices antigos no console
# https://console.firebase.google.com/project/agenda-44f53/firestore/indexes

# Recriar
firebase deploy --only firestore:indexes
```

---

## 🧪 Comandos de Diagnóstico

### Verificar status geral
```bash
firebase deploy --only hosting,functions --debug
```

### Ver logs completos
```bash
firebase functions:log --limit 100
```

### Testar localmente (emulador)
```bash
firebase emulators:start
```

### Verificar secrets
```bash
firebase functions:secrets:list
```

### Verificar projeto
```bash
firebase projects:list
firebase use
```

---

## 📊 Monitoramento

### Firestore
```
https://console.firebase.google.com/project/agenda-44f53/firestore
```

### Functions
```
https://console.firebase.google.com/project/agenda-44f53/functions
```

### Hosting
```
https://console.firebase.google.com/project/agenda-44f53/hosting
```

### Logs
```
https://console.firebase.google.com/project/agenda-44f53/logs
```

---

## 🆘 Último Recurso

Se nada funcionar:

**1. Backup do código**
```bash
cp -r /app/vingi-complete /app/vingi-backup
```

**2. Reset completo**
```bash
cd /app/vingi-complete/functions
rm -rf node_modules package-lock.json
npm install
cd ..
firebase deploy
```

**3. Aguardar 5 minutos**

**4. Testar tudo novamente**

---

**✅ Sistema deve estar funcionando após seguir estas soluções!**
