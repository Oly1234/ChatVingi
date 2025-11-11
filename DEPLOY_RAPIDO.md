# ⚡ DEPLOY RÁPIDO - 5 Minutos

## ✅ PRÉ-REQUISITOS (Você já tem!)
- [x] Arquivos copiados para `/app/vingi-complete/`
- [x] node_modules instalado
- [x] Projeto Firebase: **agenda-44f53**

---

## 🚀 COMANDOS PARA COPIAR E COLAR

### 1️⃣ Instalar Firebase CLI (se necessário)
```bash
npm install -g firebase-tools
```

### 2️⃣ Login no Firebase
```bash
firebase login
```

### 3️⃣ Navegar e preparar
```bash
cd /app/vingi-complete
firebase use agenda-44f53
cd functions && npm install && cd ..
```

### 4️⃣ Configurar senha admin
```bash
firebase functions:config:set admin.password="VingiAdmin2024!"
```

### 5️⃣ DEPLOY!
```bash
firebase deploy
```

**OU deploy só do backend:**
```bash
firebase deploy --only functions
```

**OU deploy só do frontend:**
```bash
firebase deploy --only hosting
```

---

## 🧪 TESTAR

Após deploy aparecer "✔ Deploy complete!":

**Cliente:**
```
https://agenda-44f53.web.app/
```

**Admin:**
```
https://agenda-44f53.web.app/admin.html
```

---

## ⚠️ IMPORTANTE ANTES DE USAR

### Criar Índices no Firestore:

1. Acesse: https://console.firebase.google.com/project/agenda-44f53/firestore/indexes

2. Clicar em **"Create Index"**

3. **Índice 1:**
   - Collection ID: `conversations`
   - Fields to index:
     - `handoff_status` → Ascending
     - `handoff_requested_at` → Ascending
   - Query scope: Collection
   - Clicar **"Create"**

4. **Índice 2:**
   - Collection ID: `conversations`
   - Fields to index:
     - `handoff_status` → Ascending
     - `updatedAt` → Descending
   - Query scope: Collection
   - Clicar **"Create"**

5. Aguardar ~5 minutos para índices serem criados

---

## 🐛 SE DER ERRO

### Erro: "Command not found: firebase"
```bash
npm install -g firebase-tools
```

### Erro: "Not logged in"
```bash
firebase login --reauth
```

### Erro: "Project not found"
```bash
firebase projects:list
firebase use agenda-44f53
```

### Erro no deploy
```bash
cd /app/vingi-complete/functions
rm -rf node_modules
npm install
cd ..
firebase deploy --force
```

---

## ✅ CHECKLIST RÁPIDO

- [ ] Firebase CLI instalado
- [ ] Logado no Firebase
- [ ] Projeto selecionado (agenda-44f53)
- [ ] npm install executado em /functions
- [ ] Deploy executado
- [ ] Site carrega
- [ ] Admin carrega
- [ ] Índices Firestore criados
- [ ] Sistema funciona!

---

## 📱 PRÓXIMO PASSO

Testar o fluxo completo:
1. Cliente escolhe categoria
2. Preenche dados
3. IA pergunta se quer atendente
4. Admin vê na fila
5. Admin assume
6. Chat funciona!

---

**⏱️ Tempo estimado: 5-10 minutos**

**🎉 Boa sorte!**
