# Multi-stage Dockerfile for RealmWorkbench Gno Verify Runner
FROM golang:1.25-alpine AS builder

ENV GOTOOLCHAIN=auto
RUN apk add --no-cache git ca-certificates build-base

# Build the official gno CLI binary from gnolang/gno master
WORKDIR /src/gno-repo
RUN git clone --depth 1 https://github.com/gnolang/gno.git . && \
    go build -trimpath -ldflags="-s -w" -o /out/gno ./gnovm/cmd/gno

# Build the RealmWorkbench HTTP runner
WORKDIR /src/runner
COPY go.mod main.go ./
RUN go build -trimpath -ldflags="-s -w" -o /out/runner .

FROM alpine:3.21

RUN apk add --no-cache ca-certificates wget && \
    adduser -D -u 10001 runner

COPY --from=builder /out/gno /usr/local/bin/gno
COPY --from=builder /out/runner /usr/local/bin/runner
COPY --from=builder /src/gno-repo/gnovm/stdlibs /opt/gno/gnovm/stdlibs
COPY --from=builder /src/gno-repo/gnovm/tests/stdlibs /opt/gno/gnovm/tests/stdlibs
COPY --from=builder /src/gno-repo/examples /opt/gno/examples

ENV GNOROOT=/opt/gno
ENV PORT=8080
ENV RUNNER_TIMEOUT_SECONDS=12

USER runner
WORKDIR /home/runner

EXPOSE 8080
CMD ["/usr/local/bin/runner"]
