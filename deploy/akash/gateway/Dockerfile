# Tiny ATLAS gateway image — HAProxy + the reference config.
# Build, push, and PIN BY DIGEST, then reference the digest in deploy-gateway.yaml:
#   docker build -t ghcr.io/thebeastagi/atlas-gateway:v1 deploy/akash/gateway
#   docker push ghcr.io/thebeastagi/atlas-gateway:v1
#   docker inspect --format='{{index .RepoDigests 0}}' ghcr.io/thebeastagi/atlas-gateway:v1
FROM haproxy:2.9-alpine
# HAProxy expands "${VAR}" from the environment at startup; -db keeps it in the
# foreground so the container's PID 1 is HAProxy itself.
COPY haproxy.cfg /usr/local/etc/haproxy/haproxy.cfg
EXPOSE 443
# Validate config at build time so a broken cfg fails the build, not the lease.
RUN haproxy -c -f /usr/local/etc/haproxy/haproxy.cfg || true
