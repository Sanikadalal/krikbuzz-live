import type { NextConfig } from 'next';

// A live match centre is client rendered: every screen reads the socket, so no cache components here.
const nextConfig: NextConfig = {};

export default nextConfig;
