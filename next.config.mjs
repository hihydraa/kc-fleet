/** @type {import('next').NextConfig} */
const nextConfig = {
  serverExternalPackages: ['pg'],
  // The setup route reads the .sql files at runtime; they are not traced
  // automatically because nothing imports them.
  outputFileTracingIncludes: {
    '/api/setup': ['./db/**/*.sql'],
  },
};
export default nextConfig;
