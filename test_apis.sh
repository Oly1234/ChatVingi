#!/bin/bash

# Script de Teste das APIs do Sistema Vingi Têxtil
# Testa todas as rotas de handoff

echo "=========================================="
echo "🧪 TESTE DE APIS - Sistema Vingi Têxtil"
echo "=========================================="
echo ""

# Configuração
BASE_URL="http://localhost:8001"
ADMIN_PASS="sua-senha-admin-aqui"
TEST_SESSION_ID="test-$(date +%s)"

echo "📍 Base URL: $BASE_URL"
echo "🔑 Session ID: $TEST_SESSION_ID"
echo ""

# Cores para output
GREEN='\033[0;32m'
RED='\033[0;31m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Função para testar endpoint
test_endpoint() {
    local method=$1
    local endpoint=$2
    local data=$3
    local expect_code=$4
    local desc=$5
    
    echo -n "Testing $method $endpoint ... "
    
    if [ "$method" == "GET" ]; then
        response=$(curl -s -w "\n%{http_code}" -X GET "$BASE_URL$endpoint" \
            -H "x-admin-pass: $ADMIN_PASS" 2>&1)
    else
        response=$(curl -s -w "\n%{http_code}" -X POST "$BASE_URL$endpoint" \
            -H "Content-Type: application/json" \
            -H "x-admin-pass: $ADMIN_PASS" \
            -d "$data" 2>&1)
    fi
    
    http_code=$(echo "$response" | tail -n1)
    body=$(echo "$response" | head -n -1)
    
    if [ "$http_code" == "$expect_code" ]; then
        echo -e "${GREEN}✓ OK${NC} (HTTP $http_code)"
        echo "   Response: $body" | head -c 100
        echo ""
    else
        echo -e "${RED}✗ FAIL${NC} (Expected $expect_code, got $http_code)"
        echo "   Response: $body"
        echo ""
    fi
}

echo "=========================================="
echo "1️⃣  Testando Config"
echo "=========================================="
test_endpoint "GET" "/api/config" "" "200" "Buscar configurações"
echo ""

echo "=========================================="
echo "2️⃣  Testando Chat Básico"
echo "=========================================="
test_endpoint "POST" "/api/chat" '{
    "sessionId": "'"$TEST_SESSION_ID"'",
    "message": "iniciar",
    "meta": {
        "status": "new"
    }
}' "200" "Iniciar chat"
echo ""

echo "=========================================="
echo "3️⃣  Testando Handoff"
echo "=========================================="
test_endpoint "POST" "/api/chat/handoff" '{
    "sessionId": "'"$TEST_SESSION_ID"'",
    "category": "ATENDIMENTO",
    "meta": {
        "name": "João Teste",
        "whatsapp": "11987654321",
        "email": "joao@test.com"
    }
}' "200" "Solicitar handoff"
echo ""

echo "=========================================="
echo "4️⃣  Testando Fila (Admin)"
echo "=========================================="
test_endpoint "GET" "/api/chat/queue" "" "200" "Listar fila"
echo ""

echo "=========================================="
echo "5️⃣  Testando Assign (Admin)"
echo "=========================================="
test_endpoint "POST" "/api/chat/assign" '{
    "sessionId": "'"$TEST_SESSION_ID"'",
    "agentName": "Atendente Teste"
}' "200" "Assumir atendimento"
echo ""

echo "=========================================="
echo "6️⃣  Testando Envio de Mensagem"
echo "=========================================="
test_endpoint "POST" "/api/chat/send" '{
    "sessionId": "'"$TEST_SESSION_ID"'",
    "message": "Olá, como posso ajudar?",
    "role": "agent",
    "agentName": "Atendente Teste"
}' "200" "Enviar mensagem"
echo ""

echo "=========================================="
echo "7️⃣  Testando Polling de Mensagens"
echo "=========================================="
test_endpoint "GET" "/api/chat/messages/$TEST_SESSION_ID?since=0" "" "200" "Buscar mensagens"
echo ""

echo "=========================================="
echo "8️⃣  Testando Atendimentos Ativos (Admin)"
echo "=========================================="
test_endpoint "GET" "/api/chat/active" "" "200" "Listar ativos"
echo ""

echo "=========================================="
echo "9️⃣  Testando Pausar Chat (Admin)"
echo "=========================================="
test_endpoint "POST" "/api/chat/status" '{
    "sessionId": "'"$TEST_SESSION_ID"'",
    "status": "on_hold"
}' "200" "Pausar chat"
echo ""

echo "=========================================="
echo "🔟 Testando Finalizar Chat (Admin)"
echo "=========================================="
test_endpoint "POST" "/api/chat/status" '{
    "sessionId": "'"$TEST_SESSION_ID"'",
    "status": "resolved"
}' "200" "Finalizar chat"
echo ""

echo "=========================================="
echo "✅ TESTES CONCLUÍDOS"
echo "=========================================="
echo ""
echo "📊 Próximos passos:"
echo "   1. Verificar logs do backend"
echo "   2. Verificar dados no Firestore"
echo "   3. Testar interface web"
echo ""
echo "🌐 URLs para testar:"
echo "   Cliente: http://localhost:3000/"
echo "   Admin:   http://localhost:3000/admin.html"
echo ""
