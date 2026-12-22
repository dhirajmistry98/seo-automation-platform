# SEO Studio worker image. Build from the repository root:  docker build -f worker/Dockerfile -t seo-studio-worker .
FROM mcr.microsoft.com/playwright:v1.50.0-noble
WORKDIR /app
COPY worker/package.json worker/package-lock.json ./worker/
RUN cd worker && npm ci --omit=dev
COPY worker ./worker
COPY src/lib/seo/url-security.ts ./src/lib/seo/url-security.ts
ENV NODE_ENV=production SKILL_SANDBOX=docker
# The worker starts sandboxed scripts with `docker run`, so it needs access to a Docker daemon (mount /var/run/docker.sock
# or run it on a host with rootless Docker). Scripts themselves run in the separate seo-studio-skill-runner image.
CMD ["node_modules/.bin/tsx", "worker/index.mjs"]
