# 🍎 Setup para Mac - Vingi Têxtil

Instruções específicas para configurar no Mac.

---

## 📍 Caminho no Mac

```
/Users/rafaelolival/Desktop/VINGI CHAT E SITE/vingi-complete
```

---

## ⚡ Setup Rápido (1 Comando)

### Opção 1: Com Script Automático

Abra o Terminal e execute:

```bash
cd "/Users/rafaelolival/Desktop/VINGI CHAT E SITE/vingi-complete"
./setup-mac.sh
```

### Opção 2: Passo a Passo Manual

Se o script não funcionar, faça manualmente:

```bash
# 1. Navegar para a pasta
cd "/Users/rafaelolival/Desktop/VINGI CHAT E SITE/vingi-complete"

# 2. Instalar dependências
cd functions
npm install
cd ..

# 3. Login Firebase (abre navegador)
firebase login

# 4. Selecionar projeto
firebase use agenda-44f53

# 5. Configurar secrets
firebase functions:secrets:set OPENAI_API_KEY
# Cole sua chave OpenAI quando solicitado

firebase functions:secrets:set ADMIN_PASSWORD
# Digite: v1ng1t3x

# 6. Deploy índices (aguardar 3min)
firebase deploy --only firestore:indexes

# 7. Deploy completo
firebase deploy

# 8. Aguardar 2-3 minutos
```

---

## 🔧 Pré-requisitos no Mac

### 1. Node.js

Verificar se está instalado:
```bash
node --version
# Deve mostrar v20.x ou superior
```

Se não estiver instalado:
```bash
# Instalar via Homebrew
brew install node@20

# OU baixar de: https://nodejs.org/
```

### 2. Firebase CLI

```bash
# Instalar globalmente
sudo npm install -g firebase-tools

# Verificar
firebase --version
```

### 3. Xcode Command Line Tools (se necessário)

```bash
xcode-select --install
```

---

## 📝 Durante o Setup

### Login Firebase

O comando `firebase login` vai:
1. Abrir seu navegador
2. Pedir para fazer login na conta Google
3. Autorizar Firebase CLI
4. Voltar para o terminal automaticamente

### Configurar Secrets

**OPENAI_API_KEY:**
```
Digite ou cole sua chave:
sk-proj-... [ENTER]
```

**ADMIN_PASSWORD:**
```
Digite a senha:
v1ng1t3x [ENTER]
```

### Deploy

O deploy leva ~3-5 minutos:
- Functions: ~2min
- Hosting: ~1min
- Índices: ~3min (tempo de ativação)

---

## ✅ Verificar se Funcionou

### 1. Abrir Cliente

```bash
open https://agenda-44f53.web.app/
```

Deve abrir no navegador Safari/Chrome.

### 2. Abrir Admin

```bash
open https://agenda-44f53.web.app/admin.html
```

Login com senha: `v1ng1t3x`

### 3. Teste Manual

**Cliente:**
- Escolha "Pedir Amostras"
- Digite uma mensagem
- IA deve responder
- Botão WhatsApp deve aparecer

**Admin:**
- Fila deve carregar (sem erro 500)
- Clique em "Configurações"
- Preencha números WhatsApp
- Clique "Salvar"

---

## 🐛 Problemas Comuns no Mac

### Erro: "firebase: command not found"

**Solução:**
```bash
# Instalar Firebase CLI
sudo npm install -g firebase-tools

# Se der erro de permissão:
sudo chown -R $USER /usr/local/lib/node_modules
npm install -g firebase-tools
```

### Erro: "permission denied" ao executar script

**Solução:**
```bash
chmod +x setup-mac.sh
./setup-mac.sh
```

### Erro: "Cannot find module"

**Solução:**
```bash
cd functions
rm -rf node_modules package-lock.json
npm install
cd ..
firebase deploy
```

### Admin erro 500 na fila

**Causa:** Índices Firestore ainda não ativos

**Solução:**
```bash
# Aguarde mais 2-3 minutos
# OU force recriação:
firebase deploy --only firestore:indexes
```

### Firewall/Antivirus bloqueando

**Solução:**
```bash
# Permitir conexões do Node e Firebase CLI
# Em: Preferências do Sistema → Segurança → Firewall
```

---

## 📂 Estrutura no Mac

```
/Users/rafaelolival/Desktop/
└── VINGI CHAT E SITE/
    └── vingi-complete/
        ├── functions/           # Backend
        ├── vingi-app/          # Frontend
        ├── firebase.json       # Config Firebase
        ├── setup-mac.sh        # Script de setup
        └── SETUP_MAC.md        # Este arquivo
```

---

## 🔄 Atualizar Depois de Mudanças

Se você modificar código:

```bash
cd "/Users/rafaelolival/Desktop/VINGI CHAT E SITE/vingi-complete"

# Atualizar apenas functions
firebase deploy --only functions

# Atualizar apenas frontend
firebase deploy --only hosting

# Atualizar tudo
firebase deploy
```

---

## 🌐 Abrir URLs Rapidamente

Adicione ao `.zshrc` ou `.bash_profile`:

```bash
# Atalhos Vingi
alias vingi-cliente="open https://agenda-44f53.web.app/"
alias vingi-admin="open https://agenda-44f53.web.app/admin.html"
alias vingi-console="open https://console.firebase.google.com/project/agenda-44f53"
alias vingi-cd="cd '/Users/rafaelolival/Desktop/VINGI CHAT E SITE/vingi-complete'"
```

Depois:
```bash
source ~/.zshrc  # ou ~/.bash_profile
vingi-cd         # Vai para a pasta
vingi-admin      # Abre admin
```

---

## 📊 Monitorar no Mac

### Ver Logs em Tempo Real

```bash
firebase functions:log --follow
```

### Ver Logs no Console Firebase

```bash
open https://console.firebase.google.com/project/agenda-44f53/functions/logs
```

### Verificar Índices Firestore

```bash
open https://console.firebase.google.com/project/agenda-44f53/firestore/indexes
```

---

## 💡 Dicas Mac

### Terminal Melhor (iTerm2)

```bash
brew install --cask iterm2
```

### Node Version Manager (nvm)

```bash
# Instalar nvm
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.39.0/install.sh | bash

# Instalar Node 20
nvm install 20
nvm use 20
```

### VS Code para Editar

```bash
brew install --cask visual-studio-code
code "/Users/rafaelolival/Desktop/VINGI CHAT E SITE/vingi-complete"
```

---

## ✅ Checklist Completo

- [ ] Node.js 20+ instalado
- [ ] Firebase CLI instalado
- [ ] Login Firebase feito
- [ ] Script `setup-mac.sh` executado
- [ ] Aguardado 3 minutos
- [ ] Cliente abre sem erros
- [ ] IA responde no chat
- [ ] Admin login funciona (v1ng1t3x)
- [ ] Fila carrega sem erro 500
- [ ] Configurações WhatsApp funcionam
- [ ] Botão WhatsApp aparece e funciona

---

## 🎉 Pronto!

Sistema configurado e funcionando no Mac!

**Próximos Passos:**
1. Configurar números WhatsApp no admin
2. Testar conversa com IA
3. Testar botão WhatsApp
4. Treinar equipe no uso do admin

---

**Suporte:** Consulte `SOLUCAO_PROBLEMAS.md` para troubleshooting detalhado.
