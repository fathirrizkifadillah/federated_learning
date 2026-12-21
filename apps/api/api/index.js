// Vercel Serverless entrypoint wrapping the compiled Express application
const { app } = require('../dist/app');

module.exports = app;
