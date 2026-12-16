# Immagine Docker di LightWebVTT: un solo eseguibile, nessuna dipendenza.
FROM golang:1.24-alpine AS build
ARG VERSION=dev
WORKDIR /src
COPY . .
RUN CGO_ENABLED=0 go build -trimpath -ldflags "-s -w -X main.version=${VERSION}" -o /lightwebvtt .

FROM scratch
COPY --from=build /lightwebvtt /lightwebvtt
ENV LVTT_ADDR=:8080 LVTT_DATA=/data
VOLUME /data
EXPOSE 8080
ENTRYPOINT ["/lightwebvtt"]
