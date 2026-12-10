/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  webpack: (config, { isServer }) => {
    // fabric → canvas 네이티브 모듈이 SSR 시 Node 버전 불일치로 500 유발 방지
    if (isServer) {
      config.resolve.alias = {
        ...config.resolve.alias,
        canvas: false,
        fabric: false,
      };
    }
    return config;
  },
};

export default nextConfig;