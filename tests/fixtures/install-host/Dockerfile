# The fresh computer of an organizer for tests/system/release-install.test.ts: Debian with Docker
# and nothing of Leetnet. It runs privileged, with its own Docker daemon and without a network.
FROM debian:13-slim
# iproute2 (ss, ip) and curl are used by release/leetnet, curl also by the test.
RUN apt-get update \
  && apt-get install -y --no-install-recommends docker.io docker-cli docker-compose iptables iproute2 curl ca-certificates \
  && rm -rf /var/lib/apt/lists/*
COPY --chmod=755 start-docker.sh /usr/local/bin/start-docker
# The inner daemon cannot keep its data on the overlay filesystem of the container.
VOLUME /var/lib/docker
CMD ["start-docker"]
