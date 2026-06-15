// ══════════════════════════════════════════════════════════════
//  KAMER360 Backend — server.js
//  Services : SMS (Africa's Talking) + IA (Claude) + Paiements (NotchPay)
//  Déploiement : Railway.app
// ══════════════════════════════════════════════════════════════

require('dotenv').config();
const express = require('express');
const cors    = require('cors');
const fetch   = require('node-fetch');
const app     = express();

// ── CORS ──────────────────────────────────────────────────────
const allowedOrigins = (process.env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
allowedOrigins.push('http://localhost:5500', 'http://127.0.0.1:5500');

app.use(cors({
  origin: function(origin, cb) {
    if (!origin || allowedOrigins.some(o => origin.startsWith(o))) return cb(null, true);
    cb(new Error('CORS: origine non autorisée — ' + origin));
  },
  methods: ['GET','POST','OPTIONS'],
  allowedHeaders: ['Content-Type','Authorization']
}));
app.use(express.json({ limit: '2mb' }));

// ── Middleware logging ─────────────────────────────────────────
app.use(function(req, res, next) {
  console.log('[' + new Date().toISOString() + ']', req.method, req.path);
  next();
});

// ══════════════════════════════════════════════════════════════
//  ROUTE 1 — SANTÉ (vérification que le serveur tourne)
// ══════════════════════════════════════════════════════════════
app.get('/', function(req, res) {
  res.json({
    status: 'ok',
    service: 'KAMER360 Backend',
    version: '1.0.0',
    services: {
      sms:      !!process.env.AT_APIKEY && process.env.AT_APIKEY !== 'VOTRE_VRAIE_CLE_AFRICASTALKING',
      ia:       !!process.env.ANTHROPIC_API_KEY && process.env.ANTHROPIC_API_KEY !== 'VOTRE_CLE_ANTHROPIC',
      notchpay: !!process.env.NOTCHPAY_PUBLIC_KEY && process.env.NOTCHPAY_PUBLIC_KEY !== 'VOTRE_CLE_NOTCHPAY_PUBLIQUE'
    }
  });
});

app.get('/health', function(req, res) {
  res.json({ status: 'ok', ts: new Date().toISOString() });
});

// ══════════════════════════════════════════════════════════════
//  ROUTE 2 — SMS (Africa's Talking)
// ══════════════════════════════════════════════════════════════
app.post('/api/sms', async function(req, res) {
  try {
    var { to, message, from: sender } = req.body;

    if (!to || !message) {
      return res.status(400).json({ success: false, error: 'Paramètres manquants: to, message requis' });
    }

    // Nettoyer et formater le numéro camerounais
    var numero = String(to).replace(/\s+/g, '').replace(/^0/, '+237');
    if (!numero.startsWith('+')) numero = '+237' + numero;

    var AT_USERNAME = process.env.AT_USERNAME || 'kamer360';
    var AT_APIKEY   = process.env.AT_APIKEY;
    var AT_SENDER   = sender || process.env.AT_SENDER || 'KAMER360';

    if (!AT_APIKEY || AT_APIKEY === 'VOTRE_VRAIE_CLE_AFRICASTALKING') {
      // Mode test : simuler l'envoi
      console.log('[SMS TEST]', numero, ':', message);
      return res.json({ success: true, mode: 'test', to: numero, message });
    }

    // Appel Africa's Talking API
    var params = new URLSearchParams({
      username: AT_USERNAME,
      to:       numero,
      message:  message,
      from:     AT_SENDER
    });

    var response = await fetch('https://api.africastalking.com/version1/messaging', {
      method: 'POST',
      headers: {
        'apiKey': AT_APIKEY,
        'Content-Type': 'application/x-www-form-urlencoded',
        'Accept': 'application/json'
      },
      body: params.toString()
    });

    var data = await response.json();

    if (data.SMSMessageData && data.SMSMessageData.Recipients && data.SMSMessageData.Recipients.length > 0) {
      var recipient = data.SMSMessageData.Recipients[0];
      return res.json({
        success: recipient.status === 'Success',
        to: numero,
        status: recipient.status,
        messageId: recipient.messageId,
        cost: recipient.cost
      });
    }

    res.status(500).json({ success: false, error: 'Réponse AT inattendue', data });

  } catch(e) {
    console.error('[SMS ERROR]', e.message);
    res.status(500).json({ success: false, error: e.message });
  }
});

// Route SMS multiple destinataires
app.post('/api/sms/bulk', async function(req, res) {
  try {
    var { recipients, message } = req.body;
    if (!recipients || !Array.isArray(recipients) || !message) {
      return res.status(400).json({ success: false, error: 'recipients (array) et message requis' });
    }
    var results = [];
    for (var tel of recipients) {
      var r = await fetch('http://localhost:' + PORT + '/api/sms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ to: tel, message })
      });
      results.push(await r.json());
    }
    res.json({ success: true, results, total: results.length });
  } catch(e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

// ══════════════════════════════════════════════════════════════
//  ROUTE 3 — ASSISTANT IA (Claude via Anthropic)
// ══════════════════════════════════════════════════════════════
app.post('/ia/chat', async function(req, res) {
  try {
    var { messages, system, contexte } = req.body;

    if (!messages || !Array.isArray(messages)) {
      return res.status(400).json({ success: false, error: 'messages (array) requis' });
    }

    var ANTHROPIC_KEY = process.env.ANTHROPIC_API_KEY;
    if (!ANTHROPIC_KEY || ANTHROPIC_KEY === 'VOTRE_CLE_ANTHROPIC') {
      return res.json({
        success: true,
        mode: 'test',
        reply: 'Je suis en mode test (clé API non configurée). Configurez ANTHROPIC_API_KEY dans les variables Railway.'
      });
    }

    // Construire le contexte Supabase pour l'IA
    var systemPrompt = system || (
      "Tu es l'Assistant IA de KAMER360, la super-app e-commerce camerounaise. " +
      "Tu aides les gérants à analyser leurs données, optimiser leurs ventes et prendre de meilleures décisions. " +
      "Réponds toujours en français, de manière concise et actionnable. " +
      "Utilise des chiffres concrets quand disponibles. " +
      (contexte ? "\n\nDonnées du gérant :\n" + JSON.stringify(contexte, null, 2) : "")
    );

    var response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'x-api-key': ANTHROPIC_KEY,
        'anthropic-version': '2023-06-01',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model: 'claude-haiku-4-5-20251001',
        max_tokens: 1024,
        system: systemPrompt,
        messages: messages.filter(function(m) {
          return m.role && m.content && m.content.trim();
        })
      })
    });

    var data = await response.json();

    if (data.error) {
      throw new Error(data.error.message || 'Erreur Anthropic');
    }

    var reply = data.content && data.content[0] ? data.content[0].text : 'Aucune réponse générée.';
    res.json({ success: true, reply, tokens: data.usage });

  } catch(e) {
    console.error('[IA ERROR]', e.message);
    res.status(500).json({ success: false, error: e.message });
  }
});

