# 🚀 Início Rápido - Vingi Têxtil

## Deploy em 3 Comandos

```bash
cd /app/vingi-complete

# 1. Executar setup completo
./setup-completo.sh

# 2. Aguardar 3 minutos (índices Firestore)

# 3. Testar
curl https://agenda-44f53.web.app/api/config
```

---

## ⚠️ Problemas Comuns

### Admin dá erro 500 na fila

**Causa:** Índices Firestore ainda não estão ativos

**Solução:**
```bash
# Aguarde 3 minutos após o deploy
# Verifique em: https://console.firebase.google.com/project/agenda-44f53/firestore/indexes

# Ou force recriação:
firebase deploy --only firestore:indexes
```

### IA não responde

**Causa:** OPENAI_API_KEY não configurada

**Solução:**
```bash
firebase functions:secrets:set OPENAI_API_KEY
# Cole sua chave OpenAI

firebase deploy --only functions
```

### Login admin falha

**Causa:** ADMIN_PASSWORD não configurada

**Solução:**
```bash
firebase functions:secrets:set ADMIN_PASSWORD
# Digite: v1ng1t3x

firebase deploy --only functions
```

---

## 🧪 Testar Manualmente

### 1. Cliente
```
https://agenda-44f53.web.app/
```
- Escolha categoria
- Digite mensagem
- IA deve responder

### 2. Admin
```
https://agenda-44f53.web.app/admin.html
Senha: v1ng1t3x
```
- Deve carregar fila
- Ver atendimentos ativos
- Sem erro 500

---

## 📞 Configurar WhatsApp

Edite `/functions/app.js` linha 133:

```javascript
whatsapp: {
  AMOSTRAS: '55119XXXXXXXX',
  ESTAMPAS: '55119XXXXXXXX',
  ATENDIMENTO: '55119XXXXXXXX'
}
```

Deploy:
```bash
firebase deploy --only functions
```

---

## ✅ Checklist Final

- [ ] `./setup-completo.sh` executado com sucesso
- [ ] Aguardou 3 minutos
- [ ] Cliente carrega sem erro
- [ ] IA responde no chat
- [ ] Admin login funciona
- [ ] Fila carrega sem erro 500
- [ ] WhatsApp configurado
- [ ] Testado em mobile

---

**✨ Sistema pronto!**
