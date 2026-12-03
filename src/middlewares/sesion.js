const { randomBytes } = require('node:crypto');
const contexto = require('../config/contexto');

module.exports = (req, res, next) => {
  const cookie = (req.headers.cookie || '').split(';').map((parte) => parte.trim())
    .find((parte) => parte.startsWith('nexo_sesion='))?.slice('nexo_sesion='.length);
  req.sesion = /^[a-f0-9]{64}$/.test(cookie || '') ? cookie : randomBytes(32).toString('hex');
  if (req.sesion !== cookie) {
    res.cookie('nexo_sesion', req.sesion, {
      httpOnly: true, sameSite: 'strict', secure: process.env.NODE_ENV === 'production',
      maxAge: 30 * 24 * 60 * 60 * 1000, path: '/api',
    });
  }
  contexto.run({ sesion: req.sesion }, next);
};
