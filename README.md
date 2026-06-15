# KAMER360 Backend

Backend Node.js pour KAMER360 — SMS, IA Claude, Paiements NotchPay.

## Déploiement sur Railway (gratuit)

### 1. Créer un compte Railway
→ https://railway.app (connexion avec GitHub)

### 2. Créer un nouveau projet
- Cliquer "New Project" → "Deploy from GitHub repo"
- Sélectionner ce dépôt

### 3. Configurer les variables d'environnement
Dans Railway → Variables, ajouter :

| Variable | Valeur |
|---|---|
| `AT_USERNAME` | `kamer360` (ou votre username Africa's Talking) |
| `AT_APIKEY` | Votre vraie clé Africa's Talking |
| `AT_SENDER` | `KAMER360` |
| `ANTHROPIC_API_KEY` | Votre clé Claude API |
| `NOTCHPAY_PUBLIC_KEY` | Votre clé publique NotchPay |
| `NOTCHPAY_PRIVATE_KEY` | Votre clé privée NotchPay |
| `ALLOWED_ORIGINS` | `https://lembe-carlos.github.io,http://localhost:5500` |

### 4. Récupérer l'URL Railway
Après déploiement, Railway donne une URL comme :
`https://kamer360-backend-production.up.railway.app`

### 5. Mettre à jour config.js
Dans votre app KAMER360, mettez à jour `config.js` :
```js
backend: {
  url: 'https://VOTRE-URL.up.railway.app'
}
```

## Routes disponibles

| Route | Méthode | Description |
|---|---|---|
| `GET /` | GET | Statut du serveur |
| `GET /health` | GET | Health check |
| `POST /api/sms` | POST | Envoyer un SMS |
| `POST /api/sms/bulk` | POST | SMS multiples |
| `POST /ia/chat` | POST | Assistant IA Claude |
| `POST /api/paiement/initier` | POST | Initier paiement NotchPay |
| `GET /api/paiement/statut/:ref` | GET | Vérifier statut paiement |

## Obtenir les clés API

**Africa's Talking SMS :**
→ https://africastalking.com → Créer compte → Dashboard → Settings → API Key

**Anthropic Claude :**
→ https://console.anthropic.com → API Keys → Create Key

**NotchPay :**
→ https://business.notchpay.co → Settings → API Keys
