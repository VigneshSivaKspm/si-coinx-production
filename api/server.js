// Vercel serverless entry for the whole /api/v1 backend. vercel.json rewrites /api/v1/* here.
const api = require('../backend/dist/index.js');

module.exports = api.default ?? api;
