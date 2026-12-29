# Gaveta

Loja de modelos digitais (planilhas, documentos e checklists) para quem trabalha por conta própria. A pessoa escolhe um modelo, paga com Pix e baixa o arquivo assim que o pagamento é aprovado.

Projeto feito para o desafio técnico de Desenvolvedor Fullstack Pleno. O objetivo é mostrar um checkout completo, em que o arquivo só é liberado depois que o backend confirma o pagamento.

## Como rodar

Você precisa do Docker e de um token de staging da Juntos Se Faz, obtido em <https://www.juntosefaz.com.br/gateway/conta>.

```bash
cp .env.example .env     # preencha GATEWAY_TOKEN
docker compose up --build
```

- Loja: <http://localhost:8080>
- Documentação da API (Swagger): <http://localhost:8080/api/docs>

As tabelas e o catálogo são criados quando a API sobe.

### Sem Docker para a aplicação

Requer Node.js 22 ou mais novo.

```bash
npm install
docker compose up -d db  # ou aponte DATABASE_URL para um PostgreSQL seu
npm run dev:api          # http://localhost:3333
npm run dev:web          # http://localhost:5173, em outro terminal
```

`npm run migrate` aplica as migrações sem subir a API.

### Testes

```bash
docker compose up -d db
npm test
```

Os testes da API usam um PostgreSQL real, no banco `gaveta_test`, que é apagado e recriado a cada execução. Para usar outro servidor, defina `TEST_DATABASE_URL`. A gateway é trocada por uma versão falsa somente nos testes, então eles não precisam de token.

## Variáveis de ambiente

| Variável | Para que serve |
| --- | --- |
| `DATABASE_URL` | Conexão com o PostgreSQL. O Compose substitui pelo banco dele |
| `PORT` | Porta da API |
| `LOG_LEVEL` | Nível dos logs em JSON |
| `COOKIE_SECURE` | `true` quando houver HTTPS |
| `TRUST_PROXY` | Quantos proxies existem na frente da API, para o limite de requisições enxergar o IP certo |
| `GATEWAY_BASE_URL` | Endereço da gateway |
| `GATEWAY_TOKEN` | Token de staging. **Segredo**, lido só pelo backend |
| `GATEWAY_TIMEOUT_MS` | Tempo máximo de espera pela gateway |
| `PIX_TTL_MINUTES` | Validade do Pix |
| `PAYMENT_SIMULATION_ENABLED` | Libera os botões que simulam o resultado do Pix |

## Tecnologias

- **API:** Node.js, Express 5, TypeScript, PostgreSQL com SQL direto (`pg`), Zod, Pino.
- **Web:** React, Vite, TypeScript e CSS puro.
- **Testes:** Vitest, Supertest e Testing Library.
- **Infra:** Docker Compose, nginx e GitHub Actions.

```
api/
  migrations/        esquema e catálogo
  files/             arquivos vendidos, fora da pasta pública
  src/products/      catálogo
  src/orders/        rotas e consultas de pedidos
  src/payments/      estados, regras de pagamento e integração com a gateway
web/
  src/pages/         telas
  src/components/    checkout, painel do Pix e avisos
```

`payments/service.ts` tem as regras e só conhece a interface de `payments/gateway.ts`. O que é específico da Juntos Se Faz está em `payments/juntos-se-faz.ts`. Trocar de gateway é escrever outro arquivo como esse.

## Fluxo de pagamento

Gateway: **Juntos Se Faz, em staging**.

1. A web cria o pedido (`POST /api/orders`). O preço vem do banco, nunca do navegador.
2. A web pede o Pix (`POST /api/orders/:id/payments`). A API registra a tentativa, chama a gateway e confere se valor e referência voltaram iguais.
3. A tela do pedido consulta a API a cada 4 segundos. A API consulta a gateway no máximo a cada 10 segundos por pagamento, porque o limite dela é de 120 requisições por minuto.
4. Com o pagamento aprovado, o pedido vira `paid` na mesma transação e o download é liberado.

```
pagamento:  creating ─> pending ─> approved | declined | cancelled | expired
                └─> failed
pedido:     pending ─> paid | cancelled
```

Depois de uma recusa, falha ou expiração, o pedido continua aberto e aceita outro Pix.

### O que é simulado

