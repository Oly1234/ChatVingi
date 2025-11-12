# 🚀 GUIA DEFINITIVO DE DEPLOY

## ✅ ESTRUTURA CORRETA

**Use APENAS esta pasta:**
```
/app/vingi-complete/
```

Tudo fora dessa pasta pode ser IGNORADO (são arquivos de desenvolvimento).

---

## 📂 ESTRUTURA DENTRO DE vingi-complete/

```
vingi-complete/
│
├── firebase.json          ← Configuração Firebase (já pronto)
├── .firebaserc            ← Projeto selecionado (já configurado)
│
├── functions/             ← BACKEND (Firebase Functions)
│   ├── app.js            ← Seu backend com handoff integrado ✅
│   ├── index.js          ← Entry point
│   ├── package.json      ← Dependências
│   ├── node_modules/     ← Dependências instaladas ✅
│   └── serviceAccountKey.json
│
└── vingi-app/
    └── public/            ← FRONTEND (arquivos modernizados)
        ├── index.html              ✅
        ├── admin.html              ✅
        ├── style-modern.css        ✅
        ├── admin-modern.css        ✅
        ├── script-modern.js        ✅
        ├── admin-modern.js         ✅
        ├── service-worker.js       ✅
        ├── manifest.json           ✅
        ├── logo.png
        ├── favicon.ico
        └── [outros arquivos necessários]
```

---

## 🎯 COMANDOS PARA DEPLOY

### PASSO 1: Navegar para a pasta correta
```bash
cd /app/vingi-complete
```

### PASSO 2: Instalar/Verificar dependências
```bash
cd functions
npm install
cd ..
```
✅ **SIM, npm install é dentro da pasta `functions`!**

### PASSO 3: Login no Firebase (se ainda não fez)
```bash
firebase login
```

### PASSO 4: Verificar projeto selecionado
```bash
firebase use
```
Deve mostrar: **agenda-44f53 (current)**

Se não mostrar, execute:
```bash
firebase use agenda-44f53
```

### PASSO 5: DEPLOY!
```bash
firebase deploy
```

Isso vai deployar:
- ✅ Backend (Functions)
- ✅ Frontend (Hosting)

---

## ⚡ COMANDOS COMPLETOS (COPIAR E COLAR)

```bash
# 1. Ir para pasta correta
cd /app/vingi-complete

# 2. Instalar dependências
cd functions && npm install && cd ..

# 3. Login (se necessário)
firebase login

# 4. Selecionar projeto
firebase use agenda-44f53

# 5. Configurar secrets obrigatórios (será solicitado o valor)
firebase functions:secrets:set OPENAI_API_KEY
firebase functions:secrets:set ADMIN_PASSWORD
# (Opcional) firebase functions:secrets:set VAPID_PUBLIC_KEY
# (Opcional) firebase functions:secrets:set VAPID_PRIVATE_KEY

# 6. DEPLOY!
firebase deploy
```

---

## 📊 O QUE ACONTECE NO DEPLOY

```
firebase deploy
    │
    ├─── Deploy Functions (Backend)
    │    ├── Sobe app.js com APIs de handoff
    │    ├── Instala dependências
    │    └── Ativa endpoints
    │
    └─── Deploy Hosting (Frontend)
         ├── Sobe arquivos do public/
         ├── index.html, admin.html
         ├── CSS, JS modernizados
         └── Service worker, manifest
```

---

## 🌐 APÓS O DEPLOY

Seu sistema estará em:

**Cliente:**
```
https://agenda-44f53.web.app/
ou
https://agenda-44f53.firebaseapp.com/
```

**Admin:**
```
https://agenda-44f53.web.app/admin.html
```

---

## ⚠️ ANTES DE USAR

### 1. Configurar secrets no Firebase
```bash
cd /app/vingi-complete
firebase functions:secrets:set OPENAI_API_KEY
firebase functions:secrets:set ADMIN_PASSWORD
# (Opcional, para notificações PWA)
firebase functions:secrets:set VAPID_PUBLIC_KEY
firebase functions:secrets:set VAPID_PRIVATE_KEY
```
> Compatibilidade: o backend também continua aceitando `firebase functions:config:set openai.key="..."` e `firebase functions:config:set admin.password="..."`, mas recomendamos o Secret Manager para produção.

### 2. Índices do Firestore

Os dois índices necessários (fila `handoff_status + handoff_requested_at` e atendimentos ativos `handoff_status + updatedAt`) já estão descritos em `firestore.indexes.json`. No primeiro `firebase deploy`, o CLI pergunta se você autoriza criar/atualizar esses índices — basta confirmar (Y). Se quiser aplicar apenas os índices:
```bash
firebase deploy --only firestore:indexes
```
Depois de criados uma vez, nenhum passo manual adicional é necessário.

---

## 🔍 VERIFICAR SE ESTÁ TUDO OK

### Verificar arquivos copiados:
```bash
# Frontend
ls /app/vingi-complete/vingi-app/public/*.html
ls /app/vingi-complete/vingi-app/public/*-modern.*

# Backend
grep "POST /api/chat/handoff" /app/vingi-complete/functions/app.js
```

### Verificar dependências:
```bash
cd /app/vingi-complete/functions
ls node_modules/ | wc -l
```
Deve mostrar um número grande (tipo 500+)

---

## 🐛 TROUBLESHOOTING

### "Firebase command not found"
```bash
npm install -g firebase-tools
```

### "Permission denied"
```bash
sudo npm install -g firebase-tools
```

### "Login required"
```bash
firebase login --reauth
```

### "Functions deploy failed"
```bash
cd /app/vingi-complete/functions
rm -rf node_modules package-lock.json
npm install
cd ..
firebase deploy --only functions
```

---

## ✅ CHECKLIST PRÉ-DEPLOY

Dentro de `/app/vingi-complete/`:

- [x] Arquivos HTML modernos (index.html, admin.html)
- [x] CSS moderno (style-modern.css, admin-modern.css)
- [x] JS moderno (script-modern.js, admin-modern.js)
- [x] Backend integrado (app.js com handoff)
- [x] node_modules instalado
- [x] firebase.json configurado

---

## 📝 RESUMO

**Pasta para usar:** `/app/vingi-complete/` APENAS!

**npm install onde?** `/app/vingi-complete/functions/`

**Deploy de onde?** `/app/vingi-complete/` (raiz)

**Comando:** `firebase deploy`

---

## 🎉 PRONTO!

Agora é só seguir os comandos acima e fazer o deploy!

**Tempo estimado:** 5-10 minutos
**Dificuldade:** Fácil (apenas copiar e colar comandos)
