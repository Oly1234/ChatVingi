#!/bin/bash

# ==========================================
# DEPLOY VINGI TÊXTIL - COMANDOS SIMPLES
# ==========================================

echo "╔════════════════════════════════════════╗"
echo "║   🚀 DEPLOY SISTEMA VINGI TÊXTIL      ║"
echo "╚════════════════════════════════════════╝"
echo ""

# Verificar se está na pasta correta
CURRENT_DIR=$(basename "$PWD")
if [ "$CURRENT_DIR" != "vingi-complete" ]; then
    echo "⚠️  Você não está na pasta vingi-complete!"
    echo "➡️  Execute: cd /app/vingi-complete"
    echo ""
    exit 1
fi

echo "✅ Você está na pasta correta: vingi-complete"
echo ""

# ==========================================
# VERIFICAÇÕES
# ==========================================

echo "🔍 Verificando estrutura..."
echo ""

# Verificar functions/
if [ -d "functions" ]; then
    echo "✅ Pasta functions/ encontrada"
else
    echo "❌ Pasta functions/ NÃO encontrada!"
    exit 1
fi

# Verificar frontend
if [ -d "vingi-app/public" ]; then
    echo "✅ Pasta vingi-app/public/ encontrada"
else
    echo "❌ Pasta vingi-app/public/ NÃO encontrada!"
    exit 1
fi

# Verificar arquivos modernos
if [ -f "vingi-app/public/index.html" ] && [ -f "vingi-app/public/admin.html" ]; then
    echo "✅ Arquivos HTML modernos presentes"
else
    echo "❌ Arquivos HTML não encontrados!"
    exit 1
fi

if [ -f "functions/app.js" ]; then
    echo "✅ Backend app.js presente"
    
    # Verificar se tem handoff
    if grep -q "POST /api/chat/handoff" functions/app.js; then
        echo "✅ APIs de handoff integradas no backend"
    else
        echo "⚠️  APIs de handoff não encontradas no backend"
    fi
else
    echo "❌ Backend app.js não encontrado!"
    exit 1
fi

echo ""
echo "╔════════════════════════════════════════╗"
echo "║  ✅ ESTRUTURA VERIFICADA COM SUCESSO  ║"
echo "╚════════════════════════════════════════╝"
echo ""

# ==========================================
# INSTALAÇÃO DE DEPENDÊNCIAS
# ==========================================

echo "📦 Verificando dependências..."
echo ""

cd functions

if [ -d "node_modules" ]; then
    echo "✅ node_modules já existe"
    echo "➡️  Verificando se precisa atualizar..."
    npm install
else
    echo "⚠️  node_modules não encontrado"
    echo "➡️  Instalando dependências..."
    npm install
fi

cd ..

echo ""
echo "✅ Dependências verificadas!"
echo ""

# ==========================================
# VERIFICAR FIREBASE CLI
# ==========================================

echo "🔍 Verificando Firebase CLI..."
echo ""

if command -v firebase &> /dev/null; then
    FIREBASE_VERSION=$(firebase --version)
    echo "✅ Firebase CLI instalado: $FIREBASE_VERSION"
else
    echo "❌ Firebase CLI não encontrado!"
    echo ""
    echo "➡️  Para instalar, execute:"
    echo "    npm install -g firebase-tools"
    echo ""
    exit 1
fi

echo ""

# ==========================================
# INSTRUÇÕES FINAIS
# ==========================================

echo "╔════════════════════════════════════════╗"
echo "║       🎯 PRÓXIMOS PASSOS              ║"
echo "╚════════════════════════════════════════╝"
echo ""
echo "Tudo verificado! Agora execute:"
echo ""
echo "1️⃣  Login no Firebase (se necessário):"
echo "    firebase login"
echo ""
echo "2️⃣  Selecionar projeto:"
echo "    firebase use agenda-44f53"
echo ""
echo "3️⃣  Configurar secrets obrigatórios:"
echo "    firebase functions:secrets:set OPENAI_API_KEY"
echo "    firebase functions:secrets:set ADMIN_PASSWORD"
echo "    # (Opcional) firebase functions:secrets:set VAPID_PUBLIC_KEY"
echo "    # (Opcional) firebase functions:secrets:set VAPID_PRIVATE_KEY"
echo ""
echo "4️⃣  FAZER DEPLOY:"
echo "    firebase deploy"
echo ""
echo "    OU deploy separado:"
echo "    firebase deploy --only functions    (só backend)"
echo "    firebase deploy --only hosting      (só frontend)"
echo ""
echo "╔════════════════════════════════════════╗"
echo "║    📍 URLs APÓS O DEPLOY              ║"
echo "╚════════════════════════════════════════╝"
echo ""
echo "Cliente: https://agenda-44f53.web.app/"
echo "Admin:   https://agenda-44f53.web.app/admin.html"
echo ""
echo "🎉 Boa sorte com o deploy!"
echo ""
