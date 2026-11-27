# Observabilidade e SLO inicial

## Metas para avaliação local

- **Disponibilidade:** pelo menos 99% das respostas HTTP bem-sucedidas durante
  o smoke test. Para esta avaliação, uma resposta bem-sucedida é um status
  `2xx`.
- **Latência:** p95 inferior a 500 ms no ambiente local de teste.

Estas metas são critérios iniciais de avaliação local, não garantias de
disponibilidade ou desempenho em produção.

## Métrica HTTP

`GET /metrics` expõe `http_requests_total` em formato de texto compatível com
Prometheus. O contador é mantido em memória pelo processo e aumenta para cada
requisição recebida, inclusive consultas a `/metrics`. Ele reinicia quando o
processo é reiniciado; não é persistido nem separado por rota ou status.

O contador permite acompanhar o volume total de requisições. Sozinho, ele não
calcula a disponibilidade, pois não separa respostas bem-sucedidas de erros.

## Logs estruturados

Cada resposta concluída gera um registro JSON com timestamp ISO 8601, método,
caminho seguro, status HTTP e duração em milissegundos. Os caminhos de rotas
conhecidas usam o padrão da rota; caminhos não correspondentes são registrados
como `/<unmatched>`. Erros tratados geram um registro JSON separado com método,
caminho e status, sem mensagem ou stack trace.

Os registros não incluem query string, cabeçalhos, cookies ou corpo da
requisição. Isso evita incluir tokens, senhas ou dados pessoais no log. Os
status e as durações dos logs podem ser usados para calcular a proporção de
respostas `2xx` e o p95 do smoke test, respectivamente.

## Smoke test de desempenho com k6

O smoke test verifica se `GET /health` e `GET /metrics` respondem com status
HTTP 200 sob carga local pequena, além de medir a duração das requisições. Ele
usa 1 usuário virtual durante 20 segundos e não envia tokens, senhas ou dados
pessoais.

Execute a partir da raiz do projeto:

```sh
k6 run tests/load/smoke.js
```

O script usa `http://localhost:3000` por padrão. Para apontar para outro
endereço:

```sh
k6 run -e BASE_URL=http://localhost:3000 tests/load/smoke.js
```

Thresholds configurados:

- `http_req_failed`: taxa inferior a 1%.
- `http_req_duration`: p95 inferior a 500 ms.

Esta execução não foi realizada nesta sessão: k6 não está instalado e a API
não estava acessível em `http://localhost:3000/health`. Portanto, nenhum valor
de p95 ou taxa de falhas foi medido.
