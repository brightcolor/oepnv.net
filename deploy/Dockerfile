# syntax=docker/dockerfile:1
FROM golang:1.27-bookworm AS bau
WORKDIR /src
COPY go.mod go.sum ./
RUN --mount=type=cache,target=/go/pkg/mod go mod download
COPY . .
# Cache-Mounts halten Modul- und Build-Cache außerhalb der Schichten; Neubauten wachsen so nicht.
RUN --mount=type=cache,target=/go/pkg/mod --mount=type=cache,target=/root/.cache/go-build \
    CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /fahrtenschreiber ./cmd/fahrtenschreiber

# zstd-Programm, statisch: der Sammler packt damit nachts Echtzeit-Antworten als Unterschied zur vorigen
# (rohspeicher.antwort_programm = "/zstd"). Prüfsumme wie auf github.com/facebook/zstd/releases veröffentlicht.
FROM golang:1.27-bookworm AS zstd
ARG ZSTD_VERSION=1.5.7
ARG ZSTD_SHA256=eb33e51f49a15e023950cd7825ca74a4a2b43db8354825ac24fc1b7ee09e6fa3
RUN curl -fsSL -o /z.tar.gz https://github.com/facebook/zstd/releases/download/v${ZSTD_VERSION}/zstd-${ZSTD_VERSION}.tar.gz \
 && echo "${ZSTD_SHA256}  /z.tar.gz" | sha256sum -c - \
 && tar -xzf /z.tar.gz -C / \
 && make -C /zstd-${ZSTD_VERSION}/programs zstd LDFLAGS=-static HAVE_ZLIB=0 HAVE_LZMA=0 HAVE_LZ4=0 -j"$(nproc)" \
 && cp /zstd-${ZSTD_VERSION}/programs/zstd /zstd \
 && /zstd --version

FROM gcr.io/distroless/static-debian12:nonroot
COPY --from=bau /fahrtenschreiber /fahrtenschreiber
COPY --from=zstd /zstd /zstd
USER nonroot
ENTRYPOINT ["/fahrtenschreiber"]
CMD ["sammler", "-konfig", "/konfig/fahrtenschreiber.toml"]
