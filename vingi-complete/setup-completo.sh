#!/bin/bash

# =========================================
# Setup Completo - Vingi Têxtil
# =========================================

set -e

echo "🚀 Iniciando setup completo do sistema Vingi..."
echo ""

# Cores
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m'

# Verificar pasta
if [ ! -f "firebase.json" ]; then
    echo -e "${RED}❌ Execute da pasta /app/vingi-complete${NC}"
    exit 1
fi

# =========================================
# PASSO 1: Instalar dependências
# =========================================
echo "📦 Instalando dependências..."
cd functions
npm install --silent
cd ..
echo -e "${GREEN}✅ Dependências instaladas${NC}"
echo ""

# =========================================
# PASSO 2: Verificar Firebase CLI
# =========================================
echo "🔍 Verificando Firebase CLI..."
if ! command -v firebase &> /dev/null; then
    echo -e "${YELLOW}⚠️  Instalando Firebase CLI...${NC}"
    npm install -g firebase-tools --silent
fi
echo -e "${GREEN}✅ Firebase CLI OK${NC}"
echo ""

# =========================================
# PASSO 3: Login Firebase
# =========================================
echo "🔐 Verificando login Firebase..."
if ! firebase projects:list &> /dev/null; then
    echo -e "${YELLOW}⚠️  Faça login no Firebase:${NC}"
    firebase login
fi
echo -e "${GREEN}✅ Firebase autenticado${NC}"
echo ""

# =========================================
# PASSO 4: Configurar Secrets
# =========================================
echo "🔑 Configurando secrets..."
echo ""

# Verificar se já existem
SECRETS_EXIST=$(firebase functions:secrets:list 2>/dev/null | grep -E "OPENAI_API_KEY|ADMIN_PASSWORD" || echo "")

if [ -z "$SECRETS_EXIST" ]; then
    echo -e "${YELLOW}📝 Configure as secrets:${NC}"
    echo ""
    
    echo "1️⃣  OPENAI_API_KEY:"
    firebase functions:secrets:set OPENAI_API_KEY
    
    echo ""
    echo "2️⃣  ADMIN_PASSWORD:"
    firebase functions:secrets:set ADMIN_PASSWORD
else
    echo -e "${GREEN}✅ Secrets já configuradas${NC}"
fi
echo ""

# =========================================
# PASSO 5: Deploy Índices Firestore
# =========================================
echo "📊 Criando índices do Firestore..."
firebase deploy --only firestore:indexes --non-interactive

echo -e "${GREEN}✅ Índices criados (aguarde 2-3min para ficarem ativos)${NC}"
echo ""

# =========================================
# PASSO 6: Deploy Functions
# =========================================
echo "☁️  Fazendo deploy das Cloud Functions..."
firebase deploy --only functions --non-interactive

echo -e "${GREEN}✅ Functions deployadas${NC}"
echo ""

# =========================================
# PASSO 7: Deploy Hosting
# =========================================
echo "🌐 Fazendo deploy do Frontend..."
firebase deploy --only hosting --non-interactive

echo -e "${GREEN}✅ Frontend deployado${NC}"
echo ""

# =========================================
# PASSO 8: Teste Automático
# =========================================
echo "🧪 Testando APIs..."
echo ""

# Testar config
echo "1. Testando /api/config..."
CONFIG_RESP=$(curl -s https://agenda-44f53.web.app/api/config)
if echo "$CONFIG_RESP" | grep -q "contacts"; then
    echo -e "${GREEN}   ✅ Config OK${NC}"
else
    echo -e "${RED}   ❌ Config falhou${NC}"
fi

# Aguardar índices (se necessário)
echo ""
echo -e "${YELLOW}⏳ Aguardando 10 segundos para índices ficarem ativos...${NC}"
sleep 10

# Testar queue (precisa de senha)
echo ""
echo "2. Testando /api/chat/queue (admin)..."
echo "   (Teste manual: https://agenda-44f53.web.app/admin.html)"

echo ""
echo "======================================"
echo -e "${GREEN}🎉 SETUP COMPLETO!${NC}"
echo "======================================"
echo ""
echo "🌐 URLs:"
echo "   Cliente: https://agenda-44f53.web.app/"
echo "   Admin:   https://agenda-44f53.web.app/admin.html"
echo ""
echo "🔑 Credenciais:"
echo "   Senha Admin: (configurada no passo 4)"
echo ""
echo "📝 Próximos Passos:"
echo "   1. Configure números WhatsApp em functions/app.js"
echo "   2. Redeploy: firebase deploy --only functions"
echo "   3. Teste o sistema completo"
echo ""
echo "⏰ IMPORTANTE: Índices Firestore levam 2-3 minutos para ficarem ativos."
echo "   Se admin der erro 500, aguarde mais um pouco."
echo ""
