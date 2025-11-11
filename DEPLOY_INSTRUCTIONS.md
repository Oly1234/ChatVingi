# 🚀 INSTRUÇÕES DE DEPLOY - Sistema Vingi Têxtil

## ✅ PRÉ-REQUISITOS

- [x] Firebase CLI instalado: `npm install -g firebase-tools`
- [x] Firebase project configurado
- [x] Node.js 18+ instalado
- [x] Conta Firebase com plano Blaze (pay-as-you-go)

---

## 📦 ARQUIVOS DO SISTEMA

### Localização Atual (Emergent):
```
/app/frontend/public/      → Arquivos do frontend
/app/backend/firebase_functions/  → Backend Firebase Functions
```

### Para Deploy:
```
/vingi-complete/
├── vingi-app/
│   └── public/           → Copiar de /app/frontend/public/
├── functions/
│   └── app.js            → Copiar de /app/backend/firebase_functions/app.js
├── firebase.json
└── .firebaserc
```

---

## 🔧 PASSO A PASSO - DEPLOY

### 1. Preparar Ambiente Local

```bash
# Criar diretório do projeto
mkdir -p ~/vingi-deploy
cd ~/vingi-deploy

# Copiar arquivos do frontend
cp -r /app/frontend/public/* ~/vingi-deploy/vingi-app/public/

# Copiar arquivos do backend
cp /app/backend/firebase_functions/app.js ~/vingi-deploy/functions/
cp /app/backend/firebase_functions/package.json ~/vingi-deploy/functions/
cp /app/backend/firebase_functions/serviceAccountKey.json ~/vingi-deploy/functions/
```

### 2. Configurar Firebase

```bash
cd ~/vingi-deploy

# Login no Firebase
firebase login

# Inicializar projeto (se ainda não foi)
firebase init

# Selecionar:
# - Functions (JavaScript/TypeScript)
# - Hosting
# - Firestore (criar regras)

# Confirmar projeto: agenda-44f53
```

### 3. Configurar Variáveis de Ambiente

```bash
# Senha admin
firebase functions:config:set admin.password="SUA-SENHA-SEGURA-AQUI"

# OpenAI API Key
firebase functions:config:set openai.key="sk-..."

# VAPID Keys (para push notifications)
firebase functions:config:set vapid.public="BPublicKey..."
firebase functions:config:set vapid.private="PrivateKey..."
```

### 4. Instalar Dependências

```bash
cd functions
npm install
cd ..
```

### 5. Criar Índices no Firestore

No Firebase Console → Firestore → Indexes:

**Índice 1:**
- Collection: `conversations`
- Fields:
  - `handoff_status` (Ascending)
  - `handoff_requested_at` (Ascending)

**Índice 2:**
- Collection: `conversations`
- Fields:
  - `handoff_status` (Ascending)
  - `updatedAt` (Descending)

### 6. Deploy!

```bash
# Deploy tudo
firebase deploy

# Ou deploy específico:
firebase deploy --only functions
firebase deploy --only hosting
```

---

## 🧪 TESTAR EM PRODUÇÃO

### Após Deploy:

1. **Testar Cliente:**
   ```
   https://vingi-app.web.app/
   ou
   https://seu-dominio-customizado.com/
   ```

2. **Testar Admin:**
   ```
   https://vingi-app.web.app/admin.html
   ```

3. **Verificar Functions:**
   - Firebase Console → Functions
   - Verificar todas as functions estão "Active"
   - Testar /api/config
   - Testar /api/chat

4. **Verificar Firestore:**
   - Firebase Console → Firestore
   - Ver collection `conversations`
   - Fazer um teste completo de chat

---

## 🔒 CONFIGURAR FIRESTORE RULES

Firebase Console → Firestore → Rules:

```javascript
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    
    // Conversas - leitura pública por sessionId
    match /conversations/{sessionId} {
      allow read: if true;
      allow write: if false; // Apenas via Functions
      
      match /uploads/{uploadId} {
        allow read: if true;
        allow write: if false;
      }
    }
    
    // Settings
    match /settings/{doc} {
      allow read: if true;
      allow write: if false;
    }
    
    // Push subscriptions
    match /pushSubscriptions/{sub} {
      allow read, write: if true;
    }
  }
}
```

---

## 🌐 CONFIGURAR DOMÍNIO CUSTOMIZADO

### Via Firebase Console:

1. Hosting → Add custom domain
2. Digite: `chat.vingi.com.br`
3. Verificar propriedade (adicionar TXT record no DNS)
4. Adicionar A records no DNS:
   ```
   A    @    151.101.1.195
   A    @    151.101.65.195
   ```
5. Aguardar propagação (até 24h)
6. SSL automático ativado pelo Firebase

---

## 📊 MONITORAMENTO

### Firebase Console:

1. **Functions → Logs:**
   - Monitorar execuções
   - Verificar erros

2. **Hosting → Usage:**
   - Tráfego
   - Bandwidth

3. **Firestore → Usage:**
   - Reads/Writes/Deletes
   - Storage

### Alertas Recomendados:

```bash
# Configurar alertas
firebase projects:addalert
```

---

## 🐛 TROUBLESHOOTING

### Functions não estão ativas:
```bash
# Verificar logs
firebase functions:log

# Redeploy
firebase deploy --only functions --force
```

### Erro de permissão no Firestore:
```bash
# Verificar rules
firebase firestore:rules:get

# Atualizar rules
firebase deploy --only firestore:rules
```

### CORS Error:
```javascript
// Já configurado em app.js:
const cors = require('cors')({ origin: true });
app.use(cors);
```

---

## 💰 CUSTOS ESTIMADOS

### Firebase Blaze Plan:

**Functions:**
- 2M invocações/mês: Grátis
- Acima: $0.40 por milhão

**Firestore:**
- 50k reads/dia: Grátis
- 20k writes/dia: Grátis

**Hosting:**
- 10 GB/mês: Grátis
- 360 MB/dia: Grátis

**Storage:**
- 5 GB: Grátis

**Estimativa para 1000 usuários/mês:**
- ~$5-10/mês

---

## ✅ CHECKLIST PÓS-DEPLOY

- [ ] Site carrega em HTTPS
- [ ] Admin carrega e login funciona
- [ ] Chat com IA funciona
- [ ] Handoff funciona (cliente → fila → atendente)
- [ ] Notificações push funcionam
- [ ] PWA instalável
- [ ] Responsivo em mobile
- [ ] Upload de arquivos funciona
- [ ] Histórico salva no Firestore
- [ ] Todos os índices criados
- [ ] Monitoramento configurado
- [ ] Backup automático ativo

---

## 🎉 SUCESSO!

Sistema deployado e funcional em produção! 🚀

**URLs:**
- Cliente: https://seu-dominio.com/
- Admin: https://seu-dominio.com/admin.html

**Próximo:** Monitorar uso e ajustar conforme necessário.
