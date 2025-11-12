# 🚀 Como rodar o atendimento localmente

Esta é a referência oficial para testar todo o sistema (hosting + functions) sem depender do deploy. Siga cada passo para evitar o erro 500 no `/api/chat` ou falhas no painel admin.

---

## 1. Pré-requisitos
- **Node.js 20** (`node -v` deve retornar 20.x)
- **Firebase CLI** (`npm install -g firebase-tools`)
- **Conta OpenAI** com chave ativa (`sk-proj-...`)

---

## 2. Configurar variáveis de ambiente
As Functions agora leem as credenciais exclusivamente de variáveis/Secrets. Para desenvolvimento local crie o arquivo `functions/.env` (lido automaticamente pelo emulador):

```bash
cd /app/vingi-complete/functions
cat <<'EOF' > .env
OPENAI_API_KEY=sk-proj-SUA-CHAVE-AQUI
ADMIN_PASSWORD=SenhaForte123
# Opcional (notificações push)
VAPID_PUBLIC_KEY=
VAPID_PRIVATE_KEY=
EOF
```

> Não faça commit deste arquivo. O `.gitignore` já evita isso.

Também é possível exportar manualmente:
```bash
export OPENAI_API_KEY="sk-proj-SUA-CHAVE-AQUI"
export ADMIN_PASSWORD="SenhaForte123"
```

---

## 3. Instalar dependências
```bash
cd /app/vingi-complete/functions
npm install
```

---

## 4. Rodar com os emuladores Firebase
Execute na raiz do projeto:
```bash
cd /app/vingi-complete
firebase emulators:start --only functions,hosting
```

URLs padrão:
- Hosting: `http://localhost:5000`
- Functions: `http://127.0.0.1:5001/agenda-44f53/us-central1/api`

Como o hosting é servido pelo mesmo emulador, não há necessidade de editar `script-modern.js` nem `admin-modern.js` — os fetchs `"/api/..."` continuarão funcionando.

---

## 5. Testes rápidos
```bash
# Config carregada?
curl http://127.0.0.1:5001/agenda-44f53/us-central1/api/config

# Chat respondendo?
curl -X POST http://127.0.0.1:5001/agenda-44f53/us-central1/api/chat \
  -H "Content-Type: application/json" \
  -d '{"sessionId":"debug","message":"oi","meta":{"status":"new"}}'
```

Se receber mensagem dizendo que a IA está indisponível, verifique a variável `OPENAI_API_KEY`.

---

## 6. Usar o painel admin local
1. Abra `http://localhost:5000/admin.html`
2. Informe a mesma senha definida em `ADMIN_PASSWORD`
3. Gere um atendimento humano pelo chat para popular a fila

---

## 7. Executar sem emulador (opcional)
Para depurar apenas a API você pode usar o servidor Express auxiliar:
```bash
cd /app/vingi-complete/vingi-app
OPENAI_API_KEY=sk-proj-SUA-CHAVE ADMIN_PASSWORD=Senha node server.js
```

Depois, ajuste temporariamente as URLs do frontend para apontar para `http://localhost:3000/api/...`.

---

## 8. Secrets em produção
Antes do `firebase deploy`, configure os mesmos valores via Secret Manager:
```bash
firebase functions:secrets:set OPENAI_API_KEY
firebase functions:secrets:set ADMIN_PASSWORD
# Opcional
firebase functions:secrets:set VAPID_PUBLIC_KEY
firebase functions:secrets:set VAPID_PRIVATE_KEY
```
> Compatibilidade: se você já usava `firebase functions:config:set openai.key="..."` e `admin.password`, eles continuam válidos, mas o Secret Manager é o método recomendado.

O deploy automaticamente associa as Secrets devido à configuração em `functions/index.js`.

---

### Resolução de problemas comuns
- **Erro 500 + `missing_openai_key`**: chave não definida no `.env` ou no Secret Manager.
- **Admin bloqueado (503)**: `ADMIN_PASSWORD` ausente.
- **Fila/histórico vazios**: não há conversas que solicitaram atendimento humano.
- **Uploads falhando**: confirme se o arquivo `serviceAccountKey.json` existe ou se o ambiente possui permissões para Firestore/Storage.

Seguindo estes passos o ambiente local replica 100% o comportamento de produção.
