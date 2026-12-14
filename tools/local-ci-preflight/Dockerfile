FROM docker:28-cli AS docker_cli
FROM node:22-bookworm
WORKDIR /opt/local-ci
RUN npm install --no-audit --no-fund --save-exact run-local-ci@0.18.1 yaml@2.8.2
COPY --from=docker_cli /usr/local/bin/docker /usr/local/bin/docker
COPY run-plan.mjs .
ENTRYPOINT ["node", "/opt/local-ci/run-plan.mjs"]
