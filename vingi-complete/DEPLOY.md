# 🚀 Deploy - Vingi Têxtil

Guia de deploy para produção

---

## 📋 Pré-requisitos

- Node.js 20+
- Firebase CLI: `npm install -g firebase-tools`
- Conta Firebase (projeto: `agenda-44f53`)
- Chave API OpenAI

---

## ⚡ Deploy Rápido

### 1. Instalar Dependências

```bash
cd /app/vingi-complete/functions
npm install
cd ..
```

### 2. Login no Firebase

```bash
firebase login
```

### 3. Configurar Secrets

```bash
# Secret 1: OpenAI API Key
firebase functions:secrets:set OPENAI_API_KEY
# Cole sua chave quando solicitado

# Secret 2: Senha do Admin
firebase functions:secrets:set ADMIN_PASSWORD
# Digite a senha desejada
```

### 4. Deploy dos Índices Firestore

```bash
firebase deploy --only firestore:indexes
```

**⏱️ Aguarde 2-3 minutos** para índices serem criados.

### 5. Deploy Completo

```bash
firebase deploy
```

---

## 🌐 URLs

- **Cliente:** https://agenda-44f53.web.app/
- **Admin:** https://agenda-44f53.web.app/admin.html
- **API:** https://us-central1-agenda-44f53.cloudfunctions.net/api

---

## 🔍 Verificar

### Listar Secrets

```bash
firebase functions:secrets:list
```

### Ver Logs

```bash
firebase functions:log --limit 50
```

### Testar API

```bash
curl https://agenda-44f53.web.app/api/config
```

---

## ⚙️ Configurações Pós-Deploy

### 1. Configurar WhatsApp

Edite `/functions/app.js` e configure os números por categoria:

```javascript
whatsapp: {
  AMOSTRAS: 'SEU_NUMERO',
  ESTAMPAS: 'SEU_NUMERO',
  ATENDIMENTO: 'SEU_NUMERO'
}
```

Redeploy:
```bash
firebase deploy --only functions
```

---

## 🐛 Troubleshooting

### IA não responde
```bash
firebase functions:secrets:set OPENAI_API_KEY
firebase deploy --only functions
```

### Admin retorna 500
```bash
firebase deploy --only firestore:indexes
# Aguardar 3 minutos
```

### Login admin falha
```bash
firebase functions:secrets:set ADMIN_PASSWORD
firebase deploy --only functions
```

---

## 🔄 Atualizar

### Apenas Functions
```bash
firebase deploy --only functions
```

### Apenas Frontend
```bash
firebase deploy --only hosting
```

---

**✨ Deploy completo!**
