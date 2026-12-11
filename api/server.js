// Vercel serverless entry for the whole /api/v1 backend. vercel.json rewrites /api/v1/* here.
const api = require('../apps/api/dist/index.js');

module.exports = api.default ?? api;
