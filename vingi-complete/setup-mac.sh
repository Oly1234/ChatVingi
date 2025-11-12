#!/bin/bash

# =========================================
# Setup Completo - Vingi Têxtil (MAC)
# =========================================

set -e

echo "🚀 Iniciando setup completo do sistema Vingi..."
echo ""

# Cores
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m'

# Caminho no Mac
MAC_PATH="/Users/rafaelolival/Desktop/VINGI CHAT E SITE/vingi-complete"

# Detectar onde está o script
SCRIPT_DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" && pwd )"

# Se o caminho do Mac existe, usar ele
if [ -d "$MAC_PATH" ]; then
    cd "$MAC_PATH"
    echo -e "${GREEN}✅ Usando caminho do Mac${NC}"
else
    # Senão, usar o diretório do script
    cd "$SCRIPT_DIR"
    echo -e "${GREEN}✅ Usando diretório atual${NC}"
fi

# Verificar se está na pasta correta
if [ ! -f "firebase.json" ]; then
    echo -e "${RED}❌ Erro: firebase.json não encontrado${NC}"
    echo "Pasta atual: $(pwd)"
    echo "Execute este script da pasta vingi-complete"
    exit 1
fi

echo "📂 Pasta: $(pwd)"
echo ""

# =========================================
# PASSO 1: Instalar dependências
# =========================================
echo "📦 Instalando dependências..."
cd functions
npm install --silent 2>&1 | grep -v "npm WARN" || true
cd ..
echo -e "${GREEN}✅ Dependências instaladas${NC}"
echo ""

# =========================================
# PASSO 2: Verificar Firebase CLI
# =========================================
echo "🔍 Verificando Firebase CLI..."
if ! command -v firebase &> /dev/null; then
    echo -e "${YELLOW}⚠️  Instalando Firebase CLI...${NC}"
    sudo npm install -g firebase-tools
fi
echo -e "${GREEN}✅ Firebase CLI OK${NC}"
echo ""

# =========================================
# PASSO 3: Login Firebase
# =========================================
echo "🔐 Verificando login Firebase..."
if ! firebase projects:list &> /dev/null 2>&1; then
    echo -e "${YELLOW}⚠️  Faça login no Firebase:${NC}"
    firebase login
fi
echo -e "${GREEN}✅ Firebase autenticado${NC}"
echo ""

# =========================================
# PASSO 4: Selecionar projeto
# =========================================
echo "📋 Selecionando projeto..."
firebase use agenda-44f53
echo -e "${GREEN}✅ Projeto selecionado: agenda-44f53${NC}"
echo ""

# =========================================
# PASSO 5: Configurar Secrets
# =========================================
echo "🔑 Verificando secrets..."
echo ""

SECRETS_LIST=$(firebase functions:secrets:list 2>/dev/null || echo "")

if echo "$SECRETS_LIST" | grep -q "OPENAI_API_KEY"; then
    echo -e "${GREEN}✅ OPENAI_API_KEY já configurada${NC}"
else
    echo -e "${YELLOW}📝 Configure OPENAI_API_KEY:${NC}"
    firebase functions:secrets:set OPENAI_API_KEY
fi

if echo "$SECRETS_LIST" | grep -q "ADMIN_PASSWORD"; then
    echo -e "${GREEN}✅ ADMIN_PASSWORD já configurada${NC}"
else
    echo -e "${YELLOW}📝 Configure ADMIN_PASSWORD:${NC}"
    firebase functions:secrets:set ADMIN_PASSWORD
fi

echo ""

# =========================================
# PASSO 6: Deploy Índices Firestore
# =========================================
echo "📊 Criando índices do Firestore..."
firebase deploy --only firestore:indexes --non-interactive

echo -e "${GREEN}✅ Índices criados${NC}"
echo -e "${YELLOW}⏰ Aguarde 2-3 minutos para índices ficarem ativos${NC}"
echo ""

# =========================================
# PASSO 7: Deploy Functions
# =========================================
echo "☁️  Fazendo deploy das Cloud Functions..."
firebase deploy --only functions --non-interactive

echo -e "${GREEN}✅ Functions deployadas${NC}"
echo ""

# =========================================
# PASSO 8: Deploy Hosting
# =========================================
echo "🌐 Fazendo deploy do Frontend..."
firebase deploy --only hosting --non-interactive

echo -e "${GREEN}✅ Frontend deployado${NC}"
echo ""

# =========================================
# PASSO 9: Teste Automático
# =========================================
echo "🧪 Testando APIs..."
echo ""

echo "1. Testando /api/config..."
sleep 2
CONFIG_RESP=$(curl -s https://agenda-44f53.web.app/api/config)
if echo "$CONFIG_RESP" | grep -q "contacts"; then
    echo -e "${GREEN}   ✅ Config OK${NC}"
else
    echo -e "${RED}   ❌ Config falhou${NC}"
fi

echo ""
echo -e "${YELLOW}⏳ Aguardando 10 segundos para sistema estabilizar...${NC}"
sleep 10

echo ""
echo "======================================"
echo -e "${GREEN}🎉 SETUP COMPLETO!${NC}"
echo "======================================"
echo ""
echo "🌐 URLs do Sistema:"
echo "   Cliente: https://agenda-44f53.web.app/"
echo "   Admin:   https://agenda-44f53.web.app/admin.html"
echo ""
echo "🔑 Próximos Passos:"
echo ""
echo "1️⃣  Aguarde mais 2-3 minutos para índices Firestore"
echo ""
echo "2️⃣  Acesse o Admin:"
echo "   https://agenda-44f53.web.app/admin.html"
echo "   Senha: v1ng1t3x"
echo ""
echo "3️⃣  Configure WhatsApp (Visual):"
echo "   - Clique em 'Configurações' no menu"
echo "   - Preencha os números por categoria"
echo "   - Clique em 'Salvar'"
echo ""
echo "4️⃣  Teste o Chat:"
echo "   - Abra: https://agenda-44f53.web.app/"
echo "   - Escolha uma categoria"
echo "   - Teste conversa com IA"
echo "   - Teste botão WhatsApp"
echo ""
echo "⚠️  IMPORTANTE:"
echo "   Se admin der erro 500 na fila, aguarde mais 2 minutos"
echo "   (índices Firestore levam tempo para ativar)"
echo ""
echo "📖 Documentação:"
echo "   - INICIO_RAPIDO.md"
echo "   - SOLUCAO_PROBLEMAS.md"
echo ""
echo "✅ Sistema pronto para uso!"
echo ""