// ══════════════════════════════════════════════════════════════
//  ROUTE 4 — PAIEMENTS (NotchPay)
// ══════════════════════════════════════════════════════════════
app.post('/api/paiement/initier', async function(req, res) {
  try {
    var { montant, telephone, email, nom, description, reference } = req.body;

    if (!montant || !telephone) {
      return res.status(400).json({ success: false, error: 'montant et telephone requis' });
    }

    var NOTCHPAY_KEY = process.env.NOTCHPAY_PUBLIC_KEY;
    if (!NOTCHPAY_KEY || NOTCHPAY_KEY === 'VOTRE_CLE_NOTCHPAY_PUBLIQUE') {
      // Mode test
      return res.json({
        success: true, mode: 'test',
        transaction_reference: 'TEST-' + Date.now(),
        payment_url: 'https://pay.notchpay.co/test',
        message: 'Mode test — configurez NOTCHPAY_PUBLIC_KEY'
      });
    }

    // Appel NotchPay
    var payload = {
      amount:      montant,
      currency:    'XAF',
      phone:       telephone,
      email:       email || '',
      name:        nom || 'Client KAMER360',
      description: description || 'Paiement KAMER360',
      reference:   reference || 'KM-' + Date.now(),
      callback:    process.env.NOTCHPAY_CALLBACK || 'https://kamer360-backend-production.up.railway.app/api/paiement/callback'
    };

    var response = await fetch('https://api.notchpay.co/payments/initialize', {
      method: 'POST',
      headers: {
        'Authorization': NOTCHPAY_KEY,
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      },
      body: JSON.stringify(payload)
    });

    var data = await response.json();

    if (data.code === 201 || data.status === 'Accepted') {
      res.json({
        success: true,
        transaction_reference: data.transaction ? data.transaction.reference : null,
        payment_url: data.authorization_url || data.payment_url,
        status: data.status
      });
    } else {
      res.status(400).json({ success: false, error: data.message || 'Erreur NotchPay', data });
    }

  } catch(e) {
    console.error('[NOTCHPAY ERROR]', e.message);
    res.status(500).json({ success: false, error: e.message });
  }
});

// Callback NotchPay (webhook)
app.post('/api/paiement/callback', function(req, res) {
  var data = req.body;
  console.log('[NOTCHPAY CALLBACK]', JSON.stringify(data));
  // Ici : mettre à jour le statut de la commande dans Supabase
  res.json({ received: true });
});

// Vérifier statut paiement
app.get('/api/paiement/statut/:reference', async function(req, res) {
  try {
    var NOTCHPAY_KEY = process.env.NOTCHPAY_PUBLIC_KEY;
    if (!NOTCHPAY_KEY || NOTCHPAY_KEY === 'VOTRE_CLE_NOTCHPAY_PUBLIQUE') {
      return res.json({ success: true, mode: 'test', status: 'complete' });
    }
    var response = await fetch('https://api.notchpay.co/payments/' + req.params.reference, {
      headers: { 'Authorization': NOTCHPAY_KEY, 'Accept': 'application/json' }
    });
    var data = await response.json();
    res.json({ success: true, status: data.transaction ? data.transaction.status : 'unknown', data });
  } catch(e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

// ══════════════════════════════════════════════════════════════
//  DÉMARRAGE
// ══════════════════════════════════════════════════════════════
var PORT = process.env.PORT || 3000;
app.listen(PORT, function() {
  console.log('');
  console.log('╔═══════════════════════════════════════╗');
  console.log('║   KAMER360 Backend — démarré ✅        ║');
  console.log('║   Port : ' + PORT + '                         ║');
  console.log('║   SMS  : ' + (process.env.AT_APIKEY ? '✅ Configuré' : '⚠️  Mode test') + '                ║');
  console.log('║   IA   : ' + (process.env.ANTHROPIC_API_KEY ? '✅ Configuré' : '⚠️  Mode test') + '                ║');
  console.log('║   Pay  : ' + (process.env.NOTCHPAY_PUBLIC_KEY ? '✅ Configuré' : '⚠️  Mode test') + '                ║');
  console.log('╚═══════════════════════════════════════╝');
});
