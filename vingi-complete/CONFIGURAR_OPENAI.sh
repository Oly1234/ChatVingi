#!/bin/bash

echo "╔═══════════════════════════════════════════════════╗"
echo "║   🔑 CONFIGURAR CHAVE OPENAI - Vingi Têxtil     ║"
echo "╚═══════════════════════════════════════════════════╝"
echo ""

# Cores
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
BLUE='\033[0;34m'
NC='\033[0m'

echo -e "${YELLOW}Este script vai te ajudar a configurar a chave OpenAI${NC}"
echo ""

# Verificar se está na pasta correta
if [ ! -f "functions/app.js" ]; then
    echo -e "${RED}❌ Erro: Execute este script de dentro de /app/vingi-complete/${NC}"
    exit 1
fi

echo "Você tem 3 opções para configurar a chave OpenAI:"
echo ""
echo "1) Variável de Ambiente (temporário, para testes locais)"
echo "2) Firebase Config (produção, recomendado)"
echo "3) Hardcode no app.js (só para debug, NÃO usar em produção)"
echo ""
read -p "Escolha uma opção (1, 2 ou 3): " OPCAO

case $OPCAO in
    1)
        echo ""
        echo -e "${BLUE}📝 Opção 1: Variável de Ambiente${NC}"
        echo ""
        read -p "Cole sua chave OpenAI: " OPENAI_KEY
        
        if [ -z "$OPENAI_KEY" ]; then
            echo -e "${RED}❌ Chave não pode ser vazia!${NC}"
            exit 1
        fi
        
        echo ""
        echo -e "${YELLOW}Execute este comando no seu terminal:${NC}"
        echo ""
        echo "export OPENAI_API_KEY=\"$OPENAI_KEY\""
        echo ""
        echo "Depois, rode o backend:"
        echo "firebase emulators:start"
        echo ""
        
        # Salvar em arquivo .env
        echo "OPENAI_API_KEY=$OPENAI_KEY" > functions/.env
        echo -e "${GREEN}✅ Salvo também em functions/.env${NC}"
        ;;
        
    2)
        echo ""
        echo -e "${BLUE}📝 Opção 2: Firebase Config (Produção)${NC}"
        echo ""
        read -p "Cole sua chave OpenAI: " OPENAI_KEY
        
        if [ -z "$OPENAI_KEY" ]; then
            echo -e "${RED}❌ Chave não pode ser vazia!${NC}"
            exit 1
        fi
        
        echo ""
        echo -e "${YELLOW}Configurando no Firebase...${NC}"
        firebase functions:config:set openai.key="$OPENAI_KEY"
        
        if [ $? -eq 0 ]; then
            echo -e "${GREEN}✅ Chave configurada com sucesso!${NC}"
            echo ""
            echo "Para usar, faça deploy:"
            echo "firebase deploy --only functions"
        else
            echo -e "${RED}❌ Erro ao configurar. Verifique se está logado:${NC}"
            echo "firebase login"
        fi
        ;;
        
    3)
        echo ""
        echo -e "${RED}⚠️  ATENÇÃO: Esta opção é só para DEBUG!${NC}"
        echo -e "${RED}NÃO deixe a chave hardcoded em produção!${NC}"
        echo ""
        read -p "Cole sua chave OpenAI: " OPENAI_KEY
        
        if [ -z "$OPENAI_KEY" ]; then
            echo -e "${RED}❌ Chave não pode ser vazia!${NC}"
            exit 1
        fi
        
        # Fazer backup
        cp functions/app.js functions/app.js.backup
        echo -e "${GREEN}✅ Backup criado: functions/app.js.backup${NC}"
        
        # Adicionar chave no início do arquivo
        echo ""
        echo -e "${YELLOW}Adicionando chave temporária no app.js...${NC}"
        
        # Procurar pela linha que define openaiKey
        LINE_NUM=$(grep -n "const openaiKey" functions/app.js | head -1 | cut -d: -f1)
        
        if [ ! -z "$LINE_NUM" ]; then
            # Substituir a linha
            sed -i "${LINE_NUM}s/.*/const openaiKey = \"$OPENAI_KEY\"; \/\/ TEMPORÁRIO - REMOVER ANTES DE DEPLOY/" functions/app.js
            echo -e "${GREEN}✅ Chave adicionada no app.js (linha $LINE_NUM)${NC}"
            echo ""
            echo -e "${RED}⚠️  LEMBRE-SE DE REMOVER ANTES DO DEPLOY!${NC}"
            echo ""
            echo "Para restaurar o original:"
            echo "cp functions/app.js.backup functions/app.js"
        else
            echo -e "${RED}❌ Não encontrei a linha com 'const openaiKey'${NC}"
        fi
        ;;
        
    *)
        echo -e "${RED}❌ Opção inválida!${NC}"
        exit 1
        ;;
esac

echo ""
echo "╔═══════════════════════════════════════════════════╗"
echo "║              ✅ CONFIGURAÇÃO COMPLETA             ║"
echo "╚═══════════════════════════════════════════════════╝"
echo ""
