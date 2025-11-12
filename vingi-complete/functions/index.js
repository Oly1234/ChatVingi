const { onRequest } = require('firebase-functions/v2/https');
const { defineSecret } = require('firebase-functions/params');
const app = require('./app');

// 1. Defina as secrets (chaves que você configurou no Secret Manager)
const OPENAI_API_KEY = defineSecret('OPENAI_API_KEY');
const ADMIN_PASSWORD = defineSecret('ADMIN_PASSWORD');
// Secrets do PWA, mantidas para notificação no celular
const VAPID_PUBLIC_KEY = defineSecret('VAPID_PUBLIC_KEY');
const VAPID_PRIVATE_KEY = defineSecret('VAPID_PRIVATE_KEY');

// 2. Exporte a função 'api' com a região us-central1 forçada
exports.api = onRequest({ 
    region: 'us-central1', // A região da sua função
    // Removemos as secrets do WhatsApp
    secrets: [OPENAI_API_KEY, ADMIN_PASSWORD, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY] 
}, app);