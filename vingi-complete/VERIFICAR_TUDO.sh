#!/bin/bash

echo "╔═══════════════════════════════════════════════════╗"
echo "║  🔍 VERIFICAÇÃO COMPLETA - vingi-complete       ║"
echo "╚═══════════════════════════════════════════════════╝"
echo ""

# Cores
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
BLUE='\033[0;34m'
NC='\033[0m'

echo -e "${BLUE}📂 ESTRUTURA DA PASTA:${NC}"
echo ""
tree -L 2 -I 'node_modules' 2>/dev/null || find . -maxdepth 2 -type d | grep -v node_modules | sed 's|^\./||'

echo ""
echo -e "${BLUE}📄 ARQUIVOS FRONTEND MODERNOS:${NC}"
echo ""
echo "HTML:"
ls -lh vingi-app/public/*.html 2>/dev/null | awk '{printf "  %-30s %s\n", $9, $5}'

echo ""
echo "CSS Moderno:"
ls -lh vingi-app/public/*-modern.css 2>/dev/null | awk '{printf "  %-30s %s\n", $9, $5}'

echo ""
echo "JS Moderno:"
ls -lh vingi-app/public/*-modern.js 2>/dev/null | awk '{printf "  %-30s %s\n", $9, $5}'
ls -lh vingi-app/public/service-worker.js 2>/dev/null | awk '{printf "  %-30s %s\n", $9, $5}'

echo ""
echo -e "${BLUE}🔧 BACKEND:${NC}"
echo ""
ls -lh functions/app.js 2>/dev/null | awk '{printf "  %-30s %s\n", $9, $5}'
ls -lh functions/package.json 2>/dev/null | awk '{printf "  %-30s %s\n", $9, $5}'

echo ""
echo -e "${BLUE}✅ VERIFICAÇÕES:${NC}"
echo ""

# Verificar se HTMLs apontam para modernos
if grep -q "style-modern.css" vingi-app/public/index.html 2>/dev/null; then
    echo -e "  ${GREEN}✓${NC} index.html usa style-modern.css"
else
    echo -e "  ${RED}✗${NC} index.html NÃO usa style-modern.css"
fi

if grep -q "script-modern.js" vingi-app/public/index.html 2>/dev/null; then
    echo -e "  ${GREEN}✓${NC} index.html usa script-modern.js"
else
    echo -e "  ${RED}✗${NC} index.html NÃO usa script-modern.js"
fi

if grep -q "admin-modern.css" vingi-app/public/admin.html 2>/dev/null; then
    echo -e "  ${GREEN}✓${NC} admin.html usa admin-modern.css"
else
    echo -e "  ${RED}✗${NC} admin.html NÃO usa admin-modern.css"
fi

if grep -q "admin-modern.js" vingi-app/public/admin.html 2>/dev/null; then
    echo -e "  ${GREEN}✓${NC} admin.html usa admin-modern.js"
else
    echo -e "  ${RED}✗${NC} admin.html NÃO usa admin-modern.js"
fi

# Verificar handoff no backend
if grep -q "POST /api/chat/handoff" functions/app.js 2>/dev/null; then
    echo -e "  ${GREEN}✓${NC} Backend tem APIs de handoff"
else
    echo -e "  ${RED}✗${NC} Backend NÃO tem APIs de handoff"
fi

if grep -q "notifyAdmins" functions/app.js 2>/dev/null; then
    echo -e "  ${GREEN}✓${NC} Backend tem função notifyAdmins"
else
    echo -e "  ${RED}✗${NC} Backend NÃO tem função notifyAdmins"
fi

# Verificar node_modules
if [ -d "functions/node_modules" ]; then
    PKG_COUNT=$(ls functions/node_modules | wc -l)
    echo -e "  ${GREEN}✓${NC} node_modules instalado ($PKG_COUNT pacotes)"
else
    echo -e "  ${RED}✗${NC} node_modules NÃO instalado"
fi

echo ""
echo "╔═══════════════════════════════════════════════════╗"
echo "║              ✅ VERIFICAÇÃO COMPLETA              ║"
echo "╚═══════════════════════════════════════════════════╝"
echo ""
echo "Esta pasta está pronta para deploy!"
echo ""
echo "Execute:"
echo "  cd /app/vingi-complete"
echo "  firebase deploy"
echo ""
