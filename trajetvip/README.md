# TrajetVIP — site statique

Site de www.trajetvip.ch (réservation VTC + devis transport de meubles).
100 % statique : aucun build, il suffit de servir ce dossier.

- `index.html` — réservation VTC (Google Maps, prix au km, envoi au chauffeur via CallMeBot)
- `transport-meubles/index.html` — demande de devis envoyée sur WhatsApp
- `assets/` — styles, scripts, logo

Réglages (prix/km, minimum, clés) : en haut de `assets/booking.js`.
Numéro WhatsApp : `assets/common.js` (`SITE.WHATSAPP`).
