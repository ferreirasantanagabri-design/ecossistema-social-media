/** @type {import('next').NextConfig} */
const nextConfig = {
  async rewrites() {
    return [
      // O player do Canva chama /_ajax/... relativo à origem do
      // embed (definição de elementos "blueprint", handshake etc.).
      // Sem isso, elementos do design somem fora do canva.com —
      // ver src/app/api/canva-ajax/[...path]/route.ts.
      { source: '/_ajax/:path*', destination: '/api/canva-ajax/:path*' },
    ];
  },
};
export default nextConfig;
