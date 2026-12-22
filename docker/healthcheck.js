// HEALTHCHECK de la imagen: GET /health (o /<API_PREFIX>/health) en el puerto del contenedor.
const prefix = (process.env.API_PREFIX || '').trim().replace(/^\/+|\/+$/g, '');
const url = `http://127.0.0.1:${process.env.PORT || 3000}/${prefix ? `${prefix}/` : ''}health`;
fetch(url)
  .then((res) => process.exit(res.ok ? 0 : 1))
  .catch(() => process.exit(1));
