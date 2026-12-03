# Multi-stage non-root build for Archive-Documents RTL React + TypeScript frontend
FROM node:20-alpine AS builder

WORKDIR /build

COPY frontend/package.json frontend/package-lock.json frontend/tsconfig.json frontend/vite.config.ts frontend/tailwind.config.ts frontend/postcss.config.js frontend/index.html ./
RUN npm ci --no-audit --no-fund

COPY frontend/src ./src
RUN npm run build

# Serve built static bundle as unprivileged non-root nginx user (UID 101)
FROM nginxinc/nginx-unprivileged:1.27-alpine

RUN printf 'server {\n\
    listen 8080;\n\
    server_name _;\n\
    root /usr/share/nginx/html;\n\
    index index.html;\n\
    location / {\n\
        try_files $uri $uri/ /index.html;\n\
    }\n\
}\n' > /etc/nginx/conf.d/default.conf

COPY --from=builder /build/dist /usr/share/nginx/html

USER 101

EXPOSE 8080
