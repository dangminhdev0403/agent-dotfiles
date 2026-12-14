FROM ghcr.io/actions/actions-runner:latest
USER root
RUN apt-get update && apt-get install -y --no-install-recommends python3 python-is-python3 xz-utils make g++ \
    && rm -rf /var/lib/apt/lists/*
USER runner