Não há mock no código da aplicação: todas as chamadas vão para a API de staging. Mas a própria gateway é simulada. Segundo a documentação dela, nada é gravado, o código Pix não pode ser pago e a consulta sempre devolve `pending`.

Por isso a tela do pedido tem um quadro "Ambiente de testes". Os botões passam pelo backend, que chama `/approve`, `/decline` ou `/expire` na gateway e aplica a resposta. Com `PAYMENT_SIMULATION_ENABLED=false`, essa rota deixa de existir.

### Por que não há webhook

A documentação da gateway não descreve o formato das notificações nem uma assinatura. Um endpoint público que aprova pedidos sem conseguir verificar quem chamou seria uma falha de segurança. A confirmação é feita por consulta. Se a gateway passar a documentar a assinatura, o webhook entra como mais uma origem para `settle()`, que já trata eventos repetidos e fora de ordem.

## Decisões

- **Uma única função muda o estado do pagamento.** `settle()` trava o pedido, valida a transição e grava o evento em `payment_events`. Uma aprovação que chega depois do cancelamento fica registrada, mas não é aplicada.
- **O banco também garante as regras.** Índices únicos parciais impedem dois Pix abertos ou duas aprovações no mesmo pedido.
- **Idempotência.** `Idempotency-Key` evita pedidos duplicados quando a resposta se perde. Pedir o Pix duas vezes devolve o mesmo.
- **Sem login.** O comprador é identificado por um segredo aleatório em cookie `httpOnly`, e o banco guarda só o hash. Saber o ID de um pedido não dá acesso a ele. O custo é que o histórico fica preso ao navegador.
- **Poucos dados pessoais.** Só nome e e-mail, e nenhum dos dois é enviado à gateway.
- **Valores em centavos**, como inteiros. A conversão para reais acontece só na chamada à gateway.
- **Token protegido.** Fica no `.env`, não aparece em logs nem erros, e um hook de pre-commit bloqueia commits que o contenham.

### Limitações conhecidas

- Cada pedido tem um único modelo, sem carrinho.
- A tarefa que expira Pix vencidos roda dentro da API. Com várias instâncias, eu a moveria para um processo próprio.
- Não há estorno.

## API

A referência completa está em `/api/docs` e em [api/openapi.yaml](api/openapi.yaml).

| Método e rota | Função |
| --- | --- |
| `GET /api/products` | Catálogo, com `category` e `search` |
| `GET /api/products/:slug` | Um produto |
| `POST /api/orders` | Cria o pedido |
| `GET /api/orders` | Histórico, com `status`, `page` e `pageSize` |
| `GET /api/orders/:id` | Pedido e pagamento atual |
| `POST /api/orders/:id/payments` | Gera o Pix |
| `POST /api/orders/:id/cancel` | Cancela o pedido |
| `POST /api/orders/:id/simulation` | Simula o resultado (staging) |
| `GET /api/orders/:id/download` | Baixa o arquivo pago |

```bash
curl -c cookies.txt -X POST http://localhost:8080/api/orders \
  -H 'Content-Type: application/json' \
  -H 'Idempotency-Key: 0b8f3c1e-7a52-4c0e-9f5e-3f1f5a1f2b11' \
  -d '{"productSlug":"preco-por-hora","customer":{"name":"Ana Souza","email":"ana@example.com"}}'
```

```json
{
  "order": {
    "id": "5f0c6a52-6f0e-4a57-9a55-0d6a3a3f7c1e",
    "productName": "Quanto cobrar por hora",
    "amountCents": 2900,
    "customerName": "Ana Souza",
    "customerEmail": "ana@example.com",
    "status": "pending",
    "createdAt": "2026-12-29T21:00:00.000Z"
  }
}
```

Erros seguem sempre o mesmo formato:

```json
{ "error": { "code": "order_closed", "message": "Este pedido já foi encerrado." } }
```

## Uso de inteligência artificial

- **Ferramenta:** Claude Code (Anthropic).
- **Onde foi usada:** leitura da documentação das gateways, proposta de arquitetura e escrita do código, dos testes, do conteúdo dos modelos e deste README.
- **O que foi decidido por mim:** o tipo de produto, a stack, a gateway e o uso de Docker.
- **Validação:** testes automatizados da API com PostgreSQL real e da interface, checagem de tipos, e o fluxo completo executado no navegador contra o staging da gateway.
- **Minha revisão:** _a preencher antes da entrega_
