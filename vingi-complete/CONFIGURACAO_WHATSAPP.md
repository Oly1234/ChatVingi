# 📱 Configuração WhatsApp Contextual

Sistema de WhatsApp com números diferentes por categoria

---

## 🎯 Como Funciona

O sistema direciona automaticamente para diferentes números de WhatsApp baseado na categoria escolhida pelo cliente.

### Categorias:

- **AMOSTRAS** → Comercial/Vendas
- **ESTAMPAS** → Desenvolvimento Técnico
- **ATENDIMENTO** → Suporte Geral
- **OUTROS** → Suporte Geral (fallback)
- **CURRICULUM** → Sem botão WhatsApp (admin pode chamar manualmente)

---

## ⚙️ Configurar Números

### Edite o arquivo `/functions/app.js`:

```javascript
contacts: {
  whatsapp: {
    AMOSTRAS: 'SEU_NUMERO_COMERCIAL',
    ESTAMPAS: 'SEU_NUMERO_DESENVOLVIMENTO',
    ATENDIMENTO: 'SEU_NUMERO_SUPORTE',
    OUTROS: 'SEU_NUMERO_SUPORTE',
    default: 'SEU_NUMERO_PADRAO'
  }
}
```

### Formato do Número

✅ **Correto:** `55119XXXXXXXX` (código país + DDD + número, SEM espaços ou símbolos)

❌ **Incorreto:** `(11) 9XXXX-XXXX`, `11 9XXXX-XXXX`, `+55 11 9XXXX-XXXX`

---

## 💬 Mensagens Personalizadas

### Edite `/functions/app.js`:

```javascript
whatsappMessages: {
  AMOSTRAS: 'Mensagem para comercial',
  ESTAMPAS: 'Mensagem para desenvolvimento',
  ATENDIMENTO: 'Mensagem para suporte',
  OUTROS: 'Mensagem geral'
}
```

---

## 👨‍💼 Admin: Chamar Curriculum via WhatsApp

Para categoria **CURRICULUM**, o admin pode chamar o candidato via WhatsApp diretamente da fila.

---

## 🚀 Deploy

Após configurar os números:

```bash
firebase deploy --only functions
```

---

**✨ Sistema de WhatsApp contextual configurado!**
