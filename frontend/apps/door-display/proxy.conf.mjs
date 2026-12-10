// Dev-server proxy for /api. Default target is the local qms-core; override when 8080 is taken:
//   QMS_API_TARGET=http://localhost:8090 npx nx serve kiosk
const target = process.env.QMS_API_TARGET || 'http://localhost:8080';
export default {
  '/api': { target, secure: false, changeOrigin: true },
};
