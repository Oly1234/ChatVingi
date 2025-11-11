#!/bin/bash

# ==========================================
# SCRIPT DE DEPLOY - Sistema Vingi Têxtil
# ==========================================

echo "======================================"
echo "🚀 PREPARANDO DEPLOY DO SISTEMA VINGI"
echo "======================================"
echo ""

# Cores
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m'

# ==========================================
# PASSO 1: COPIAR ARQUIVOS MODERNIZADOS
# ==========================================
echo -e "${YELLOW}📦 PASSO 1: Copiando arquivos modernizados...${NC}"

# Copiar frontend modernizado
echo "Copiando index.html..."
cp /app/frontend/public/index.html /app/vingi-complete/vingi-app/public/index.html

echo "Copiando admin.html..."
cp /app/frontend/public/admin.html /app/vingi-complete/vingi-app/public/admin.html

echo "Copiando style-modern.css..."
cp /app/frontend/public/style-modern.css /app/vingi-complete/vingi-app/public/style-modern.css

echo "Copiando admin-modern.css..."
cp /app/frontend/public/admin-modern.css /app/vingi-complete/vingi-app/public/admin-modern.css

echo "Copiando script-modern.js..."
cp /app/frontend/public/script-modern.js /app/vingi-complete/vingi-app/public/script-modern.js

echo "Copiando admin-modern.js..."
cp /app/frontend/public/admin-modern.js /app/vingi-complete/vingi-app/public/admin-modern.js

echo "Copiando service-worker.js..."
cp /app/frontend/public/service-worker.js /app/vingi-complete/vingi-app/public/service-worker.js

echo "Copiando manifest.json..."
cp /app/frontend/public/manifest.json /app/vingi-complete/vingi-app/public/manifest.json

# Copiar backend integrado
echo "Copiando app.js integrado..."
cp /app/backend/firebase_functions/app.js /app/vingi-complete/functions/app.js

echo -e "${GREEN}✅ Arquivos copiados com sucesso!${NC}"
echo ""

# ==========================================
# PASSO 2: VERIFICAR NODE_MODULES
# ==========================================
echo -e "${YELLOW}📦 PASSO 2: Verificando dependências...${NC}"

cd /app/vingi-complete/functions

if [ -d "node_modules" ]; then
    echo -e "${GREEN}✅ node_modules já existe${NC}"
else
    echo -e "${RED}⚠️  node_modules não encontrado. Será necessário instalar.${NC}"
fi

# Verificar package.json
if [ -f "package.json" ]; then
    echo -e "${GREEN}✅ package.json encontrado${NC}"
    echo ""
    echo "Dependências no package.json:"
    cat package.json | grep -A 20 '"dependencies"'
else
    echo -e "${RED}❌ package.json não encontrado!${NC}"
fi

echo ""

# ==========================================
# PASSO 3: LISTAR ARQUIVOS FINAIS
# ==========================================
echo -e "${YELLOW}📋 PASSO 3: Verificando estrutura final...${NC}"
echo ""

echo "Frontend (/app/vingi-complete/vingi-app/public/):"
ls -lh /app/vingi-complete/vingi-app/public/*.html 2>/dev/null | awk '{print "  " $9}'
ls -lh /app/vingi-complete/vingi-app/public/*.css 2>/dev/null | grep modern | awk '{print "  " $9}'
ls -lh /app/vingi-complete/vingi-app/public/*.js 2>/dev/null | grep -E "(script-modern|admin-modern|service-worker)" | awk '{print "  " $9}'
ls -lh /app/vingi-complete/vingi-app/public/manifest.json 2>/dev/null | awk '{print "  " $9}'

echo ""
echo "Backend (/app/vingi-complete/functions/):"
ls -lh /app/vingi-complete/functions/app.js 2>/dev/null | awk '{print "  " $9}'
ls -lh /app/vingi-complete/functions/package.json 2>/dev/null | awk '{print "  " $9}'

echo ""
echo -e "${GREEN}✅ Preparação concluída!${NC}"
echo ""

# ==========================================
# PASSO 4: PRÓXIMAS AÇÕES
# ==========================================
echo "======================================"
echo "📝 PRÓXIMOS PASSOS PARA DEPLOY:"
echo "======================================"
echo ""
echo "1️⃣  Instalar dependências (se necessário):"
echo "    cd /app/vingi-complete/functions"
echo "    npm install"
echo ""
echo "2️⃣  Verificar Firebase CLI:"
echo "    firebase --version"
echo ""
echo "3️⃣  Login no Firebase:"
echo "    firebase login"
echo ""
echo "4️⃣  Selecionar projeto:"
echo "    cd /app/vingi-complete"
echo "    firebase use agenda-44f53"
echo ""
echo "5️⃣  Fazer deploy:"
echo "    firebase deploy"
echo ""
echo "    Ou deploy específico:"
echo "    firebase deploy --only functions"
echo "    firebase deploy --only hosting"
echo ""
echo "======================================"
echo "📚 DOCUMENTAÇÃO:"
echo "======================================"
echo ""
echo "Guia completo: cat /app/DEPLOY_INSTRUCTIONS.md"
echo "Checklist:     cat /app/CHECKLIST_FINAL.md"
echo "Testar APIs:   bash /app/test_apis.sh"
echo ""

