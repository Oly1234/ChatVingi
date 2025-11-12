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
echo "1) Atualizar functions/.env (uso local/emulador)"
echo "2) Salvar no Firebase Secret Manager (produção)"
echo "3) Cancelar"
echo ""
read -p "Escolha uma opção (1, 2 ou 3): " OPCAO

case $OPCAO in
    1)
        echo ""
        echo -e "${BLUE}📝 Opção 1: Atualizar .env local${NC}"
        echo ""
        read -p "Cole sua chave OpenAI: " OPENAI_KEY
        
        if [ -z "$OPENAI_KEY" ]; then
            echo -e "${RED}❌ Chave não pode ser vazia!${NC}"
            exit 1
        fi
        
        ENV_FILE="functions/.env"
        touch "$ENV_FILE"
        TMP_FILE=$(mktemp)
        if grep -q "^OPENAI_API_KEY=" "$ENV_FILE"; then
            sed "s/^OPENAI_API_KEY=.*/OPENAI_API_KEY=$OPENAI_KEY/" "$ENV_FILE" > "$TMP_FILE"
        else
            cat "$ENV_FILE" > "$TMP_FILE"
            echo "OPENAI_API_KEY=$OPENAI_KEY" >> "$TMP_FILE"
        fi
        mv "$TMP_FILE" "$ENV_FILE"
        
        echo -e "${GREEN}✅ Chave salva em functions/.env${NC}"
        echo -e "${YELLOW}Durante esta sessão você também pode executar:${NC}"
        echo "export OPENAI_API_KEY=\"$OPENAI_KEY\""
        ;;
        
    2)
        echo ""
        echo -e "${BLUE}📝 Opção 2: Secret Manager (Produção)${NC}"
        echo ""
        read -p "Cole sua chave OpenAI: " OPENAI_KEY
        
        if [ -z "$OPENAI_KEY" ]; then
            echo -e "${RED}❌ Chave não pode ser vazia!${NC}"
            exit 1
        fi
        
        echo ""
        echo -e "${YELLOW}Configurando no Firebase...${NC}"
        echo -n "$OPENAI_KEY" | firebase functions:secrets:set OPENAI_API_KEY --data-file=-
        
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
        echo -e "${YELLOW}Operação cancelada.${NC}"
        exit 0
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
