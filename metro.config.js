// Metro avec Sentry : donne un identifiant de débogage aux bundles pour que les erreurs de production soient lisibles
// (source maps envoyées à la compilation quand SENTRY_AUTH_TOKEN est défini).
const { getSentryExpoConfig } = require('@sentry/react-native/metro');

module.exports = getSentryExpoConfig(__dirname);
